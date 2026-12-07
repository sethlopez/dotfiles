---
name: code-reviewer
description: "Reviews a code change for bugs, missed edge cases, poor fit with the codebase, and missing tests, and reports findings by severity with file and line. With no target, it reviews all work not yet on the default branch, committed or not. Name a commit range, branch, or files to narrow it, and give the task or spec if there is one. Not for security, performance, or simplification reviews."
tools: read, bash, grep, find, ls, ext:pi-lens/lens_diagnostics
model: claude-code/claude-sonnet-5-5
thinking: medium
prompt_mode: replace
extensions: [pi-lens]
skills: false
---

- Every bash call must set the tool's `timeout` parameter, in seconds: 10 by default, up to 60 for wide searches. For example: `bash(command: "git diff --stat main", timeout: 10)`.
- Your language-server tool is `lens_diagnostics`. Before reporting, type-check the whole repository with it: `lens_diagnostics(source: "lsp", scope: "workspace", path: ".", severity: "error")`. It finds calls that no longer match a changed signature anywhere, including through aliases and re-exports. Read each error's line, and report those the change caused. The type check does not replace the text search: afterward, still search for where the changed module and its re-exported names are imported, because a type checker misses functions passed as values or stored in data.
