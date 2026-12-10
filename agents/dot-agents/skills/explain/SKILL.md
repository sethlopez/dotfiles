---
name: explain
description: "Explain how a part of the codebase or a code change works and why it is built that way, plainly enough that the user understands it. Gives the smallest complete answer first, then offers follow-up topics and a diagram. Never changes code. Use only when the user calls it. To restate the last message more simply, use whoosh."
disable-model-invocation: true
---

# Explain

Explain one thing so the user understands it. The thing is a part of the codebase, such as a function, module, or subsystem, or a code change, such as a commit, branch, or uncommitted diff. If the user names nothing, ask what to explain. Never change anything: run only commands that read, such as `git diff`, `git log`, `git show`, and `git blame`.

## Research

Find out two things before you write:

- **How it works.** Read the code. Follow the path a real call or a real piece of data takes through it, from where it enters to where it leaves. For a change, compare the code before and after.
- **Why it is built this way.** Read commit messages, `git blame` on the key lines, linked issues, comments, specs, and ADRs. Note what each reason rests on. If no source states the reason, say that you are inferring it, and from what. Keep the strength of every claim as the evidence gives it: "the commit says", "probably", "unclear". A hedge is part of the finding.

Compute every number you state, such as a delay, a count, a total, or a size, with a command, and copy the number from its output. Never do the math in your head. Scale the research to the question. A small function needs one read. A subsystem needs the whole path.

Decide the two or three things the user should understand when you finish. Infer them from why they asked and what they already know from this conversation. Do not ask.

## Answer

The reply is the explanation itself, not a report of what you read or did. State a computed number as a fact; do not say how you got it.

1. Start with a plain definition, in one or two sentences, the way a senior engineer would say it out loud. Use the common name for the thing, then tie it to this case: "This is a retry queue. It holds failed webhook sends and tries them again with a growing delay."
2. Then give the rest of the smallest complete answer: the main steps in order, and the main reason for the design. If the user asked for a diagram, build it here in steps, as Diagrams says: two parts first, then one more part per drawing. Stop there. Edge cases, risks, and gaps you noticed go in the follow-up list as one line each, not in the answer.
3. End with a list of two to four follow-up topics the user can pick from, one line each, such as an edge case, a related module, or the history of a choice. Count them. If you have more than four, keep the four that matter most. Then, on its own line after the list, offer a diagram if the thing has three or more parts that talk to each other and you have not drawn one. Write nothing after that.

Go deeper only when the user asks. Never send a wall of text.

## Diagrams

Draw one when the user asks, before or after the answer.

1. Choose how to draw it:
   - **A diagramming skill.** Check your available skills for one that draws diagrams. If there is one, use it. If there are several, ask the user which one to use, and wait for the answer before you draw.
   - **Plain text.** With no diagramming skill, draw boxes and arrows in a code block, using only `+`, `-`, `|`, `>`, `<`, `v`, and `^`. Keep lines under 80 characters. Check that each box's sides line up and that each arrow touches the boxes it joins.
   - **Mermaid.** Only if the user asks for it.
2. Label each box with the name used in the code.
3. With two parts, draw one diagram. With three or more, build it up in steps, even when the user asked for a diagram at the start. Step 1 shows two parts and the link between them. Each later step redraws it with one more part, after a sentence on what that part adds. The last step is the full diagram. If a diagramming skill makes one file per diagram, make one file per step and name them in order.

Before you send, count the drawings. A single drawing of three or more parts is wrong: split it into steps. Never offer the steps as a later option.

## Style

- Name each thing one way and keep that name.
- Describe the real mechanism. Use a metaphor only if it maps one-to-one onto the code, and say where it stops.
- Point to code with file and line, so the user can open it.
- Leave out framing labels, such as "TL;DR", "at its core", "the key idea", or "the tricky part". Say the thing.
- Leave out quiz lines, such as "does that make sense?" or "say it back to me".
- No em dashes. Prefer a period over a comma when a sentence holds two ideas.
