/**
 * The shared look of extension notices, such as jobs notices and command queue reports.
 *
 * A notice is a list of rows. Each row is a status icon, a title, and dim secondary text:
 *
 *   ✓ Run API tests (job2)  exited 0, 42s
 *   ✗ List a missing folder  ls /no/such/dir  exit 1
 *   2 commands remain in the queue
 *   (ctrl+o to expand)
 *
 * The expanded view (the tool expand key) shows the same rows, each followed by its facts and
 * output, under the heading. A message without details shows its text, which is what the agent got.
 * The renderer changes only the display. The agent always gets the message text.
 */

import type { MessageRenderer } from "@earendil-works/pi-coding-agent";
import { Box, Text } from "@earendil-works/pi-tui";

const COLLAPSED_SECONDARY_CHARS = 120;

export type NoticeStatus = "ok" | "failed" | "killed" | "match" | "skipped" | "cleared";

export interface NoticeRow {
	status: NoticeStatus;
	/** The name or label, which leads the row. */
	title: string;
	/** Dim text after the title, for example a command, a state, or a matched line. */
	secondary?: string[];
	/** Expanded only: facts such as the cwd and log path. */
	meta?: string[];
	/** Expanded only: a heading for the output, for example "last 30 lines". */
	outputLabel?: string;
	/** Expanded only. */
	output?: string[];
}

export interface NoticeDetails {
	/** Expanded only: one line about the whole notice. */
	heading?: string;
	rows: NoticeRow[];
	/** A dim line after the rows in both views. */
	footer?: string;
}

const ICONS: Record<NoticeStatus, { glyph: string; color: "success" | "error" | "warning" | "accent" | "muted" }> = {
	ok: { glyph: "✓", color: "success" },
	failed: { glyph: "✗", color: "error" },
	killed: { glyph: "■", color: "warning" },
	match: { glyph: "◆", color: "accent" },
	skipped: { glyph: "↷", color: "muted" },
	cleared: { glyph: "○", color: "muted" },
};

function oneLine(value: string): string {
	return value.replace(/\s+/g, " ").trim();
}

export const renderNotice: MessageRenderer<NoticeDetails> = (message, options, theme) => {
	const box = new Box(options.outputPad, 1, (t) => theme.bg("customMessageBg", t));
	const details = message.details;
	if (!details?.rows) {
		let content = message.content;
		if (Array.isArray(content)) content = content.map((c) => (c.type === "text" ? c.text : "")).join("\n");
		box.addChild(new Text(content, 0, 0));
		return box;
	}
	const { expanded } = options;
	const blocks: string[] = [];
	if (expanded && details.heading) blocks.push(theme.fg("dim", details.heading));
	for (const row of details.rows) {
		const icon = theme.fg(ICONS[row.status].color, ICONS[row.status].glyph);
		let secondary = (row.secondary ?? []).filter(Boolean).map(oneLine).join("  ");
		if (!expanded && secondary.length > COLLAPSED_SECONDARY_CHARS) {
			secondary = `${secondary.slice(0, COLLAPSED_SECONDARY_CHARS - 1)}…`;
		}
		const lines = [`${icon} ${row.title}${secondary ? theme.fg("dim", `  ${secondary}`) : ""}`];
		if (expanded) {
			for (const fact of row.meta ?? []) lines.push(theme.fg("dim", `  ${fact}`));
			if (row.outputLabel) lines.push(theme.fg("dim", `  ${row.outputLabel}:`));
			for (const line of row.output ?? []) lines.push(`    ${line}`);
		}
		blocks.push(lines.join("\n"));
	}
	const hasMore = details.rows.some((row) => row.meta?.length || row.output?.length) || details.heading;
	let body = blocks.join(expanded && hasMore ? "\n\n" : "\n");
	if (details.footer) body += `\n${theme.fg("dim", details.footer)}`;
	if (!expanded && hasMore) body += `\n${theme.fg("dim", `(${options.keyText("app.tools.expand")} to expand)`)}`;
	box.addChild(new Text(body, 0, 0));
	return box;
};
