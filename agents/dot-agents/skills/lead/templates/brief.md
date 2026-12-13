# T{{n}} brief: {{task title}}

Run `{{slug}}`, led by session `{{lead session name or ID}}`.

## Goal

{{What the run is for, and why this task matters to it.}}

## Task

{{Plan path and task ID, or the full task text. What done looks like.}}

## Where

- Repository: {{repository root}}
- Worktree: {{worktree path}}, branch `{{branch}}`, based on `{{base commit}}`
- Target branch: `{{target}}`. Do not merge; the lead merges.

## Decisions and limits

- {{Decisions made, with reasons.}}
- Do not touch: {{paths, or none}}. Do not edit the plan.

## Checks

These must pass in your worktree before you report done:

- `{{command}}`

## Rules

- Commit your work on your branch.
- Put scratch files in `{{task dir}}` or a temporary directory, and delete them before you report. Leave nothing untracked in the worktree, including build and cache output.
- Ask the lead, never the user. If the user instructs you in your session, tell the lead what it changes.
- If you must stop before finishing, commit finished work, write a handoff to `{{task dir}}/T{{n}}-handoff.md` with the `handoff` skill, and send `stopped`.

## Messages

Send the lead only these, each on one line:

- `T{{n}} question: <one question, with the options you see>`
- `T{{n}} blocked: <what failed, and what you tried>`
- `T{{n}} stopped: <handoff path>`
- `T{{n}} done: <report path>`

If the lead started you as a background task, your final reply is your message.

## Report

Before `done`, write `{{task dir}}/T{{n}}-report.md`, under 30 lines:

```markdown
# T{{n}} report
Status: done | blocked | partial
Branch: <branch> at <commit>
Checks: <command> -> <result>, one per line
Deviations: <what differs from this brief, and why>
Open questions: <none, or a list>
```
