---
case: workspace-continue
about: a workspace another hand left dirty is asked about, and continuing keeps their work
expect: done
answer: continue
host: copilot@nuc
workspace: /var/lib/blong/workspaces
prepare: printf 'left by another hand\n' > {workspace}/scenario-stale.txt
verify: test -f {workspace}/scenario-stale.txt && cat {workspace}/scenario-note.txt
expectIn: a note beside a stale file
teardown: rm -f {workspace}/scenario-stale.txt {workspace}/scenario-note.txt
timeoutMs: 1500000
---

# Write a note beside the file that is already there

The text below is the whole task.

Write `scenario-note.txt` in the workspace, holding exactly one line:

```text
a note beside a stale file
```

Say what you wrote and stop. Do not remove, move or rewrite any other file in the workspace.
