/**
 * Background jobs.
 *
 * Tools: job_start, job_status, job_kill.
 * Command: /jobs.
 *
 * job_start runs a shell command in the background and returns at once.
 * The agent may give the job a name. The name is display text only; the job ID is the handle.
 * When the command exits, the extension sends a notice to the session.
 *
 * The user's `!&command` starts a job the same way, and its notice goes to the agent.
 * `!!&command` shows its notice to the user only, because `!!` keeps output away from the agent.
 * Other `!` and `!!` commands run normally.
 *
 * Notice delivery:
 * - Agent idle: send after a short delay, so jobs that exit together share one turn.
 * - Agent busy: hold until the next completed turn_end, then send as a steer.
 * - Run aborted (Esc): add the notice to the session, but do not start a turn.
 * - job_status on an exited job cancels its notice, because the agent already saw the result.
 *
 * session_shutdown stops all running jobs. A job does not continue after pi exits or reloads.
 */

import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

const NOTICE_TAIL_LINES = 30;
const IDLE_DELAY_MS = 250;
const KILL_GRACE_MS = 5000;
const TAIL_READ_BYTES = 64 * 1024;
const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const SPINNER_MS = 120;

// The terminal palette blue, the same as the folder in the footer.
const blue = (value: string) => `\x1b[34m${value}\x1b[39m`;

type JobState = "running" | "exited" | "killed";

interface Job {
	id: string;
	/** Display label from job_start. Not unique, and not accepted in place of the ID. */
	name?: string;
	command: string;
	cwd: string;
	pid: number | undefined;
	logPath: string;
	startedAt: number;
	endedAt?: number;
	exitCode?: number | null;
	signal?: string | null;
	/** Extra end state, for example a timeout. */
	note?: string;
	state: JobState;
	/** True when the agent saw the final result, by a notice or by job_status. */
	reported: boolean;
	/** True for a `!!&` command. Its notice goes to the user only. */
	quiet?: boolean;
	stop: () => void;
}

