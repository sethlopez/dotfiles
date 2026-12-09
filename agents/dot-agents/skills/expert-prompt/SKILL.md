---
name: expert-prompt
description: "Rewrite the user's prompt into a deeper task, not a bigger one, as top experts in the field would approach it. Shows a short expert briefing above the rewritten prompt, then waits for approval. Use only when the user calls it."
disable-model-invocation: true
---

# Expert prompt

Make the user's task deeper, not bigger. Do not start the task.

## Input

The prompt to rewrite is the text the user gave with this skill. If there is none, use their last request. If that is unclear, ask for the prompt and stop.

Read only what you need to name the field and the work: the files or links the prompt names, and the project's layout. Do not do the task's research.

## Briefing

Write a short overview so the user can start to think like the experts. Use these sections, two to four bullets each. Be specific to this task: name real methods, tools, data sources, and standards, not generic advice such as "test thoroughly" or "follow best practices."

1. **Fields:** Which fields of expertise apply, and how each one would approach this problem.
2. **What an expert adds:** What a top expert would do here that the user did not ask for.
3. **Raw material:** The rawest material they would start from, instead of what has already been digested for the user. For example, primary sources, logs, raw data, the spec, or the source code rather than a summary.
4. **Methods and tools:** The specific methods and tools they would use.
5. **Outside check:** What, other than the agent or the user, would show the result is right. For example, a test suite, a benchmark, a reference implementation, a validator, real users, or a published dataset.

## Rewritten prompt

Below the briefing, write the rewritten prompt in a fenced block so the user can copy it.

- Keep it the same size of task. Deeper means better sources, methods, and checks for the same goal. Do not add features, deliverables, or scope the user did not ask for. If an expert would do more, say so in the briefing, not the prompt.
- Ask for the raw material, methods, and outside check from the briefing.
- Ask the agent to prototype any choice an experiment can settle, then recommend an option based on what it observed.
- Leave product or preference choices that no experiment can settle for the user. List them in the prompt as questions to ask the user.
- Keep the user's constraints, names, and paths.

## Stop

After the rewritten prompt, ask the user to approve, edit, or reject it. Then stop. Do not run the task, edit files, or start the prototypes until the user approves.
