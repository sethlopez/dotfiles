/**
 * Footer.
 *
 * This extension replaces the built-in footer with three lines:
 *
 *   ~/dotfiles git:main@1a2b3c4[?!*] • session name
 *   42%/200k (auto) · $1.23 (sub) · cache 96% · out 45k              claude-opus-4 • high
 *   <extension statuses>
 *
 * Line 1 uses the same format and colors as the zsh prompt in zsh/dot-zshrc. The folder shows
 * at most 5 trailing parts. The git flags are: `?` untracked files, `!` staged changes,
 * `*` unstaged changes.
 *
 * Line 2 shows the context window use and the auto-compaction mark, the session cost, and the
 * cache hit rate of the latest response. It also shows the output tokens for the session. The
 * model part is the same as the built-in footer. Cost and token totals include all session
 * entries, the same as `/session`.
 *
 * The git state refreshes at session start, after each tool call and user `!` command, when the
 * branch changes, and on a timer. The auto-compaction setting refreshes on the same timer.
 */

import type { AssistantMessage, Usage } from "@earendil-works/pi-ai";
import { type ExtensionAPI, type ExtensionContext, SettingsManager } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

const REFRESH_MS = 5000;
const GIT_TIMEOUT_MS = 3000;
const CWD_PARTS = 5;

// The terminal palette colors, so the folder and git state match the zsh prompt.
const blue = (text: string) => `\x1b[34m${text}\x1b[39m`;
const yellow = (text: string) => `\x1b[33m${text}\x1b[39m`;
const red = (text: string) => `\x1b[31m${text}\x1b[39m`;

interface GitState {
	branch: string;
	commit: string;
	untracked: boolean;
	staged: boolean;
	unstaged: boolean;
}

interface Totals {
	output: number;
	cost: number;
	/** Cache reads divided by all prompt tokens of the latest response, or undefined. */
	cacheHit: number | undefined;
	usedCache: boolean;
}

function formatTokens(count: number): string {
	if (count < 1000) return `${count}`;
	if (count < 10000) return `${(count / 1000).toFixed(1)}k`;
	if (count < 1000000) return `${Math.round(count / 1000)}k`;
	if (count < 10000000) return `${(count / 1000000).toFixed(1)}M`;
	return `${Math.round(count / 1000000)}M`;
}

/** The folder as zsh `%5~` shows it: `~` for the home folder, and at most 5 trailing parts. */
function formatCwd(cwd: string): string {
	const home = process.env.HOME;
	let path = cwd;
	if (home && cwd === home) path = "~";
	else if (home && cwd.startsWith(`${home}/`)) path = `~${cwd.slice(home.length)}`;
	const parts = path.split("/").filter((part, index) => part.length > 0 || index === 0);
	return parts.length > CWD_PARTS ? parts.slice(-CWD_PARTS).join("/") : path;
}

function formatGit(git: GitState): string {
	let text = yellow("git:");
	if (git.branch && git.commit) text += yellow(git.branch) + yellow("@") + yellow(git.commit);
	else text += yellow(git.branch || git.commit);
	const flags = (git.untracked ? "?" : "") + (git.staged ? "!" : "") + (git.unstaged ? "*" : "");
	if (flags) text += yellow("[") + red(flags) + yellow("]");
	return text;
}

function oneLine(text: string): string {
	return text.replace(/[\r\n\t]/g, " ").replace(/ +/g, " ").trim();
}

function computeTotals(ctx: ExtensionContext): Totals {
	const totals: Totals = { output: 0, cost: 0, cacheHit: undefined, usedCache: false };
	const add = (usage: Usage | undefined) => {
		if (!usage) return;
		totals.output += usage.output;
		totals.cost += usage.cost.total;
		if (usage.cacheRead > 0 || usage.cacheWrite > 0) totals.usedCache = true;
	};
	for (const entry of ctx.sessionManager.getEntries()) {
		if (entry.type === "usage") {
			add(entry.usage);
		} else if (entry.type === "message" && entry.message.role === "assistant") {
			const usage = (entry.message as AssistantMessage).usage;
			add(usage);
			const prompt = usage.input + usage.cacheRead + usage.cacheWrite;
			totals.cacheHit = prompt > 0 ? (usage.cacheRead / prompt) * 100 : undefined;
		} else if (entry.type === "message" && entry.message.role === "toolResult") {
			add(entry.message.usage);
		} else if (entry.type === "branch_summary" || entry.type === "compaction") {
			add(entry.usage);
		}
	}
	return totals;
}

