---
name: handoff
description: "Write a handoff: a temporary note that lets a new session pick up unfinished work. Use only when the user or a coordinating agent asks. Not for resuming; the handoff says how."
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

Always write in the main worktree, even when working in another one (it outlives task worktrees). The main worktree is the first path in `git worktree list`; if that entry is the bare repository, use the worktree with the trunk branch checked out. If a coordinator gives a path, use it. If the file exists, overwrite it.

- **Single session**: where the user or project instructions say, else next to the spec and plan being worked on, else `.local/work/<slug>/handoff.md`.
- **Task session**: `handoff-T<n>.md` next to its plan.
- **Coordinator**: `.local/work/handoff.md`, since the run can span several specs. If it holds another run's handoff, ask before overwriting it.

For a `.local/` path, if `git check-ignore -q .local/` exits 1, ask before adding `.local/` to the project's `.gitignore`.

## Kinds

- **Single session**: one change or topic.
- **Task session**: one plan task, often in its own worktree. Give the task's worktree path and branch, and what remains of the task. Never edit the plan.
- **Coordinator**: a session running task sessions, possibly across several specs. Fill in Sessions. When starting a task session, give it the absolute path for its handoff and tell it: "If you stop before finishing, write a handoff there with the `handoff` skill." On resume, treat every "running" status as unknown: check `git worktree list` and each branch's latest commit, and ask the user before restarting a session that may still be live. Never delete task handoffs; give each one's path to the session that resumes that task.

## Template

Omit empty sections. Always keep the Resume line: the reader never loads this skill.

```markdown
# Handoff: <topic>

Resume (for: <single session | task T<n> of <plan path>, in <worktree> | coordinator of <what the run covers>>): if this is not you, leave this file. Otherwise check State against the repository first. If it differs, trust the repository and tell the user before acting. Then delete this file and continue from Next. If you stop before finishing, write a new handoff with the `handoff` skill.

## Next
<The single next action, concrete enough to start without other context.>

## State
- <Fact, with the command that shows it: branch, uncommitted changes, what passes or fails.>

## Sessions
<Coordinator only. One line per session: plan, task, worktree, branch, merge target, handoff path, how it was started, and status (running, stopped with a handoff, done but not merged, merged).>

## Context
- <Decisions, only if there is no plan you can edit, and why.>
- <Dead ends: what does not work, and why.>
- <Gotchas: misleading errors, environment quirks.>

## Open questions
- <What is waiting on the user.>

## Pointers
- <Spec, plan, and key files, with paths.>
```

## Process

1. Run `git status` and the tests or build.
2. Unless you are a task session, check off finished tasks in the plan and record decisions in its Notes.
3. Write the handoff, and tell the user or the coordinator its path.
