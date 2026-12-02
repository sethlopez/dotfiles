/**
 * Background jobs.
 *
 * Tools: job_start, job_status, job_kill, job_watch, job_unwatch, and a replacement for the bash tool.
 * Command: /jobs. Without arguments, it toggles a widget above the input box that lists the running jobs.
 * Shortcut: alt+j moves the running bash commands to the background.
 *
 * job_start runs a shell command in the background and returns at once.
 * The agent may give the job a name. The name is display text only; the job ID is the handle.
 * When the command exits, the extension sends a notice to the session.
 *
 * A watch is a regular expression matched against each output line, with ANSI codes removed.
 * job_start sets watches at the start, and job_watch adds one to a running job.
 * A watch sends one notice on its first match and ends, unless it repeats.
 * A repeat watch collects matches for batchMs after the first one, then sends them in one notice.
 * Watches end when the job ends. job_unwatch removes one early.
 * Output goes through pi, which writes the log and checks the watches.
 *
 * The bash replacement is pi's own bash tool and shell backend, so pi still spawns and kills the
 * command. When a command runs longer than `jobs.autoBackgroundSeconds` in settings.json (default 30,
 * 0 turns it off), or the user presses alt+j, the command becomes a job and the tool returns at once.
 * The result tells the agent not to run the command again and to wait for the notice.
 * A bash call from another tool, such as a codemode script, never moves, because the script needs
 * the real result.
 *
 * The user's `!&command` starts a job the same way, and its notice goes to the agent.
 * `!!&command` shows its notice to the user only, because `!!` keeps output away from the agent.
 * Other `!` and `!!` commands run normally.
 *
 * Notice delivery:
 * - Agent idle: send after a short delay, so notices that arrive together share one turn.
 * - Agent busy: hold until the next completed turn_end, then send as a steer.
 * - Run aborted (Esc): add the notice to the session, but do not start a turn.
 * - job_status on an exited job cancels its notice, because the agent already saw the result.
 *
 * session_shutdown stops all running jobs. A job does not continue after pi exits or reloads.
 * session_start removes finished jobs, so each session starts with an empty list.
 * `/jobs clear` removes finished jobs whose notice was sent. Log files stay on disk.
 */

import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { StringDecoder } from "node:string_decoder";
import {
	type BashOperations,
	createBashToolDefinition,
	createLocalBashOperations,
	type ExtensionAPI,
	type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { truncateToWidth } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import { type NoticeDetails, type NoticeRow, type NoticeStatus, renderNotice } from "./lib/notice.ts";

const NOTICE_TAIL_LINES = 30;
const IDLE_DELAY_MS = 250;
const KILL_GRACE_MS = 5000;
const TAIL_READ_BYTES = 64 * 1024;
const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const SPINNER_MS = 120;
/** After a job exits, wait this long for its last output before the job ends. */
const EXIT_DRAIN_MS = 1000;
const MAX_LINE_CHARS = 64 * 1024;
const MATCH_LINE_CHARS = 300;
const DEFAULT_BATCH_MS = 2000;
const DEFAULT_MAX_LINES = 10;
const DEFAULT_AUTO_BACKGROUND_SECONDS = 30;
const MOVE_SHORTCUT = "alt+j";
/** Output kept in memory while a bash command runs, so a moved job log starts with it. */
const PRE_MOVE_BUFFER_BYTES = 2 * 1024 * 1024;
// biome-ignore lint/suspicious/noControlCharactersInRegex: matches ANSI escape codes.
const ANSI = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;

// The terminal palette blue, the same as the folder in the footer.
const blue = (value: string) => `\x1b[34m${value}\x1b[39m`;

type JobState = "running" | "exited" | "killed";

interface WatchSpec {
	pattern: string;
	ignoreCase?: boolean;
	repeat?: boolean;
	batchMs?: number;
	maxLines?: number;
}

interface Watch {
	id: string;
	regex: RegExp;
	repeat: boolean;
	batchMs: number;
	maxLines: number;
	/** Matched lines not yet sent. */
	lines: string[];
	/** Matches beyond maxLines in the current batch. */
	extra: number;
	timer?: ReturnType<typeof setTimeout>;
}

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
	watches: Watch[];
	stop: () => void;
}

