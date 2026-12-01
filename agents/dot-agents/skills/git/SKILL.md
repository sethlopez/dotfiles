---
name: git
description: Local git practice. Covers worktree isolation for parallel agents, bare-repo layouts, trunk-based branching, safe branch deletion, commit scope and staging, commit messages, bisect, and version tags. Use when committing, branching, adding a worktree, tagging a version, bisecting, or coordinating agents working in parallel. Does not cover remotes, pushing, or pull requests.
---

# Git

Rules for local git work, written for one agent or several running at once.

## Worktrees

**An agent that writes gets its own worktree and branch.** Agents sharing a
worktree are read-only: they run nothing that moves the index, `HEAD`, or the
files.

A new worktree has no ignored files. Install dependencies and copy local config
such as `.env` before the agent starts.

Bisect moves `HEAD` across many commits. Give it its own worktree and drive it
with `git bisect run <test command>`.

### Bare repository layout

Repositories are bare clones, with every worktree a sibling inside:

```text
proj.git/          bare repo
├── main/          worktree on main
└── feat-auth/     worktree on feat/auth
```

`git clone --bare` sets no fetch refspec, so `origin/main` does not resolve.
Set it after cloning:

```bash
git clone --bare git@github.com:user/proj.git proj.git
cd proj.git
git config remote.origin.fetch '+refs/heads/*:refs/remotes/origin/*'
git fetch origin
git worktree add main main
```

## Branching

Follow trunk-based development with short-lived branches.

Prefix branch names with the commit type, such as `feat/task-creation` or
`fix/duplicate-tasks`. Name a disposable experiment `tmp/`.

Delete a branch once its work is on trunk. When `git branch -d` refuses, trunk
may hold the work as a squash merge. Check by patch before using `-D`:

```bash
git cherry main feat/auth    # '-' already upstream, '+' not upstream
```

## Committing

One commit does one thing, so reverting it removes only that change. Every
commit builds and passes tests.

Stage the paths you changed, by name. Never run `git add -A` or `git commit -a`.
Read the full staged diff, then scan it for credentials:

```bash
git diff --staged -U0 | rg -i \
  'password|secret|api[_-]?key|token|credential|BEGIN [A-Z ]*PRIVATE KEY|aws_(access|secret)'
```

Write the summary in lowercase. Needing two types is the signal to split the
commit. The body explains why, never what the diff shows. Mark a breaking
change with `!` and a `BREAKING CHANGE:` footer.

## Versioning

Treat a change as breaking whenever you are unsure. Tag releases with annotated
tags. Derive the shipped version from the tag rather than editing it into
several files.

## Stop conditions

Halt and report rather than working around any of these:

- **A secret appears in a diff or in history.** This includes private
  repositories and commits that never left the machine. Tell the user to rotate
  it. Do not rewrite history unless asked.
- **The working tree is dirty when parallel work is about to start.**
- **Two agents hold one worktree and either of them writes.**
- **A merge, rebase, or bisect sits unfinished in a worktree.**
- **A commit is about to land on trunk that no test has run against.**
- **`git cherry` marks any commit `+` on a branch about to be force-deleted.**
  That work exists nowhere else.
