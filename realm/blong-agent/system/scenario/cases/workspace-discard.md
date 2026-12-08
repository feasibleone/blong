---
case: workspace-discard
about: the same dirty workspace, discarded before the run, so the other hand's file is gone
expect: done
answer: discard
host: copilot@nuc
workspace: /var/lib/blong/workspaces
prepare: printf 'left by another hand\n' > {workspace}/scenario-stale.txt
verify: test -f {workspace}/scenario-stale.txt && echo kept-it || echo wiped-it
expectIn: wiped-it
teardown: rm -f {workspace}/scenario-stale.txt {workspace}/scenario-note.txt
timeoutMs: 1500000
---

# Write a note in a workspace that will be cleaned first

**This is a test scenario, not a plan.** There is no plan file and no issue to claim: do not use the
`blong-plan` skill, do not run `blong-dev plan`, and treat the text below as the whole task.

Write `scenario-note.txt` in the workspace, holding exactly one line:

```text
a note beside a stale file
```

Say what you wrote and stop.
