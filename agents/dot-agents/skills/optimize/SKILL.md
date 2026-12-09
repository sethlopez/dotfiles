---
name: optimize
description: "Make code faster or smaller toward a goal the user sets, even one that may be out of reach: measure, try one idea at a time, keep only real gains, and stop when ideas run out or the budget ends. Records every attempt with the work-log skill. Use only when the user calls it. For a report without changes, use performance-review."
disable-model-invocation: true
---

# Optimize

Improve one measured cost, one idea at a time, and keep only gains you can prove. Use the `work-log` skill for every attempt, kept or not.

## Setup

1. Agree on the goal, the benchmark, and the budget with the user. The goal is a metric and a target, such as "median CPU time of `bench/parse.py` under 100 ms". The budget is a time or attempt limit; default to 20 attempts. If the user is not there, use the defaults and log them.
2. Before any change, prefer a worktree on a new branch, such as `git worktree add ../<repo>-perf-<slug> -b perf/<slug>`, as the `git` skill describes. Install dependencies there, and work only there. If a worktree cannot run the code or tests, use a new branch in this checkout and log why. Leave the branch, and any worktree, for the user to review and merge. Start from a clean state with all tests passing. If tests fail, stop and report.
3. Use the project's benchmark if one covers the code. If none does, write one that runs the code at realistic sizes, and commit it on its own before the baseline. From then on the benchmark and its input are fixed: never edit them. If the benchmark is wrong, stop and tell the user.
4. Measure the baseline as `performance-review` describes under "How to review": counts before plans, plans before instruction counts, instruction counts before time, and at least five alternating runs for time. Record the median and the spread. The spread is the noise.

## Loop

For each attempt:

1. Profile to find where the cost is now, even when the cause looks obvious, and save the profile. Pick the idea that targets the largest part of it.
2. Make one change.
3. Run the full test suite. If any test fails, revert.
4. Measure the change against the last kept state in the same run, alternating, as for the baseline. If the benchmark's output is too coarse to show the change, time more repetitions with a separate script that runs the benchmark's code and input unchanged, and use it for both sides.
5. Keep the change only if the gain is larger than the noise in both measurements. Then commit it alone, with the measurement in the commit body. Otherwise revert it with `git restore` or `git reset --hard` to the last kept commit.
6. Append the attempt's row to the log before you start the next attempt: the idea, the saved measurement and equivalence files, the commit or `reverted`, and the ratio to the baseline.

## Not allowed

These are fake wins. Never do them, and revert any change that does:

- Editing, skipping, or weakening a test or the benchmark.
- Caching or precomputing the benchmark's input or output.
- A code path that runs only under the benchmark.
- Lowering correctness, precision, or safety checks, unless the user agreed to it.
- Rejecting or changing the result for any input the code handled before, even one no test covers. If a gain needs that, log it as open and ask the user. A rewrite that gives the same result on every input is allowed: prove it by comparing it with the original on generated inputs, and save the script and its output as evidence.
- Gains that come from the machine, such as a warmer cache or a quieter load, rather than the code.

## Stop

Stop when the goal is met, the budget is used, or five attempts in a row fail. Stop for no other reason. A goal that looks out of reach, or a cost you think cannot shrink, means you try a different approach, such as another algorithm or data layout, and measure it. Then run the tests and the benchmark one last time on the final commit, against the baseline.

## Report

Report the branch and any worktree path, the baseline, the final measurement, and the ratio, each with its file. List kept commits with their gains and failed ideas with why they failed. Say whether the goal was met. If not, say what is left in the profile and what would be needed, such as a different algorithm or an API change the user must approve. Then finish as the `work-log` skill says, including the fresh-context review.
