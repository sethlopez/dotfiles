---
name: spec
description: "Write or revise a spec: what a change does, why, how it fits, and how to verify it. Use when the user asks for one. Before a change where a wrong assumption is costly (unclear requirements, multi-module or multi-session work, data or API changes, migrations, large refactors, bugs needing design), offer one once per change; not for small changes. Interviews the user when asked or when requirements are unclear."
---

# Spec

A spec defines one change precisely enough to implement and verify without asking the author.

## Lifecycle

A spec is temporary: it is deleted when the work is done, and the code, tests, and ADRs become the record.

- Nothing permanent (code, docs, ADRs, commit messages) links to a spec.
- Decisions that must outlive the work go under Potential ADRs.
- The spec says what, why, and, when there are structural choices, how the change fits the codebase. How the work is split into tasks belongs in the plan (`plan` skill).

## Location

Check for an existing spec first. Otherwise use the first that applies:

1. Where the user or project instructions say.
2. Where the project already keeps specs.
3. Default: `.local/work/<slug>/spec.md` in the main worktree, with a lowercase, hyphenated slug. Confirm it with the user. The main worktree is the first path in `git worktree list`; if that entry is the bare repository, use the worktree with the trunk branch checked out.

## Status

- **Draft**: has `[TODO: ...]` blocking questions or unconfirmed assumptions.
- **Final**: neither. Aim for Final; write a Draft only when the user stops before the gaps are closed.

A question blocks if its answer could change a requirement or the design: mark it `[TODO: ...]` where it applies. Otherwise list it under Deferred with why it can wait.

## Requirements (EARS)

Write each as `- **R1:** <requirement>`, numbered R1, R2, and so on, in one EARS pattern. Never renumber or reuse an ID; plans refer to them. Each must be checkable as true or false.

| Pattern | Form | Example |
| --- | --- | --- |
| Always (ubiquitous) | `The <system> shall <response>.` | The API shall return JSON. |
| Event | `When <trigger>, the <system> shall <response>.` | When the user submits the form, the system shall save a draft. |
| State | `While <state>, the <system> shall <response>.` | While offline, the app shall queue writes. |
| Unwanted | `If <condition>, then the <system> shall <response>.` | If the token is expired, then the API shall return 401. |
| Optional | `Where <feature>, the <system> shall <response>.` | Where the deployment includes SSO, the login page shall hide the password field. |
| Complex | `While <state>, when <trigger>, the <system> shall <response>.` | While offline, when the user saves, the app shall queue the write. |

Cover failure paths, not just the happy path. For every event that can fail, add at least one Unwanted requirement. Consider invalid input, empty or missing data, dependency failure or timeout, permissions, concurrency, and limits.

## Cross-cutting concerns

Check each of these and record only what applies, as requirements or under Notes: tests, logging, metrics and analytics, data migration, backward compatibility, security and privacy, performance, configuration and feature flags, rollout and rollback, documentation, tech debt.

## Design

Include it when the change has real structural choices. Otherwise omit it.

- Cover where the change fits (modules and boundaries), new or changed interfaces and data shapes, the options considered with their costs, the choice and why, and risks to test early.
- Always weigh two options: the smallest change that fits the current design, and what you would build if this requirement had existed from the start. Present both with their costs and let the user choose. Default to the smallest change.
- Requirements state what must hold; the Design records how. A structural goal that must hold, such as "`payments` does not import `ui`", is a requirement.

## Size

Aim for under 500 lines. Over 1,000, propose splitting into independent changes that can each ship alone. Never restate code, ADRs, or implementation steps.

## Style

- Concise and plain. No hedging, filler, or invented abbreviations.
- Use the project's real names for modules, services, and data.
- Requirements describe what must hold, not how; how goes in Design.
- One idea per bullet.

## Template

Omit empty sections.

```markdown
# <Title>

**Status:** Draft | Final

## Summary
<2-4 sentences: the change and its purpose.>

## Context
<Why now. The problem or opportunity.>

## Current State
<What exists today: structure for refactors, observed behavior for bugs.>

## Requirements
- **R1:** <EARS requirement>
- **R2:** If <failure>, then the <system> shall <response>.

## Interactions
<Modules, data, and APIs this touches.>

## Design
<Only with structural choices. Fit, interfaces and data shapes, options and costs, choice and why, early risks.>

## Out of Scope
<What a reader might assume is included but is not.>

## Assumptions
<Draft only. Once confirmed, move each into Requirements or Notes and delete it here.>
- <Assumption the user has not confirmed>

## Deferred
- <Question>: <why it can wait>

## Related
<Relevant ADRs or other in-progress specs.>

## Potential ADRs
- <Decision>: <why it should outlive this spec>

## Notes
<Cross-cutting concerns and constraints not covered above.>
```

## Process

1. Gather inputs: the conversation, notes, issues, or an existing draft. Read relevant ADRs, if any.
2. If the user asks for an interview, or the gaps are too large for a few targeted questions, read [references/interview.md](references/interview.md) and follow it. Otherwise ask targeted questions for the gaps.
3. Fill each applicable template section.
4. Check failure paths, cross-cutting concerns, and size.
5. List your assumptions and ask the user to confirm each. Only a clear yes counts; if the reply is vague, re-list the unconfirmed ones and ask for a yes or a correction on each. Mark Final only when every one is confirmed.
6. Write the file. Report the status, any `[TODO]` items and unconfirmed assumptions, and Potential ADRs. If Final, offer to write the plan.
7. If no plan is used, when the work is done: propose ADRs from Potential ADRs with the `adr` skill, then ask to delete the spec.
