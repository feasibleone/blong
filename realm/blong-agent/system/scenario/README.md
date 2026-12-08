# Agent scenarios — short plans that exercise the deployed agent

Each case is one small ticket the deployed worker claims and runs, so the whole lifecycle is what is
under test: the claim, the run, the question a session parks on, and the turn budget that makes it
park. The cases are deliberately small — a file written, a colour chosen, twenty one-line steps —
because the behaviour is the subject, not the work.

## Running one

```bash
node realm/blong-agent/system/scenario/run.mjs list
node realm/blong-agent/system/scenario/run.mjs run complete
node realm/blong-agent/system/scenario/run.mjs run question --yes
node realm/blong-agent/system/scenario/run.mjs run limit --timeout 1800
node realm/blong-agent/system/scenario/run.mjs status limit
node realm/blong-agent/system/scenario/run.mjs clean all
```

`run` creates the ticket, watches the session the worker opens on it, answers the question a case
gives an answer for, and prints a `PASS`/`FAIL` line against the case's `expect`. `--json` prints
the summary instead, which is what a script reads.

Every run of a case creates a ticket with the same title, `[scenario] <case> — …`. Before creating a
new one the runner finds the tickets earlier runs left and **asks whether to delete them**; `--yes`
deletes without asking, and `--keep` also skips the question about the ticket the current run
created, so it can be read afterwards.

## The cases

| case                 | what it proves                                                                     |
| -------------------- | ---------------------------------------------------------------------------------- |
| `complete`           | claim → run → done: the ticket ends `done`, its session too, and the file is there |
| `question`           | the session parks on `askHuman`, is tagged `ask`, and finishes once answered       |
| `limit`              | the turn budget runs out, the person is asked, and the session parks suspended     |
| `workspace-continue` | a workspace another hand left dirty is asked about; continuing keeps their file    |
| `workspace-discard`  | the same question answered `discard` resets the clone before the run               |

`limit` carries its budget on the ticket: the runner sends the case's `maxTurns` with
`ticket.ticket.add`, the claim copies it onto the session, and the session's own ceiling wins over the
deployment's. So the case reaches its limit on any deployment, whatever `agent.agentDispatch.maxTurns`
says — the config is only the fallback for a ticket that names none.

## The workspace is one directory, and it is not this machine's

A copilot account works in `workspaceRoot` from the deployment's rc — `/var/lib/blong/workspaces`,
the same directory for **every** ticket. That is why a case can set the workspace up before its run
and look at it afterwards, and why each case that writes there has a `teardown`: what one run leaves
behind is what the next ticket starts from.

The host commands run over `ssh`, as the user the workspace belongs to (`--host`, default
`copilot@nuc`). A case's steps are:

- `prepare` — before the ticket exists, so it can dirty the workspace or switch its branch;
- `verify` — after the session settles, and its output must contain `expectIn` for the case to pass;
- `teardown` — always, including when the run failed or timed out.

These two cases prove the workspace and the harness: the claim's own workspace question fires only
where the worker can see the directory, which is the local branch of the claim — a copilot account's
`workspaceRoot` is taken as given (`T-956`).

`{workspace}` and `{ticketId}` are filled in before a command runs. `{workspace}` is the case's own
`workspace:` for `prepare` (nothing has claimed a ticket yet, so the session row cannot name it) and
the session's `workspacePath` for `verify` and `teardown`.

## Editing a case

A case file is a ticket body with a small front matter block:

```text
---
case: complete
about: one small change and a summary
expect: done
expectIn: hello from the scenario   # optional: what `verify` must print
answer: blue                       # optional: what the runner answers when the session parks
maxTurns: 10                       # optional: the budget this case expects the deployment to have
timeoutMs: 900000                  # optional: how long the runner watches
host: copilot@nuc                  # optional: where the workspace is
workspace: /var/lib/blong/workspaces  # optional: named before a ticket exists
prepare: printf 'stale\n' > {workspace}/scenario-stale.txt   # optional
verify: cat {workspace}/scenario-hello.txt                   # optional
teardown: rm -f {workspace}/scenario-hello.txt               # optional
---

# The ticket body, which is the model's instruction
```

`expect` is the session status the run must end in: `done`, `failed` or `suspended`.

## How it reaches the deployment

Two channels, both `blong-dev`'s:

- **tickets** through the gateway — `blong-dev call --server ticket ticket.ticket.*`;
- **the session** through `blong-dev sql --database blong-agent`, because the deployment's
  `blong-dev` login carries no `agent.*` capability: every agent method answers "Authorization
  denied" to it. The answer a case gives is offered to `agent.answer.receive` first and written as
  the `agent_answer` row the chat adapter would write when the gateway refuses, so the deployed
  worker's own tick still performs the resume.

Where the account is granted `agentSessionFind`, `agentEventFind` and `agentAnswerReceive`, the
gateway path takes over with no change to the cases.
