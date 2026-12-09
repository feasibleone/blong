---
case: complete
about: one small change and a summary — the path every other case starts from
expect: done
expectState: review
host: copilot@nuc
verify: cat {workspace}/scenario-hello.txt
expectIn: hello from the scenario
teardown: rm -f {workspace}/scenario-hello.txt
timeoutMs: 900000
---

# Write one file and stop

The text below is the whole task.

Create `scenario-hello.txt` in the workspace, holding exactly one line:

```text
hello from the scenario
```

Then say which file you wrote and stop. Do not ask anything, do not run the tests, and do not read
any file other than the one you wrote.