/** Why a bash command moved to the background. */
type MoveReason = { by: "timer"; seconds: number } | { by: "user" };

/** A running bash call that can still move to the background. */
interface Movable {
	command: string;
	move: (reason: MoveReason) => Job;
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
		// The log keeps color codes. The tail removes them, because the agent reads it.
		const all = buffer.toString("utf8").replace(ANSI, "").replace(/\s+$/, "").split("\n");
		return all.slice(-lines).join("\n");
	} catch {
		return "";
	}
}

/** The state and run time, for example "exited 0, 15s". */
function stateText(job: Job): string {
	const end = job.endedAt ?? Date.now();
	let state: string = job.state;
	if (job.state === "exited") state = job.note ?? `exited ${job.exitCode ?? `by ${job.signal}`}`;
	return `${state}, ${formatDuration(end - job.startedAt)}`;
}

function summary(job: Job): string {
	return `${label(job)} [${stateText(job)}] ${job.command}`;
}

function label(job: Job): string {
	return job.name ? `${job.name} (${job.id})` : job.id;
}

function describeWatch(watch: Watch): string {
	const mode = watch.repeat ? `repeat, batch ${watch.batchMs}ms, max ${watch.maxLines} lines` : "once";
	return `${watch.id} /${watch.regex.source}/${watch.regex.flags} (${mode})`;
}

function report(job: Job, lines: number): string {
	const out = tail(job.logPath, lines);
	return [
		summary(job),
		`cwd: ${job.cwd}`,
		...(job.pid === undefined ? [] : [`pid: ${job.pid}`]),
		...(job.watches.length === 0 ? [] : [`watches: ${job.watches.map(describeWatch).join(", ")}`]),
		`log: ${job.logPath}`,
		out ? `--- last ${lines} lines ---\n${out}` : "--- no output ---",
	].join("\n");
}

/** Instructions for the agent after a job starts. They go in the tool result, not in the system prompt. */
function afterStartText(id: string, watched: boolean): string {
	const watchText = watched ? "A watch notice arrives when output matches a watch. " : "";
	return (
		`A job notice arrives when ${id} exits. ${watchText}Do not run the command again, and do not poll job_status. ` +
		`Continue other work, or end the turn and wait for the notice. Use job_kill with id ${id} to stop it.`
	);
}

/** Splits a text stream into lines. A line longer than MAX_LINE_CHARS is cut into parts. */
function lineReader(onLine: (line: string) => void) {
	let rest = "";
	return {
		push(chunk: string) {
			rest += chunk;
			const parts = rest.split(/\r\n|\n|\r/);
			rest = parts.pop() ?? "";
			if (rest.length > MAX_LINE_CHARS) {
				parts.push(rest);
				rest = "";
			}
			for (const part of parts) onLine(part);
		},
		reset() {
			rest = "";
		},
		end() {
			if (rest) onLine(rest);
			rest = "";
		},
	};
}

function clamp(value: number | undefined, fallback: number, min: number, max: number): number {
	if (value === undefined || !Number.isFinite(value)) return fallback;
	return Math.min(max, Math.max(min, Math.floor(value)));
}

