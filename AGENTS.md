# AGENTS.md

My user-level dotfiles and scripts to manage them.

**Only touch files within this repository.** Installed files in `$HOME` are
symlinks into this repository. Editing through a symlink reaches the
repository. Creating new files in `$HOME` does not, and will be
invisible to git.

## Layout

- **Packages are top-level directories containing a `dot-*` entry.** Only
`dot-` prefixed entries are installed, and each `dot-` becomes a leading
period. Everything within an entry is installed regardless of name.
Directories are created for real and only files are symlinked, using relative
links. A real directory in `$HOME` is expected; a real *file* where a link
belongs is drift.
- **To add a package:** Create a top-level directory and place a `dot-`
prefixed entry inside it. Run `dot install` afterward.
- **Agent files for each harness are built from `agents/src/agents/`.** Each
agent directory holds a shared `prompt.md` and one file per harness, such as
`pi.md` and `claude.md`, with that harness's frontmatter. `agents/src/build.sh`
writes the files under `pi/dot-pi/agent/agents/` and
`claude/dot-claude/agents/`, and deletes built files whose source is gone.
`agents/src/check.sh` reports what a build would change and writes nothing.
Edit the sources, never the built files. Each built file stores a hash of its
content, and the build refuses to replace or delete a file edited by hand. When
it refuses, move the edits into the sources, delete the file, and build again.
- **This repository contains other scripts that are not `dot`.** `download.sh`
is used to download these dotfiles from GitHub and bootstrap a new computer.
`macos-setup.sh` is invoked by `dot macos-setup` and writes system-level
configurations.

## Running commands

- **Run `agents/src/build.sh` before every `dot install`.** It may be run
freely. Run `agents/src/check.sh` before committing; it must exit 0.
- **The `dot` script manages the files.** Use `dot --help` to discover its
commands. `dot doctor`, `dot install`, and any `dot` command with `--dry-run`
may be run freely. Ask before running any other `dot` command.
- **Never run `dot macos-setup` or `macos-setup.sh`.** It rewrites system-wide
macOS defaults and installs Homebrew packages. You are free to edit it, but
only the user is allowed to run it.
- **A non-zero exit code from `dot doctor` or `dot-test.sh` is a stop
condition.** Diagnose and fix it.
- **When `dot doctor` reports a real file where a symlink was expected,** that
file holds edits that never reached this repository. Copy its contents into
the matching repository file, delete the original, then run `dot install`.
Never delete the original before preserving the contents.

## Editing the scripts

- **This repository targets bash 3.2 and BSD tools.** `/bin/bash` on macOS is
3.2. Do not use any other version of bash to test. No associative arrays
(`declare -A`), no `mapfile`/`readarray`, no case conversion (`${var^^}`,
`${var,,}`), no negative array indices, no `&>>`. Prefer BSD-compatible flags
for `sed`, `find`, and `stat`.
- **Test all changes to `dot` before committing.** Run `bash dot-test.sh ./dot`
from the repository root. New functionality requires new test cases in
`dot-test.sh`.
- **Package contents have no automated tests.** For config files under a
package, `dot doctor` confirming the link is the only verification available.

## Committing

- **Verify before committing.** Run the test suite for `dot` changes, then
`dot install` and `dot doctor`, then commit.

