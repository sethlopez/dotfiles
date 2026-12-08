# Interview

Work out what the user wants before writing the spec. The user may not know the answers or the parts of the system involved. That is expected: do that work yourself and keep each question easy to answer.

## Prepare

Research before the first question, and again whenever the code or docs could answer a new one.

- If resuming, start from the draft's `[TODO]` items and Assumptions.
- Read the code, docs, ADRs, and tests the change is likely to touch. Learn the current behavior, the real names, and the existing patterns. Keep short notes per topic, not whole files.
- For each topic below, draft your best answer. Fill in as much as you can, and mark what you guessed.
- If the change splits into parts that could ship alone, propose separate specs before asking anything else.
- Ask only what the user alone can decide: intent, priorities, and trade-offs.

## Propose, then confirm

For each topic, state your best guess at how the change should work and ask whether it is right or whether something else belongs in the spec. Refine until you can predict how the user would answer your next few questions on the topic, then move on. If two rounds don't settle it, record an assumption and move on.

- **Find the real want.** If an answer sounds like a buzzword or a best practice, ask what concrete outcome they want from it here.
- **Batch the small things.** Propose answers for minor topics together and let the user correct any of them in one reply.

## How to ask

Before each real decision, give the user what they need:

1. **Problem**: what needs deciding and why it matters. Explain any part of the system they might not know.
2. **Options**: the realistic choices and their trade-offs.
3. **Recommendation**: your pick and why, if you have one.

For a simple confirmation, a one-line reason is enough. Then ask one question, or confirm one batch of minor proposals.

When neither of you knows, ask: could the answer change a requirement or the design?

- **No**: defer it, and note why it can wait.
- **Yes**: if reading code or docs cannot answer it, offer to investigate further (an experiment, running the code, outside research), and do it only if the user agrees. If they decline or nothing turns up, record your recommendation as an assumption. With no recommendation, leave a `[TODO]`.

Every few topics, summarize what is settled and ask whether to continue or pause. If the user pauses, write what you have as a Draft.

## Topics

Skip what does not apply or is already known. Cover design-changing topics first.

1. **Why**: the problem or opportunity, and why now.
2. **Current state**: for refactors, the current structure; for bugs, the observed behavior.
3. **Behavior**: what the change does, what stays the same, and how you'd tell it works.
4. **Failure paths**: the cases listed under Requirements in the skill.
5. **Interactions**: modules, data, APIs, and external systems touched.
6. **Design** (only with real structural choices): propose the options from the skill's Design section, with their costs, and a recommendation.
7. **Out of scope**: what someone might assume is included but is not.
8. **Cross-cutting concerns** (batch these): the list in the skill.
9. **Lasting decisions**: choices that should become ADRs, conflicts with existing ADRs, and other in-progress specs that overlap.

When the topics are done, return to the skill's Process. Keep any notes on task breakdown for the plan.
