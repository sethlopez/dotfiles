/**
 * Suggested commands.
 *
 * Tool: suggest_commands. Keys: alt+i, alt+s, alt+c.
 *
 * suggest_commands puts shell commands in a queue for the user. Each call replaces the queue, and an
 * empty list clears it without a turn.
 * A widget above the input box shows the next command. alt+i puts it in the input box as
 * `!command`, alt+s skips it, and alt+c clears the queue. The user runs the command with Enter.
 *
 * After alt+i, the next `!` command counts as the run of the next queued command, also if the user
 * edits it. A `!!` command does not count, because its output does not go to the agent. If the
 * user cancels the run, the command stays next in the queue.
 *
 * The output of each run is in the session already, so a report holds only exit codes and skips.
 * A report starts a turn when the queue ends, a command fails, or the user clears the queue.
 * A user message in the middle of the queue carries a progress report.
 */

import { createLocalBashOperations, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";

const WIDGET = "suggest-commands";
const MAX_COMMANDS = 10;
const IDLE_DELAY_MS = 250;

type Status = "queued" | "ran" | "skipped" | "cleared";

interface Item {
	command: string;
	label?: string;
	status: Status;
	exitCode?: number | null;
	/** True when the agent saw the result of this item. */
	reported: boolean;
}

function resultLine(item: Item): string {
	const state = item.status === "ran" ? `exit ${item.exitCode ?? "?"}` : item.status;
	return `${state.padEnd(8)} ${item.command}`;
}

function text(value: string) {
	return { content: [{ type: "text" as const, text: value }], details: undefined };
}

export default function (pi: ExtensionAPI) {
	let queue: Item[] = [];
	let ui: ExtensionContext | undefined;
	/** True after alt+i, until the user runs a `!` command or sends a message. */
	let inserted = false;
	let busy = false;
	/** A report that waits until the agent is idle. */
	let held: string | undefined;
	let idleTimer: ReturnType<typeof setTimeout> | undefined;

	function next(): number {
		return queue.findIndex((item) => item.status === "queued");
	}

	function updateWidget() {
		if (!ui?.hasUI) return;
		const index = next();
		if (index < 0) {
			ui.ui.setWidget(WIDGET, undefined);
			return;
		}
		const item = queue[index];
		ui.ui.setWidget(WIDGET, (_tui, theme) => {
			const title = `Command ${index + 1} of ${queue.length}${item.label ? `: ${item.label}` : ""}`;
			return new Text(
				[
					theme.fg("accent", theme.bold(title)),
					item.command,
					theme.fg("muted", "alt+i insert · alt+s skip · alt+c clear"),
				].join("\n"),
				0,
				0,
			);
		});
	}

	/** Lines for the items that finished since the last report. */
	function unreported(): string[] {
		const done = queue.filter((item) => item.status !== "queued" && !item.reported);
		for (const item of done) item.reported = true;
		return done.map(resultLine);
	}

	function send(content: string) {
		if (busy) {
			held = held ? `${held}\n\n${content}` : content;
			return;
		}
		// The delay lets pi record the output of the last run in the session before the turn starts.
		if (idleTimer) clearTimeout(idleTimer);
		idleTimer = setTimeout(() => {
			idleTimer = undefined;
			pi.sendMessage({ customType: "suggest-commands", content, display: true }, { triggerTurn: true });
		}, IDLE_DELAY_MS);
	}

	function report(heading: string) {
		send([heading, ...unreported()].join("\n"));
	}

	function afterChange() {
		updateWidget();
		if (next() < 0 && queue.length > 0) report("The command queue ended.");
	}

	pi.on("session_start", async (_event, ctx) => {
		ui = ctx;
		queue = [];
		updateWidget();
	});

	pi.on("session_shutdown", async () => {
		if (idleTimer) clearTimeout(idleTimer);
		idleTimer = undefined;
		if (ui?.hasUI) ui.ui.setWidget(WIDGET, undefined);
		ui = undefined;
	});

	pi.on("agent_start", async () => {
		busy = true;
	});

	pi.on("agent_settled", async () => {
		busy = false;
		if (held === undefined) return;
		const content = held;
		held = undefined;
		send(content);
	});

	pi.on("input", async (event) => {
		if (!event.text.startsWith("!")) inserted = false;
	});

	pi.on("before_agent_start", async (event) => {
		if (event.messageType !== "user") return undefined;
		const lines = unreported();
		if (lines.length === 0) return undefined;
		const remaining = queue.filter((item) => item.status === "queued").length;
		return {
			message: {
				customType: "suggest-commands",
				content: [`Command queue: ${remaining} of ${queue.length} remain.`, ...lines].join("\n"),
				display: true,
			},
		};
	});

	pi.on("user_bash", async (event, ctx) => {
		if (!inserted || event.excludeFromContext || event.command.startsWith("&")) return undefined;
		const index = next();
		if (index < 0) return undefined;
		inserted = false;
		ui = ctx;
		const item = queue[index];
		item.command = event.command;
		const settings = pi.getSettings() as { shellPath?: string };
		const local = createLocalBashOperations({ shellPath: settings.shellPath });
		return {
			operations: {
				exec: async (command, cwd, options) => {
					// A rejection is a cancel. The command stays next in the queue.
					const result = await local.exec(command, cwd, options);
					item.status = "ran";
					item.exitCode = result.exitCode;
					if (result.exitCode !== 0) {
						updateWidget();
						const remaining = queue.filter((i) => i.status === "queued").length;
						if (remaining > 0) {
							report(
								`A queued command failed. ${remaining} ${remaining === 1 ? "command remains" : "commands remain"} in the queue. To change ${remaining === 1 ? "it" : "them"}, call suggest_commands.`,
							);
							return result;
						}
					}
					afterChange();
					return result;
				},
			},
		};
	});

	pi.registerShortcut("alt+i", {
		description: "Insert the next suggested command",
		handler: async (ctx) => {
			ui = ctx;
			const index = next();
			if (index < 0) return;
			if (ctx.ui.getEditorText().trim()) {
				ctx.ui.notify("Clear the input box before you insert a suggested command.", "warning");
				return;
			}
			ctx.ui.setEditorText(`!${queue[index].command}`);
			inserted = true;
		},
	});

	pi.registerShortcut("alt+s", {
		description: "Skip the next suggested command",
		handler: async (ctx) => {
			ui = ctx;
			const index = next();
			if (index < 0) return;
			queue[index].status = "skipped";
			inserted = false;
			afterChange();
		},
	});

	pi.registerShortcut("alt+c", {
		description: "Clear the suggested command queue",
		handler: async (ctx) => {
			ui = ctx;
			if (next() < 0) return;
			for (const item of queue) if (item.status === "queued") item.status = "cleared";
			inserted = false;
			updateWidget();
			report("The user cleared the command queue.");
		},
	});

	pi.registerTool({
		name: "suggest_commands",
		label: "Suggest commands",
		description:
			"Queue shell commands for the user. The user runs them in order, and you get the results when the queue ends. " +
			"An empty list clears the queue. " +
			"A command has no terminal input, so a password prompt, such as sudo, does not work. " +
			"Pipe a secret from an external source, and do not print it.",
		promptSnippet: "Queue shell commands for the user to run",
		promptGuidelines: [
			"Use suggest_commands when the user must run a command, for example a command that only the user may run.",
		],
		parameters: Type.Object({
			commands: Type.Array(
				Type.Object({
					command: Type.String({ description: "Shell command, without the leading !" }),
					label: Type.Optional(Type.String({ description: "Short description, a few words" })),
				}),
				{ maxItems: MAX_COMMANDS },
			),
		}),
		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			ui = ctx;
			if (!ctx.hasUI) throw new Error("suggest_commands needs the interactive UI. Show the commands in your reply.");
			const items: Item[] = params.commands.map((c) => ({
				command: c.command.trim().replace(/^!+/, ""),
				label: c.label?.trim() || undefined,
				status: "queued",
				reported: false,
			}));
			if (items.some((item) => item.command.startsWith("&"))) {
				throw new Error("A queued command cannot start with &. Use job_start for a background command.");
			}
			const replaced = queue.filter((item) => item.status === "queued").length;
			const earlier = unreported();
			queue = items;
			inserted = false;
			updateWidget();
			const count = (n: number) => `${n} ${n === 1 ? "command" : "commands"}`;
			const verb = items.length === 0 ? "Cleared" : "Replaced";
			return text(
				[
					...(replaced > 0 ? [`${verb} ${count(replaced)} that did not run.`] : []),
					...(earlier.length > 0 ? ["Results from the earlier queue:", ...earlier] : []),
					items.length === 0
						? "The queue is empty."
						: `Queued ${count(items.length)}. The user sees them, so do not repeat them. End the turn.`,
				].join("\n"),
			);
		},
		renderCall(args, theme, context) {
			const commands = Array.isArray(args.commands) ? args.commands : [];
			if (commands.length === 0 && context.argsComplete) {
				return new Text(theme.fg("toolTitle", theme.bold("Cleared suggested commands")), 0, 0);
			}
			let content = theme.fg("toolTitle", theme.bold("Suggested commands"));
			commands.forEach((c, i) => {
				if (!c?.command) return;
				const label = c.label ? `  ${theme.fg("muted", c.label)}` : "";
				content += `\n  ${theme.fg("muted", `${i + 1}.`)} ${theme.fg("accent", c.command)}${label}`;
			});
			return new Text(content, 0, 0);
		},
		renderResult(result, _options, theme, context) {
			if (!context.isError) return new Text("", 0, 0);
			const message = result.content.map((c) => (c.type === "text" ? c.text : "")).join("");
			return new Text(theme.fg("error", message), 0, 0);
		},
	});
}
