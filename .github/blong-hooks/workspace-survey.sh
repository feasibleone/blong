#!/usr/bin/env bash
# `workspace-survey.sh` — what the workspace holds, said before a session touches it.
#
# This runs on the *runtime host*, in the session's directory, because that is the only place the
# directory and git both exist: the realm that claims the ticket has neither.
#
# The folder is not one Copilot discovers on its own — `.github/hooks` is, `.github/blong-hooks` is
# not — and it is handed to the session by name (`hooks.directories`, from
# `agent.agentDispatch.hookDirectories`), so a person working in this repository never loads it and no
# environment switch is needed to keep it quiet.
#
# The runtime hands a hook its input as JSON on stdin and reads a JSON answer from stdout. For a
# session start the answer is `additionalContext`: the facts the model gets before its first turn,
# which is exactly where a branch and a set of somebody else's changed paths belong (`@@D-1138`).
set -u

if ! command -v git >/dev/null 2>&1 || ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    printf '{}\n'
    exit 0
fi

branch=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || printf 'unknown')
changes=$(git status --porcelain 2>/dev/null | head -20)

if [ -z "$changes" ]; then
    printf '{}\n'
    exit 0
fi

count=$(git status --porcelain 2>/dev/null | wc -l | tr -d ' ')
detail=$(printf '%s' "$changes" | sed 's/^/  /')

# One JSON object, with the newlines escaped the only way a shell can: through printf's own quoting.
python3 - "$branch" "$count" "$detail" <<'PY' 2>/dev/null || printf '{}\n'
import json, sys

branch, count, detail = sys.argv[1], sys.argv[2], sys.argv[3]
context = (
    f"The workspace is on branch {branch} and is not clean: {count} path(s) carry changes that "
    "may belong to another hand.\n"
    f"{detail}\n"
    "Do not rewrite, revert or delete any of those files. If one of them is in your way, ask the "
    "person whether to discard that work or to work on top of it."
)
print(json.dumps({"additionalContext": context}))
PY