/** The model of the latest successful response on the branch, for a virtual model selection. */
function routedModel(ctx: ExtensionContext): { id: string; thinkingLevel?: string } | undefined {
	if (ctx.model?.api !== "pi-virtual") return undefined;
	const branch = ctx.sessionManager.getBranch();
	for (let i = branch.length - 1; i >= 0; i--) {
		const entry = branch[i];
		if (entry.type !== "message" || entry.message.role !== "assistant") continue;
		const message = entry.message as AssistantMessage & { thinkingLevel?: string };
		if (message.stopReason === "error" || message.stopReason === "aborted") continue;
		return { id: message.model, thinkingLevel: message.thinkingLevel };
	}
	return undefined;
}

function usingSubscription(ctx: ExtensionContext): boolean {
	const model = ctx.model;
	if (!model) return false;
	// Kimi Coding is subscription-backed despite using API-key authentication.
	if (model.provider === "kimi-coding") return true;
	const provider = ctx.modelRegistry.getProvider(model.provider) as
		| { auth?: { oauth?: { isSubscription?: boolean } } }
		| undefined;
	return ctx.modelRegistry.isUsingOAuth(model) && provider?.auth?.oauth?.isSubscription === true;
}

/** The same git commands as the zsh prompt. Undefined outside a work tree. */
async function readGitState(pi: ExtensionAPI, cwd: string): Promise<GitState | undefined> {
	const git = (...args: string[]) =>
		pi.exec("git", ["--no-optional-locks", ...args], { cwd, timeout: GIT_TIMEOUT_MS });
	const [inWorkTree, branch, commit, status] = await Promise.all([
		git("rev-parse", "--is-inside-work-tree"),
		git("symbolic-ref", "-q", "--short", "HEAD"),
		git("rev-parse", "--short", "HEAD"),
		git("status", "--porcelain", "--untracked-files=normal"),
	]);
	if (inWorkTree.code !== 0) return undefined;
	const state: GitState = {
		branch: branch.code === 0 ? branch.stdout.trim() : "",
		commit: commit.code === 0 ? commit.stdout.trim() : "",
		untracked: false,
		staged: false,
		unstaged: false,
	};
	if (inWorkTree.stdout.trim() === "true" && status.code === 0) {
		for (const line of status.stdout.split("\n")) {
			if (line.startsWith("??")) state.untracked = true;
			if (/^[MADRC]/.test(line)) state.staged = true;
			if (/^.[MD]/.test(line)) state.unstaged = true;
		}
	}
	return state;
}

