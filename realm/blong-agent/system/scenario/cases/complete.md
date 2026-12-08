---
case: complete
about: one small change and a summary — the path every other case starts from
expect: done
host: copilot@nuc
verify: cat {workspace}/scenario-hello.txt
expectIn: hello from the scenario
teardown: rm -f {workspace}/scenario-hello.txt
timeoutMs: 900000
---

# Write one file and stop

**This is a test scenario, not a plan.** There is no plan file and no issue to claim: do not use the
`blong-plan` skill, do not run `blong-dev plan`, and treat the text below as the whole task.

Create `scenario-hello.txt` in the workspace, holding exactly one line:

```text
hello from the scenario
```

Then say which file you wrote and stop. Do not ask anything, do not run the tests, and do not read
any file other than the one you wrote.
