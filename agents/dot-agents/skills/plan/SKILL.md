---
name: plan
description: "Create, revise, or remove an implementation plan: the ordered tasks for a change. Use when the user asks for or accepts a plan, or when an existing plan must change or be deleted. Not for implementing a plan."
---

# Plan

A plan splits one change into ordered tasks; a spec, if any, says what the change is. This skill writes and maintains the plan. Implementers do not load it, so everything they need goes in the plan itself.

## Inputs

- **With a spec**: it must be Final. If it is a Draft, finish it first with `spec`. Every requirement must appear in at least one task's Requirements line. Follow its Design section, if any; the Approach summarizes it.
- **Without a spec**: for clear changes. Write a Goal, and omit the Spec and Requirements lines.

## Location

Check for an existing plan first. With a spec, put the plan next to it as `plan.md`. Otherwise use the first that applies:

1. Where the user or project instructions say.
2. Where the project already keeps plans.
3. Default: `.local/work/<slug>/plan.md` in the main worktree, with a lowercase, hyphenated slug. Confirm it with the user. The main worktree is the first path in `git worktree list`; if that entry is the bare repository, use the worktree with the trunk branch checked out.

## Writing tasks

- **Test first.** Each task starts with a failing test, then the implementation that makes it pass. Each requirement gets a test, including `If ..., then ...` failure requirements. If no test applies (config, docs, deletions), write `Test: none - <reason>`.
- **Vertical slices.** For new behavior, each task delivers the thinnest behavior a user or caller can observe, through every layer it touches. If a slice is too big, cut down the behavior, not the layers. Its test exercises the behavior from the outside.
- **One thing per task.** A task title that needs "and" is two tasks.
- **Ends passing.** Each task leaves the project building and passing its tests, so the next task starts from a known-good state. If a change cannot be split without breaking the build, make it one task. It ends in a commit if the user or project allows the agent to commit; otherwise it ends in a state worth committing.
- **Grounded.** Name the real files and commands, and make every Verify line concrete, so a fresh session can pick up any task.
- **Close out last.** The final task is always the close-out task in the template.

## Dependencies

- **Stable IDs.** Tasks are T1, T2, ... and keep their ID forever. A new task gets the next unused ID, wherever it goes in the list.
- **Needs and Provides.** List the concrete things each task uses and creates: files, functions, tables, endpoints, config keys. Needs includes things earlier tasks provide. Files lists only the files a task edits.
- **After.** A task comes after every task that provides something it needs, and after any task that edits the same file. Nothing else creates a dependency.
- **Order.** Shared groundwork first, limited to what several slices need. Then one slice at a time, then cleanup. Schedule risky unknowns early.

Spell each item the same in every task. After writing or revising the file, run `<this skill's directory>/scripts/check-plan <path to plan.md>`. Fix every error and weigh every warning. On success it writes `## Waves`: every task grouped into waves that can run in parallel, a fixed schedule that changes only when dependencies do. Never edit Waves by hand.

## Template

Omit lines marked for the other case.

```markdown
# Plan: <Title>

Spec: [spec.md](spec.md) <omit without a spec>

## Goal
<Omit with a spec. 1-3 sentences on what the change does.>

## Approach
<2-4 sentences: strategy and why this order.>

## Waves
<Written by check-plan.>

## Tasks
For each task: write the failing Test, make it pass, and leave the build and tests green. Then check it off and commit, if allowed. Start a task only when every task in its After line is checked off. If a task needs something that does not exist and no earlier task provides, stop and revise the plan with the `plan` skill. Record deviations under Notes. Only the coordinating agent edits this plan. Code and commit messages never mention the spec, the plan, or task IDs.

- [ ] T1. <Imperative title>
  - Requirements: R1, R2 <or none; omit without a spec>
  - After: none
  - Needs: `src/db.ts` <existing or from earlier tasks, or none>
  - Provides: `DraftStore.save` <or none>
  - Files: `src/drafts.ts` <files it edits, from the repository root>
  - Test: <failing test to write first>
  - Verify: <command that proves it is done>
- [ ] T2. <Imperative title>
  - Requirements: R3
  - After: T1
  - ...
- [ ] T<n>. Close out
  - After: all
  - Verify every requirement (or the Goal) holds. Report any gap to the user.
  - Propose ADRs from the spec's Potential ADRs (if any) and the Notes section. Write approved ones with the `adr` skill. ADRs never reference the spec or plan.
  - Ask the user, then delete the spec, the plan, and their directory if empty.

## Notes
<Discoveries, deviations, and decisions made during implementation. Mark ADR candidates.>
```

## Create

1. Read the spec, if any, and the code and tests the change touches.
2. Write the plan file. With a spec, every requirement must appear on a task.
3. Run check-plan and fix every error.
4. Show the tasks to the user. After any changes, run check-plan again.

## Revise

Revise when the user asks or when implementation shows the plan is wrong: add, reorder, or rewrite tasks, and keep checked-off tasks as they are. Never reuse or renumber IDs. Run check-plan, and record why under Notes. If a requirement itself is wrong, explain the problem and change the spec only after the user confirms.

## Remove

Delete the plan when the user asks, or, after asking, when the work is done or abandoned.
