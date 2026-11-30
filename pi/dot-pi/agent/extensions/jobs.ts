/**
 * Background jobs.
 *
 * Tools: job_start, job_status, job_kill, job_suggest, and a replacement for the built-in bash tool.
 * Command: /jobs.
 *
 * job_start runs a shell command in the background and returns at once.
 * When the command exits, the extension sends a notice to the session.
 *
 * The bash replacement uses pi's own bash tool and shell backend. When a command runs longer than
 * `jobs.autoBackgroundSeconds` in settings.json (default 30, 0 turns it off), the command becomes a
 * job and the tool returns. A bash call from another tool, such as a codemode script, never moves,
 * because the script needs the real result.
 *
 * The user's `!` and `!!` commands move the same way. A moved `!` job sends its notice to the agent.
 * A moved `!!` job shows its notice to the user only, because `!!` keeps output away from the agent.
 *
 * job_suggest puts `!command` in the user's input box. When the user runs a `!` command after a
 * suggestion, and the command finishes before the move, the extension starts a turn, so the agent
 * reacts to the output.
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
import {
	type BashOperations,
	createBashToolDefinition,
	createLocalBashOperations,
	type ExtensionAPI,
	type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

const NOTICE_TAIL_LINES = 30;
const IDLE_DELAY_MS = 250;
const KILL_GRACE_MS = 5000;
const TAIL_READ_BYTES = 64 * 1024;
const DEFAULT_AUTO_BACKGROUND_SECONDS = 30;
/** Output kept in memory while a bash command runs, so a moved job log starts with it. */
const PRE_MOVE_BUFFER_BYTES = 2 * 1024 * 1024;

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
	signal?: string | null;
	/** Extra end state, for example a timeout. */
	note?: string;
	state: JobState;
	/** True when the agent saw the final result, by a notice or by job_status. */
	reported: boolean;
	/** "bash" when the bash tool moved the command, "user" when a `!` or `!!` command moved. */
	origin: "job_start" | "bash" | "user";
	/** True for a `!!` command. Its notice goes to the user only. */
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
	return `${job.id} [${state}, ${formatDuration(end - job.startedAt)}] ${job.command}`;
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
	/** Tool call IDs that another tool, such as codemode, made. */
	const nestedCalls = new Set<string>();
	let counter = 0;
	let logDir: string | undefined;
	let ui: ExtensionContext | undefined;
	let busy = false;
	let idleTimer: ReturnType<typeof setTimeout> | undefined;
	let shuttingDown = false;
	/** True after job_suggest, until the user runs a `!` command or sends a message. */
	let suggestionPending = false;
	/** Suggested `!` commands that finished before the move, and that the agent did not see yet. */
	const suggestedRuns: { command: string; exitCode: number | null }[] = [];

	function autoBackgroundSeconds(): number {
		const value = (pi.getSettings() as { jobs?: { autoBackgroundSeconds?: unknown } }).jobs?.autoBackgroundSeconds;
		return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : DEFAULT_AUTO_BACKGROUND_SECONDS;
	}

	function newJob(command: string, cwd: string, origin: Job["origin"]): Job {
		logDir ??= fs.mkdtempSync(path.join(os.tmpdir(), "pi-jobs-"));
		const id = `job${++counter}`;
		const job: Job = {
			id,
			command,
			cwd,
			pid: undefined,
			logPath: path.join(logDir, `${id}.log`),
			startedAt: Date.now(),
			state: "running",
			reported: false,
			origin,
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
		const runs = suggestedRuns.splice(0);
		if (done.length === 0 && runs.length === 0) return;
		for (const job of done) job.reported = true;
		const parts: string[] = runs.map(
			(r) => `The user ran your suggested command (exit ${r.exitCode ?? "?"}). Its output is in the session above.\n$ ${r.command}`,
		);
		if (done.length > 0) {
			const heading = done.length === 1 ? "Background job finished." : `${done.length} background jobs finished.`;
			parts.push(`${heading}\n\n${done.map((j) => report(j, NOTICE_TAIL_LINES)).join("\n\n")}`);
		}
		pi.sendMessage(
			{ customType: "jobs-notice", content: parts.join("\n\n"), display: true },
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

	pi.on("tool_execution_start", async (event) => {
		if (event.parentToolCallId) nestedCalls.add(event.toolCallId);
	});

	pi.on("tool_execution_end", async (event) => {
		nestedCalls.delete(event.toolCallId);
	});

	pi.on("session_shutdown", async () => {
		shuttingDown = true;
		if (idleTimer) clearTimeout(idleTimer);
		idleTimer = undefined;
		for (const job of jobs.values()) kill(job);
		if (ui?.hasUI) ui.ui.setStatus("jobs", undefined);
		ui = undefined;
	});

	// ---- bash replacement ----

	/**
	 * Shell operations for one bash call. They run pi's local shell backend with a private abort
	 * signal. If the command runs past `afterMs`, they register a job, keep the command running,
	 * and resolve at once. `moved` then holds the job. `onMove` can write a last line to pi's output.
	 */
	function movableOperations(
		command: string,
		afterMs: number | undefined,
		settings: { shellPath?: string },
		move: { origin: Job["origin"]; quiet?: boolean; onMove?: (job: Job, onData: (data: Buffer) => void) => void } = {
			origin: "bash",
		},
	) {
		const local = createLocalBashOperations({ shellPath: settings.shellPath });
		const state: { moved?: Job } = {};
		const operations: BashOperations = {
			exec: (shellCommand, cwd, { onData, signal, timeout, env }) => {
				const inner = new AbortController();
				const forwardAbort = () => inner.abort();
				if (signal?.aborted) inner.abort();
				else signal?.addEventListener("abort", forwardAbort, { once: true });

				const buffered: Buffer[] = [];
				let bufferedBytes = 0;
				let logFd: number | undefined;
				const handleData = (data: Buffer) => {
					if (state.moved) {
						if (logFd !== undefined) fs.writeSync(logFd, data);
						return;
					}
					onData(data);
					buffered.push(data);
					bufferedBytes += data.length;
					while (bufferedBytes > PRE_MOVE_BUFFER_BYTES && buffered.length > 1) {
						bufferedBytes -= buffered.shift()!.length;
					}
				};

				const run = local.exec(shellCommand, cwd, { onData: handleData, signal: inner.signal, timeout, env });
				if (afterMs === undefined) {
					return run.finally(() => signal?.removeEventListener("abort", forwardAbort));
				}

				return new Promise((resolve, reject) => {
					const timer = setTimeout(() => {
						signal?.removeEventListener("abort", forwardAbort);
						const job = newJob(command, cwd, move.origin);
						job.quiet = move.quiet;
						job.startedAt = Date.now() - afterMs;
						move.onMove?.(job, onData);
						job.stop = () => inner.abort();
						logFd = fs.openSync(job.logPath, "a");
						for (const chunk of buffered) fs.writeSync(logFd, chunk);
						buffered.length = 0;
						state.moved = job;
						updateStatus();
						const closeLog = () => {
							if (logFd !== undefined) fs.closeSync(logFd);
							logFd = undefined;
						};
						run.then(
							(result) => {
								closeLog();
								finish(job, result.exitCode, null);
							},
							(err: Error) => {
								closeLog();
								if (err.message === "aborted") finish(job, null, "SIGKILL");
								else if (err.message.startsWith("timeout:")) {
									finish(job, null, null, `timed out after ${err.message.split(":")[1]}s`);
								} else finish(job, null, null, `failed: ${err.message}`);
							},
						);
						resolve({ exitCode: 0 });
					}, afterMs);
					run.then(
						(result) => {
							if (state.moved) return;
							clearTimeout(timer);
							signal?.removeEventListener("abort", forwardAbort);
							resolve(result);
						},
						(err) => {
							if (state.moved) return;
							clearTimeout(timer);
							signal?.removeEventListener("abort", forwardAbort);
							reject(err);
						},
					);
				});
			},
		};
		return { operations, state };
	}

	// pi.getSettings() throws during extension load, so the guideline does not name the current value.
	const baseBash = createBashToolDefinition(process.cwd());
	pi.registerTool({
		...baseBash,
		// pi does not copy prompt metadata to a replaced tool. The move is explained in the bash result.
		promptGuidelines: baseBash.promptGuidelines,
		async execute(toolCallId, params, signal, onUpdate, ctx) {
			ui = ctx;
			const settings = pi.getSettings() as { shellPath?: string; shellCommandPrefix?: string };
			const seconds = autoBackgroundSeconds();
			const nested = toolCallId.includes("/") || nestedCalls.has(toolCallId);
			const afterMs = seconds > 0 && !nested ? seconds * 1000 : undefined;
			const { operations, state } = movableOperations(params.command, afterMs, settings);
			const bash = createBashToolDefinition(ctx.cwd, {
				operations,
				shellPath: settings.shellPath,
				commandPrefix: settings.shellCommandPrefix,
			});
			const result = await bash.execute(toolCallId, params, signal, onUpdate, ctx);
			const job = state.moved;
			if (!job) return result;
			const partial = result.content
				.map((c) => (c.type === "text" ? c.text : ""))
				.join("")
				.replace(/^\(no output\)$/, "")
				.trimEnd();
			const status =
				`Still running after ${seconds}s. Moved to the background as ${job.id}.\n` +
				`log: ${job.logPath}\n` +
				afterStartText(job.id);
			return {
				...result,
				content: [{ type: "text" as const, text: partial ? `${partial}\n\n${status}` : status }],
			};
		},
	});

	// ---- the user's ! and !! commands ----

	pi.on("input", async (event) => {
		if (!event.text.startsWith("!")) suggestionPending = false;
	});

	pi.on("user_bash", async (event, ctx) => {
		ui = ctx;
		const suggested = suggestionPending && !event.excludeFromContext;
		suggestionPending = false;
		const seconds = autoBackgroundSeconds();
		if (seconds === 0 && !suggested) return undefined;
		const settings = pi.getSettings() as { shellPath?: string };
		const { operations, state } = movableOperations(event.command, seconds > 0 ? seconds * 1000 : undefined, settings, {
			origin: "user",
			quiet: event.excludeFromContext,
			onMove: (job, onData) => {
				const who = event.excludeFromContext ? "You get a notice" : "The agent gets a notice";
				onData(Buffer.from(`\n[Still running after ${seconds}s. Moved to the background as ${job.id}. ${who} when it exits.]\n`));
			},
		});
		if (!suggested) return { operations };
		return {
			operations: {
				exec: async (command, cwd, options) => {
					const result = await operations.exec(command, cwd, options);
					// A moved job sends its own notice.
					if (!state.moved) {
						suggestedRuns.push({ command: event.command, exitCode: result.exitCode });
						// The delay lets pi record the output in the session before the turn starts.
						armIdleFlush();
					}
					return result;
				},
			},
		};
	});

	// ---- job tools ----

	pi.registerTool({
		name: "job_suggest",
		label: "Suggest command",
		description:
			"Put a shell command in the user's input box as `!command`. Nothing runs until the user presses Enter. " +
			"The command has no terminal input, so a password prompt, such as sudo, does not work.",
		promptSnippet: "Put a shell command in the user's input box for the user to run",
		promptGuidelines: ["Use job_suggest when the user must run a command, for example a command that only the user may run."],
		parameters: Type.Object({
			command: Type.String({ description: "Shell command, without the leading !" }),
		}),
		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			ui = ctx;
			if (!ctx.hasUI) throw new Error("job_suggest needs the interactive UI. Show the command in your reply.");
			const command = params.command.trim().replace(/^!+/, "");
			ctx.ui.setEditorText(`!${command}`);
			suggestionPending = true;
			return text(
				`Put \`!${command}\` in the user's input box. Tell the user what the command does, then end the turn. ` +
					"When the user runs it, the output reaches you and starts a turn.",
			);
		},
	});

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
			cwd: Type.Optional(Type.String({ description: "Working directory. Relative paths resolve against the session cwd." })),
		}),
		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			ui = ctx;
			const cwd = path.resolve(ctx.cwd, params.cwd ?? ".");
			if (!fs.existsSync(cwd)) throw new Error(`Directory does not exist: ${cwd}`);
			const job = newJob(params.command, cwd, "job_start");
			const fd = fs.openSync(job.logPath, "a");
			try {
				const child = spawn("/bin/bash", ["-c", params.command], {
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
			return text(
				`Started ${job.id} (pid ${job.pid ?? "?"}).\ncwd: ${cwd}\nlog: ${job.logPath}\n${afterStartText(job.id)}`,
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
					const seconds = autoBackgroundSeconds();
					const auto = seconds > 0 ? `bash moves commands to the background after ${seconds}s.` : "bash auto-background is off.";
					const list = jobs.size === 0 ? "No jobs." : [...jobs.values()].map(summary).join("\n");
					ctx.ui.notify(`${list}\n${auto}`, "info");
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