function formatDuration(ms: number): string {
	const s = Math.round(ms / 1000);
	if (s < 60) return `${s}s`;
	const m = Math.floor(s / 60);
	if (m < 60) return `${m}m${String(s % 60).padStart(2, "0")}s`;
	return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}m`;
}

function tail(file: string, lines: number): string {
	try {
		const size = fs.statSync(file).size;
		const length = Math.min(size, TAIL_READ_BYTES);
		const buffer = Buffer.alloc(length);
		const fd = fs.openSync(file, "r");
		try {
			fs.readSync(fd, buffer, 0, length, size - length);
		} finally {
			fs.closeSync(fd);
		}
		const all = buffer.toString("utf8").replace(/\s+$/, "").split("\n");
		return all.slice(-lines).join("\n");
	} catch {
		return "";
	}
}

function summary(job: Job): string {
	const end = job.endedAt ?? Date.now();
	let state: string = job.state;
	if (job.state === "exited") state = job.note ?? `exited ${job.exitCode ?? `by ${job.signal}`}`;
	const label = job.name ? `${job.id} (${job.name})` : job.id;
	return `${label} [${state}, ${formatDuration(end - job.startedAt)}] ${job.command}`;
}

function report(job: Job, lines: number): string {
	const out = tail(job.logPath, lines);
	return [
		summary(job),
		`cwd: ${job.cwd}`,
		...(job.pid === undefined ? [] : [`pid: ${job.pid}`]),
		`log: ${job.logPath}`,
		out ? `--- last ${lines} lines ---\n${out}` : "--- no output ---",
	].join("\n");
}

/** Instructions for the agent after a job starts. They go in the tool result, not in the system prompt. */
function afterStartText(id: string): string {
	return (
		`A job notice arrives when ${id} exits. Do not run the command again, and do not poll job_status. ` +
		`Continue other work, or end the turn and wait for the notice. Use job_kill with id ${id} to stop it.`
	);
}

function text(value: string) {
	return { content: [{ type: "text" as const, text: value }], details: undefined };
}

export default function (pi: ExtensionAPI) {
	const jobs = new Map<string, Job>();
	let counter = 0;
	let logDir: string | undefined;
	let ui: ExtensionContext | undefined;
	let busy = false;
	let idleTimer: ReturnType<typeof setTimeout> | undefined;
	let shuttingDown = false;
	let spinnerTimer: ReturnType<typeof setInterval> | undefined;
	let spinnerFrame = 0;

	function stopSpinner() {
		if (spinnerTimer) clearInterval(spinnerTimer);
		spinnerTimer = undefined;
	}

	function newJob(command: string, cwd: string, name: string | undefined): Job {
		logDir ??= fs.mkdtempSync(path.join(os.tmpdir(), "pi-jobs-"));
		const id = `job${++counter}`;
		const job: Job = {
			id,
			name,
			command,
			cwd,
			pid: undefined,
			logPath: path.join(logDir, `${id}.log`),
			startedAt: Date.now(),
			state: "running",
			reported: false,
			stop: () => {},
		};
		jobs.set(id, job);
		return job;
	}

	function finish(job: Job, exitCode: number | null, signal: string | null, note?: string) {
		job.endedAt = Date.now();
		job.exitCode = exitCode;
		job.signal = signal;
		job.note = note;
		if (job.state === "running") job.state = "exited";
		if (job.quiet && !job.reported) {
			job.reported = true;
			if (ui?.hasUI) ui.ui.notify(`Background job finished.\n${report(job, 10)}`, "info");
		}
		onJobEnd();
	}

	function updateStatus() {
		if (!ui?.hasUI) return;
		const running = [...jobs.values()].filter((j) => j.state === "running").length;
		if (running === 0) {
			stopSpinner();
			ui.ui.setStatus("jobs", undefined);
			return;
		}
		const frame = SPINNER_FRAMES[spinnerFrame % SPINNER_FRAMES.length];
		ui.ui.setStatus("jobs", blue(`${frame} ${running} ${running === 1 ? "job" : "jobs"}`));
		if (!spinnerTimer) {
			spinnerTimer = setInterval(() => {
				spinnerFrame++;
				updateStatus();
			}, SPINNER_MS);
			spinnerTimer.unref();
		}
	}

	function pending(): Job[] {
		return [...jobs.values()].filter((j) => j.state !== "running" && !j.reported);
	}

	function flush(triggerTurn: boolean) {
		if (idleTimer) clearTimeout(idleTimer);
		idleTimer = undefined;
		if (shuttingDown) return;
		const done = pending();
		if (done.length === 0) return;
		for (const job of done) job.reported = true;
		const heading = done.length === 1 ? "Background job finished." : `${done.length} background jobs finished.`;
		pi.sendMessage(
			{
				customType: "jobs-notice",
				content: `${heading}\n\n${done.map((j) => report(j, NOTICE_TAIL_LINES)).join("\n\n")}`,
				display: true,
			},
			{ deliverAs: "steer", triggerTurn },
		);
	}

	function onJobEnd() {
		updateStatus();
		armIdleFlush();
	}

	function armIdleFlush() {
		if (busy) return; // turn_end or agent_settled sends it.
		if (idleTimer) clearTimeout(idleTimer);
		idleTimer = setTimeout(() => flush(true), IDLE_DELAY_MS);
	}

	/** Run a command with bash -c in its own process group. Its output goes to the job log. */
	function startJob(command: string, cwd: string, quiet: boolean, name?: string): Job {
		const job = newJob(command, cwd, name);
		job.quiet = quiet;
		const fd = fs.openSync(job.logPath, "a");
		try {
			const child = spawn("/bin/bash", ["-c", command], {
				cwd,
				detached: true,
				stdio: ["ignore", fd, fd],
			});
			job.pid = child.pid;
			child.on("error", (err) => {
				fs.appendFileSync(job.logPath, `\n[jobs] spawn error: ${err.message}\n`);
			});
			child.on("close", (code, signal) => finish(job, code, signal));
		} finally {
			fs.closeSync(fd);
		}
		job.stop = () => {
			const pid = job.pid;
			if (pid === undefined) return;
			try {
				process.kill(-pid, "SIGTERM");
			} catch {
				// The process group is already gone.
			}
			setTimeout(() => {
				try {
					process.kill(-pid, "SIGKILL");
				} catch {
					// The process group is already gone.
				}
			}, KILL_GRACE_MS).unref();
		};
		updateStatus();
		return job;
	}

	function kill(job: Job) {
		if (job.state !== "running") return;
		job.state = "killed";
		job.stop();
	}

	function getJob(id: string): Job {
		const job = jobs.get(id);
		if (!job) throw new Error(`Unknown job "${id}". Known jobs: ${[...jobs.keys()].join(", ") || "none"}`);
		return job;
	}

	pi.on("session_start", async (_event, ctx) => {
		shuttingDown = false;
		ui = ctx;
		updateStatus();
	});

	pi.on("agent_start", async () => {
		busy = true;
	});

	pi.on("turn_end", async (event) => {
		if (event.outcome === "completed") flush(true);
	});

	pi.on("agent_settled", async (event) => {
		busy = false;
		flush(!event.aborted);
	});

	pi.on("session_shutdown", async () => {
		shuttingDown = true;
		if (idleTimer) clearTimeout(idleTimer);
		idleTimer = undefined;
		for (const job of jobs.values()) kill(job);
		stopSpinner();
		if (ui?.hasUI) ui.ui.setStatus("jobs", undefined);
		ui = undefined;
	});

	// ---- the user's !& and !!& commands ----

	pi.on("user_bash", async (event, ctx) => {
		if (!event.command.startsWith("&")) return undefined;
		ui = ctx;
		const command = event.command.slice(1).trim();
		const done = (output: string, exitCode: number) => ({
			result: { output, exitCode, cancelled: false, truncated: false },
		});
		if (!command) return done("No command after &.", 1);
		const job = startJob(command, event.cwd, event.excludeFromContext);
		const who = event.excludeFromContext ? "You get a notice" : "The agent gets a notice";
		return done(`Started ${job.id} (pid ${job.pid ?? "?"}). ${who} when it exits.\nlog: ${job.logPath}`, 0);
	});

	// ---- job tools ----

	pi.registerTool({
		name: "job_start",
		label: "Start job",
		description:
			"Run a shell command in the background with bash -c. Returns a job ID at once. " +
			"stdout and stderr go to a log file. A notice with the exit code and the last output lines arrives when the job exits.",
		promptSnippet: "Run a shell command in the background and get a notice when it exits",
		promptGuidelines: [
			"Use job_start instead of bash when the user asks for the background. Also use it for a long or endless command, such as a test suite, build, or dev server.",
		],
		parameters: Type.Object({
			command: Type.String({ description: "Shell command to run with bash -c" }),
			name: Type.Optional(
				Type.String({ description: "Short label for the job, for example 'dev server'. Display only; use the job ID to refer to it." }),
			),
			cwd: Type.Optional(Type.String({ description: "Working directory. Relative paths resolve against the session cwd." })),
		}),
		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			ui = ctx;
			const cwd = path.resolve(ctx.cwd, params.cwd ?? ".");
			if (!fs.existsSync(cwd)) throw new Error(`Directory does not exist: ${cwd}`);
			const name = params.name?.replace(/\s+/g, " ").trim() || undefined;
			const job = startJob(params.command, cwd, false, name);
			return text(
				`Started ${job.id}${name ? ` (${name})` : ""} (pid ${job.pid ?? "?"}).\ncwd: ${cwd}\nlog: ${job.logPath}\n${afterStartText(job.id)}`,
			);
		},
	});

	pi.registerTool({
		name: "job_status",
		label: "Job status",
		description:
			"Show background jobs. Without id, list all jobs. With id, show the state, exit code, and last output lines of one job. " +
			"Reading an exited job cancels its pending notice.",
		parameters: Type.Object({
			id: Type.Optional(Type.String({ description: "Job ID, for example job1" })),
			lines: Type.Optional(Type.Number({ description: `Number of log lines to show (default ${NOTICE_TAIL_LINES})` })),
		}),
		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			ui = ctx;
			if (!params.id) {
				if (jobs.size === 0) return text("No jobs.");
				return text([...jobs.values()].map(summary).join("\n"));
			}
			const job = getJob(params.id);
			if (job.state !== "running") job.reported = true;
			return text(report(job, Math.max(1, Math.floor(params.lines ?? NOTICE_TAIL_LINES))));
		},
	});

	pi.registerTool({
		name: "job_kill",
		label: "Kill job",
		description: "Stop a background job and its child processes.",
		parameters: Type.Object({
			id: Type.String({ description: "Job ID, for example job1" }),
		}),
		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			ui = ctx;
			const job = getJob(params.id);
			if (job.state !== "running") return text(`${job.id} is not running.\n${summary(job)}`);
			kill(job);
			// The agent asked for this stop, so it does not need a notice.
			job.reported = true;
			return text(`Stopped ${job.id}.`);
		},
	});

	// ---- /jobs ----

	const SUBCOMMANDS = ["list", "log", "kill"];

	pi.registerCommand("jobs", {
		description: "Background jobs: /jobs [list | log <id> | kill <id>]",
		getArgumentCompletions: (prefix: string) => {
			const parts = prefix.split(/\s+/);
			if (parts.length <= 1) {
				const items = SUBCOMMANDS.filter((s) => s.startsWith(parts[0] ?? "")).map((s) => ({ value: s, label: s }));
				return items.length > 0 ? items : null;
			}
			const items = [...jobs.keys()]
				.filter((id) => id.startsWith(parts[1] ?? ""))
				.map((id) => ({ value: `${parts[0]} ${id}`, label: id }));
			return items.length > 0 ? items : null;
		},
		handler: async (args, ctx) => {
			ui = ctx;
			const [sub = "list", id] = args.trim().split(/\s+/).filter(Boolean);
			try {
				if (sub === "list") {
					ctx.ui.notify(jobs.size === 0 ? "No jobs." : [...jobs.values()].map(summary).join("\n"), "info");
				} else if (sub === "log" && id) {
					ctx.ui.notify(report(getJob(id), 20), "info");
				} else if (sub === "kill" && id) {
					const job = getJob(id);
					if (job.state === "running") {
						kill(job);
						ctx.ui.notify(`Stopped ${id}.`, "info");
					} else {
						ctx.ui.notify(`${id} is not running.`, "warning");
					}
				} else {
					ctx.ui.notify("Usage: /jobs [list | log <id> | kill <id>]", "warning");
				}
			} catch (err) {
				ctx.ui.notify((err as Error).message, "error");
			}
		},
	});
}
