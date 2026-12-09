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
| `complete`           | claim → run → release: the session ends `done` and the file is there               |
| `plan`               | a plan ticket is claimed, worked and released with `blong-dev plan`: ends `review` |
| `question`           | the session parks on `askHuman`, is tagged `ask`, and finishes once answered       |
| `limit`              | the turn budget runs out, the person is asked, and the session parks suspended     |
| `workspace-continue` | a workspace another hand left dirty is asked about; continuing keeps their file    |
| `workspace-discard`  | the same question answered `discard` resets the clone before the run               |

## A case is its task, and a plan case is its plan

A case body is what the ticket carries, and nothing more: the sentences that say _how_ to work it —
which skill to read, which `blong-dev plan` command claims and which releases — belong to the
deployment's `ticket.prompt` for that type, because a harness without this realm serves the same
case the same way. So a task case states the work and stops.

`plan` is the exception in shape and not in rule. Its body **is** a plan document in the
[blong-plan](../../../../.github/skills/blong-plan/SKILL.md) format, its front matter says
`ticketType: plan` so the deployment sends the session at the plan commands, and the task line with
its `· area:` is what `blong-dev plan release` counts before it moves the ticket. `claim` rebuilds
`plans/scenario-plan/plan.md` from the ticket and puts the ticket in progress, `memory close` ticks
the box through the entry the task links, and `release` moves the ticket to `review`.

The plan is written the way an approved one reads — `<!-- prettier-ignore -->` above the list, and
the task as a link to a committed memory entry (`T-961` in the agent realm) rather than a title with
its detail underneath — because that is the shape a person approves and a session claims. The entry
is committed, so the workspace clone has it after a pull, and closing it there is what the release
counts. A plan that carried unlinked task lines would need `plan tasks --apply` first, which is a
step an approved plan never takes.

The case's `prepare` deletes `plans/scenario-plan` first, because a second run would otherwise meet
`plans/scenario-plan/plan.md already exists` — the folder is gitignored, so the workspace clean
below leaves it alone. The workspace check comes _before_ a run, so a close the previous run left in
the clone's memory file is offered back as a change like any other.

`complete` and every case that ends a session expect the ticket in **`review`**, not `done`: a
release hands the work to a person, because review feedback, a pull request or a push is a decision
the session does not take (`@@D-1141`). A case says where it expects the ticket with `expectState`,
which is read from the ticket after the run — the session's own status is what the model claims, the
ticket's state is the effect on the board.

`limit` carries its budget on the ticket: the runner sends the case's `maxTurns` with
`ticket.ticket.add`, the claim copies it onto the session, and the session's own ceiling wins over
the deployment's. So the case reaches its limit on any deployment, whatever
`agent.agentDispatch.maxTurns` says — the config is only the fallback for a ticket that names none.

## Every run starts from a known tree

Before a case creates its ticket, the runner lists what `git status --porcelain` reports in the
workspace and offers to clean it — `git reset --hard` and `git clean -fd`, no `-x`, because the
ignored files are the installed dependencies a clone would have to fetch again. `--yes` accepts the
offer; answering no keeps the tree and warns that the run starts on top of changes it did not make,
which is why a scenario that writes one file can look wrong without anything being wrong.

The offer comes **before** a case's `prepare`: `workspace-continue` and `workspace-discard` dirty
the tree deliberately, and a check after their preparation would ask about work the case had just
made. The workspace is the one the newest session of the host worked in, so a case needs no
`workspace:` to be checked — naming one overrides it, for a case that runs before anything has
claimed a ticket.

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

These two cases prove the workspace and the harness. On a copilot account the realm never sees that
directory, so the workspace is read and decided about by the runtime's own hooks: the session-start
hook in `.github/blong-hooks` surveys the tree on the host and tells the model what is already
changed, and the realm's `PreToolUse` gate asks the person before the session's first tool call — a
read included, since a read shows a modified file. The folder is handed to the session by name
(`agent.agentDispatch.hookDirectories`), not discovered, so nothing is loaded for a person working
in this repository.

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