/** A notice row for a job that ended. */
function exitRow(job: Job): NoticeRow {
	let status: NoticeStatus = "failed";
	if (job.state === "killed") status = "killed";
	else if (job.exitCode === 0 && !job.note) status = "ok";
	const out = tail(job.logPath, NOTICE_TAIL_LINES);
	return {
		status,
		title: label(job),
		secondary: [stateText(job)],
		meta: [
			`command: ${job.command}`,
			`cwd: ${job.cwd}`,
			...(job.pid === undefined ? [] : [`pid: ${job.pid}`]),
			`log: ${job.logPath}`,
		],
		outputLabel: out ? `last ${NOTICE_TAIL_LINES} lines` : "no output",
		output: out ? out.split("\n") : [],
	};
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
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
	let watchCounter = 0;
	/** Running bash calls that can still move to the background. */
	const movables = new Set<Movable>();
	/** Tool call IDs that another tool, such as codemode, made. */
	const nestedCalls = new Set<string>();
	/** Watch notices not yet sent. */
	const matchQueue: { text: string; row: NoticeRow }[] = [];

	let widgetOn = false;
	let renderWidget: (() => void) | undefined;

	/** One row per running job: spinner, label, then dim run time, watch count, and command. */
	function showWidget() {
		if (!ui?.hasUI) return;
		ui.ui.setWidget("jobs", (tui, theme) => {
			renderWidget = () => tui.requestRender();
			return {
				render(width: number): string[] {
					const frame = blue(SPINNER_FRAMES[spinnerFrame % SPINNER_FRAMES.length]);
					const now = Date.now();
					return [...jobs.values()]
						.filter((job) => job.state === "running")
						.map((job) => {
							const parts = [formatDuration(now - job.startedAt)];
							const watches = job.watches.length;
							if (watches > 0) parts.push(`${watches} ${watches === 1 ? "watch" : "watches"}`);
							parts.push(job.command.replace(/\s+/g, " ").trim());
							const row = `${frame} ${label(job)}${theme.fg("dim", `  ${parts.join("  ")}`)}`;
							return truncateToWidth(row, width, theme.fg("dim", "…"));
						});
				},
				invalidate() {},
				dispose() {
					renderWidget = undefined;
				},
			};
		});
	}

	function toggleWidget(ctx: ExtensionContext) {
		widgetOn = !widgetOn;
		if (!widgetOn) return hideWidget();
		showWidget();
		if (![...jobs.values()].some((job) => job.state === "running")) {
			ctx.ui.notify("No jobs are running. The jobs widget shows them when they start.", "info");
		}
	}

	function hideWidget() {
		renderWidget = undefined;
		if (ui?.hasUI) ui.ui.setWidget("jobs", undefined);
	}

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
			watches: [],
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
		// Send the open batches, then end the watches.
		for (const watch of job.watches) {
			if (watch.timer) clearTimeout(watch.timer);
			if (watch.lines.length > 0) queueMatch(job, watch);
		}
		job.watches = [];
		if (job.quiet && !job.reported) {
			job.reported = true;
			if (ui?.hasUI) ui.ui.notify(`Background job finished.\n${report(job, 10)}`, "info");
		}
		onJobEnd();
	}

	function updateStatus() {
		if (!ui?.hasUI) return;
		const running = [...jobs.values()].filter((j) => j.state === "running").length;
		renderWidget?.();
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
		const matches = matchQueue.splice(0);
		if (done.length === 0 && matches.length === 0) return;
		for (const job of done) job.reported = true;
		const sections: string[] = [];
		const rows: NoticeRow[] = [...matches.map((m) => m.row), ...done.map(exitRow)];
		if (matches.length > 0) {
			const heading = matches.length === 1 ? "Job output matched a watch." : `${matches.length} job watches matched.`;
			sections.push(`${heading}\n\n${matches.map((m) => m.text).join("\n\n")}`);
		}
		if (done.length > 0) {
			const heading = done.length === 1 ? "Background job finished." : `${done.length} background jobs finished.`;
			sections.push(`${heading}\n\n${done.map((j) => report(j, NOTICE_TAIL_LINES)).join("\n\n")}`);
		}
		pi.sendMessage(
			{
				customType: "jobs-notice",
				content: sections.join("\n\n"),
				display: true,
				details: { rows } satisfies NoticeDetails,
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

	/** Builds a watch. Throws on an invalid pattern. */
	function createWatch(spec: WatchSpec): Watch {
		let regex: RegExp;
		try {
			regex = new RegExp(spec.pattern, spec.ignoreCase ? "i" : "");
		} catch (err) {
			throw new Error(`Invalid watch pattern ${JSON.stringify(spec.pattern)}: ${(err as Error).message}`);
		}
		return {
			id: `w${++watchCounter}`,
			regex,
			repeat: spec.repeat ?? false,
			batchMs: clamp(spec.batchMs, DEFAULT_BATCH_MS, 250, 600000),
			maxLines: clamp(spec.maxLines, DEFAULT_MAX_LINES, 1, 100),
			lines: [],
			extra: 0,
		};
	}

	function removeWatch(job: Job, watch: Watch) {
		if (watch.timer) clearTimeout(watch.timer);
		watch.timer = undefined;
		job.watches = job.watches.filter((w) => w !== watch);
	}

	/** Moves a watch's matched lines into a notice. */
	function queueMatch(job: Job, watch: Watch) {
		const parts = [`${label(job)} matched ${describeWatch(watch)}:`, ...watch.lines];
		if (watch.extra > 0) parts.push(`... ${watch.extra} more matching lines`);
		parts.push(`log: ${job.logPath}`);
		const open = watch.repeat && job.state === "running" && job.watches.includes(watch);
		parts.push(open ? `${watch.id} keeps watching. Use job_unwatch with watch ${watch.id} to stop it.` : `${watch.id} ended.`);
		const count = watch.lines.length + watch.extra;
		const row: NoticeRow = {
			status: "match",
			title: label(job),
			secondary: [
				`matched ${watch.id}`,
				count > 1 ? `${watch.lines[0]} (+${count - 1} more)` : (watch.lines[0] ?? ""),
			],
			meta: [
				`watch: ${describeWatch(watch)}`,
				open ? `${watch.id} keeps watching` : `${watch.id} ended`,
				`log: ${job.logPath}`,
			],
			outputLabel: "matched lines",
			output: [...watch.lines, ...(watch.extra > 0 ? [`... ${watch.extra} more matching lines`] : [])],
		};
		watch.lines = [];
		watch.extra = 0;
		matchQueue.push({ text: parts.join("\n"), row });
		armIdleFlush();
	}

	function matchLine(job: Job, line: string) {
		if (job.watches.length === 0) return;
		const clean = line.replace(ANSI, "");
		for (const watch of [...job.watches]) {
			if (!watch.regex.test(clean)) continue;
			if (watch.lines.length < watch.maxLines) watch.lines.push(clean.slice(0, MATCH_LINE_CHARS));
			else watch.extra++;
			if (!watch.repeat) {
				removeWatch(job, watch);
				queueMatch(job, watch);
			} else if (!watch.timer) {
				watch.timer = setTimeout(() => {
					watch.timer = undefined;
					queueMatch(job, watch);
				}, watch.batchMs);
			}
		}
	}

	/**
	 * Run a command with bash -c in its own process group.
	 * Its output goes through pi to the job log and the watches.
	 */
	function startJob(command: string, cwd: string, quiet: boolean, name?: string, watches: Watch[] = []): Job {
		const job = newJob(command, cwd, name);
		job.quiet = quiet;
		job.watches = watches;
		const fd = fs.openSync(job.logPath, "a");
		let fdOpen = true;
		const write = (value: string) => {
			if (fdOpen) fs.writeSync(fd, value);
		};
		let child: ReturnType<typeof spawn>;
		try {
			child = spawn("/bin/bash", ["-c", command], {
				cwd,
				detached: true,
				stdio: ["ignore", "pipe", "pipe"],
			});
		} catch (err) {
			fs.closeSync(fd);
			jobs.delete(job.id);
			throw err;
		}
		job.pid = child.pid;
		const readers = [child.stdout, child.stderr].map((stream) => {
			const reader = lineReader((line) => matchLine(job, line));
			stream?.setEncoding("utf8");
			stream?.on("data", (chunk: string) => {
				write(chunk);
				if (job.watches.length > 0) reader.push(chunk);
				else reader.reset();
			});
			return reader;
		});
		let ended = false;
		const end = (code: number | null, signal: string | null) => {
			if (ended) return;
			ended = true;
			finish(job, code, signal);
		};
		child.on("error", (err) => write(`\n[jobs] spawn error: ${err.message}\n`));
		// A background child of the command can hold the pipes open after the command exits.
		// Do not wait for it longer than EXIT_DRAIN_MS.
		child.on("exit", (code, signal) => {
			setTimeout(() => end(code, signal), EXIT_DRAIN_MS).unref();
		});
		child.on("close", (code, signal) => {
			for (const reader of readers) reader.end();
			end(code, signal);
			fdOpen = false;
			fs.closeSync(fd);
		});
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
		// Jobs from an earlier session ended at session_shutdown. Their notices belong to that session.
		removeFinished(true);
		ui = ctx;
		if (widgetOn) showWidget();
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
		for (const job of jobs.values()) {
			for (const watch of job.watches) removeWatch(job, watch);
			kill(job);
		}
		stopSpinner();
		hideWidget();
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

	// ---- bash replacement ----

	function autoBackgroundSeconds(): number {
		const value = (pi.getSettings() as { jobs?: { autoBackgroundSeconds?: unknown } }).jobs?.autoBackgroundSeconds;
		return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : DEFAULT_AUTO_BACKGROUND_SECONDS;
	}

	pi.on("tool_execution_start", async (event) => {
		if (event.parentToolCallId) nestedCalls.add(event.toolCallId);
	});

	pi.on("tool_execution_end", async (event) => {
		nestedCalls.delete(event.toolCallId);
	});

	/**
	 * Shell operations for one bash call. They wrap pi's local shell backend, which spawns the command
	 * and kills its process tree, and give it a private abort signal.
	 * A movable call registers in `movables`. Moving it turns the command into a job and resolves exec
	 * at once, so the bash tool returns while the command keeps running. `state` then holds the job.
	 */
	function movableOperations(command: string, shellPath: string | undefined, autoSeconds: number | undefined, movable: boolean) {
		const local = createLocalBashOperations({ shellPath });
		const state: { job?: Job; reason?: MoveReason } = {};
		const operations: BashOperations = {
			exec: (shellCommand, cwd, { onData, signal, timeout, env }) => {
				const inner = new AbortController();
				const forwardAbort = () => inner.abort();
				if (signal?.aborted) inner.abort();
				else signal?.addEventListener("abort", forwardAbort, { once: true });

				const startedAt = Date.now();
				const buffered: Buffer[] = [];
				let bufferedBytes = 0;
				let logFd: number | undefined;
				const decoder = new StringDecoder("utf8");
				const reader = lineReader((line) => {
					if (state.job) matchLine(state.job, line);
				});
				const handleData = (data: Buffer) => {
					const job = state.job;
					if (job) {
						if (logFd !== undefined) fs.writeSync(logFd, data);
						const chunk = decoder.write(data);
						if (job.watches.length > 0) reader.push(chunk);
						else reader.reset();
						return;
					}
					onData(data);
					if (!movable) return;
					buffered.push(data);
					bufferedBytes += data.length;
					while (bufferedBytes > PRE_MOVE_BUFFER_BYTES && buffered.length > 1) {
						bufferedBytes -= buffered.shift()?.length ?? 0;
					}
				};

				const run = local.exec(shellCommand, cwd, { onData: handleData, signal: inner.signal, timeout, env });
				if (!movable) return run.finally(() => signal?.removeEventListener("abort", forwardAbort));

				return new Promise((resolve, reject) => {
					let timer: ReturnType<typeof setTimeout> | undefined;
					const entry: Movable = { command, move: (reason) => move(reason) };
					const cleanup = () => {
						if (timer) clearTimeout(timer);
						signal?.removeEventListener("abort", forwardAbort);
						movables.delete(entry);
					};
					const move = (reason: MoveReason): Job => {
						if (state.job) return state.job;
						cleanup();
						const job = newJob(command, cwd, undefined);
						job.startedAt = startedAt;
						job.stop = () => inner.abort();
						const fd = fs.openSync(job.logPath, "a");
						logFd = fd;
						for (const chunk of buffered) fs.writeSync(fd, chunk);
						buffered.length = 0;
						state.job = job;
						state.reason = reason;
						const end = (exitCode: number | null, signalName: string | null, note?: string) => {
							reader.push(decoder.end());
							reader.end();
							logFd = undefined;
							fs.closeSync(fd);
							finish(job, exitCode, signalName, note);
						};
						run.then(
							(result) => end(result.exitCode, null),
							(err: Error) => {
								if (err.message === "aborted") end(null, "SIGKILL");
								else if (err.message.startsWith("timeout:")) {
									const [, seconds] = err.message.split(":");
									end(null, null, `timed out after ${seconds}s`);
								} else end(null, null, `failed: ${err.message}`);
							},
						);
						updateStatus();
						// pi's bash tool returns now, with the output so far.
						resolve({ exitCode: 0 });
						return job;
					};
					movables.add(entry);
					if (autoSeconds !== undefined) timer = setTimeout(() => move({ by: "timer", seconds: autoSeconds }), autoSeconds * 1000);
					run.then(
						(result) => {
							if (state.job) return;
							cleanup();
							resolve(result);
						},
						(err) => {
							if (state.job) return;
							cleanup();
							reject(err);
						},
					);
				});
			},
		};
		return { operations, state };
	}

	// pi.getSettings() throws during extension load, so the definition built here only supplies the
	// description, schema, prompt text, and renderers. Each call builds a fresh one with the settings.
	const baseBash = createBashToolDefinition(process.cwd());
	pi.registerTool({
		...baseBash,
		// pi does not copy prompt metadata to a replaced tool, so the spread carries it.
		async execute(toolCallId, params, signal, onUpdate, ctx) {
			ui = ctx;
			const settings = pi.getSettings() as { shellPath?: string; shellCommandPrefix?: string };
			const nested = toolCallId.includes("/") || nestedCalls.has(toolCallId);
			const seconds = autoBackgroundSeconds();
			const autoSeconds = seconds > 0 && !nested ? seconds : undefined;
			const { operations, state } = movableOperations(params.command, settings.shellPath, autoSeconds, !nested);
			const bash = createBashToolDefinition(ctx.cwd, {
				operations,
				shellPath: settings.shellPath,
				commandPrefix: settings.shellCommandPrefix,
			});
			const result = await bash.execute(toolCallId, params, signal, onUpdate, ctx);
			const job = state.job;
			if (!job || !state.reason) return result;
			const partial = result.content
				.map((c) => (c.type === "text" ? c.text : ""))
				.join("")
				.replace(/^\(no output\)$/, "")
				.trimEnd();
			const why =
				state.reason.by === "timer"
					? `The command was still running after ${state.reason.seconds}s, so it moved to the background as ${job.id}. It is still running.`
					: `The user moved the command to the background as ${job.id}. It is still running.`;
			const status = [
				...(partial ? ["The output above is the output so far."] : []),
				why,
				`log: ${job.logPath}`,
				afterStartText(job.id, false),
			].join("\n");
			const output = partial ? `${partial}\n\n${status}` : status;
			return {
				...result,
				content: [{ type: "text" as const, text: output }],
				...(isObject(result.structuredContent)
					? { structuredContent: { ...result.structuredContent, output, wall_time_seconds: (Date.now() - job.startedAt) / 1000 } }
					: {}),
			};
		},
	});

	pi.registerShortcut(MOVE_SHORTCUT, {
		description: "Move the running bash commands to the background",
		handler: async (ctx) => {
			ui = ctx;
			const entries = [...movables];
			if (entries.length === 0) {
				ctx.ui.notify("No bash command is running. Commands from a codemode script cannot move.", "info");
				return;
			}
			const moved = entries.map((entry) => entry.move({ by: "user" }));
			ctx.ui.notify(`Moved to the background: ${moved.map((job) => job.id).join(", ")}.`, "info");
		},
	});

	// ---- notice display ----

	// The shared notice look in lib/notice.ts.
	pi.registerMessageRenderer("jobs-notice", renderNotice);

	// ---- job tools ----

	const watchFields = {
		pattern: Type.String({
			description:
				"JavaScript regular expression without slashes, for example 'ready on port \\d+'. " +
				"Matched against each output line with ANSI color codes removed.",
		}),
		ignoreCase: Type.Optional(Type.Boolean({ description: "Match without regard to case" })),
		repeat: Type.Optional(
			Type.Boolean({
				description:
					"Keep watching after a match and send batched notices. Default false: one notice on the first match, then the watch ends.",
			}),
		),
		batchMs: Type.Optional(
			Type.Number({
				description: `With repeat, collect matches for this many ms after the first one into one notice (default ${DEFAULT_BATCH_MS}, range 250-600000). Raise it for noisy output.`,
			}),
		),
		maxLines: Type.Optional(
			Type.Number({
				description: `With repeat, the most matched lines in one notice; the rest are counted (default ${DEFAULT_MAX_LINES}, range 1-100).`,
			}),
		),
	};

	pi.registerTool({
		name: "job_start",
		label: "Start job",
		description:
			"Run a shell command in the background with bash -c. Returns a job ID at once. " +
			"stdout and stderr go to a log file. A notice with the exit code and the last output lines arrives when the job exits.",
		promptSnippet: "Run a shell command in the background and get a notice when it exits",
		promptGuidelines: [
			"Use job_start instead of bash when the user asks for the background. Also use it for a long or endless command, such as a test suite, build, or dev server.",
			"To learn when a job reaches a state, such as a dev server printing its ready line, give job_start a watch, or add one with job_watch. Use a one-time watch for a state change. Use repeat only for recurring events such as errors, with a specific pattern, because each batch of matches starts a turn.",
		],
		parameters: Type.Object({
			command: Type.String({ description: "Shell command to run with bash -c" }),
			name: Type.Optional(
				Type.String({
					description:
						"Short descriptive label: an imperative verb phrase in sentence case with no ending period, " +
						"for example 'Serve the Vite app' or 'Run API tests'. " +
						"Display only; use the job ID to refer to it.",
				}),
			),
			cwd: Type.Optional(Type.String({ description: "Working directory. Relative paths resolve against the session cwd." })),
			watch: Type.Optional(
				Type.Array(Type.Object(watchFields), {
					description: "Output patterns that send a notice when a line matches, before the job exits",
				}),
			),
		}),
		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			ui = ctx;
			const cwd = path.resolve(ctx.cwd, params.cwd ?? ".");
			if (!fs.existsSync(cwd)) throw new Error(`Directory does not exist: ${cwd}`);
			const name = params.name?.replace(/\s+/g, " ").trim() || undefined;
			const watches = (params.watch ?? []).map(createWatch);
			const job = startJob(params.command, cwd, false, name, watches);
			const watchLine = watches.length > 0 ? `\nwatches: ${watches.map(describeWatch).join(", ")}` : "";
			return text(
				`Started ${label(job)}, pid ${job.pid ?? "?"}.\ncwd: ${cwd}\nlog: ${job.logPath}${watchLine}\n${afterStartText(job.id, watches.length > 0)}`,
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
			if (job.state !== "running") return text(`${label(job)} is not running.\n${summary(job)}`);
			kill(job);
			// The agent asked for this stop, so it does not need a notice.
			job.reported = true;
			return text(`Stopped ${label(job)}.`);
		},
	});

	pi.registerTool({
		name: "job_watch",
		label: "Watch job",
		description:
			"Add a watch to a running job. A notice arrives when an output line matches the pattern. " +
			"Only output after this call is checked; use job_status to see earlier output.",
		parameters: Type.Object({
			id: Type.String({ description: "Job ID, for example job1" }),
			...watchFields,
		}),
		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			ui = ctx;
			const { id, ...spec } = params;
			const job = getJob(id);
			if (job.state !== "running") throw new Error(`${label(job)} is not running.`);
			if (job.quiet) throw new Error(`${label(job)} is the user's private job.`);
			const watch = createWatch(spec);
			job.watches.push(watch);
			return text(
				`Watching ${label(job)} with ${describeWatch(watch)}. A notice arrives on a match. Do not poll job_status.`,
			);
		},
	});

	pi.registerTool({
		name: "job_unwatch",
		label: "Unwatch job",
		description: "Remove a watch from a job. Matches not yet sent are dropped.",
		parameters: Type.Object({
			watch: Type.String({ description: "Watch ID, for example w1" }),
		}),
		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			ui = ctx;
			for (const job of jobs.values()) {
				const watch = job.watches.find((w) => w.id === params.watch);
				if (!watch) continue;
				removeWatch(job, watch);
				return text(`Removed ${watch.id} from ${label(job)}.`);
			}
			throw new Error(`No active watch "${params.watch}".`);
		},
	});

	// ---- /jobs ----

	const SUBCOMMANDS = ["list", "log", "kill", "clear"];

	/** Removes finished jobs whose notice is not pending, and returns how many it removed. */
	function removeFinished(includePending: boolean): number {
		const done = [...jobs.values()].filter((job) => job.state !== "running" && (includePending || job.reported));
		for (const job of done) jobs.delete(job.id);
		return done.length;
	}

	/** Removes finished jobs. A job with a notice not yet sent stays until the notice goes out. */
	function clearFinished(): string {
		const removed = removeFinished(false);
		const kept = [...jobs.values()].filter((job) => job.state !== "running").length;
		const keptText = kept > 0 ? ` Kept ${kept} with a notice not yet sent.` : "";
		return `Cleared ${removed} finished ${removed === 1 ? "job" : "jobs"}.${keptText}`;
	}

	pi.registerCommand("jobs", {
		description: "Background jobs: /jobs toggles the running jobs widget; /jobs [list | log <id> | kill <id> | clear]",
		getArgumentCompletions: (prefix: string) => {
			const parts = prefix.split(/\s+/);
			if (parts.length <= 1) {
				const items = SUBCOMMANDS.filter((s) => s.startsWith(parts[0] ?? "")).map((s) => ({ value: s, label: s }));
				return items.length > 0 ? items : null;
			}
			const items = [...jobs.values()]
				.filter((job) => job.id.startsWith(parts[1] ?? ""))
				.map((job) => ({ value: `${parts[0]} ${job.id}`, label: label(job) }));
			return items.length > 0 ? items : null;
		},
		handler: async (args, ctx) => {
			ui = ctx;
			const [sub, id] = args.trim().split(/\s+/).filter(Boolean);
			try {
				if (sub === undefined) {
					toggleWidget(ctx);
				} else if (sub === "list") {
					const seconds = autoBackgroundSeconds();
					const auto =
						seconds > 0
							? `bash moves commands to the background after ${seconds}s, or on ${MOVE_SHORTCUT}.`
							: `bash auto-background is off. ${MOVE_SHORTCUT} still moves commands.`;
					const list = jobs.size === 0 ? "No jobs." : [...jobs.values()].map(summary).join("\n");
					ctx.ui.notify(`${list}\n${auto}`, "info");
				} else if (sub === "clear") {
					ctx.ui.notify(clearFinished(), "info");
				} else if (sub === "log" && id) {
					ctx.ui.notify(report(getJob(id), 20), "info");
				} else if (sub === "kill" && id) {
					const job = getJob(id);
					if (job.state === "running") {
						kill(job);
						ctx.ui.notify(`Stopped ${label(job)}.`, "info");
					} else {
						ctx.ui.notify(`${label(job)} is not running.`, "warning");
					}
				} else {
					ctx.ui.notify("Usage: /jobs [list | log <id> | kill <id> | clear]. /jobs alone toggles the widget.", "warning");
				}
			} catch (err) {
				ctx.ui.notify((err as Error).message, "error");
			}
		},
	});
}
