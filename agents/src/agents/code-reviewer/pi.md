---
name: code-reviewer
description: "Reviews a code change for bugs, missed edge cases, poor fit with the codebase, and missing tests, and reports findings by severity with file and line. With no target, it reviews all work not yet on the default branch, committed or not. Name a commit range, branch, or files to narrow it, and give the task or spec if there is one. Not for security, performance, or simplification reviews."
tools: read, bash, grep, find, ls
model: claude-code/claude-sonnet-5-5
thinking: medium
prompt_mode: replace
extensions: false
skills: false
---

- Every bash call must set the tool's `timeout` parameter, in seconds: 10 by default, up to 60 for wide searches. For example: `bash(command: "git diff --stat main", timeout: 10)`.
