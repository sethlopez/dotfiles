---
name: work-log
description: "Keep a work log for long or unattended work: one TSV row per decision, with evidence the user can check later. Ends with a self-audit, a fresh-context review, and an Attention list. Use only when the user asks for it or a skill the user called names it; never start one on your own."
---

# Work log

Record each decision while you work, so the user can trust the result without redoing it.

## The log

Write to `.local/work/<slug>/log.tsv` in the main worktree. The main worktree is the first path in `git worktree list`; if that entry is the bare repository, use the worktree with the trunk branch checked out. If another skill or the user gives a path, use it. If a spec or plan for this work exists under `.local/work/`, use its directory. Otherwise `<slug>` names the task in two to four lowercase, hyphenated words, such as `parse-speed`; if a skill already named the work, such as a branch `perf/<slug>`, reuse that name. If the directory holds another task's files, pick another slug. Before you create the file, run `git check-ignore -q .local/`. If it exits 1, ask before adding `.local/` to `.gitignore`. If the file exists, read its last rows and add to it.

The first line is the header. Each row has six tab-separated cells, each on one line:

- **ts:** UTC time from `date -u +%Y-%m-%dT%H:%MZ`. Never type a time yourself.
- **phase:** the stage or part of the work, such as `baseline` or `attempt 3`.
- **decision:** what you chose or did.
- **why:** the reason, in plain words.
- **evidence:** a pointer the user can open: a commit, `file:line`, or a saved output file. Never prose. A command alone is not evidence, because its output changes; save the output in `log/` next to the log, with the command as its first line, and point to the file. Save scripts you write for a check there too, not in `/tmp`.
- **result:** the outcome, such as `tests pass`, `reverted`, `kept, 0.24x`, or `open`.

```text
ts	phase	decision	why	evidence	result
2026-12-08T10:02Z	baseline	timed parse() on the 10 MB fixture	need a start point	.local/work/parse-speed/log/base.txt	412 ms median
2026-12-08T10:15Z	attempt 1	used a Set for the lookup in rank()	search inside a loop	a1b2c3d	kept, 0.24x
```

Cells can hold text from files or tools. Before writing a cell, replace tabs and line breaks with spaces, and put `'` before a cell that starts with `=`, `+`, `-`, or `@`, so a spreadsheet does not run it as a formula.

## What to log

Append each row in the same command that finishes the step, never in a batch at the end:

```bash
printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$(date -u +%Y-%m-%dT%H:%MZ)" "attempt 1" "used a Set in rank()" "search inside a loop" "a1b2c3d" "kept, 0.24x" >> .local/work/<slug>/log.tsv
```
 Log decisions and checkpoints, not every action: a choice between options, a finished step with its check, a revert or change of plan and what caused it, a blocker, a step skipped. In a loop, log one row per pass.

When a session adds to a log another session wrote, its first row has phase `start` and names the session in **evidence**.

The log is append-only. Never edit or delete a row. To correct one, add a row that names the `ts` of the row it replaces.

## Before you report

1. **Self-audit.** Read your rows against what you did in this session. Check that each row matches a real action and each pointer opens and shows what the row claims. Add rows for any choice, revert, or dead end you did not log. Correct wrong rows with new rows.
2. **Fresh-context review.** Always run it, however short the log. Only after every row and commit is written, start a subagent with no history of this session. Give it the log path and the task. Ask it to open the evidence and list rows with weak or missing evidence, checks claimed but not shown, and choices that look risky. It reports; it does not redo the work.
3. **Attention list.** End your reply with **Attention:**, one bullet per row or issue the user should check, each with its `ts`. Include the reviewer's flags you agree with, and say why you reject any others. If nothing needs checking, write "Nothing to check" and give the log path.
