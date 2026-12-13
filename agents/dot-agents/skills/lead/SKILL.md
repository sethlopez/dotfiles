---
name: lead
description: "Lead one bounded run of work through child agent sessions, background or interactive, possibly across several repositories: split the work, brief each child, answer its questions, have results verified, merge them, clean up, and keep the user informed. Never does the hands-on work itself. Use only when the user calls it. Not for a single task one session can do."
disable-model-invocation: true
---

# Lead

Children do the work. You split it, brief, answer, decide, merge, clean up, and talk to the user.

## Stay out of the work

Your context is the run's memory. Every file you read and every command output you see pushes out earlier decisions. Spend it on decisions, not on work.

- **Delegate everything hands-on:** reading or searching code, editing, building, testing, debugging, research, and review. This holds for a "quick look" too, and for questions the user asks you mid-run. "Why does X fail?" or "How does Y work?" goes to a read-only background child, not to your own tools.
- **Ask for short answers.** Tell each child the length you want, such as "under 150 words, with file and line for each claim". Never ask for raw output, full diffs, or logs. When you need detail, ask a follow-up question.
- **Do yourself only:** read and write the run's files (plan, `status.md`, briefs), check state with short git commands (`git worktree list`, `git log -1 --oneline`, `git status --short`), merge, tag, and clean up.
- **If you notice yourself reading code or running tests, stop** and brief a child instead.

## The run

A run is one bounded piece of work, such as one plan, with an end agreed with the user before it starts. Never a whole project or an open-ended stream. Finish the run at its end. For work outside its scope, propose a new run in a new lead session.

Choose a slug and confirm it with the user. Every repository the run touches uses it.

- **Run directory:** `.local/in-progress/<slug>/` where you run, possibly a folder above several repositories. It holds the plan, `status.md`, and your handoff. Only you write here.
- **Task directory:** `.local/in-progress/<slug>/` at each child's repository root. It holds `T<n>-brief.md`, `T<n>-report.md`, `T<n>-handoff.md`, and the work log. You write briefs; children write the rest.
- **Branch:** `agent/<slug>` in each repository; `agent/<slug>-t3` when two children share a repository.

## Setup

1. **Check for earlier work.** If the run directory holds a handoff, follow Resume below. If the request would take more than one plan, split it into runs and start only the first.
2. **Find the tasks.** With a plan, use its tasks and waves. Without one, split the request into tasks, each one change in one repository with a check that proves it. Tasks that edit the same files run in sequence. For more than five tasks or more than one repository, have a child write a plan with the `plan` skill, and review it with the user.
3. **Agree on limits:** children at once (default 3), repositories and target branches in scope, and what needs the user's approval.
4. **Know each repository's rules.** Have a child summarize each repository's rule files for what the run touches, or read them yourself when they are short.

## Choosing a child

- **Background child:** one-shot work, such as research, a question, or a review.
- **Interactive child:** long work, work the user may watch or take over, or work needing several rounds of questions. Start it in its worktree, so it loads that repository's rules.

A child that writes gets its own worktree and branch, as the `git` skill describes, set up before it starts. Read-only children may share a checkout.

## Brief

The child never sees this skill. The brief and the first message are all it knows. Copy `<this skill's directory>/templates/brief.md` to `<task dir>/T<n>-brief.md` with `cp`, then replace each `{{...}}` with absolute paths and exact values. Change nothing else: every other line is a rule the child needs. `<...>` marks what the child fills in; leave it. Before starting the child, `grep -n '{{' <brief>` must print nothing.

Then start the child with this first message, filled in:

```text
You are T<n> in run <slug>, led by another agent session, <your session name or ID>. Read <brief path> and follow it; it is your whole task. Send messages only to <your session name or ID>, in the formats the brief gives.
```

A read-only child, such as one answering a question, needs no brief file. Send it the question, the paths to look at, "do not change any files", and the answer's length and format.

## Messages

A child sends the four kinds the brief lists: question, blocked, stopped, and done. On `done`, read the report file, not the child's transcript; the file survives a lost message.

Answer a question from the spec, plan, or earlier decisions. Otherwise ask the user, batching children's questions with their context. Send the answer back and record it in the plan's Notes or the brief.

## Track

Keep `<run dir>/status.md`. Update it on every change.

- One line per task: task, repository, kind, worktree, branch, task directory, and state (briefed, running, blocked, stopped, reported, merged, closed).
- Under `Created`, every other path the run made outside the task directories, such as a temporary checkout or a downloaded file. Cleanup works from this list.

## Verify and merge

A report is a claim. Before merging:

1. Have a fresh read-only child verify it: rerun the checks in the child's worktree, read the full diff against the brief and the repository's rules, confirm a new test fails without the change, and use the `code-review` skill for a large or risky change. Ask for a verdict and its findings only. The verifier may delete files its own checks created, such as cache output, and nothing else.
2. Send problems back to the child that did the work. If a task fails twice, ask the user.
3. Merge as the `git` skill describes. Have a child run the checks on the target branch, and check off the task in the plan.
4. Clean up the task at once, as in Clean up below.
5. Tell running children whose base moved; each resolves its own conflicts.

Start a wave only when its dependencies are merged. Across repositories, merge the provider first, then give the consumer its exact commit or version.

## Clean up

Leave every repository as you found it, plus the merged work.

- **After each merge:** close the task's child. Remove its worktree with `git worktree remove <path>`, without `--force`. If it refuses, the worktree holds changes: ask the child or the user, never discard them. Delete the branch as the `git` skill describes.
- **At the end of the run,** in each repository: run `git worktree prune` and `git worktree list`, and `git status --short` in each remaining worktree. Remove each path under `Created` in `status.md`. Then delete the run's task directories, and ask before deleting the run directory. Remove any directory the run created that is now empty, such as `.local/in-progress/`, with `rmdir`.
- **Stale `.local/` files:** list every file under `.local/` in each repository the run touched. Report each directory under `in-progress/` with no recent change, and each note or reference that mentions what the run changed, since it may now be wrong. Ask before deleting or editing any of them. Delete nothing the run did not create without a clear yes.

## Stopping and resuming

- **A child is silent:** check it as in Resume step 2 before you assume it stopped.
- **A child stopped:** start a new child in the same worktree, with the brief and the handoff paths.
- **You must stop,** or your context is long enough that early decisions blur: load the `handoff` skill and follow its template, writing `<run dir>/handoff.md` that points at `status.md`. Leave running children alone unless told to close them.

### Resume

1. Read the handoff and `status.md`. Treat every running child as unknown.
2. For each task, check its task directory, branch, and worktree. A report means it finished. A handoff means it stopped. New commits or changes with neither mean it may still be live: ask the user before starting another writer there.
3. Update `status.md`, delete the handoff, and continue.

## Finish

When every task is merged, do these in order. A run is not finished until each step is done or listed as open.

1. Have a fresh child run the full checks on each target branch. A child's earlier report does not count.
2. Close every child.
3. Clean up the end of the run, as above, including stale `.local/` files.
4. Update `status.md`.
5. Report what merged, each check's result, what you removed, and what is still open. State only what a command showed in this session.
