---
name: blong-agent
description:
    Work the reusable `realm/blong-agent` — a ticket-running agent realm with a pluggable model
    engine. Covers the engine adapter (step and native modes, vercel/mastra/deepseek/sim accounts),
    ticket claim and lease, the workspace jail and command switch, the askHuman interruption and its
    cold resume, the worker tick, the answer row and the wake-up brokers. Use this skill whenever a
    task mentions an agent, a ticket, an engine account, a checkpoint, a suspended session, or
    resuming a model session — even if the words "realm" or "agent realm" are not used.
---

# blong-agent

`realm/blong-agent` claims one ticket at a time and lets a model work it in that ticket's own
workspace, asking a person when it cannot decide. Read `realm/blong-agent/README.md` first; this
skill is the map of where each idea lives and what to check before changing it.

## Where things are

| Concern                               | File                                                                                          |
| ------------------------------------- | --------------------------------------------------------------------------------------------- |
| The one namespace and its settings    | `orchestrator/agentDispatch.ts` (plus the port's `start()`/`stop()` and the tick interval)    |
| Claim, release                        | `orchestrator/ticket/agentTicketClaim.ts`, `agentTicketRelease.ts`                            |
| The loop, both modes                  | `orchestrator/session/agentSessionRun.ts`                                                     |
| Tool definitions, the tool boundary   | `orchestrator/tools.ts`, `orchestrator/session/agentToolRun.ts`                               |
| The question and the wait             | `orchestrator/session/agentQuestionAsk.ts`                                                    |
| Chat routing and replies              | `orchestrator/chat/agentChatReceive.ts`, `orchestrator/channelSender.ts`                      |
| Suspend, resume                       | `orchestrator/session/agentSessionSuspend.ts`, `agentSessionResume.ts`                        |
| Answers, wake                         | `orchestrator/answer/agentAnswerReceive.ts`, `agentAnswerWake.ts`                             |
| The wake subscription                 | `orchestrator/agentDispatch.ts` `ready()` + `adapter/notify.ts` (`notify.sub.watch`)          |
| Recovery                              | `orchestrator/recovery/agentRecoveryScan.ts`                                                  |
| One pass                              | `orchestrator/worker/agentWorkerTick.ts`                                                      |
| The engine instance and its accounts  | `adapter/engine.ts` (implementation in `core/blong-gogo/src/adapter/server/agent.ts`)         |
| The ticket pool                       | `adapter/task.ts` + `adapter/task/` (`task.pool.reset` is the fixture's own verb)             |
| The workspace root and command switch | `adapter/workspace.ts` + `core/blong-gogo/src/adapter/server/workspace*.ts`                   |
| Persistence                           | `adapter/db/` — sessions, checkpoints, answers, events                                        |
| The gateway surface                   | `gateway/agent/*.ts` (authenticated by default; `auth: false` opts out)                       |
| Session export                        | `orchestrator/session/agentSessionExport.ts`, `gateway/agent/agent.session.export.ts`         |
| Engine event read (SDK)               | `core/blong-gogo/src/agent/agentCopilot.ts` (`copilotSessionEvents`), `engine.session.events` |
| Renderer (shared server + CLI)        | `core/blong/copilotSession.ts` (`@@D-1263`)                                                   |
| Export CLI and state directory        | `tools/blong-dev/src/commands/session.ts`, `tools/blong-dev/src/session/stateDir.ts`          |
| Portal download button                | `meta/model/agentSessionModel.ts` (`selectionMode: 'single'`, `download: true`)               |

## Assigning a ticket to a host

A ticket is offered to a host by the `plan-host:<host>` tag — written in the portal's chips field,
or as a label on GitHub, which the ticket realm's pull carries in as a tag. **A worker is a
`kind: copilot` account** in `agent.engine.accounts`: each account alias is one runtime host, one
worker identity, and the value `plan-host:` names. `agentWorkerTick` asks `engine.account.list` for
the accounts and runs one pass per copilot account, so several runtime hosts can run as separate
workers in one process, while an explicit `workerId` or `engineAccount` narrows a call to one
worker. The deployment's `agent.agentDispatch.engineAccount` is the default a Slack conversation or
non-ticket session opens with, not the worker identity. A pod name is not an identity — it changes
with every rollout, so a claim written under it matches no worker and a session parked by it is
never resumed. The alias reaches a session's commands as `BLONG_HOST` (exported beside
`BLONG_CHANNEL_*`, or served on the session's socket for a native engine), which is what makes
`blong-dev plan init` and `plan claim` write the tag the worker looks for. A worker starts only
tickets in `todo`: one carrying its own `plan-host:<account>` tag is offered to it, one with no
`plan-host:` tag at all is unassigned and offered to any idle worker, and one carrying another
host's tag is left alone. A deployment that keeps another pool (a test's `agent-test`, a non-plan
ticket type) names `ticket.tagName`, which is required beside host eligibility. A worker with no
account has no identity and claims nothing (`@@D-1236` `@@D-1270`).

A ticket may also carry the chat channel its work belongs to (`platformName`, `accountAlias`,
`conversationId`); a plan's ticket gets it from `plan init`, and the session the worker opens asks
its questions there instead of the fallback channel (`@@D-1136`).

The worker tick decides whether to take it:

- **Busy or peak refuses the start.** A session of this host in `running` or `awaiting` and fresher
  than `busyTtlMs` is work in progress; a `suspended` session, or a stale `running` one a killed
  process left, is not — recovery owns that row. `peakHours` on the engine account is the provider's
  calendar, read in the account's own timezone. Both are refusals, not failures: the work waits for
  this host.
- **The hold is renewed while the work runs.** Every `heartbeatMs` the run touches the session's
  `lastActivityAt` — the column "busy" reads, so a tool call longer than `busyTtlMs` does not let
  the host look idle — and extends the ticket's lease with `ticket.ticket.renew`, which only the
  holding worker may call. A **parked** session is not busy by design, so the tick renews this
  host's `suspended` sessions' leases before it claims: a question waits for a person without a
  second host starting the same ticket. A finished run clears the timer and `unref`s it.
  (`@@D-1121`)
- **An expired lease goes to review.** After the parked renewals and before the claim, the tick runs
  `ticket.ticket.expire`: every lease past its expiry moves to `review` with the `expired` tag and
  the holder cleared, so the next worker never silently takes over work that may have stopped
  halfway. Starting work claims the ticket and clears `queued`, `error` and `expired`; a failed run
  leaves `error` on the ticket in review the same way (`@@D-1144`).
- **The wait is a tag.** A refused pass reads the pool without writing (`task.next.peek`, the same
  candidate query a claim makes) and adds `queued` to the ticket it would have taken, then announces
  `agentTicketQueued`. The claim deletes the same tag, so `queued` means "this host may not start
  yet", never "running". A tag edit moves the ticket's `updatedAt`, so the mark puts it back in the
  pool's order rather than holding its place.
- **The start prompt is deployment text.** `ticket.prompt` carries `{ticketId}`, `{ticketTitle}` and
  `{ticketUrl}`; with no template the ticket's description is used. The sentences that name
  `blong-dev plan claim` belong to the harness that deploys the realm, not to the realm itself.
- **The account's GitHub login is the assignee.** `engineAccountCheck` answers `githubLogin`, and
  `blong-dev plan claim` writes it to the ticket; the claim itself does not.
- **A prompt on a reviewed ticket is work.** `agent.session.prompt` takes the ticket's lease and
  moves it to `inProgress` before the run — a `review` ticket holds no lease, and without one the
  pool could hand it to another worker while the run is going, whose claim would see the previous
  session `running` and open a second one beside it. `ticket.ticket.claim` therefore accepts a
  `review` ticket for a _named_ claim; the pool (`ticket.next.claim`) still never hands one out, and
  a named claim refuses a lease that has expired so the ticket reaches review first (`@@D-1236`).

The card a person reads this on is the ticket realm's: its Open page mounts `ticket.session.list`
over `agent.session.find` (`src/pages/ticketSessionsPage.tsx`), and the session's own status bar
opens the `ticket.ticket.open` page its ticket names (`useAction(page, 'page')` in
`core/blong-browser`). That factory caches the component it binds per ticket id — a new closure per
call is a new component type on every render, and `ComponentWidget` would remount the card before it
drew its rows.

## Rules that are easy to get wrong

- **An orchestrator cannot inject its `db` handlers by bare name.** Prefix the adapter whose
  namespace differs from the method's: `handler: {'db/agentSessionAdd': agentSessionAdd}`. The
  prefix is only needed there — `taskNextClaim` and `workspaceRepoWrite` name their own adapter
  already. (`@@F-654`)
- **A JSON column may come back already parsed.** Read a transcript through `agentHistory` in
  `orchestrator/tools.ts`; `String(parsed)` is `[object Object]`. (`@@F-655`)
- **Two writers, one checkpoint sequence.** The question path writes a pending checkpoint while a
  step is parked, so the run takes the next sequence from the table, not from a counter in memory.
- **A resume lifts the suspension before it runs.** `agentSessionRun` refuses a suspended session it
  was not given an answer for, so `agentSessionResume` sets the row to `running` first.
- **The claim asks the engine account for its mode.** Defaulting to `step` silently runs a native
  account through the step loop.
- **A session belongs to a host.** Resume and wake compare `workerId` with the worker's identity —
  the engine account, not `$HOSTNAME` (`@@D-1236`); a lookup by session should name the worker too.
  (`@@F-656`)
- **The wake subscription belongs to the orchestrator, not to the adapter.** `agentDispatch` opens
  it in `ready()` through `notify.sub.watch` and dispatches `agent.answer.wake` itself; the adapter
  only carries the channel, and a forwarding adapter method must not come back. (`@@T-816`)
- **The pending checkpoint goes in before the question.** Writing it after the ask makes the
  interruption safe only while the asker survives.
- **A channel follows the session that last spoke.** Announcements, questions and chat replies stamp
  the session's `channelKey` and `channelSentAt` through `orchestrator/channelSender.ts`;
  `findOpenChatSession` picks the newest open session by `channelSentAt` (falling back to
  `lastActivityAt`/`createdAt` for legacy rows) without a `source: 'chat'` filter. A ticket or plan
  execution session that announced owns the channel, and a closed session is never revived
  (`@@D-1375` `@@D-1376` `@@D-1377`).
- **Plan provenance edits re-sign the entry.** `plan init`, `plan sync` and `plan release --remove`
  rewrite the provenance sentence through `memoryEdit.rewriteEntryBodies`, which re-renders and
  re-signs each touched entry so its `sha256:` digest stays valid (`@@D-1374`).

## Running it

```bash
cd realm/blong-agent
blong ./index.ts upgrade                      # schema
blong ./index.ts dev                          # developer loop
CI=1 blong ./index.ts integration             # the groups; exits on its own because integration.exit is isCI()
```

The groups are `test.agent.ticket`, `test.agent.session`, `test.agent.workspace`,
`test.agent.recovery`, `test.agent.native`, `test.agent.copilot` and `test.agent.feed`, wired in
`config.integration.watch.test`. The sim accounts (`local`, `asking`, `slow`, `native`, `parking`,
`chat` and `peak`) make the whole loop runnable without a model key; `peak` is always inside a peak
window, which is how the refusal is tested against the real calendar arithmetic. `questionMethod`
and `replyMethod` point at `test.agent.question.echo` there, because neither the chat realm nor a
person is a child of the integration run.

`byok.test.ts` is the isolated end-to-end entry: it starts the real `copilot-runtime` against a
scripted BYOK simulator and the chat realm's Slack simulator, in a temporary repository, state
directory and MySQL database, and runs `test.agent.byok` from the trailing `byok` intent through the
whole plan lifecycle. It needs the runtime binary (resolved from `COPILOT_RUNTIME_BINARY`, the
installed harness, or the SDK prebuild); where none is present it skips with an explicit reason
outside CI and fails in CI. See the
[isolated BYOK lifecycle](../../../realm/blong-agent/README.md#the-isolated-byok-lifecycle) for the
stage, scenario turns and guarantees.

Session export has two read paths (`@@D-1264`): the portal calls `agent.session.export`, which reads
the runtime's event log through the Copilot SDK (`engine.session.events` → `copilotSessionEvents`,
reusing an open session or resuming only to observe), while `blong-dev session list|export` runs on
the host that holds `COPILOT_HOME/session-state/<engineSessionId>/` and reads `events.jsonl` and
`workspace.yaml` directly. Both call `copilotSessionMarkdown` from
`@feasibleone/blong-fn/copilotSession`. Only native `copilot` sessions have that JSONL log;
step-engine sessions are refused with `agentSessionExportUnsupported` (400) and a missing row is
`agentSessionNotFound` (404). The Agent sessions browse table selects a row and enables the
`Download markdown` toolbar button (granted as `agentSessionExport` in `agentManage`,
`agentMaintain` and `agentView`).
