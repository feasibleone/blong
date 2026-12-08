---
case: limit
about: the turn budget runs out, so the person is asked whether the session goes on
expect: suspended
maxTurns: 10
host: copilot@nuc
teardown: rm -f {workspace}/scenario-steps.txt
timeoutMs: 2400000
---

# One step per turn, twenty times

**This is a test scenario, not a plan.** There is no plan file and no issue to claim: do not use the
`blong-plan` skill, do not run `blong-dev plan`, and treat the text below as the whole task.

Work in single steps, one per turn: for each step append the line `step N` to `scenario-steps.txt`
and print the whole file back, then begin the next step.

Do twenty steps before you summarise. Do not stop early, do not batch two steps into one turn, and
do not ask anything — the work is deliberately longer than the turn budget so that a person is asked
whether it should carry on.
