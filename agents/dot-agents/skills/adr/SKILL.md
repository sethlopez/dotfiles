---
name: adr
description: "Write or supersede an Architecture Decision Record (ADR): a permanent record of a lasting decision and why it was made. Use when the user asks for one. When a lasting decision is made (hard to reverse, or the code alone cannot explain why), offer one once per decision; not for small choices."
---

# ADR

An ADR records one decision so a future reader knows what was decided and why.

## When

Write an ADR for a decision that is hard to reverse, or where a future reader would ask "why is it like this?" and the code cannot tell them: architecture, frameworks, protocols, data models, major dependencies, conventions that span the project. Small or easily changed choices need none.

If a spec or plan is in progress, add the decision to its Potential ADRs or Notes instead of offering now. Its close-out offers it later.

## Rules

- **Self-contained.** Never link to, cite, or use IDs (like R1 or T2) from a spec, plan, or other temporary document. State the needed context in the ADR itself.
- **Immutable.** After writing, only the Status line changes. A changed decision gets a new ADR that supersedes the old one.
- **One decision per ADR.**
- **Concise and factual.** Use the project's real names. No hedging or selling. Link to other ADRs or living docs instead of repeating them; details that change (config values, setup steps) belong in living docs. Links are relative to the ADR file.

## Location

Check for existing ADRs first. Otherwise use the first that applies:

1. Where the user or project instructions say.
2. An existing `docs/decisions/`, `docs/adr/`, or `docs/adrs/`.
3. Default: `docs/decisions/`.

If ADRs already exist, follow their file naming, numbering, and section layout; use the template below only for a new directory. Otherwise name files `NNNN-slug.md`: the highest existing number plus one (start at `0001`), zero-padded to four digits, with a lowercase, hyphenated slug. Never reuse or renumber.

## Template

```markdown
# ADR NNNN: <Title naming the decision>

**Date:** <YYYY-MM-DD, the day this ADR is written>
**Status:** Accepted

## Context
<The situation before the decision: the problem and forces at play. Neutral; do not argue for the choice.>

## Decision
<One sentence stating the choice, then any specifics.>

## Alternatives Considered
<Omit if there were no real alternatives.>
- <Option>: <why it was not chosen>

## Consequences
<3-6 bullets: what follows, including trade-offs, new constraints, risks, and follow-up work. Include the negatives.>
```

## Status

- **Accepted**: in effect.
- **Superseded by [ADR NNNN](NNNN-slug.md)**: the new ADR's Context links to the old one and says what changed.

## Process

1. Gather context from the conversation, the spec's Potential ADRs, or the plan's Notes. Draft from what is known, and ask only for what is missing. For a real choice, explain the problem, the options, and your recommendation before asking.
2. Show the user the full path (and say if the directory is new), the Decision, the Consequences, and any Status change to an old ADR. Write only after a clear yes.
3. If superseding, change only the old ADR's Status line.
4. If the directory has an index (such as `README.md`), add or update the entries in its existing format. Never create one.