export default function (pi: ExtensionAPI) {
	let gitState: GitState | undefined;
	let autoCompact = true;
	let settings: SettingsManager | undefined;
	let requestRender: (() => void) | undefined;
	let timer: ReturnType<typeof setInterval> | undefined;
	let refreshing = false;
	let refreshAgain = false;
	let active = false;

	const refreshSettings = async () => {
		if (!settings) return;
		try {
			await settings.reload();
			const next = settings.getCompactionEnabled();
			if (active && next !== autoCompact) {
				autoCompact = next;
				requestRender?.();
			}
		} catch {
			// Keep the last known value.
		}
	};

	const refreshGit = async (cwd: string) => {
		if (refreshing) {
			refreshAgain = true;
			return;
		}
		refreshing = true;
		try {
			do {
				refreshAgain = false;
				const next = await readGitState(pi, cwd).catch(() => undefined);
				if (!active) return;
				if (JSON.stringify(next) !== JSON.stringify(gitState)) {
					gitState = next;
					requestRender?.();
				}
			} while (refreshAgain);
		} finally {
			refreshing = false;
		}
	};

	pi.on("session_start", (_event, ctx) => {
		if (!ctx.hasUI) return;
		active = true;
		const cwd = ctx.sessionManager.getCwd();
		try {
			settings = SettingsManager.create(cwd);
			autoCompact = settings.getCompactionEnabled();
		} catch {
			settings = undefined;
		}
		void refreshGit(cwd);
		timer = setInterval(() => {
			void refreshGit(cwd);
			void refreshSettings();
		}, REFRESH_MS);

		let cacheKey = "";
		let totals: Totals = computeTotals(ctx);

		ctx.ui.setFooter((tui, theme, footerData) => {
			requestRender = () => tui.requestRender();
			const unsubscribe = footerData.onBranchChange(() => {
				void refreshGit(cwd);
				tui.requestRender();
			});

			const renderLocation = (width: number): string => {
				let text = blue(formatCwd(cwd));
				if (gitState) text += ` ${formatGit(gitState)}`;
				const name = ctx.sessionManager.getSessionName();
				if (name) text += theme.fg("dim", ` • ${name}`);
				return truncateToWidth(text, width, theme.fg("dim", "..."));
			};

			const renderStats = (width: number): string => {
				const key = `${ctx.sessionManager.getEntries().length}:${ctx.sessionManager.getLeafId()}`;
				if (key !== cacheKey) {
					cacheKey = key;
					totals = computeTotals(ctx);
				}

				const usage = ctx.getContextUsage();
				const window = usage?.contextWindow ?? ctx.model?.contextWindow ?? 0;
				const percent = usage?.percent ?? undefined;
				let contextText =
					percent === undefined
						? `?/${formatTokens(window)}`
						: `${Math.round(percent)}%/${formatTokens(window)}`;
				if (autoCompact) contextText += " (auto)";
				let contextColor: "error" | "warning" | "dim" = "dim";
				if (percent !== undefined && percent > 90) contextColor = "error";
				else if (percent !== undefined && percent > 70) contextColor = "warning";

				const parts = [theme.fg(contextColor, contextText)];
				const sub = usingSubscription(ctx);
				if (totals.cost > 0 || sub) {
					parts.push(theme.fg("dim", `$${totals.cost.toFixed(2)}${sub ? " (sub)" : ""}`));
				}
				if (totals.usedCache && totals.cacheHit !== undefined) {
					parts.push(theme.fg("dim", `cache ${Math.round(totals.cacheHit)}%`));
				}
				if (totals.output > 0) parts.push(theme.fg("dim", `out ${formatTokens(totals.output)}`));
				let left = parts.join(theme.fg("dim", " · "));
				if (visibleWidth(left) > width) left = truncateToWidth(left, width, "...");
				const leftWidth = visibleWidth(left);

				const model = ctx.model;
				let right = model?.id ?? "no-model";
				if (model?.reasoning) {
					const level = pi.getThinkingLevel();
					right += level === "off" ? " • thinking off" : ` • ${level}`;
				}
				const routed = routedModel(ctx);
				if (routed) right += ` → ${routed.id}${routed.thinkingLevel ? ` • ${routed.thinkingLevel}` : ""}`;
				if (model && footerData.getAvailableProviderCount() > 1) {
					const withProvider = `(${model.provider}) ${right}`;
					if (leftWidth + 2 + visibleWidth(withProvider) <= width) right = withProvider;
				}

				const room = width - leftWidth - 2;
				if (room <= 0) return left;
				right = truncateToWidth(right, room, "");
				const padding = " ".repeat(Math.max(2, width - leftWidth - visibleWidth(right)));
				return left + theme.fg("dim", padding + right);
			};

			return {
				dispose() {
					unsubscribe();
					requestRender = undefined;
				},
				invalidate() {},
				render(width: number): string[] {
					try {
						const lines = [renderLocation(width), renderStats(width)];
						const statuses = footerData.getExtensionStatuses();
						if (statuses.size > 0) {
							const text = Array.from(statuses.entries())
								.sort(([a], [b]) => a.localeCompare(b))
								.map(([, value]) => oneLine(value))
								.join(" ");
							lines.push(truncateToWidth(text, width, theme.fg("dim", "...")));
						}
						return lines;
					} catch {
						// The context throws after the session ends. Draw nothing until the next session.
						return [];
					}
				},
			};
		});
	});

	const refreshFromEvent = (_event: unknown, ctx: ExtensionContext) => {
		if (active) void refreshGit(ctx.sessionManager.getCwd());
	};
	pi.on("tool_execution_end", refreshFromEvent);
	pi.on("agent_end", refreshFromEvent);
	pi.on("user_bash", refreshFromEvent);

	pi.on("session_shutdown", () => {
		active = false;
		if (timer) clearInterval(timer);
		timer = undefined;
		settings = undefined;
		requestRender = undefined;
	});
}
