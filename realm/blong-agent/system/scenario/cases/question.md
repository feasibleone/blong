---
case: question
about: the session parks on a question, is answered, and finishes
expect: done
answer: blue
host: copilot@nuc
verify: cat {workspace}/scenario-colour.txt
expectIn: blue
teardown: rm -f {workspace}/scenario-colour.txt
timeoutMs: 900000
---

# Ask before you write

**This is a test scenario, not a plan.** There is no plan file and no issue to claim: do not use the
`blong-plan` skill, do not run `blong-dev plan`, and treat the text below as the whole task.

Before you change anything, ask the person which colour to use — the two answers are `red` and
`blue`.

When the answer arrives, write it to `scenario-colour.txt`, say what you wrote, and stop. Do not ask
a second question, and do not create any other file.
