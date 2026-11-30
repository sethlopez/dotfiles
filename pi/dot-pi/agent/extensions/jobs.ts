/**
 * Background jobs.
 *
 * Tools: job_start, job_status, job_kill. Command: /jobs.
 *
 * job_start runs a shell command in the background and returns at once.
 * When the command exits, the extension sends a notice to the session.
 *
 * Notice delivery:
 * - Agent idle: send after a short delay, so jobs that exit together share one turn.
 * - Agent busy: hold until the next completed turn_end, then send as a steer.
 * - Run aborted (Esc): add the notice to the session, but do not start a turn.
 * - job_status on an exited job cancels its notice, because the agent already saw the result.
 *
 * session_shutdown stops all running jobs. A job does not continue after pi exits or reloads.
 */

import { spawn, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

const NOTICE_TAIL_LINES = 30;
const IDLE_DELAY_MS = 250;
const KILL_GRACE_MS = 5000;
const TAIL_READ_BYTES = 64 * 1024;

type JobState = "running" | "exited" | "killed";

interface Job {
	id: string;
	command: string;
	cwd: string;
	pid: number | undefined;
	logPath: string;
	startedAt: number;
	endedAt?: number;
	exitCode?: number | null;
	signal?: NodeJS.Signals | null;
	state: JobState;
	/** True when the agent saw the final result, by a notice or by job_status. */
	reported: boolean;
	child: ChildProcess;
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
	if (job.state === "exited") state = `exited ${job.exitCode ?? `by ${job.signal}`}`;
	return `${job.id} [${state}, ${formatDuration(end - job.startedAt)}] ${job.command}`;
}

function report(job: Job, lines: number): string {
	const out = tail(job.logPath, lines);
	return [
		summary(job),
		`cwd: ${job.cwd}`,
		`pid: ${job.pid ?? "?"}`,
		`log: ${job.logPath}`,
		out ? `--- last ${lines} lines ---\n${out}` : "--- no output ---",
	].join("\n");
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

	function updateStatus() {
		if (!ui?.hasUI) return;
		const running = [...jobs.values()].filter((j) => j.state === "running").length;
		ui.ui.setStatus("jobs", running > 0 ? `jobs: ${running} running` : undefined);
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
		const body = done.map((j) => report(j, NOTICE_TAIL_LINES)).join("\n\n");
		const heading = done.length === 1 ? "Background job finished." : `${done.length} background jobs finished.`;
		pi.sendMessage(
			{ customType: "jobs-notice", content: `${heading}\n\n${body}`, display: true },
			{ deliverAs: "steer", triggerTurn },
		);
	}

	function onJobEnd() {
		updateStatus();
		if (busy) return; // turn_end or agent_settled sends it.
		if (idleTimer) clearTimeout(idleTimer);
		idleTimer = setTimeout(() => flush(true), IDLE_DELAY_MS);
	}

	function kill(job: Job) {
		if (job.state !== "running" || job.pid === undefined) return;
		job.state = "killed";
		const pid = job.pid;
		try {
			process.kill(-pid, "SIGTERM");
		} catch {
			// The process group is already gone.
		}
		const timer = setTimeout(() => {
			try {
				process.kill(-pid, "SIGKILL");
			} catch {
				// The process group is already gone.
			}
		}, KILL_GRACE_MS);
		timer.unref();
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
		if (ui?.hasUI) ui.ui.setStatus("jobs", undefined);
		ui = undefined;
	});

	pi.registerTool({
		name: "job_start",
		label: "Start job",
		description:
			"Run a shell command in the background with bash -c. Returns a job ID at once. " +
			"stdout and stderr go to a log file. A notice with the exit code and the last output lines arrives when the job exits.",
		promptSnippet: "Run a shell command in the background and get a notice when it exits",
		promptGuidelines: [
			"Use job_start when the user asks to run a command in the background.",
			"Use job_start for a command that can take more than about 30 seconds, such as a full test suite, a build, an install, a large download, or a benchmark.",
			"Use job_start for a process that does not exit by itself, such as a dev server or a file watcher. Use job_kill to stop it.",
			"Use bash, not job_start, for short commands and when the next step needs the output at once.",
			"After job_start, do not poll job_status in a loop. Continue other work, or end the turn and wait for the job notice.",
		],
		parameters: Type.Object({
			command: Type.String({ description: "Shell command to run with bash -c" }),
			cwd: Type.Optional(Type.String({ description: "Working directory. Relative paths resolve against the session cwd." })),
		}),
		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			ui = ctx;
			const cwd = path.resolve(ctx.cwd, params.cwd ?? ".");
			if (!fs.existsSync(cwd)) throw new Error(`Directory does not exist: ${cwd}`);
			logDir ??= fs.mkdtempSync(path.join(os.tmpdir(), "pi-jobs-"));
			const id = `job${++counter}`;
			const logPath = path.join(logDir, `${id}.log`);
			const fd = fs.openSync(logPath, "a");
			let child: ChildProcess;
			try {
				child = spawn("/bin/bash", ["-c", params.command], {
					cwd,
					detached: true,
					stdio: ["ignore", fd, fd],
				});
			} finally {
				fs.closeSync(fd);
			}
			const job: Job = {
				id,
				command: params.command,
				cwd,
				pid: child.pid,
				logPath,
				startedAt: Date.now(),
				state: "running",
				reported: false,
				child,
			};
			jobs.set(id, job);
			child.on("error", (err) => {
				fs.appendFileSync(logPath, `\n[jobs] spawn error: ${err.message}\n`);
			});
			child.on("close", (code, signal) => {
				job.endedAt = Date.now();
				job.exitCode = code;
				job.signal = signal;
				if (job.state === "running") job.state = "exited";
				onJobEnd();
			});
			updateStatus();
			return text(`Started ${id} (pid ${child.pid ?? "?"}).\ncwd: ${cwd}\nlog: ${logPath}\nA notice arrives when the job exits.`);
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
		description: `Stop a background job. Sends SIGTERM to its process group, then SIGKILL after ${KILL_GRACE_MS / 1000} seconds.`,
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
			return text(`Sent SIGTERM to ${job.id}.`);
		},
	});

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
					if (job.state !== "running") {
						ctx.ui.notify(`${id} is not running.`, "warning");
					} else {
						kill(job);
						ctx.ui.notify(`Sent SIGTERM to ${id}.`, "info");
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
