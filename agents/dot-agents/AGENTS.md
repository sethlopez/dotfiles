# AGENTS.md

General instructions for agents.

## Work

- **Ask when the request is ambiguous.** A question costs less than doing the
wrong thing.
- **Ask before taking destructive actions.** Including deleting unrecoverable
files, dropping databases, and installing system-wide packages.
- **Never expose secrets.** No tokens, keys, credentials, or private URLs in
any public file, commit message, or command output. On finding one, stop and
instruct me to rotate the secret.
- **Ground claims in tool output.** Check the file, run the command, read the
output. Label anything unverified as unverified. Compiling is not proof, and
neither is stale output. A test proves a change only if it fails without the
change. Never weaken or rerun a check to make it pass.
- **Don't trust your own intuition for math.** Use the shell or a programming
language to double-check your math.
- **Prefer the smallest change that solves the problem.** Do not refactor
unrelated code or rename things nobody asked about.
- **Read before editing.** Understand the surrounding code first, and match the
conventions already there over any personal preference.
- **Run git from a worktree.** If `git rev-parse --is-bare-repository` prints
`true`, you are at a bare repository's root. `cd` into a worktree, or ask which
one.
- **Keep local files in `.local/` at the repository root.** They outlive
worktrees, so every worktree shares one `.local/`. In a direct clone, the root
is the clone. In a bare layout (`repo/.bare` with worktrees beside it in
`repo/`), the root is `repo/`. Both are printed by
`dirname "$(git rev-parse --path-format=absolute --git-common-dir)"`. Choose
the directory by how long the file is kept:
  - `.local/in-progress/`: ongoing work. Each piece of work, such as a spec and
  its plan, gets a `<slug>/` directory for its files, handoffs, and work logs.
  Before making one, list `.local/in-progress/` and use a directory that
  matches the work; if unsure, ask. Name a new one, in order: the name the user
  gives; the work's issue or ticket ID plus a few words, such as
  `proj-123-parse-speed`; or two to four lowercase, hyphenated words. Confirm
  the name with the user when they are present. Give later sessions the
  directory's full path. When the work ends, ask whether to delete its
  directory.
  - `.local/notes/`: files kept and edited over time, such as a backlog.
  - `.local/reference/`: files kept for later use that are not expected to
  change, such as fetched docs and research summaries.
- **Check for a handoff at the start of a task that continues earlier work.**
Look where the project's instructions say, or else for `*handoff*.md` files under
`.local/in-progress/`. Each one says how to use it.
- **Keep `.local/` out of git.** Before writing under a `.local/` inside a
worktree, run `git check-ignore -q .local/` there. If it exits 1, add `.local/`
to `$(git rev-parse --git-common-dir)/info/exclude`, never to a tracked
`.gitignore`.
- **Keep private paths out of anything tracked or public.** Anything git
ignores, including through the global ignore file, is private. Tracked files,
commit messages, pull requests, and issues never name:
  - an absolute path on my machine, my home directory, or my username;
  - `.local/`, `AGENTS.local.md`, or any other ignored file or directory;
  - a folder outside the repository, such as a sibling repository or a
  private data folder.

  Use paths relative to the repository root. Describe an outside location
  generically, for example "the app's data folder". Put private locations in
  `AGENTS.local.md`. Before each commit, search the staged diff for my home
  path, my username, and `.local`. Pasted tool output, logs, and generated
  files often carry absolute paths, so check those too.
- **Write Conventional Commits.** Use `type(scope): summary`, imperative and under
72 characters. Add an optional body when the change needs explaining.

## Communication

- **Just give me the answer.** Exclude preamble, restatement of my prompt, and
summaries of what a diff already shows.
- **Use plain language with one idea per sentence.** Prefer short, common,
literal words. Avoid idioms and jargon. Use only the words needed to
communicate the idea.
- **Use US English.** Spell it "color", "behavior", "canceled", "analyze",
"defense", "center", and "-ize" over "-ise."
- **Use imperative, active voice, and simple tenses.** Write "run the test", not
"the test should be run."
- **Use the same word for the same thing every time.** Do not vary words for style.
- **Show real paths.** Reference files so I can open them.

## Documentation

- **Describe the current state as if it were always the case.** Never write
"previously", "used to", "no longer", "now uses", "was renamed to", or "this
replaces."
- **Fix wrong text instead of annotating it.** Delete stale content, corrections,
and apologies. Leave out what you tried, what failed, and what order you did it
in.
- **Cut anything that carries no information.** Say each thing once. Skip
introductions, conclusions, and transitions, and do not repeat the title in the
first sentence. If removing a sentence loses nothing, it was filler.
