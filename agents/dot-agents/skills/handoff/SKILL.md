---
name: handoff
description: "Write a handoff: a temporary note that lets a new session pick up unfinished work. Use only when the user or a lead session asks. Not for resuming; the handoff says how."
---

# Handoff

A handoff is a single-use snapshot of unfinished work, not a log.

## Rules

- **Snapshot, not history.** Write what is true now. No dates and no story of the session. Record a dead end only as a fact: "X fails because Y."
- **Fresh each time.** Write from the current state, never from an earlier handoff. Keep an old item only if it is still true and still needed.
- **Only what nothing else holds.** Progress lives in the plan's checkboxes, requirements in the spec, lasting decisions in ADRs, and standing rules in memory or AGENTS.md. Point to them; never copy them.
- **Checkable.** Give the command that shows each fact in State.
- **Short.** Under 60 lines. Past that, it is duplicating or logging: move the content where it belongs, or cut it.

## Location

If a lead gives a path, use it. If the file exists, overwrite it.

- **Single session**: where the user or project instructions say, else next to the spec and plan being worked on, else `.local/in-progress/<slug>/handoff.md`.
- **Task session**: `T<n>-handoff.md` in the task directory the lead named, else next to its plan.
- **Lead**: `handoff.md` in the run directory, next to its `status.md`.

## Kinds

- **Single session**: one change or topic.
- **Task session**: one plan task, often in its own worktree. Give the task's worktree path and branch, and what remains of the task. Never edit the plan.
- **Lead**: a session running task sessions, possibly across several repositories. Bring `status.md` up to date and point to it; do not copy it. Never delete task handoffs; they belong to the sessions that resume those tasks.

## Template

Omit empty sections. Always keep the Resume line: the reader never loads this skill.

```markdown
# Handoff: <topic>

Resume (for: <single session | task T<n> of <plan path>, in <worktree> | lead of run <slug>, with the `lead` skill>): if this is not you, leave this file. Otherwise check State against the repository first. If it differs, trust the repository and tell the user before acting. Then delete this file and continue from Next. If you stop before finishing, write a new handoff with the `handoff` skill.

## Next
<The single next action, concrete enough to start without other context.>

## State
- <Fact, with the command that shows it: branch, uncommitted changes, what passes or fails.>

## Context
- <Decisions, only if there is no plan you can edit, and why.>
- <Dead ends: what does not work, and why.>
- <Gotchas: misleading errors, environment quirks.>

## Open questions
- <What is waiting on the user.>

## Pointers
- <Spec, plan, and key files, with paths. Lead: `status.md`.>
```

## Process

1. Run `git status` and the tests or build.
2. Unless you are a task session, check off finished tasks in the plan and record decisions in its Notes.
3. Write the handoff, and tell the user or the lead its path.
