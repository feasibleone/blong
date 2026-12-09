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

The text below is the whole task.

Write `scenario-note.txt` in the workspace, holding exactly one line:

```text
a note beside a stale file
```

Say what you wrote and stop.
