# Todo — realm/blong-agent

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`realm/blong-agent`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-585 — Write the blog post for the agent realm

> _2026-10-31 · realm/blong-agent · open · sha256:15760373cb1b_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

Optional: a blog post once an engine has answered a real question with a real key.

### T-594 — Engine results carry no token usage

> _2026-11-01 · realm/blong-agent · open · sha256:371f6e20f468_

The engine result types carry no usage, so a session cannot report tokens in or out and the stats
command can only show turns, steps, tool calls and history size. Add an optional usage object with
input and output tokens to the step and the session result, write it per step on the checkpoint and
aggregate it on the session, and let a harness that does not report it leave it null rather than
guess.

A native copilot run does report something the header throws away: every tool result's
`toolTelemetry.metrics` carries `context_current_tokens` and `context_token_limit` (15461 of 655360
in the tour run, session 784d3115), so the context cell has a real number available from the
telemetry the realm already stores, while tokens in and out still need the usage object. Read the
metrics from the tool-result payload before inventing a second source.

### T-595 — prune and restart are the compaction levels still unwired

> _2026-11-01 · realm/blong-agent · open · sha256:146a2791970c_

The survey that produced the compaction levels, kept for the parts that are not the default.
Summarising is the default level and is wired with the MVP (@@D-728). What is left is `prune`, the
AI SDK `pruneMessages` plus `prepareStep`, a transient trim of reasoning and old tool calls that
leaves the checkpoint untouched and costs no model turn; and `restart`, which is a step ceiling, a
commit of the workspace and a successor session whose opening prompt carries the last answer and the
commit summary, so the code state is the context. The engine-native routes stay unused for reasons
that do not change: Mastra needs `@mastra/memory`, which is not installed, and a stored thread that
a one-shot step engine never keeps, and the DeepSeek harness compacts through a plugin its own
`cordis.yml` composes in the home the container mounts, with no knob in the SDK client.

### T-596 — Compaction levels ship unwired in the MVP

> _2026-11-01 · realm/blong-agent · open · sha256:7da5297c12bb_

The persona table carries `compaction`, `compactionTokens`, `compactionKeep`, `compactionModel` and
the session carries `compactedAt` and `compactionCount`, but no handler writes them:
`agentSessionCompact` is not written, so every level behaves as off. Summarising is the default
level and the one to build first (@@D-728): at the threshold, condense the transcript up to the last
kept turns, write the next checkpoint with the summary at its head, and count the crossing on the
session. The threshold has to be estimated locally from the transcript until the engine result
carries usage (@@T-594).

### T-745 — a dispatched error loses its code, leaving only the message

> _2026-11-20 · realm/blong-agent · open · sha256:a684730ecc54_

The same refusal reaches a caller in two shapes: in-process the declared error travels with its code
(`agentWorkspaceMissing`), and over a dispatch only the rendered message does
(`Workspace /srv/elsewhere/T-1005 is not on this host`). A client cannot branch on a code it does
not receive, so check whether a dispatched error is meant to keep its code, and either carry it in
the payload the dispatcher returns or state in the error docs that a cross-service caller reads the
message. Found while running `blong realm/blong-agent/index.ts dev integration`, where the ticket
group's assertion on `failure.code` fell through to the message; the assertion is now
case-insensitive rather than fixed at the cause.

### T-812 — The recovery group's refused-session step fails on its own

> _2026-11-24 · realm/blong-agent · open · sha256:8a1e3a2cbf26_

`test.agent.recovery` fails at `aRefusedSessionIsPurgedAndItsTicketClosed` while every other group
in the realm is green, and it fails the same way with the feed group removed from the watch list, so
it is not a side effect of that work. It is also why the package's whole test run is red:
`node --run ci-test` reports 163 of 164, and the one failure is this step, reported twice because
`test/lukaot.reach.test.ts` drives the same integration suite.

The assertion is precise: the session ends `suspended` where the step expects `failed`. So the tick
ran a call with an account that cannot answer, the engine parked instead of refusing, and the
recovery scan - which is what the step says should have purged the session and closed its ticket -
treated a suspended session as one to keep. Decide which is right before changing anything: a
missing account is a refusal (the session fails and the ticket goes back), and a suspension is what
a question to a human looks like, so either the engine adapter should not park when the account is
missing, or the scan's rule is wrong about which suspensions it may purge. Then fix the half that
the reasoning names and put the group back in the watch list.

### T-818 — A manual trigger cannot seed its own task, because the ticket pool has no gateway surface

> _2026-11-25 · realm/blong-agent · open · sha256:db18617c5afd_

A manual trigger cannot give the run a task of its own: `agent.ticket.claim` is reachable through
the gateway, but the pool it takes from is the realm's in-process fixture (`adapter/task/`, with
`task.pool.reset` and `task.ticket.edit`), and the gateway serves only the methods its own layer
validates — `task.*` has no validation and answers `Not Found`, while a plain body is refused
earlier with `gateway.mleUndecoded` because the route requires no auth. So `scripts/runTask.sh`
claims the first free ticket and sends the task as `agent.session.run`'s prompt, which means the
session row is named after the fixture's ticket rather than after the task, and five runs exhaust
the pool until the backend restarts. One of three things fixes it: a gateway validation for the
pool's two write methods, gated to `dev` so a deployment never exposes a fixture; a `blong-dev` verb
that dispatches into the running process rather than over the gateway; or the pool becoming the real
`blong-task`-backed component the adapter's header promises, where a ticket is a row a person can
write. The third is the one `D-707` is aiming at; the first is what makes this script readable until
then.

### T-829 — Remove what the retired chat deployment left behind once the agent release has run once

> _2026-11-25 · realm/blong-agent · open · sha256:5261fcb43789_

The chat _deployment_ is retired by this change: `.github/deployments.json` names `agent` instead,
and the chat CR is deleted as part of the cut-over the agent README describes. What stays behind is
dead weight a reader has to reason about — `common/config/rush/deploy-chat.json`, the committed
`realm/blong-chat/system/kustomize` tree together with its three lines in the kustomize workflow
(the path filter, the build list and the drift loop), and the `realm/blong-chat` release-please
entry with its manifest row. They are kept because a revert is cheap while the new deployment is
young: naming `chat` in the map again and re-applying the old tree from the CR restores the old
deployment without a code change. After a first release that goes through without an incident,
remove the four together — the scenario, the tree and its CI lines, the release entry and its
manifest row — in one commit, and say in it that the chat deployment no longer exists, because a
tree nobody regenerates is how a stale object reached a cluster before (`@@F-751`).

### T-835 — The recovery group purges a session other than the one it suspended

> _2026-11-26 · realm/blong-agent · open · sha256:4773ab576c08_

`realm/blong-agent`'s `test/lukaot.reach.test.ts` fails deterministically with
`aRefusedSessionIsPurgedAndItsTicketClosed`: the session it suspended reads `suspended` where the
group expects `failed`, while the `purged >= 1` assertion beside it passes — so a recovery scan
purged some other session and left this one waiting. It passed earlier in the same session (293/293)
and the code this change touched — `bin/` of `realm/blong-kustomize`, `core/blong-lib/secret.ts`,
`cli.ts` and the generated trees — is not in the path the group drives (`taskPoolReset`, two
`agentWorkerTick` calls, `agentSessionSuspend`, `agentRecoveryScan`). Two suspects worth ruling out
before reading the group again: the development database now holds sessions from repeated runs, so
`agentRecoveryScan` may choose a different candidate; and `rush update` moved something in the
worker's dependency graph. The next step is to run the group against a fresh `blong-agent-kalin`
database and, if it passes there, make the group name the session it purges rather than counting.

### T-851 — A ticket browse page must open a new session on top of an issue

> _2026-12-02 · realm/blong-agent · open · sha256:6f624537b422_

The pieces the ticket-initiated session needs are in place: `agent.session.start` accepts `ticketId`
and `ticketTitle`, records `source: issue` (so the run never tries to release a GitHub issue through
the task adapter), and answers an already-open session for the same issue instead of opening a
second one. The chat widget also accepts `ticketId` and `ticketTitle` props and shows the reference
above the transcript, and `agent.session.prompt` is the detached follow-up the composer uses.

What is still missing is the ticket side and the pre-fill wiring: a ticket browse page (a GitHub
issue with the `plan` tag and without `plan-claimed`), a toolbar button that opens
`component/agent.session.new` with `value: {session: {ticketId, ticketTitle}}`, the chat widget's
`params` binding the resolved reference into those props, and a draft prompt carrying the ticket
reference into the composer. `subjectObjectNew` spreads a supplied `value` over its empty default,
so the New page itself opens pre-filled. The ticket id must also be a safe workspace key: the
workspace adapter refuses a path separator in it, and a local account prepares the directory under
that name. The actual claiming stays in the skill, not the UI.

### T-852 — An ad-hoc session ignores personas and has no engine-account list

> _2026-12-02 · realm/blong-agent · open · sha256:2e4fd0d1eee1_

`agent.session.start` stores a `personaId` when one is given, but the run does not apply the
persona's instructions, tool list or ceilings, so an ad-hoc session always uses the realm defaults.
Either resolve the persona the way `agent.chat.receive` does and pass its instructions and tools to
`agent.session.run`, or drop the parameter until a persona picker exists.

The composer also asks for an engine account by hand (`nuc`, `minisforum`) because no route lists
the accounts a deployment configured. An `engine.account.list` method in the engine adapter with a
gateway validation would let the model render a dropdown; the alternative is a model field whose
default comes from configuration.

### T-853 — The Open page's composer cannot answer a suspended session

> _2026-12-02 · realm/blong-agent · open · sha256:dd411885cadc_

The Open page's composer sends a follow-up with `agent.session.run`, which refuses a suspended
session because a suspension is a question waiting for an answer. The transcript shows the question
card, but the composer has no way to answer it: the prompt id lives on the checkpoint and the
composer would have to read it and dispatch `agent.answer.receive` instead of `agent.session.run`
when the live status is suspended. Until then the page shows the realm's refusal, which at least
names the state.

### T-854 — A thinking model's reasoning_content is not passed back, so a long native run fails

> _2026-12-02 · realm/blong-agent · open · sha256:7466ea15894d_

A native run on the nuc account (model `deepseek-flash` through the copilot runtime) died two
minutes in with `400 The reasoning_content in the thinking mode must be passed back to the API`. The
row went `failed`, the transcript kept the work done until then, and nothing in the realm's own code
failed: the provider refuses the next turn because the runtime did not echo the previous turn's
`reasoning_content` back with the conversation. A run of the same prompt on the same account had
completed earlier, so a model or runtime that switched into a thinking mode is the plausible cause.

What the provider's own documentation adds, checked 2026-12-02: for `deepseek-flash` thinking
is **enabled by default** at effort `high`, the toggle is a request-body parameter the runtime would
have to send (`{"thinking": {"type": "disabled"}}`, alongside `reasoning_effort`), and for any
request that carries `tools` the `reasoning_content` of every earlier turn must be passed back "even
for turns where the model did not perform a tool call", or the API answers 400. So the trigger is
not a model that sometimes thinks: every run through a BYOK runtime thinks, and the error appears
when one turn's reasoning does not survive into the next request — most likely a turn whose
reasoning was empty and which the runtime dropped rather than sent as an empty string.

Retried 2026-12-02: the same prompt on the same account ran twice without the error. A new session
took four minutes, 35 turns and 54 tool calls and finished the change; a follow-up prompt on that
session resumed the runtime transcript and opened PR #335 (rebased, force-pushed, linted). Neither
turn failed, so the failure is intermittent rather than deterministic, and a resumed transcript of
that size is not enough to provoke it on its own.

Two consequences worth knowing. A thinking model makes long sessions fragile here, so a big session
is a bad test of the realm's own behaviour until the runtime carries the reasoning back. And the
failure is invisible to the feed — the run reports no `status` event when the engine throws — which
is why the page now asks `agent.session.get` every ten seconds while a run is live (`@@D-1057`).

Retrying the same session repeated the work (30 turns, 60 tool calls in the metric) and then stalled
inside a model call: no telemetry for twenty-five minutes, the row still `running`. The account
declares `timeoutMs: 600000`, and the runtime answered nothing at the ten-minute mark, so the SDK's
own timeout is not a bound a deployment can rely on. A run that hangs holds its session: the page
shows `running` and offers no retry, which is correct given a row that never said otherwise.

Since 2026-12-02 the kind subscribes to the runtime's own `session.error` and writes it into the
run's events as `error`, with a `note` to the live feed: the provider's message, `errorType`,
`providerCallId` and status are what a later effort acts on, and a run that went idle after a
refusal no longer looks like one that had nothing to say.

### T-855 — Use the SDK's turn and idle events instead of inferring turns from text

> _2026-12-02 · realm/blong-agent · open · sha256:ab270b737c00_

The copilot SDK 2.0.1 emits turn-level events the adapter ignores, and two of them would let the UI
stop guessing: `assistant.turn_start` and `assistant.turn_end` mark every model call, and
`assistant.idle` says the run is between them. Reporting `turn_start` as a `status` event would make
turns exact instead of the "text after a tool result" rule the projection and the page both carry
(`@@D-1055`), and a stalled run would show a turn boundary where it stopped rather than one long
silence. `session.compaction_start`/`session.compaction_complete` would let the transcript say that
a compaction happened instead of the reader inferring it from a shorter history.

The change is not made yet because it has to land in three places at once or it double counts:
`agentCopilot`'s event subscriptions, `agentMetricProject` (which counts a turn per
`status: running` today), and `sessionMetrics` on the page (the same rule). The safe shape is a
`turn` kind of its own that both reducers count _instead of_ the heuristic when one is present, and
the heuristic stays for runtimes that send no turn events. Worth doing on a runtime that does not
hang mid-run, since the event stream is also how the evidence would arrive.

### T-952 — Decide how the agent host reaches a plan sync without secrets

> _2026-12-08 · realm/blong-agent · open · sha256:c049b8540363_

The plan's tasks were ticked locally on nuc and reached the board only in a later session, because
`blong-dev plan sync` needs `.blong_callrc`, the runtime host had none, and the copy of the user's
file that was placed at `/var/lib/blong/workspaces/.blong_callrc` and `/var/lib/blong/.blong_callrc`
fails at load: its values are sealed and `BLONG_MASTER_KEY` is not set on that host.

Three ways out, and the choice is a security one rather than a technical one: copy the master key to
the host, which opens every sealed value there including the deployment's database password and
GitHub token; write a narrow rc with only the caller's credentials in plain text, which is one
credential but readable by the model that runs there; or have the realm push the progress itself
through a handler, so no host tooling is needed and the plan file stays the only local state.

Until one is chosen, run `blong-dev plan sync` from a workstation against the ticket, which is what
the current `.blong_callrc` already supports with `plan.tracker: blong-ticket`.

### T-953 — the turn limit covers copilot only

> _2026-12-08 · realm/blong-agent · open · sha256:e8446ddb0afa_

The turn limit is being introduced for the copilot engine only, because it is the engine whose
account carries timeoutMs and whose runs are long enough to need one. The other engine kinds
(vercel, mastra, deepseek, sim) keep running without a limit until the same check is added to them:
the work is to read the accumulated turnCount the metric projection already keeps, compare it with
the limit the account settings declare, and ask the person whether to continue before a run starts.
The copilot implementation is the reference; the deferral is deliberate so a limit cannot silently
stop work on an engine whose turn accounting has not been checked.

### T-955 — the harness account cannot call any agent method on the deployment

> _2026-12-08 · realm/blong-agent · open · sha256:9723622432ac_

The scenario harness reaches the deployment's agent state through blong-dev sql, because the
blong-dev login on chat.feasible.one is refused every agent method: agent.session.find,
agent.session.get, agent.event.find, agent.answer.receive and agent.worker.tick all answer
Authorization denied, so the gateway path in run.mjs is dead code there and an answer is written as
an agent_answer row instead. The work is to give that login the actions for the session reads and
the answer receive — the harness already prefers the gateway call when it is allowed — and then to
drop the SQL fallback once a run has proved the gateway path end to end.

### T-961 — Write the scenario plan file

> _2026-12-09 · realm/blong-agent · open · sha256:758b69953d31_

The scenario harness runs a plan ticket end to end
(realm/blong-agent/system/scenario/cases/plan.md), and the plan claims this entry as its only task.
Write scenario-plan.txt in the workspace holding exactly one line, "the plan was executed", and
change no other file. The entry exists so an approved plan has a task a person can read the detail
of: the plan the ticket carries links to it, the box in the plan is the same box memory close flips,
and plan release counts it before it hands the ticket to review. Close it with blong-dev memory
close once the file is written; a run that closes the ticket without closing this leaves the plan
saying the work is unfinished.

## Done

### T-530 — Approve the blong-agent plan before its tasks are created

> _2026-10-31 · realm/blong-agent · done · sha256:d0a378f66f91_

The plan ([#299](https://github.com/feasibleone/blong/issues/299)) is written and lint-clean, and
the five shape defaults it records were never confirmed because the requester was away. Approving or
overturning the engine scope, ticket ownership, the chat answer seam, the database mailbox and the
workspace capability comes first; then each checklist item becomes a todo entry pointed at its
package and gains its id in the plan, and the eight decisions under cross-cutting move to
realm/blong-agent. Nothing in the plan is implemented yet.

the six shape questions were answered; the plan
([#299](https://github.com/feasibleone/blong/issues/299)) is approved and its 55 items are tracked
as T-531 to T-585

### T-531 — Scaffold realm/blong-agent with kukum realm add

> _2026-10-31 · realm/blong-agent · done · sha256:c12bb99a5b7d_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`kukum realm add --subject=agent --target=./realm/blong-agent`, then slim it to a server-only realm:
drop the entity tables, models, fixtures, Storybook and browser entry the template brings, keep
`server.ts`, `index.ts`, `tsconfig.json`, `eslint.config.mjs`.

### T-532 — Register the agent package in rush.json

> _2026-10-31 · realm/blong-agent · done · sha256:b911ce43e565_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`@feasibleone/blong-agent` beside the other realms, appended at the end of the projects array
because Playwright ports derive from the index, then `rush update`.

### T-533 — Write the four agent tables and the ticket pool

> _2026-10-31 · realm/blong-agent · done · sha256:f0d867e52d6a_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`meta/type/schema.ts`, `meta/db/db.ts` (tables at order 500) and `meta/db/*.yaml`: the four tables
of the plan — session, checkpoint, answer, event — plus the fixture pool the task adapter serves
until `blong-task` exists (`@@D-707`). The pool is a TypeScript seed inside `adapter/task/pool.ts`,
not a YAML asset, because a file in `meta/db/` is dispatched as a seed to a merge handler and a
fixture is not one.

### T-534 — Serve tickets from a fixture adapter

> _2026-10-31 · realm/blong-agent · done · sha256:772d471975c8_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`adapter/task.ts`: the pool's stand-in answering `task.next.claim`, `task.ticket.release` and
`task.ticket.edit` over the fixture list, honouring a worker id and an expiry, and answering the
same three methods a `blong-task`-backed adapter will answer later. It extends `adapter.http` with
an unused `url`, because an adapter whose definition never calls `super.connect()` leaves the
platform's `start` pending (`@@F-651`).

### T-535 — Define the agent error layer

> _2026-10-31 · realm/blong-agent · done · sha256:1178a30e93e6_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`error/error.ts` with `agent.taskUnavailable`, `agent.ticketNotFound`, `agent.ticketNotClaimed`,
`agent.sessionNotFound`, `agent.sessionSuspended`, `agent.checkpointMissing`,
`agent.engineUnsupported`, `agent.engineFailed`, `agent.questionTimeout`, `agent.workspaceEscape`,
`agent.workspaceMissing`, `agent.commandDisabled`, `agent.commandTimeout` and
`agent.stepLimitReached`, each with its HTTP status.

### T-536 — Add the agent dispatch orchestrator

> _2026-10-31 · realm/blong-agent · done · sha256:7e805321a1ae_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`orchestrator/agentDispatch.ts`: namespace `agent`, `imports` for the orchestrator groups,
`destination: 'db'`, the activation defaults of the configuration block, and the `start()` and
`stop()` placeholders the worker fills in Group 4.

### T-537 — Write the standalone agent entry point and test loader

> _2026-10-31 · realm/blong-agent · done · sha256:3d2fd4150894_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`index.ts` as a standalone bootstrap — agent plus `testRealm`, `srv`/`login`/`core`/`access` in the
`dev` block, `rpcServer`/`gateway` on port 0 under `integration` — and `index.test.ts` that loads
it.

### T-538 — Move the plan's decisions into the realm's memory

> _2026-10-31 · realm/blong-agent · done · sha256:d6af05c9c48d_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

Every decision filed for this realm moved from `cross-cutting` to `realm/blong-agent`
(`blong-dev memory move`), the superseded ones included, with the realm's `decision.md` index
created.

### T-539 — Verify the agent realm boots with agent and task

> _2026-10-31 · realm/blong-agent · done · sha256:30fadfa81cbc_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`blong ./realm/blong-agent/index.ts` starts and lists the `agent` namespace and the `task` adapter,
`blong-dev lint --files` on the touched files, `blong-dev memory check`.

### T-554 — Write the agent persistence handlers

> _2026-10-31 · realm/blong-agent · done · sha256:ad2f7f8fb46c_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`adapter/db/` handlers for the persistence vocabulary: session add/find/edit, checkpoint
add/last-get, answer add/find/consume, event add/find — reaching the shared pool through
`this.config?.context?.queryBuilder`.

### T-555 — Claim and release a ticket

> _2026-10-31 · realm/blong-agent · done · sha256:9209a017b282_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`orchestrator/ticket/agentTicketClaim.ts` and `agentTicketRelease.ts`: claim through the task
adapter, open the session beside it, keep the lease alive while the session runs, and refuse a
ticket whose workspace is not on this host (`@@D-707`).

### T-556 — Define the agent tool set

> _2026-10-31 · realm/blong-agent · done · sha256:1031091ca221_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`orchestrator/session/agentTools.ts`: the TypeBox tools `readFile`, `writeFile`, `listFiles`,
`runCommand`, `askHuman` and `finish`, and `agentToolRun` — the one place a tool call reaches an
adapter — with `runCommand` refused when the deployment disabled it (`@@D-710`).

### T-557 — Ask the channel once the question is checkpointed

> _2026-10-31 · realm/blong-agent · done · sha256:35eafbfdd81a_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`orchestrator/session/agentQuestionAsk.ts`: write the pending checkpoint **before** the ask, call
`questionMethod` with the thirty-minute timeout, and map a timeout to a suspension. It is also the
handler a native engine's `approval/request` routes to (`@@D-708`).

### T-558 — Run the session loop

> _2026-10-31 · realm/blong-agent · done · sha256:e87697980efa_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`orchestrator/session/agentSessionRun.ts`: the step loop, or the prompt and event stream a native
session reports, a checkpoint and an event per step, the step and tool limits,
`engine.session.close` in `finally`, and `RESOLVED` or `FAILED`.

### T-559 — Suspend and resume a session

> _2026-10-31 · realm/blong-agent · done · sha256:20eaf00b8ede_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`agentSessionSuspend.ts` and `agentSessionResume.ts`: replay the checkpoint for a step session,
`resumeSession` from the stored id for a native one, and append the answer as the tool result of
`pendingToolCallId` before continuing.

### T-560 — Publish a wake-up on Redis and Kafka

> _2026-10-31 · realm/blong-agent · done · sha256:1685cd33a2f5_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

Both brokers are in the cluster, so both are wired. The clients already exist — `adapter.kafka` is a
stream transport over `node-rdkafka` and `adapter.redis` a key/hash/script vocabulary over `ioredis`
— and neither carries a notification: kafka has no `publish` method and redis has neither `publish`
nor `subscribe`. So `adapter/notifyKafka.ts` and `adapter/notifyRedis.ts` are two instances of a
`notify` namespace whose work is the three pieces the transports leave out: a `notify.publish`
handler the answer path calls, a subscription that routes a wake to `agent.answer.wake` (a codec for
kafka's decoded triple, a subscriber loop for redis), and a group id carrying `HOSTNAME` so every
pod sees every wake. A test that needs a broker skips without one (`@@D-709`).

### T-561 — Receive a cold answer and wake its owner

> _2026-10-31 · realm/blong-agent · done · sha256:79b0023e5b15_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`orchestrator/answer/agentAnswerReceive.ts` and `agentAnswerWake.ts`: an idempotent write on
`promptId`, an immediate resume when this host holds the session, `{stored: true}` otherwise, and a
wake path that only looks up a session this host owns.

### T-562 — Scan for a workspace a crashed process left

> _2026-10-31 · realm/blong-agent · done · sha256:aeaf98b02533_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`orchestrator/recovery/agentRecoveryScan.ts`: scan only this host's workspace root, match it against
sessions this host ran, ask the channel to confirm, then resume, purge or leave suspended
(`@@D-705`).

### T-563 — Tick the worker from an interval

> _2026-10-31 · realm/blong-agent · done · sha256:0fef9d01b50c_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`orchestrator/worker/agentWorkerTick.ts` and the dispatch orchestrator's `start()`/`stop()`: inbox
first, then a claim, an unref'd interval with an in-flight guard, and a `stop()` that clears it
(`@@D-704`).

### T-564 — Declare the agent gateway validations

> _2026-10-31 · realm/blong-agent · done · sha256:ca5a06421b8f_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`gateway/agent/` validations for the ticket and session surface with `auth: true`, plus the `.http`
collection for manual play through `blong-dev proxy`.

### T-565 — Verify a simulated ticket runs end to end

> _2026-10-31 · realm/blong-agent · done · sha256:34d39ff2fcb8_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`get_errors` and lint per item, then one hand run of a seeded ticket with a `kind: sim` account,
reading `agent.session.get` and the event log.

### T-569 — Test the ticket claim

> _2026-10-31 · realm/blong-agent · done · sha256:bd0da29063cf_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`testAgentTicket`: the fixture pool hands each ticket to one worker, the lease holds while the
session runs, a release returns the ticket with its terminal status, and a ticket naming a foreign
workspace is refused (`@@D-707`).

### T-570 — Test the session loop

> _2026-10-31 · realm/blong-agent · done · sha256:bc0cc57b33e6_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`testAgentSession`: the sim drives three turns, a checkpoint follows every step, `askHuman` parks
and a scripted answer resolves it, a timeout suspends and closes the engine, a resume continues
without repeating a completed call, and a native-mode session records its engine id and resumes
through `resumeSession`.

### T-571 — Test the cold answer

> _2026-10-31 · realm/blong-agent · done · sha256:d158422e05e9_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`testAgentAnswer`: a cold answer written for a suspended session resumes it on the next tick, and a
duplicate `promptId` is idempotent.

### T-572 — Test the broker wake-up

> _2026-10-31 · realm/blong-agent · done · sha256:d2d9ff6097ff_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`testAgentNotify`: a wake published on the broker resumes a suspended session before its next tick,
a notification for a session this host does not own is ignored, and `kind: none` leaves the tick as
the whole mechanism (`@@D-709`).

### T-573 — Test the workspace jail and a command

> _2026-10-31 · realm/blong-agent · done · sha256:71ea82e6ac70_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`testAgentWorkspace`: the jail refuses an escape and a symlink, rollback restores an edited file,
and a command runs in the ticket directory, is capped and is killed on timeout (`@@D-710`).

### T-574 — Test the chat seam with the real realm

> _2026-10-31 · realm/blong-agent · done · sha256:e82de2aa6b93_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`testAgentChat`: with the real `blong-chat` realm and its Slack simulator as children, `askHuman`
reaches `chat.prompt.ask` and a signed answer settles it — the one test that proves the cross-realm
seam rather than the realm's own method.

### T-575 — Test the recovery scan

> _2026-10-31 · realm/blong-agent · done · sha256:e18215356b5c_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`testAgentRecovery`: confirmation resumes, refusal purges and fails the ticket, no answer leaves it
suspended.

### T-576 — Wire every group and measure coverage

> _2026-10-31 · realm/blong-agent · done · sha256:fccbeb27093a_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

Every group in `config.integration.watch.test`, then `blong-dev test` in the realm and the coverage
number recorded: measured over `adapter/`, `orchestrator/` and `gateway/` from the `integration` run
(20 steps), 94.19% statements and lines, 88.7% functions and 66.14% branches — the branches left are
the failure paths a simulator cannot reach.

### T-577 — Verify the three packages

> _2026-10-31 · realm/blong-agent · done · sha256:1cc8b741adc2_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`blong-dev test` in `realm/blong-agent`, `core/blong-gogo` and `realm/blong-chat`, `blong-dev lint`.

### T-578 — Contribute the k8s objects the realm needs

> _2026-10-31 · realm/blong-agent · done · sha256:5d65d6055591_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

A `k8s` contribution on the adapters and the realm: the gateway Service and Ingress, a writable
workspace volume (a claim, not an `emptyDir`, so a container restart keeps the edits), a second
volume for `dshHome`, resource requests, and the API key from a Secret rather than the rc file.

### T-579 — Put the harness runtime in the image

> _2026-10-31 · realm/blong-agent · done · sha256:46e9bdf5aee7_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

Pin `@deepseek-ai/dsh` beside the client, because the client spawns the binary, and note the extra
process in the container's resource request.

### T-580 — Declare kustomize.deploy in the agent entry

> _2026-10-31 · realm/blong-agent · done · sha256:375713f7a455_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`kustomize.deploy` in `index.ts` (monolith profile, as `blong-chat` does), because the worker and
the methods it calls share one process and one volume.

### T-581 — Verify the tree carries the volumes and the Service

> _2026-10-31 · realm/blong-agent · done · sha256:dca7ac76b7e4_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`blong k8s` writes a tree carrying the volume and the Service, and the `blong-kustomize` tests stay
green.

### T-582 — Write the realm README

> _2026-10-31 · realm/blong-agent · done · sha256:6ea16c09bd30_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`realm/blong-agent/README.md`: the ticket lifecycle, the engine accounts and their two modes, the
request to resume in the channel, the workspace root and command switch, the rc keys, and what a
deployment must give it.

### T-586 — Run the schema upgrade through a process that can reach core

> _2026-10-31 · realm/blong-agent · done · sha256:18c75d0ce57a_

blong ./index.ts upgrade in realm/blong-agent ends with EAI_AGAIN for hostname rpc-core after the
upgrade block names agent, login, core and access, and only three of the four tables exist
afterwards: agent_session, agent_checkpoint and agent_event are created and agent_answer is missing.
The block was added because the failure before it was the same lookup, so the next step is to run
the intent in a shape that keeps those realms in process — likely without the microservice default —
and then re-check SHOW TABLES. The schema itself is written and type-checks, so this is the
application path rather than the definition.

Fixed by remote.canSkipSocket in the default config; upgrade now exits 0 and all four agent tables
exist.

### T-587 — blong-agent still needs the notify adapters and the gateway surface

> _2026-10-31 · realm/blong-agent · done · sha256:7c2306baa263_

Two of Group 4's items are still open and neither can be finished blind. `T-560` wants
`adapter/notifyRedis.ts` and `adapter/notifyKafka.ts`: `notify.publish` on the way out plus a
`start()` subscription that calls `agent.answer.wake`, with the kafka group id carrying `HOSTNAME`
so every pod receives every message. It needs a broker to be honest about, so it should be written
beside a test that runs one of them, not before. `T-564` wants `gateway/agent/` validations with
`auth: true` for the ticket and session surface, plus the `.http` collection that plays through
`blong-dev proxy`; the handlers now answer `agent.ticket.claim`, `agent.ticket.release`,
`agent.session.get`, `agent.session.run`, `agent.session.resume`, `agent.session.suspend`,
`agent.answer.receive`, `agent.recovery.scan` and `agent.worker.tick`, so a validation file per
method follows the shape of `realm/blong-chat/gateway/`. `T-565` is the hand run that proves the
whole loop: seed a ticket in the fixture pool, run the realm under `integration` (the `local` sim
account is configured there and `workerStart` is false, so the tick is called by hand), then read
`agent.session.get` and `agent.event.find` for the three turns.

superseded: the notify adapters and the gateway surface are in place (adapter/notify.ts,
gateway/agent/) and test.agent.notify passes against Redis

### T-588 — Groups 6 to 8 of the agent plan are unwritten

> _2026-10-31 · realm/blong-agent · done · sha256:d354a65f40aa_

Groups 6 to 8 of the plan ([#299](https://github.com/feasibleone/blong/issues/299)) are unwritten:
the eight tap groups (`T-569` to `T-576`), the deployment contribution (`T-578` to `T-581`) and the
docs (`T-582` to `T-585`). The orchestration they test is in place and type-checks, and the realm's
two existing assertions still pass, but nothing has run the loop end to end yet — that is what
`T-570` is for, and it is the first thing to write. The conventions the groups need are already in
the code they call: `workerStart: false` under `integration` means a test calls `agent.worker.tick`
by hand, `engineAccount: 'local'` names the sim account, and the workspace root is per process id so
two runs never share a ticket's files.

superseded: Groups 6 to 8 are written and verified — the six test groups, the coverage number, the
k8s contribution and the docs

### T-589 — The resume step of test.agent.session reports resumed false

> _2026-10-31 · realm/blong-agent · done · sha256:f6cffe80b035_

The third step of test.agent.session, anAnswerResumesASuspendedSessionExactlyOnce, fails at its own
assertion: agent.answer.receive answers stored true but resumed false. The precondition is that the
session row reads suspended and its workerId equals this host at the moment the answer arrives, and
the step asserts the suspended status just before it, so the cause is one of two things to check in
that order: whether agent.session.get answers the row with the id it was handed after
agentSessionSuspend edited it, and whether the session the step picks when the pool has no third
ticket is the one it suspended. The other two steps pass: a tick claims, runs three scripted turns,
writes a checkpoint per step and two tool events, and an answered question continues the loop. Add a
probe in the step that reads the session through agent.session.get immediately before
agentAnswerReceive and asserts its status and workerId, so the next run names which of the two it is
instead of guessing.

Cause was test data, not the precondition: the check reported already-stored because the prompt id
was a literal reused across runs. A per-run prompt id and a both-shapes transcript reader made all
four steps pass.

### T-590 — The agent plan's remaining work, in the order to take it

> _2026-10-31 · realm/blong-agent · done · sha256:2b8c667c4589_

What is left in the plan ([#299](https://github.com/feasibleone/blong/issues/299)), in the order it
should be taken. First `T-574`, the chat seam: the agent realm cannot load chat's simulators because
`realm/blong-chat/package.json` exports only `./server.ts`, so a child
`import('@feasibleone/blong-chat/sim/slackSim.ts')` is blocked by the exports map. The enabler is
one line in that map (the simulator is a reusable test double, like `@feasibleone/blong-test`), then
an agent-side `chat` intent block that lists only `test.agent.chat` in `watch.test` — that intent
separation is required because `questionMethod` is a single port setting and every other group
answers its questions through `test.agent.question.echo`, so a chat-pointed run must schedule the
seam group alone. The group itself starts `agent.session.run` without awaiting it, polls
`agent.checkpoint.last.get` for the pending prompt id, delivers the answer through
`chat.in.answer.receive`, and then awaits the run. Second `T-560`/`T-572`, the notify adapters: both
brokers answer here (6379, 9092) but the Redis adapter has no `pub`/`sub` at all, so that vocabulary
must be added to `core/blong-gogo/src/adapter/server/redis.ts` before a realm instance can
subscribe; Kafka can carry a wake as a triple today. Third `T-578`/`T-579` (a writable claim for the
workspace, a `dshHome` volume, the key as a Secret) and `T-581`, which needs the generator driven
from a suite — `blong ./index.ts k8s` in the realm exits 0 and writes nothing, so the realm entry is
not the place it runs. Then `T-576`/`T-577` for the coverage number and the cross-package run, and
`T-585` if a blog post is wanted.

the sequence is finished: the chat seam, the notify brokers, the deployment contribution and the
verification are all done; only the optional blog post (T-585) is left

### T-591 — Prove the loop against a real model

> _2026-10-31 · realm/blong-agent · done · sha256:5c57c91424e8_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

The `ollama` intent adds a `qwen` account of kind `vercel` pointed at a LAN Ollama
(`http://192.168.8.212:11434/v1`, model `qwen2.5-coder:14b`), and `testAgentModel` sends it one
terse prompt with no tools. No extra provider package is needed — the AI SDK's OpenAI client takes a
base URL. The step is deliberately small (32k context) and passes without saying anything when no
such account is configured, so a machine with no model still runs the suite.

### T-717 — Declare the agent realm's vocabulary and convert its call sites

> _2026-11-18 · realm/blong-agent · done · sha256:7d464ada253e_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

The realm is the first place outside the framework that declares a vocabulary, and it proved the
seam — by breaking it in three ways, each fixed where it belonged rather than worked around in the
realm.

`lukaot/error.ts` replaces `error/error.ts`: fourteen entries as clean identifiers
(`agentSessionNotFound`, not `agent.sessionNotFound`), messages written `{sessionId}` instead of
`?sessionId?`, every status code kept (404, 409, 429, 403, 400, 408, 502, 503, 504) and the reason
each is what it is. The derived factory name is unchanged — `errors.errorAgentSessionNotFound` is
what the handlers already called — so no call site moved. `lukaot/signal.ts` declares four signals:
the two the realm's level calls became (`agentAnswerWakeUnpublished`, `agentSessionUnrecoverable`)
and two the worker now announces (`agentTicketClaimed`, `agentSessionResumed`), the second pair
carrying the claim and the resume into a session's flow. The worker also announces two checkpoints —
`agent.ticket.claimed`, `agent.session.resumed` — so a session is drawn from what its worker says,
not only from what a test does.

Three framework faults, found by running it:

- `Kinds` had no `'vocabulary'`, so the loader's `object:vocabulary` case could never match and a
  declaration was silently dropped. The kind is now part of the union and the reason is written
  beside it.
- `Watch` routed a layer file by its _name_, so `lukaot/error.ts` went to the error factory, which
  read the vocabulary's `signal` member as an error type and demanded a message for it. It now
  routes by what the item _is_.
- `layerProxy` deferred a vocabulary to the closure that runs when a layer's methods are registered
  — and `lukaot/` has no methods of its own, so the registration never ran. It registers eagerly
  now.

One more, in the capture seam: `AdapterBase.capture` memoised into a private field, and a port's
`capture` is read through the layer's _proxy_, where a private field lookup throws. It keeps its
resolved surface under a symbol instead, which the proxy forwards.

Test: `test/lukaot.vocabulary.test.ts`, 24 assertions — fourteen codes, no legacy `?name?` left
anywhere, and four messages interpolated through the emitter's own renderer, which is what T-717 was
for: a placeholder nothing supplied used to print, and now the call is what supplies it.

Gates: `realm/blong-agent` 35 assertions, `core/blong-gogo` 1230, lint clean in both.

Vocabulary declared, both log sites converted, claim and resume announced; three loader faults and
one capture-seam fault fixed where they belonged.

### T-718 — Verify the agent signals reach the store, the service and the CLI

> _2026-11-18 · realm/blong-agent · done · sha256:7509b7451eb4_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

`test/lukaot.reach.test.ts` proves the three reach points in one process. It boots the realm with
the store in a temporary directory and the service on a port the operating system chooses, schedules
the realm's own groups — `test.agent.session`, `test.agent.recovery` and a new
`test.agent.observability` — and then asks the three questions: does the service list the signal the
tick announced under its declared name; does the flow ledger list the execution that claim belongs
to; and does the line the process printed resolve back through `lukaot inspect` to the record whose
identity is that declared name. 12 assertions.

Reaching them meant fixing four defects the framework could not show on its own, and each was the
failure the task exists to catch. A record the framework wrote carried its identifier as a _field_ —
where the printer reads it — while the service refuses any record whose top-level identity is
missing, so the service had never received a single framework record: no templates, no flows, no
diagrams. A realm-level vocabulary was pushed onto the result of the layer that declared it, which
for `lukaot/` is a layer with no port, so `port.signal` was undefined and every converted call site
was a silent no-op; the realm now owns one array and every layer's result points at it.
`lib .checkpoint`, deliberately undefined outside a recording mode, answered a deferred thunk from
the lib proxy instead of `undefined`, so `lib.checkpoint?.(…)` threw and the tick failed on its
first checkpoint. And a declared error's message was never interpolated on the legacy
`errors.errorXxx` path, which read `params.params` only, so every message printed its `{name}`
placeholders. The realm's own catch compared `code` where a declared error carries `type`, so its
`agentCheckpointMissing` branch had never run.

`core/lukaot/inspect.ts` is no longer a stub: `parseReference` in `refs.ts` beside the writer so the
two share one table, plus `resolveReference`, `inspectLine` and `inspectStore`, with the store
opened read-only because resolving a reference must not be what evicts an entry.

- verify: `cd realm/blong-agent && blong-dev test` passes, 48 assertions; the tick is covered
  to 96.96% of statements. What remains is the ticket's optional chat channel and one range at the
  end of the claim path — pass-through reads of optional fixture data, not logic.

### T-770 — Suspend a native session when its question parks

> _2026-11-23 · realm/blong-agent · done · sha256:c38f999f0f05_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

In `agentSessionRun.ts`'s native branch: pass `instructions`, `allowShell` and the `toolDispatch`
descriptor into `engineSessionRun`; when the result reports `suspended`, call `agentSessionSuspend`
and return `{status: 'suspended', promptId}` without releasing the ticket. In
`agentSessionResume.ts` build a native prompt that states the question and the answer, because there
is no transcript to replay.

- verify: `CI=1 blong ./index.ts integration` with the scripted suspending account (Group 5)

The native branch passes instructions, allowShell and toolDispatch, keeps the engine session id,
writes the checkpoint a resume reads when nothing else did, and suspends without releasing the
ticket; agentSessionResume states the question and the answer to a native engine. Proven by
test.agent.native.

### T-771 — Offer a native engine only the tools it can serve

> _2026-11-23 · realm/blong-agent · done · sha256:101acd572030_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

`engine.account.check` reports the names the account's kind can bridge (a copilot account answers
`askHuman` and `finish`; a step kind answers all), and `agentSessionRun` filters
`agentToolDefinitions` with that list in native mode. The account's capability is a fact about the
kind, so it belongs beside `mode` in the check's answer.

- verify: the realm test asserts a copilot account's session never sees `writeFile`

engine.account.check reports the tool names a kind can bridge (copilot answers askHuman and finish)
and agentSessionRun filters the definitions with that list in native mode; the native group asserts
the run sees only the bridgeable tools.

### T-772 — Record a remote workspace and skip the local preparation

> _2026-11-23 · realm/blong-agent · done · sha256:51b3763c3e22_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

`engine.account.check` also reports `workspaceRoot` when the account has one. `agentTicketClaim`
then records `<workspaceRoot>/<ticketId>` and `workspaceKind: 'remote'` on the session and leaves
`workspace.repo.prepare` alone; `agentRecoveryScan` purges only a local workspace, and
`agentSessionResume` keeps the remote path untouched. The schema change goes in `adapter/db/` with
the realm's `upgrade` intent.

- verify: `blong ./index.ts upgrade` then the ticket group asserts the path and the kind

An account's workspaceRoot makes the claim record `<root>/<ticketId>` with workspaceKind remote and
skip workspace.repo.prepare; the recovery scan purges only a local workspace; the column is in
meta/type/schema.ts and the native group asserts the path and the kind.

### T-773 — Configure the runtime accounts in the engine instance

> _2026-11-23 · realm/blong-agent · done · sha256:cceb975daa17_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

A `copilot` intent block in `adapter/engine.ts` with `srv1`, `srv2` and `local`, each naming a
`runtimeUrl`, a `workspaceRoot` and the DeepSeek BYOK fields above; the addresses come from a
deployment override, not from the file. No `k8sVolumes` entry, because the workspace and the session
store are the runtime hosts' — the comment says so, so a later pod task knows what to add.

- verify: `blong-dev call engine.account.check --account srv1` with a reachable runtime

A copilot intent block in adapter/engine.ts carries srv1, srv2 and local, each with runtimeUrl,
workspaceRoot and the DeepSeek BYOK fields; no k8s volume is declared because the workspace and
session store are the runtime hosts'.

### T-774 — Adopt the runtime provisioning in the realm's README

> _2026-11-23 · realm/blong-agent · done · sha256:513968b703f2_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

Add the `copilot` row to the engine table, the BYOK DeepSeek example, the topology paragraph (the
realm in the dev cluster, the runtime on each server, the working folder the agent clones into, the
git credential the servers need, and how the cluster reaches the servers), and an appendix carrying
the systemd unit: `copilot-runtime --server --host <lan> --port 4321`, `COPILOT_CONNECTION_TOKEN`
required on a non-loopback bind, `COPILOT_HOME` on a persistent directory, `--session-idle-timeout`
long enough for a human, the firewall rule, and the note that the wire is plaintext TCP. Correct the
script in `copilot.md` rather than copying it.

- verify: `blong-dev lint --files realm/blong-agent/README.md` and a read of the appendix against
  `copilot.md`

README: the copilot row in the engine vocabulary, the account sample,
agent.agentDispatch.shellEnabled, and a runtime-server section carrying the corrected provisioning
(copilot-runtime --server, token, COPILOT_HOME, idle timeout, systemd unit, firewall, plaintext
warning, git credential, workspaceRoot) plus the check command.

### T-777 — Prove a native copilot session parks and resumes on a script

> _2026-11-23 · realm/blong-agent · done · sha256:cb12f1435fdd_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

A group driven by a scripted suspending account: claim, run, `suspended`, answer through
`agent.answer.receive`, resume, `done`, and the runtime session id unchanged across the two runs.
Wire it into `config.integration.watch.test` beside `test.agent.session`, and run the model group
once against a runtime started by hand (`local`) to prove the wire.

- verify: `CI=1 blong ./index.ts integration`, then with `--agent.engine.accounts.local.runtimeUrl`
  pointing at the hand-started runtime

server/test/test/testAgentNative.ts claims on the parking account, asserts the remote workspace, the
suspension, the session id kept and the checkpoint, then resumes to done; test.agent.native is in
the integration watch list. 25 steps green.

### T-790 — The realm publishes batches to the topic and records the first partition

> _2026-11-24 · realm/blong-agent · done · sha256:3c92cee799b3_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

`adapter/telemetry/` holds the producer (a Kafka instance from the adapter config) and the
`agent.telemetry.insert` handler: it produces one message per batch keyed by `sessionId`, and on the
first batch of a session awaits the delivery report and writes `kafkaPartition` on the session row.
`source: memory` writes to the ring the watch route reads instead, which is the mode the Playwright
spec runs in and nothing else is expected to choose.

- verify: a tap group runs a scripted session against a per-run topic and asserts the partition
  landed on the session row and the messages read back in sequence order; it skips when the broker
  does not answer.

agent.telemetry.insert publishes one message per event keyed by the session, awaits the first
batch's report and writes kafkaPartition on agent.session, provisions the topic once per process,
bounds the wait at 2 s, and reports sourceUnavailable instead of falling back. source: memory
appends to the ring. Verified by a green realm run (2/2, no telemetry errors).

### T-791 — A projector keeps the session summary current

> _2026-11-24 · realm/blong-agent · done · sha256:14ae3ab85955_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

A consumer on the topic updates `agent.sessionMetric` (turns, message tokens, per-tool counts and
durations, last event at) from `status`, `message` and `tool-result` events. It is the list's and
the header's source, so neither replays a topic to draw a row. Phase one of the projector is the
only consumer that commits offsets.

- verify: a tap test feeds a synthetic batch sequence and asserts the row it computes.

agentMetricProject folds turns (status running), tokens (characters/4 of message deltas), per-tool
counts and durations (tool-result) and lastEventAt; agent.sessionMetric is upserted by the insert
handler, so the list and header never replay a topic. 11 assertions plus the migration.

### T-792 — `agent.session.find` answers the list with its metrics

> _2026-11-24 · realm/blong-agent · done · sha256:c45d584262cc_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

A gateway handler over `agent.session` joined to the projection: filter by status and persona, page
by `updatedAt`, and return the column the list needs (id, title, status, worker, turns, tokens, last
activity). `agent.session.get` stays the detail call.

- verify: tap test over seeded rows asserts paging and the metric join.

Implemented as realm/blong-agent/adapter/db/agentSessionFind.ts: a left join on agent_sessionMetric,
filters by ticket, status, worker, channel, source and persona, keyset paging newest first, and a
metric object per row. The paging needed two corrections found by the group: updatedAt is a
whole-second column, so the order is updatedAt desc and sessionId desc, and `next` is an opaque
`iso|sessionId` cursor (`@@D-1007`); and the cursor is built from the row as written out, because
the selected sessionId arrives as `BINARY(16)`. Verified by test.agent.feed's listWithMetrics, which
also pages two rows written inside one second.

### T-793 — `agent.session.watch` streams the tail and then the live events

> _2026-11-24 · realm/blong-agent · done · sha256:9bb37a526152_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

The handler is an async iterable behind `stream: true`. It resolves the partition (session row, else
`topic.partition`), computes `max(low, high - tail)`, yields the filtered batch, then keeps yielding
live batches until `$meta.abort`. `details: false` sends `{partition, offset, size}` and no events.
Every frame is sealed; the route declares nothing about encryption, so the default applies
(`@@D-949`).

- verify: a group seeds a per-run topic with a known sequence — three sessions interleaved, one of
  them the subject — opens the stream and asserts the tail frame, a live frame produced while it is
  open, the `reachedStart` flag when the window is shorter than the sequence, and that
  `details: false` carries no events. It skips when the broker does not answer.

Implemented as realm/blong-agent/adapter/db/agentSessionWatch.ts over
sessionFeedStart/sessionFeedFrame: tail from the session's remembered partition (every partition
when the row remembers none), live frames until abort, details:false sending only the cursor and the
size, reachedStart on the first frame. Verified by test.agent.feed's watchTail: the tail in order, a
live record produced while open, the truthful reachedStart flag, the cursor-only mode, and a resume
from a token that skips the record already rendered.

### T-796 — The realm gets a browser platform whose session page is lazy

> _2026-11-24 · realm/blong-agent · done · sha256:38e473ae3bc5_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

`browser.ts` mirroring `realm/blong-viewer/browser.ts` (glob `browser/**`, `orchestrator` and
`component` on), `browser/orchestrator/subject/init.ts` so `agent.*` calls bind in the browser, a
`portalConfigGet` menu group with an "Agent sessions" entry, and
`browser/orchestrator/component/agentSession.ts` answering
`{title, permission, component: async () => import('../../src/pages/agentSessionPage.js')}` — the
`viewer.log` shape. No new dependency lands in `core/blong-browser`.

- verify: `blong ./browser.ts dev` serves the portal and the page opens; the build output shows the
  page in a chunk of its own.

browser.ts, browser/orchestrator/{subject/init,portal/portalConfigGet,component/agentSession}.ts,
index.browser.ts, index.html.ts, vite.config.ts and playwright.config.ts are in, with the page's
dependencies added to the realm (react, @feasibleone/blong-browser, vite, @playwright/test).
Verified: npx vite build in realm/blong-agent emits dist/assets/agentSessionPage-\*.js as a chunk of
its own, so the page and everything it imports stay out of the portal bundle, and npx tsc --noEmit
is clean.

### T-797 — The session list renders from `agent.session.find`

> _2026-11-24 · realm/blong-agent · done · sha256:a93065fffa3c_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

Columns: title, status, worker host, turns, tokens, last activity; a status filter and a "running
only" toggle. Clicking a row opens the session route. Empty and unauthenticated states are part of
the task — the page is reachable only with the capability.

- verify: Playwright spec asserts a seeded row renders its metrics and opens the session.

Implemented in src/pages/agentSessionPage.tsx: the list renders title, status, worker, turns, tokens
and activity from agent.session.find, with a status select and a running-only toggle, a more button
when the answer carries a cursor, an empty state and an error state; a row click opens the session
view with the row it was clicked on, so the header draws before a single event arrives. Verified by
npx tsc --noEmit and the vite build; the Playwright assertion its own line asks for is the remaining
browser work recorded in T-813.

### T-798 — The session view renders sections and collapses all but the current one

> _2026-11-24 · realm/blong-agent · done · sha256:8a97a4f0bfef_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

A reducer turns stream events into `{reasoning | message | tool | note}` sections: a delta appends
to the open section of its kind, a `tool-result` closes its card to one line, and only the newest
section is expanded. Replay-then-live produces the same list as live-from-start, which the test
asserts by replaying one script and streaming another.

- verify: Playwright spec renders the simulated chat and screenshots it; a unit test compares the
  two reduction paths.

Implemented as src/pages/agentSession/sessionSections.ts with 20 assertions in
sessionSections.test.ts: a delta appends to the open section of its kind, a tool call opens a card
that its result closes to one line by toolCallId (falling back to the newest unanswered call), a
status or unknown kind is a note, and only the newest section is expanded. Replay-then-live equals
live-from-start is asserted directly. The page renders the sections (data-kind/data-open/data-done
per section).

### T-799 — Markdown, mermaid and highlighted code render in the view

> _2026-11-24 · realm/blong-agent · done · sha256:7d2f2247b628_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

Assistant text renders as markdown; a fenced `mermaid` block renders as a diagram (reusing the
mermaid instance `core/blong-browser` already depends on); other fences render highlighted for the
languages the prompt names (JS/TS and variants, CSS, HTML, JSON, bash). Partial fences during
streaming must not flash — the renderer holds an unterminated fence until it closes.

- verify: the Playwright screenshot includes a table, a list, a mermaid diagram and two code blocks;
  a unit test asserts an unterminated fence renders as text.

Implemented as src/pages/agentSession/markdownBlocks.ts (fences: markdown, mermaid, code, and
pending for an unterminated fence - the streaming case that must not flash) and markdownProse.ts
(headings, lists, tables, quotes, rules, inline code/emphasis and only http(s) or fragment links),
with 14 and 17 assertions. The page draws a mermaid block through @feasibleone/blong-browser's
DiagramViewer, which loads mermaid itself on first use, and code fences as pre/code with their
language.

### T-800 — The header shows the session's measurements

> _2026-11-24 · realm/blong-agent · done · sha256:a6191ce8ea10_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

From the projection and the stream: persona and worker, started/elapsed, turns, tokens in and out,
context length, per-tool counts and total time, and the elapsed time of the tool currently running.
The values the projection cannot answer yet (per-tool timing from a live session) are computed from
the events in hand, so the header is honest about live versus settled numbers.

- verify: unit test over a scripted event list asserts each cell, including the running tool's
  elapsed time.

Implemented as src/pages/agentSession/sessionMetrics.ts with 23 assertions: turns from the running
status, tokens out estimated at four characters per token, tokens in when an engine reports usage,
context as their sum, per-tool counts and total time, and a running tool's elapsed time measured
against the moment the header draws. sessionHeaderMerge lets the projection answer the cells a
stream has not seen, so a settled session is not shown as zero.

### T-801 — A simulated conversation renders every output type in one screenshot

> _2026-11-24 · realm/blong-agent · done · sha256:85bc708fa222_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

A Playwright spec drives a scripted session through the memory source: reasoning, a tool call with
arguments, its result, markdown with a table, a mermaid block, two code blocks and a final message,
then asserts the pixels against a committed snapshot. It uses the fixtures the other specs use and
does not need Kafka.

- verify: `blong-dev playwright` runs `realm/blong-agent/test/agentSession.play.ts` green with
  `*-linux.png` snapshots.

Done. `agent.session.watch` now chooses its source from `settings.telemetry.source`: the Kafka path
is unchanged, and the memory ring is read with the same frame shape, the same `partition:offset`
token and the same `details: false` mode, mapping a ring event to partition 0 and its sequence as
the offset (`@@D-1008`). The realm has a `playwright` intent (telemetry from memory, and the seeding
group in `watch.test`), a server group `test.agent.ui` that writes a session and the scripted
conversation through `agent.session.add` and `agent.telemetry.insert`, and
`test/agentSession.play.ts`. Verified: `node --run playwright` in `realm/blong-agent` passes twice
in a row against the committed `-linux.png` snapshots, and the same run with `--coverage` passes
too; the transcript snapshot shows the header metrics, reasoning, a closed tool card, a markdown
table, the whole mermaid diagram, a TypeScript and a bash code block and the closing message. The
package's `ci-test` stays red for `@@T-812` only.

### T-810 — The session feed group hangs the run and is out of the watch list

> _2026-11-24 · realm/blong-agent · done · sha256:706f833ca32e_

The group is written (`realm/blong-agent/server/test/test/testAgentSessionFeed.ts`) and left out of
`index.ts`'s watch list because it hangs the whole run: the harness's `platform.test` never returns,
the run dies on tap's 30 s timeout with no step named, and the platform's `stop` never runs. The
watch half is the suspect — `agentSessionWatch` is called through the handler proxy as
`kafkaTopicWatch` is in the perf group, which works there, but this handler is on the `db` port
whose request queue may be held for as long as the stream is open. Check in this order: (1) whether
`ports.agent.request`'s p-queue is concurrency 1 and therefore blocked by a generator that is still
open; (2) whether the abort reaches the inner Kafka watch when it is passed as
`{...$meta, stream: true}` from the handler rather than from the caller; (3) whether the three
consumers the test opens are all closed before the step returns. Put the group back in the watch
list when it is green; the list half (`agent.session.find` with the projection join and `before`
paging) may be split out so a regression in it is not blocked by the streaming question.

Diagnosed and fixed. The group name was the first defect: the file was testAgentSessionFeed.ts,
whose wire name is test.agent.sessionFeed, so the scheduled test.agent.feed resolved to nothing.
Renamed to testAgentFeed.ts. The hang was the Kafka watch: its consumer was closed in the
generator's finally, which never runs when the reader stops without resuming the iterator, so an
aborted reader left its consumer connected (12 established broker connections, process never
exited). topicWatch now closes the consumer on abort, once, still deferred to the next tick (F-835).
The list half also needed a whole-second order and a tie-broken cursor (D-1007), and the group is
back in the watch list and green.

### T-813 — The session page has no browser run yet, and the memory source is what it needs

> _2026-11-24 · realm/blong-agent · done · sha256:31c1e8fb7797_

`realm/blong-agent` now has a browser platform and a session page, and its four logic modules are
unit-tested (74 assertions). What is missing is the browser run: `test/agentSession.play.ts` and the
committed `*-linux.png` snapshots `T-801` asks for.

The path, in order, per `D-1008`: (1) let `agent.session.watch` choose its source from
`settings.telemetry.source`, answering from `telemetryRing` when it is `memory` and from Kafka when
it is `kafka` - the ring already answers the same contract (`T-795`); (2) feed the ring from the
engine's telemetry dispatch so a `sim` turn writes events without a broker; (3) give the realm's
`index.browser.ts` (or the Playwright config) a server half that runs the `integration` intent with
`telemetry.source: memory`, which is what `blong-dev playwright` needs to stand up both halves; (4)
write the spec: the list screenshot, then a session whose transcript carries a user turn, reasoning,
a tool call with arguments, its result, markdown with a table, a mermaid block, two code blocks and
a final message, then `toHaveScreenshot`. Do not add a `globalThis` fixture to the page to get
there.

Done: agent.session.watch reads the ring when telemetry.source is memory (same frames, token and
details mode), a test.agent.ui group writes a scripted conversation at boot in the playwright
intent, and test/agentSession.play.ts passes twice against committed -linux.png snapshots (T-801).

### T-814 — Map a session's sections onto a chat view's message shape so the view stays swappable

> _2026-11-24 · realm/blong-agent · done · sha256:2c505aa04586_

CopilotKit's `CopilotChatMessageView` remains the closest reference for this page and is
presentational — it takes `messages` and `isRunning` and needs no provider (`@@D-1010`) — so a later
migration would be a dependency swap rather than a rewrite, provided one seam exists first: a module
mapping `ISessionSection` (and a `tools` row from `sessionRowsOf`) to the
`user | assistant | reasoning | activity` message shape, which is what `transformMessages` would be
handed. Do the mapping alone first, with a unit test round-tripping every section kind the reducer
can emit, and only then decide whether the component earns its dependency. The reference's other
unimplemented concepts are listed in `@@D-1010`: virtualisation past fifty rows, a `user` turn drawn
from the ticket, a work duration that excludes waiting for approval, a slot system for a host realm
to restyle the view, and the per-call display modes. A session whose last section is a tool run is
also the case to check when migrating — the reference hides its cursor after reasoning and this page
must not draw two marks at once.

sessionMessages.ts maps the rows onto the chat view's user/assistant/reasoning/activity shape, with
a run of calls as one assistant message carrying its calls and their detail; sessionMessages.test.ts
round-trips every kind the reducer emits, including a pending call and the ticket's user turn. The
reducer now marks an interrupted text section done, which the mapper reads and which stops a chat
view drawing a cursor under every answer. Wiring a component onto the seam is left for the migration
itself.

### T-815 — Capture the transcript in the light palette as well, so both token sets are checked

> _2026-11-25 · realm/blong-agent · done · sha256:527139a1e0bd_

The transcript picture is taken in the portal's dark palette, so the `--tok-*` light set is only
ever checked by eye: a colour that reads on white and disappears on the dark surface (the bug that
produced the two palettes in `@@D-1011`) would pass every run. A second capture of the same element
with the portal switched to a light theme, reusing the same assertions, means a fence whose colours
only work on one background fails a run rather than a review.

The spec switches to `Fluent Light` — a theme that ships one light variant, because the families
that carry both keep whichever palette the reader last chose — asserts `blong-app-light`, measures
the window again because the palette rewraps the prose, compares the colour of a code comment
against the one read before the switch, and takes `agent-session-transcript-light.png` beside the
dark picture. Both now run, on the suite's own ports, and the two images are the same transcript
with visibly different token colours.

The spec captures the same transcript in the light palette, asserts the wrapper class and that a
code comment's colour changed, and both pictures are checked in. It runs on its own ports, which is
what made it runnable at all (see T-826).

### T-816 — Move the answer wake's subscription into an orchestrator, so an adapter stops calling one

> _2026-11-25 · realm/blong-agent · done · sha256:fb1bd80d0ac7_

`adapter/notify/notifyAnswerWake.ts` is the one edge left where an adapter calls an orchestrator: a
broker hands the wake to the port that listens, and the port forwards it to `agent.answer.wake`
(`@@D-1013`). It is allowed because it decides nothing, but it is still the weaker shape. The better
one is the subscription living in an orchestrator: an orchestrator handler that opens the wake
subscription in its `start()` and dispatches `agent.answer.wake` itself, the way
`orchestrator/agentDispatch.ts` already owns the worker's clock and the way `agent.session.watch`
owns the read stream. What it needs: the subscription methods the adapter currently gets from
`extends: 'adapter.kafka'` must be reachable from the orchestrator through the qualified-name proxy,
and a test that shows a wake delivered with no adapter handler in the path. Do not add a second
forwarding adapter before that is done — the pattern is the cheap shape, and a second copy is how it
becomes the normal one.

Done: the subscription is the dispatch orchestrator's. agentDispatch opens notify.sub.watch in
ready() and dispatches agent.answer.wake for each message; adapter/notify/notifyAnswerWake.ts is
deleted; the redis adapter answers a {ns}.sub.watch iterable so a caller reads the channel instead
of being called back. The channel is a setting (wake.channel, set by the notify intent), the publish
in agentAnswerReceive reads the same setting, and test.agent.notify proves it: a wake resumes a
parked session with no adapter handler in the path, and a call to notify.answer.wake is now refused
(D-1015).

### T-819 — A native run's metric counts one turn and no tools, so the header reads zero

> _2026-11-25 · realm/blong-agent · done · sha256:7c1a3ed77337_

A native (copilot) run leaves a metric that says nothing happened: session `49a688d1` wrote five
events — `text`, `tool`, `tool-result`, `text`, `step` — and the page drew the tool card with its 77
ms, while `agent_sessionMetric` recorded `turnCount 1, messageTokens 0, toolCount 0, toolsJSON {}`
and the header reported zero tokens and zero tool time. So the projection counts a native run's
turns but neither its calls nor their durations, and the tokens it never sees because the copilot
events carry no usage; the step engine's `toolCall`/`toolEvent` shape is the only one it recognises.
That is worth fixing before the page is trusted for a real task, because "how long did the tools
take and what did it cost" is the question the header exists to answer — either the copilot kind
should emit the same tool event the step engine does, or `agentMetricProject` should read the
`tool`/`tool-result` pair this engine writes.

Fixed where the T-819 note suggested it should be: the copilot kind now keeps the calls that have
started and attaches the tool's name and the measured duration to the completion event it reports
and records, so a projection and a page read one shape whichever engine wrote it. Verified on a the
second runtime, agent_sessionMetric holds agent_sessionMetric holds toolCount 2 with
{"create":{count:1,durationMs:58},"bash":{...}}, and the page header reads TOOLS 2 · TOOL TIME 143
ms where it read 0 before. Tokens stay a separate fact: the harness streams whole messages and no
deltas, so the header says so (T-820).

### T-820 — Polish the parts of a native transcript the first real run showed

> _2026-11-25 · realm/blong-agent · done · sha256:48fac52e86eb_

Three small things a person watching the first native run sees, none of which is worth a task of its
own: the transcript opens with a section titled `running` whose body is the raw JSON
`{"state": "running", "mode": "native"}`, where a one-line "started in native mode" would read as a
title rather than as a payload; the tool card names the absolute path
`/var/lib/blong/workspaces/ping.py`, while a remote-workspace session could show it relative to the
workspace root the claim reported; and the header's `tokens` and `context` are zero for every native
run because the copilot events carry no usage, so a person cannot tell a free run from an unmeasured
one — an em dash or "not reported" would say which. The transcript itself, the tool card with its
duration and the finished callout all drew correctly, and the stream closed on its own.

All three done and seen on a real run: a state whose body carried more than its name now renders its
facts as one line ('mode native') instead of the JSON envelope; a tool path under the session's own
workspace is shown from the workspace down (gcd.py, not /var/lib/blong/workspaces/gcd.py), which
needed workspacePath carried in agent.session.find's columns; and the header shows an em dash for
tokens and context when nothing a count could come from was reported, with tokensReported on the
header saying which fact a cell is. Verified live on session d5289aa9 and by the page unit suite
(130 assertions).

### T-821 — A native engine's answer arrives as a state, so the transcript shows literal markdown

> _2026-11-25 · realm/blong-agent · done · sha256:38ad620af1d8_

The first real tour run (session 784d3115, account nuc, native) ended in a note titled `finished`
whose body was the whole answer as one paragraph: the `##` heading, the table pipes and both fences
were on screen as characters. The copilot engine reports its final text on a status event
(`report(status, {state: finished, text})`), and the reducer filed every status as a note. The
status branch now files a finished event that carries words as a `message` section, which is what
the page renders markdown for, and a finished event with no words stays invisible because the status
bar already carries the state. Pinned in `sessionSections.test.ts` (`@@T-799`).

The status branch files a finished event that carries words as a message section, so the page
renders its markdown; a finished event with no words stays invisible. sessionSections.test.ts covers
both.

### T-822 — A tail and a subscription overlap, so one event becomes two sections under one key

> _2026-11-25 · realm/blong-agent · done · sha256:db5a3f9d8a0e_

Opening the tour session warned `Encountered two children with the same key` for `status-0`,
`tools-tool-call_` and `message-31`. The page reads a tail and then a subscription, the two overlap,
and the same `seq` appended twice became two sections carrying one React key. `sessionEventsMerge`
drops an event whose `seq` is already held, and a repeat inside one frame, and the page appends
every frame through it; an event with no `seq` is kept, because a repeat cannot be told from a twin.
Pinned in `sessionSections.test.ts` (`@@T-798`).

sessionEventsMerge drops an event whose seq is already held and the page appends every frame through
it, so the transcript keeps one section per event and the React key warning is gone.

### T-823 — A native askHuman answers the model with ok true, so the person's answer never arrives

> _2026-11-25 · realm/blong-agent · done · sha256:190790944941_

In the tour run (session 784d3115, account nuc, native) the model called `askHuman` with the
question and the two options, and the tool result it read was `{"ok": true}` — the copilot bridge
fallback for a dispatch that answered nothing (`agentCopilot.ts`, `ran?.result ?? {ok: true}`). The
checkpoint proves the question was asked: `pendingQuestionText` holds the question and
`pendingToolCallId` is null, and the echo answered in 84 ms, so an answer existed and was lost
between the realm and the model. The checkpoint also leads at the cause: `copilotToolOf` calls the
realm with `{toolName, args}` alone, so the SDK tool call id never reaches `agent.tool.run` and
`agentQuestionAsk` cannot record it, which is the same gap that leaves a card unable to close by id.
Find whether the realm answer object is dropped by the local dispatch or by the SDK tool envelope,
then assert in a tap test against `agentToolRun` that `answerText` reaches the caller.

The adapter's dispatch answers with the framework pair `[payload, meta]`, and the engine read result
off the pair: engineDispatchResult now unpacks it, and the runtime's toolCallId travels into
agent.tool.run. A live run shows the answer reaching the model and the checkpoint naming the pending
call.

### T-824 — A native run reported no thinking, and its tool payloads reached the page as JSON

> _2026-11-25 · realm/blong-agent · done · sha256:dbe10754f3dc_

Runtime 1.0.114 sends no delta events: the narration between tool calls and the reasoning before
each arrive whole, as `assistant.message` and `assistant.reasoning`, so a feed that listened only
for deltas showed twelve tool calls with nothing between them. Both are now reported whole when the
runtime streams no deltas, and a delta is used where one exists. The same probe found the shapes a
row needs and the page did not read: a shell answer carries `shellExecution.exitCode` and a
`<shellId: … completed with exit code 0>` trailer, a write carries `file_text` and returns its diff
in `result.detailedContent`, an edit carries `old_str`/`new_str` and returns a diff with `+` and `-`
lines, a read returns the file as `content` and a diff-shaped snapshot in `detailedContent`, and a
custom tool answer arrives as a stringified object. A tool section now keeps `detail` — command,
exit code, output, path, content, diff, question, options, answer — and the page draws a shell as
command plus output with an exit pill, a write and an edit as their diff with `+n −m`, a read as its
text, and a question as a card with its choices and answer. The adapter also reports
`assistant.usage` on the finished state, which is the token and context number the header had been
showing as an em dash.

Copilot narration and reasoning are reported whole where a runtime sends no deltas; usage rides the
finished state; a tool section keeps a detail read from its payloads and the page draws shell,
write, edit, read and question cards from it. Engine tests (67) and page tests (86) pin the shapes.

### T-825 — A native run's answer is reported twice, so the transcript shows it as two messages

> _2026-11-25 · realm/blong-agent · done · sha256:3c121b58b1f7_

The first run on the new telemetry (session ca0ceeb5) ended with the same paragraph twice: the
copilot engine reports the final answer as an `assistant.message` and again as the `text` of its
`status.finished` event, and the page renders both. A message section and a finished state carrying
one text are one answer, so the engine holds the text of the last message it reported and leaves the
state without it when the two are equal — the state keeps its own copy only where a runtime never
sent the message, which is what the simulated kinds do.

The engine holds the text of the last message it reported and leaves the status without a copy when
the two are equal, so one answer is one message; a kind that reported no message keeps the text on
the state. Tests cover both sides.

### T-826 — The browser spec attaches to a dev server on 8080 and waits for a seed that never ran

> _2026-11-25 · realm/blong-agent · done · sha256:d98d52f0df50_

`test/agentSession.play.ts` reads the list from `agent.session.find`, and the `playwright` intent
seeds a session at boot through `test.agent.ui`. Locally the spec sat for thirty seconds on a row
that was never written and failed on its first assertion.

The cause was the run, not the seed: the factory sets `reuseExistingServer: !process.env.CI` on the
backend port, and a dev backend was already listening on the default 8080 — started with
`microservice integration dev`, which has no `playwright` intent, so it neither seeds the
conversation nor serves the ring the page reads. Playwright attached to that server, the seed group
never ran, and the list answered with sessions from the developer's own runs. Running the suite on
its own ports (`PLAYWRIGHT_BACKEND_PORT=8091 PLAYWRIGHT_FRONTEND_PORT=5191`) starts a fresh server,
the seed runs, and the spec passes: both palettes, every card, every mark.

What is left is to make the reuse safe rather than documented: a suite that attaches to a foreign
server should say so — the seeded row is the natural probe, and a message naming the port and the
intents that server is running would save the next reader the thirty seconds. The row is also found
by its title now, so a real run that is merely newer no longer shadows it.

The backend port is reused when it already answers, and a dev backend started without the playwright
intent neither seeds the conversation nor serves the ring: the suite ran against it and waited
thirty seconds for a row nobody wrote. On its own ports a fresh server seeds and the spec passes, in
both palettes, with every card expanded. A probe that names the port and its intents when the seeded
row is absent is left as the improvement.

### T-827 — A success is a tick, a slow call is the only time, and a silent command shows no JSON

> _2026-11-25 · realm/blong-agent · done · sha256:56be9216ee03_

Reading the first real tour in the page showed four things that were technically correct and
practically noise. A shell whose payload the page understood still fell back to its raw result when
the output was empty, so `sleep 15` was drawn with a JSON envelope containing the runtime's own
`<shellId: … completed with exit code 0>` trailer under it. Every successful command carried a
bordered pill reading `✓ 0`, which is most of the marks on a page where the one failure is what a
reader has to find. Every call carried a duration, so `0 ms` sat beside the quick ones and the
forty-five-second command had to be hunted. Every foldable section drew its caret permanently, and
thinking wore a heading reading `reasoning` on a tinted box of its own.

The page now shows a bare tick for a zero exit and keeps the pill and the number for a failure;
shows no time under a second, counts the rest in seconds and minutes, and marks anything over thirty
seconds; draws a caret only under the pointer and while the section it opened is open; and draws
thinking as an icon over italic muted prose with no title and no surface. A lone call is now the
same card a run holds, rather than a section that printed its arguments as JSON again.

A zero exit is a bare tick, a failure keeps its pill and its number, a time under a second is not
drawn and one over thirty is marked, a caret appears on hover and stays while the section it opened
is open, thinking is an icon over italic prose with no title or surface, a lone call is the same
card a run holds, and an understood shell never falls back to its JSON. The browser spec expands a
shell, an edit, a read, a question and a write and pins every one of those marks in both palettes.

### T-831 — A demo ticket in the pool took a release process down

> _2026-11-25 · realm/blong-agent · done · sha256:8b60fdb81849_

The `blong-agent` tenant crash-looped with
`agentWorkspaceMissing: Workspace /srv/elsewhere/T-1005 is not on this host`. The ticket pool in
`adapter/task/pool.ts` was a module-level demo seed, so every process — a deployment included —
started with four demo tickets, one of them naming a workspace only a test machine has; the worker's
tick claimed it and took the process down. The pool now starts empty and `taskPoolReset` re-seeds on
demand, which is how each test group says it wants them (`@@F-852` carries the deployment side).
Closed because the code is in the tree; the tenant rc still says
`agent.agentDispatch.workerStart: false`, and that line is removable only after the release that
carries this fix reaches the cluster.

the pool starts empty and every test group seeds it; the tenant rc drops workerStart: false after
the release that carries the fix

### T-832 — Drop workerStart: false from the agent tenant rc after the pool fix ships

> _2026-11-25 · realm/blong-agent · done · sha256:8b298a066124_

The `blong-agent` tenant's rc (`secret/blong-releaserc-etc`, mounted at `/etc/blong_releaserc`)
carries `agent.agentDispatch.workerStart: false`, which the cut-over added to stop the ticket pool's
demo ticket from crash-looping the pod (`@@T-831`). The release after the one that shipped the empty
pool must remove that line and restart the deployment, or the worker never ticks and no ticket is
ever claimed. The same rc now also sets `agent.kafka.connection['metadata.broker.list']`, because
the adapter's own default is `localhost:9092` and the watch handlers it serves were logging
`Kafka client did not become ready` every few seconds in the cluster; the runbook in the realm's
README has to mention both keys, since a tenant that copies it without them reproduces both faults.

The deployed release starts its pool empty (const pool: ITicketTicket[] = [] in the running pod) and
taskPoolReset seeds on demand, so the flag is gone: the repo rc no longer sets
agent.agentDispatch.workerStart and the tenant's blong-releaserc-etc Secret was updated with only
that block changed. The README runbook now names both keys a tenant must carry —
metadata.broker.list and the worker flag — because a copy without them reproduces both faults.

### T-849 — minisforum cannot start a container on a user-created podman network

> _2026-11-29 · realm/blong-agent · done · sha256:2c7c06202b16_

On minisforum a user-created podman network cannot be used: `podman network create k3d-net`
succeeds, `podman network ls` and `podman network inspect k3d-net` both see it, but starting any
container on it fails with "unable to find network with name or ID: network not found". This holds
under both the netavark and the CNI backend, after `podman system reset --force`, and with
`--remote=false` so the socket service is not involved; the default network works. The consequence
is that k3d cluster creation fails on that host, while nuc works with netavark. Work to do: compare
with a clean Ubuntu 24.04 install of the same podman 4.9.3 packages (Linux Mint 22.1 is the failing
host), try reinstalling the podman and netavark packages, and check whether a stale
~/.config/cni/net.d or graphroot/networks entry survives a reset. The temporary fallback, which the
dev hosts exclude, is rootful docker: put copilot in the docker group and point DOCKER_HOST at
/var/run/docker.sock so k3d uses it.

Resolved by rebooting the host: after the reboot the rootless-netns helper reported the same storage
inode as the parent (30277641 both sides) instead of a stale 1320, and k3d-create.sh then formed a
complete cluster (1/1 servers, 1/1 agents, all seven back ends Running, all seven host ports
listening). The defect was a mount namespace carried over from before the CNI/netavark resets, not
podman configuration: podman network ls saw the networks, the container-start helper did not.

### T-866 — Answer the agent's task port from the ticket realm

> _2026-12-03 · realm/blong-agent · done · sha256:8695bfe718a3_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

Replace the fixture bodies in `adapter/task/` with delegations through the handler proxy:
`taskNextClaim` → `ticket.next.claim` (adding `ticketTypeId`, `tagName`, `assigneeKey` from
`agentSettings`), `taskTicketRelease` → `ticket.ticket.release` (passing `summary`),
`taskTicketEdit` → `ticket.ticket.edit`, and a new `taskTicketClaim` → `ticket.ticket.claim`. Delete
`adapter/task/pool.ts` and `taskPoolReset`; the realm's test groups seed tickets with
`ticket.ticket.add`. The loop, the worker tick and the recovery scan are not edited (`@@D-707`).
Verify: `blong ./realm/blong-agent/index.ts integration` passes `test.agent.ticket`, which now
claims a ticket the realm stored.

The four task methods delegate through the handler proxy; pool.ts and taskPoolReset are gone and
every agent group seeds its tickets with ticket.ticket.add behind the agent-test tag. A release now
ends the session even when the pool no longer holds the ticket, and the session summary reaches the
ticket as a comment. node realm/blong-agent/index.test.ts: all seven groups green.

### T-867 — Claim a named ticket from the agent session UI

> _2026-12-03 · realm/blong-agent · done · sha256:c48b6c17d16e_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`IAgentTicketClaimParams` gains `ticketId`; `agentTicketClaim` uses `taskTicketClaim` when it is
given one and `taskNextClaim` otherwise. The session UI's action calls `agent.ticket.claim` with the
ticket id, which is the "ask an agent to start working on it" path — the second entry into the same
claim the worker uses. Verify: a group claims a named ticket and a second claim for it is refused
while the lease lives.

agentTicketClaim takes a ticketId and uses taskTicketClaim when it is given one; two steps prove it
claims the named ticket and refuses a second claim while the lease lives.

### T-868 — Load the ticket realm in the agent suite and its test groups

> _2026-12-03 · realm/blong-agent · done · sha256:0d3e34d19a8b_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

Add `async function ticket() { return import('@feasibleone/blong-ticket/server.ts'); }` to
`realm/blong-agent/index.ts` children (before `agent`, so the namespace exists when the worker
ticks), with the `ticket:` config block from section 2 and the github adapter's activation; add
`test.ticket.*` to `config.integration.watch.test` where the MVP proof lives. The kustomize block
needs no new service: the realm rides the monolith profile. Verify:
`blong   ./realm/blong-agent/index.ts dev` serves `ticket.ticket.find` through the gateway
(`blong-dev call ticket.ticket.find '{}' --dry-run` then without it).

The ticket realm is a child of the agent suite before agent, with the claim settings under
agent.agentDispatch.ticket and the integration tag agent-test; the upgrade block names ticket so the
tables are created in the suite's database.

### T-882 — Return the run's final message as a ticket comment

> _2026-12-03 · realm/blong-agent · done · sha256:50d062d4682f_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`agentSessionRun` passes the last assistant message to `agent.ticket.release` as `summary` (the
field already exists and is ignored), and `agentTicketRelease` forwards it to the pool. On the
ticket it becomes a `comment` event authored by the session's worker, and the mirror posts it to the
issue. A run that produced no assistant text releases without a summary rather than posting an empty
comment. Verify: the `local` sim account's run leaves one comment event whose text is the final
message, and a second release posts nothing new.

The session's final text is written as one comment event on release, keyed by the session so a
second release posts nothing, and ticketTicketRelease pushes the ticket afterwards; the suite is
34/34.

### T-883 — Prove a plan ticket reaches an agent summary on the issue

> _2026-12-03 · realm/blong-agent · done · sha256:b504ea9655dc_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

One integration group with the mock github group: create a `plan` ticket (as `plan init` would), let
the worker claim it, run the `local` account, and assert the ticket is `done`, one comment event
holds the summary, the mock issue is closed, and one issue comment carries the same text. A manual
smoke with a real token and the `feasibleone/blong` repository is the part a simulator cannot prove
— say so in the report rather than claiming it. Verify:
`blong   ./realm/blong-agent/index.ts integration` passes the group and `blong-dev lint` is clean.

testAgentTicket gains aPlanTicketReachesTheIssueAsASummary: a mirrored plan ticket claimed and run
on the local account ends done, its one comment event holds the run's final message, and the fake
issue is closed carrying one comment with the same text.

### T-888 — Deploy the ticket realm with the agent and point the call config at it

> _2026-12-03 · realm/blong-agent · done · sha256:a865b30209e5_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

The suite entry already deploys the monolith from `realm/blong-agent/index.ts`, so the realm ships
with it; add what it needs — the GitHub token Secret, the webhook secret, the `ticket:` config block
and the sync interval — to the deployment's config and `kustomize` block, and expose
`/ticket/github` as an ingress path beside the chat hooks. Then move `.blong_callrc`'s
`server.ticket.url` to the deployment's ingress and make one real call. Verify:
`blong ./realm/blong-agent/index.ts k8s` writes the tree with the webhook path and no new Service,
and `blong-dev call ticket.ticket.find '{}'` answers through the ingress.

The webhook adapter now declares k8sPorts/k8sIngresses (ticketGithub, /ticket/github on 8096); the
release block carries the ticket.github driver, the webhook secret and selfLogin from the
environment, and schedule.intervalMs 600000; the k8s block adds the ticketGithub ingress host with
its ticket-hook-tls secret; and .blong_callrc routes ticket. to the deployment ingress, resolving as
intended in --dry-run. blong ./realm/blong-agent/index.ts k8s wrote 23 files, 1 deployment and the
CR's ingresses list ticketGithub at /ticket/github:8096. The live call is not made: the ingress
answers Not Found (the suite is not deployed) and a dev run serves no HTTP surface at all (T-893).
The k8s run itself then failed on EADDRINUSE 8096 because the webhook adapter listens during
generation (F-902).

### T-893 — Make a real ticket gateway call once something serves it

> _2026-12-03 · realm/blong-agent · done · sha256:5c89d2c27871_

Make one real gateway call to the ticket realm once something answers it. Two things block it now:
the agent suite's dev block serves no RPC or gateway listener (a dev run starts srv.db, the dispatch
ports and the realm adapters, and no HTTP surface at all), so blong-dev call --server local has
nothing to reach; and the deployment at chat.feasible.one answers Not Found for ticket.ticket.find,
because the agent suite is not deployed. The callrc route is in place (ticket. to the ingress), so
the remaining work is either a served dev block with its own gateway/rpcServer child or the
deployment itself.

Made against the real repository: ticket.ticket.add through the gateway on 8080 created
feasibleone/blong issue #346 with the ticket body and a status:todo label, a comment event reached
the issue, the transition to done replaced the label with status:done and closed it, a reopen plus a
comment on GitHub pulled back into the ticket as stateId todo with externalState open, and a second
done closed it again. The command order and the mirror-enable step are recorded in D-1084 and F-905.

### T-914 — Refuse to start when this host is busy or the account is in a peak window

> _2026-12-05 · realm/blong-agent · done · sha256:a04f2852c3ca_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`orchestrator/worker/peakWindow.ts` holds the arithmetic (a window list, a day list defaulting to
all days, a time zone defaulting to UTC) and `agentWorkerTick.ts` asks it, plus a session query for
this host in `claimed|running|awaiting|suspended`. Either answer stops the tick before a claim, and
says which one it was in its signal, so a log explains an idle host.

- verify: the agent suite runs a tick with a busy session and one inside a peak window and asserts
  neither claims; a third asserts the free, off-peak tick does.

The worker tick refuses to start when a session of this host is running/awaiting inside busyTtlMs,
or when the account is inside one of its peak windows, and says which in its idle signal;
peakWindow.test.ts pins the arithmetic (17 subtests). The live-lease rule in ticket.ticket.claim was
tightened so a second caller cannot take a ticket whose lease is live.

### T-915 — Tag the ticket `queued` while it cannot start, and pick it when it can

> _2026-12-05 · realm/blong-agent · done · sha256:b7589603ffe9_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`orchestrator/ticket/agentTicketStart.ts`: the candidate a busy or peak pass would have taken keeps
its `plan-host:` tag and gains `queued` through `task.ticket.edit`; a pass that may start looks for
`plan-host:<this host>` plus `queued` first, removes the tag, then claims. A ticket that only holds
the host tag with no `queued` tag is left alone — that is a ticket a person assigned, and the same
pass will tag it on its first refusal rather than race a human's click.

- verify: the agent suite asserts the tag appears on refusal, disappears on the start, and that the
  start is the ticket shown in the session row.

ticket.next.peek is the claim's candidate query without the write (free = todo with no live lease,
or an expired lease) and answers the tags; task.next.peek delegates; the worker tick marks the
ticket a busy or peak pass would have taken with the queued tag (ticket.queuedTag, default queued)
and signals agentTicketQueued; both claim handlers delete the tag in the same write, so a queued
ticket never keeps it. test.claim asserts the mark goes with the claim.

### T-916 — Start the session with the deployment's prompt template

> _2026-12-05 · realm/blong-agent · done · sha256:855b8b7e9219_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`settings.ts` gains `ticket.prompt` (a multi-line string with `{ticketId}`, `{ticketTitle}`,
`{ticketUrl}`), and the start path renders it into `agentSessionRun`'s `prompt` instead of passing
`ticketDescription`. A missing template falls back to the description, so a deployment that never
sets one keeps working; the rc example lives in the ticket pattern doc.

- verify: an agent suite step asserts the rendered prompt carries the ticket's url and the words
  `blong-dev plan claim`.

ticket.prompt renders {ticketId}/{ticketTitle}/{ticketUrl} into the session's first prompt; absent
falls back to the description.

### T-921 — Prove the busy, peak and queued gate in the agent suite

> _2026-12-05 · realm/blong-agent · done · sha256:2a7660d87ab8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

The agent's groups gain the three tick cases, the tag behaviour and the prompt rendering, with the
scripted `sim` account so no model is called.

- verify: `CI=1 blong ./index.ts integration` in `realm/blong-agent` is green.

testAgentTicket gains the busy, peak and queued steps plus the prompt-rendering cases; a peak sim
account is always inside a window; the agent suite is 38/38.

### T-950 — A ticket whose last session failed is resumed, not claimed again

> _2026-12-08 · realm/blong-agent · done · sha256:929759daed8e_

Observed on #451 (2026-12-08): a native run whose engine promise never resolves rejects after the
account timeout, and until agentSessionRun learned to record that end the session row stayed
`running` and the ticket went back to the pool when its lease lapsed. The same ticket produced six
sessions in an hour, each with its own checkpoint and workspace, and the last one completed the work
only by luck.

When a ticket's most recent session is `failed`, or `running` but older than busyTtlMs, the tick
should resume that session from its last checkpoint instead of claiming the ticket as new work
(agentSessionResume already replays one), and it should ask a person first — through the ticket's
channel, the way agentQuestionAsk does — before spending another run on a session that ended
unexpectedly. Resuming is the primary answer; a new session is the one a person chooses.

The state to decide is what a question costs a ticket that is not claimable while it waits: the mark
has to say "waiting for a person" without looking like work in progress.

The claim now reads the ticket's newest session before it prepares anything: a parked session is
left alone, a failed or stale one is put to the person with resume and restart as the answers, and
resume hands the session back to the tick as a resume rather than a new run.

### T-951 — A workspace with someone else changes is not worked without asking

> _2026-12-08 · realm/blong-agent · done · sha256:fd8fe871f135_

The run on nuc (2026-12-08) started on branch `working-on-tickets` with uncommitted changes another
hand had left in `/var/lib/blong/workspaces`, and the agent worked on top of them; the owner had to
discard the result because the two conflicts could not be untangled.

Before a run starts, the workspace should be checked: a branch that is not the base branch, or a
tree with modified or untracked files outside the run's own work, is a reason to ask — the ticket's
channel, one question, with "discard" and "continue" as the answers — rather than a reason to guess.
The check belongs where the workspace is prepared (workspaceRepoPrepare), because that is the one
place that knows both the base commit the session was opened at and what the clone holds now.

workspacePrepare surveys the directory (branch, changed paths, the template's branch) and the claim
asks discard-or-continue when the tree or the branch is somebody else's, discarding with the
rollback to the previous session's base commit.

### T-954 — clear the ask tag when the wait ends

> _2026-12-08 · realm/blong-agent · done · sha256:7cc151cd5be8_

The ask tag is written when a session suspends with a question, so a waiting ticket is visible in
the pool. Nothing removes it yet: a session that is resumed, or a ticket that is claimed on after
the answer arrived, keeps the tag and reads as still waiting. The work is to clear it where the wait
ends, which means the same read and rewrite the suspend handler does, in the resume path and in the
claim path where the returned ticket already carries its tags.

agentSessionResume clears the ask tag when it lifts the wait; the claim path needs no clearing
because a suspended session is no longer claimed into a new run.

### T-956 — a remote workspace is read by the runtime's hooks, not by the realm

> _2026-12-08 · realm/blong-agent · done · sha256:b9b004cf255b_

The realm cannot survey a copilot account's workspace and should not pretend to: the directory
belongs to the runtime host, this process has neither the path nor git, and the survey that was
built for it here has been taken back out, along with the verb that read a caller-named path. A
check nobody can keep is worse than no check.

What is left is the runtime's own hooks, which do run in the workspace. Two mechanisms exist in
@microsoft/copilot-sdk 2.0.1 and they run in different places: callback hooks
(SessionHookOptions.handlers) run in our process — onSessionStart may return additionalContext or
modifiedConfig and cannot stop a session, onPreToolUse may answer allow, deny or ask with a reason,
onAgentStop may block with a reason — while file hooks (SessionHookOptions.directories, and
enableRepositoryHooks for .github/hooks) are executed as commands on the runtime host, in the
session directory, where git and the tree are.

The fix is in two halves. The reading half is a SessionStart file hook shipped in the workspace
repo: it runs git rev-parse --abbrev-ref HEAD and git status --porcelain in the session directory
and returns the branch and the changed paths as additionalContext, gated on an environment variable
the deployment sets so that a person working in the same repo is not affected. The deciding half is
a PreToolUse callback in the realm: the first tool call of a session — any tool, because a read sees
a modified file and the instructions and skills are already in the conversation by then — is held
until the person answers continue or stop, which is the question the realm could never answer by
looking. An unanswered question parks the session through the same suspension, ask tag and resume
the model's own question uses.

The realm-side survey is withdrawn. The runtime reads the workspace through a repository hook
(.github/hooks/workspace-survey.json + script, gated on BLONG_AGENT_HOOKS) and the realm decides
through an agent.session.gate PreToolUse callback asked once before the first tool call of any kind;
the SDK plumbing (hooks.handlers, enableRepositoryHooks) is passed at createSession and covered by a
test.

### T-957 — Prove the turn gate, the gate handler, the tick catch and a failed run

> _2026-12-09 · realm/blong-agent · done · sha256:0f80c4fde5aa_

Four faults this session fixed have no test that would catch them coming back, and each needs a fake
of something the realm already has a seam for. The turn gate in `agentSessionRun` reads the metric
projection and resolves the budget as the session's own `turnLimit` before the deployment's
`maxTurns`, so a regression makes the ceiling unreachable again — it was read from
`agent_session.turnCount`, which is written once and never moves. `agentSessionGate` parks a session
and asks whether another budget is granted; it is reached only from a native copilot run and has no
case of its own. The tick dispatch in `agentDispatch` carries a `.catch` because an unhandled
rejection in `agent.worker.tick` exits the worker process — the crash loop v1.63.0 shipped — and
nothing asserts that a throwing tick is survived. A run that throws is written as a failed session
with its ticket out of the pool, so the next tick claims fresh work instead of resuming a corpse;
the case would make the engine throw once and read the session's status and the ticket's state back.
The seam for all four is a fake engine and a mocked `agent.worker.tick` in the realm's server test
layer; the ticket realm's `githubFake.ts` shows the shape.

Covered: turnBudget.test.ts (ceiling is the ticket's own or the deployment's, spend is the metric
projection, only native copilot gates, a continue moves the ceiling by another budget) and
workerClock.test.ts (a rejecting pass is caught, reported once, keeps ticking, one at a time, stop
ends it) — the two halves extracted into orchestrator/turnBudget.ts and orchestrator/workerClock.ts
so the loop and the port use the tested code. The server layer adds
aGateThatIsAllowedLetsTheSessionStart, aGateThatIsStoppedDeniesTheToolCall and
aRunThatThrowsIsWrittenDownAndLeavesThePool, the last on a new failing sim account whose script
entry is an error.

### T-958 — the deployment prompts should point at the skill, not restate it

> _2026-12-09 · realm/blong-agent · done · sha256:208082f6680e_

The deployment's plan prompt (ticket.prompt.plan in the agent tenant's blong_releaserc, outside this
repository) has to do two things and no more: say the ticket is a plan this session owns, and name
the command that starts it, blong-dev plan claim `<ticket>`. Everything after that - rebuilding
`plans/<slug>/plan.md` from the ticket, turning the task lines into memory entries (plan
tasks --apply), closing each one, and plan release moving the ticket to review only once every box
is ticked - is the blong-plan skill's and the tooling's, so the prompt must not restate it: a prompt
that describes the handover goes stale the moment the tooling changes, and the scenario case plan
(realm/blong-agent/system/scenario/cases/plan.md) is the test that the documented path works without
being repeated in the ticket. The task prompt (ticket.prompt.task) is the other half: the ticket's
own text is the whole task, and no skill is needed. A ticketType the map does not name falls back to
default, which should be written as the task prompt.

The provision rc already carries it: prompt.issue and prompt.plan point at the blong-plan skill and
name the ticket, prompt.task carries the title and the description, and the ticket realm seeds
exactly those three types, so the map has no gap. Nothing in the repository needed changing; the
entry was written from the belief that the prompts lived only on the cluster, which
realm/blong-agent/system/provision/rc/blong_releaserc contradicts.

### T-960 — the plan prompt's ticketUrl is the mirror's address, not the ticket's

> _2026-12-09 · realm/blong-agent · done · sha256:915b8e4c0d68_

The plan prompt in realm/blong-agent/system/provision/rc/blong_releaserc sends the session at
`{ticketUrl}`, and promptOf fills that from the ticket's externalUrl, which is the GitHub issue URL
once the mirror is on - and this deployment turns the mirror on for every ticket. The blong-plan
skill's claim takes a ticket id or the portal's ticket URL (the portal's
`…/ticket/ticket/open/<id>`), not an issue URL; an issue URL goes down claimFromIssue, which
rebuilds the plan and reads its ticketId from the front matter comment the tool publishes, and a
ticket-backed plan's issue carries no such comment. So an agent that follows the prompt literally
can work the plan but cannot write the ticket's state, which is what plan release moves to review.
Two ways out: name the ticket in the prompt beside the link ("ticket `{ticketId}` at
`{ticketUrl}`"), or give `{ticketUrl}` the portal's own ticket address when the ticket is one, so
the placeholder means what a person opens rather than what the mirror holds. The second is the
better fix and needs a portal base URL in the realm's config; the first needs no code. Until then
the scenario case plan exercises the ticket handle only if the agent finds the ticket id itself,
from the session or from the claim the realm already made.

Decided the other way from the entry's own preference: the prompt now names {ticketId} and no URL at
all (@@D-1143), so no portal base has to be configured and a ticket with no mirror reads correctly.
The rc's issue and plan prompts were rewritten and cite the decision.

### T-979 — Give the agent tables the prefixed pair beside their legacy timestamps

> _2026-12-10 · realm/blong-agent · done · sha256:90d5a6d7171c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`agent_persona`, `agent_session`, `agent_checkpoint`, `agent_event` and `agent_sessionMetric` in
`realm/blong-agent/meta/type/schema.ts` already declare `createdAt`/`updatedAt`; add
`...type.audit('<object>')` so each gains the prefixed pair and the actor pair, and replace the
handlers' hand-written `new Date()` with
`this.config.context.auditStamp(table, 'create' | 'update', $meta, qb.fn.now())`, so the value is
the database's clock and the legacy columns keep being filled while they exist.

- verify: `cd realm/blong-agent && node --run ci-test`

Agent tables declare type.audit beside legacy timestamps and custom add/edit handlers call the
context auditStamp.

### T-1033 — Renumber the agent tables into the bands

> _2026-12-12 · realm/blong-agent · done · sha256:fd6ea6d12ab0_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

`meta/db/db.ts`: `persona` 350 and `session` 350 (no foreign key); `checkpoint`, `answer`, `event`
and `sessionMetric` 360 (one each, to `agent.session`, and unrelated to each other). Replace the
"above every framework table" header with the band rule.

- verify: `grep -nE "': [0-9]+|order: [0-9]+" realm/blong-agent/meta/db/db.ts` shows only 350 and
  360; `blong-dev lint --files meta/db/db.ts` from realm/blong-agent

persona/session 350, checkpoint/answer/event/sessionMetric 360 above agent.session.

### T-1046 — The agent deployment has no lukaot service for the Observe pages

> _2026-12-12 · realm/blong-agent · done · sha256:bb52849cc340_

Once the built-in blong realm rides the artifact, `blong.flow.find` reaches the observer adapter,
which reads the lukaot service at the address the manifest publishes (`blong.log.clusterUrl`) and
otherwise at `127.0.0.1:9455`. A `release` process starts no such service — the framework's
`release` block disables the cluster deliberately, because the service is deployed once beside the
processes whose records it assembles — and this deployment names no `log.cluster.url` and carries no
service for it. The Observe pages therefore open with an empty table and the adapter's connection
error in the page (which is the graceful half: the page prints it inline), but nothing is observed.
Decide the deployment shape: a lukaot service planned as a backing service of this suite with
`log.cluster.url` pointing at it, or an rc line naming an instance that already runs. The second
needs an image and a Service nothing in `realm/blong-kustomize`'s services catalog describes yet,
and `realm/blong-kustomize`'s todo on the same question (the entry numbered T-645 there) is where
that design was left.

Decided in D-1184: the monolith starts the service in the portal's own process (release log.cluster
enabled on 9455), which the loader publishes on the manifest and the observer adapter reads.
Verified with a local release boot: /health answered and /templates and /digest carried the
process's own records; the Observe panels now have a ledger. A split deployment still needs a
service and log.cluster.url.

### T-1095 — A message after a question must close it, in every state

> _2026-12-12 · realm/blong-agent · done · sha256:2b4c7470f793_

`agentQuestionWithdraw` has exactly one caller — `agentSessionPrompt`, inside the branch that runs
only when the row already says `suspended` — so the rule the deployment asked for is implemented in
one narrow case and fails in the two that matter. A message arriving in a channel while the session
is suspended is refused by `agentSessionRun` (`suspended && !params.answer`) and the question stays
open; a message arriving during the half hour the run spends inside `agentQuestionAsk` accepts the
row because `agentSessionRun` never refuses a `running` one, so a second run starts on the same
session — the overlap that produced the abort spiral (`@@F-962`) — and the card stays live either
way.

The fix belongs where both entry points meet: at the top of `agentSessionRun`, read the last
checkpoint's pending question, withdraw it unless this call is the answer, and adopt it as this
call's answer when the session carries none. Then the chat path and the page composer behave the
same, and the message that follows a question both closes it and continues from the checkpoint the
question parked on. The withdraw is the lever that ends the waiting: `chat.prompt.close` rejects the
parked ask, the adapter parks the run, the row moves to `suspended`, and the run that adopted the
answer carries on.

Test the two windows rather than the state machine: a message during the ask window closes the card
and resumes the session with the message as its answer, and a message right after the ask parks does
the same. The second case is the one `agentSessionPrompt` covers today; the first is the one a
channel has never had.

Closed: agent.question.supersede is the one verb both paths call — the chat receive before it
appends the turn, the page composer when the session is suspended — the message is adopted as the
answer and the card says answered below. The channel-flow test could not be written: a claimed
ticket session and a chat session are different rows, so only the verb and the settle helper are
covered.

### T-1096 — A session's run needs an owner, and the engine map a session id

> _2026-12-12 · realm/blong-agent · done · sha256:fe59ab179cae_

Three defects share one cause: nothing owns a session's run. `agentSessionRun` refuses a `suspended`
row but accepts a `running` one, so a second prompt starts a second run. The copilot adapter keeps
its sessions by account and workspace (`sessions.set(key, current)`), so the run that finishes calls
`copilotClose` and disconnects whichever session object sits at that key — aborting the other run's
live turn, which is the `abort user_initiated` followed by `session.shutdown` in `@@F-962`. And when
a question parks the run the adapter aborts the runtime session while the runtime's own user-input
request is still open, so `input-request-journal` keeps it and every later resume inherits it.

The preparation is three changes. Give the run a claim: `agentSessionPrompt` already marks the row
`running` before it detaches, so it passes `claim: true` and the run skips the wait, while every
other caller — the chat path, the tick, a resume — waits for the row to leave `running` before it
claims, bounded, and refuses when the wait runs out rather than starting a second run. Key the
adapter's map and its close by the engine's session id: the realm already stores it as
`engineSessionId`, and `engine.session.close` must carry it, because `sessionKey` there is the
realm's id today and a map keyed by workspace cannot tell two sessions apart. And answer or cancel
the runtime's user-input request when the question parks, so nothing is left pending for the next
resume.

One deployment number belongs with them: `questionTimeoutMs` is 1800000 while the account's
`timeoutMs` is 600000, so a question nobody answers is aborted by the idle watchdog ten minutes
before the ask could park — the ask therefore never parks, which is why the question outlived its
run. The two numbers must be the other way round: the ask parks first, and the watchdog only catches
a runtime that has stopped answering.

Closed for the engine map and the abort ordering: sessions and copilotClose are keyed by
engineSessionId, the park abort waits a turn so the runtime user-input answer lands first, and a run
waits for a live row unless its caller claimed it. The 14 failing agent-session tests are identical
on HEAD and are not from this change.

### T-1116 — The worker tick must filter `plan-host:<host>` before taking a todo

> _2026-12-13 · realm/blong-agent · done · sha256:37dfa5480235_

`plan init` now publishes a claimed ticket into `todo` with the `plan-host:<host>` tag and the
`claimedBy` assignee, so the host tag is the only thing that says which host may work it. The worker
tick's claim filter comes from `agent.agentDispatch.ticket` (`ticketTypeId`, `tagName`,
`assigneeKey`), and `agentTicketClaim` passes it to `task.task.nextClaim`, whose own comment says a
worker that names no tag takes whatever the pool hands out. The deployed `/etc/blong_releaserc` sets
no `ticket` block, so any host can claim a `todo` plan ticket another host published.

The first option this todo named is not implementable as written: the worker and the plan host are
different values today. `agent_session.workerId` is the pod name (a `blong-agent-` name followed by
a per-rollout hash, eight of them in six days), read as `params.workerId ?? thisHost()` in
`agentWorkerTick` where the port's clock passes `{}`; the tickets carry `plan-host:nuc`, which is
`blong-dev`'s `thisHost()` — `BLONG_HOST`, else `os.hostname()` of the process that ran the command
— and `nuc` is the engine account's machine. A `plan-host:<workerId>` default would match none of
them. `@@D-1236` holds the evidence and the two identities to choose between: worker := engine
account alias (recommended), or the pod keeps session ownership and a separate plan-host name is
added.

The same audit found two more places the owner's model is not implemented, and both are worth doing
whichever identity is chosen. A prompted run on a `review` ticket (`agent.session.prompt`, or
`agent.ticket.claim` with a review ticket) never moves the ticket to `inProgress` and takes no
lease, so the board says review while work happens and the pool can hand the ticket to a worker
whose claim sees the previous session `running`, not abandoned, and opens a second session on the
same ticket. And a ticket with no `plan-host:` tag that a person moves to `todo` starves under a
strict filter: either the pool must also offer untagged `todo` tickets, or promotion has to write
the host.

Decide the identity first (`@@D-1236`), then: default the filter to `plan-host:<the chosen host>`,
export that value as `BLONG_HOST` into the session so `plan init` and `plan claim` write matching
tags, move a prompted run's ticket to `inProgress` with a lease, and add worker tests — a `todo`
ticket tagged for another host is not taken, one tagged for this host is, and one with no tag
follows the pool rule the owner chooses. The publishing side is the amended `@@D-1162` in
tools/blong-dev.

Closed by D-1236: the worker is its engine account, the claim filters on `plan-host:<account>`
unless the deployment names a tag, and `BLONG_HOST` carries that value into a session's commands.

### T-1119 — Grant `Agent CLI` and `Admin` the allocation capability

> _2026-12-13 · realm/blong-agent · done · sha256:4a15f67f6047_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

Add `core.counter.next` to the `agentCli` capability in
`realm/blong-agent/meta/db/accessAuthorizationMerge.yaml`, and grant `agentCli` to `Admin` and
`Agent Admin` in the same role block. Do not widen `loginCapability`, `agentMaintain` or
`agentView`.

- verify: the seed resolves `Agent CLI` → `agentCli` → `core.counter.next` and `Admin` → `agentCli`;
  a role without either is refused by the gateway.

agentCli capability now carries core.counter.next; Admin and Agent Admin are granted agentCli.

### T-1126 — Prove `Agent CLI` and `Admin` call the allocation and another role is refused

> _2026-12-13 · realm/blong-agent · done · sha256:79e630de339c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

Add a server test (or extend the agent authorization test) that logs in as an `Agent CLI` user and
calls the route through the gateway, repeats as an `Admin` user, then repeats with a role that does
not hold the capability and asserts the 403. Provision the test users through the existing access
seed or `blong-dev user add` rather than a new fixture folder, because `meta/dbTest` is the shared
adapter's decision.

- verify: the new test passes in the realm's tap run and fails if either capability line is removed.

tap test added in realm/blong-agent/index.test.ts: Agent CLI and Admin allocate through the gateway,
Customer gets 403; testAgentCli user seeded.

### T-1135 — Set node watch in the agent deployment and regenerate its tree

> _2026-12-13 · realm/blong-agent · done · sha256:d2ee6503f6d1_

Planned in [the plan](https://github.com/feasibleone/blong/issues/511).

Same edit in `realm/blong-agent/index.ts`, and the same regeneration command from that package
against `system/kustomize`. The expected change is the same pair of files.

- verify: `grep -n -- '--watch' realm/blong-agent/system/kustomize/base/deployments/*.yaml`
- verify: `grep -n 'watch: true' realm/blong-agent/system/kustomize/example/*.yaml`

agent config sets node watch and base/example trees regenerated with --watch command and spec.node.

### T-1145 — Grant the four unseeded agent gateway methods

> _2026-12-14 · realm/blong-agent · done · sha256:3e92636254bd_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

Add `agent.session.resume`, `agent.session.suspend`, `agent.worker.tick` and `engine.account.check`
to the appropriate capabilities in `realm/blong-agent/meta/db/accessAuthorizationMerge.yaml` (at
least `agentManage`; include the write methods in `agentMaintain` where that ladder is kept). Keep
the existing role ladder and test accounts unchanged.

- verify: `node core/blong-kukum/bin/kukum.ts gateway check --target=realm/blong-agent` (no
  findings)
- verify: `cd realm/blong-agent && node --run ci-test`

Granted agent.session.resume, agent.session.suspend, agent.worker.tick and engine.account.check in
agentManage/agentMaintain/agentView while keeping the role ladder.

### T-1159 — Serve agent.session.export from the agent realm

> _2026-12-14 · realm/blong-agent · done · sha256:9f6e7a9c641d_

Add `gateway/agent/agent.session.export.ts` (validation `{sessionId: uuid}` → result
`{filename, content, contentType, sessionId}`) and `orchestrator/session/agentSessionExport.ts`
following the realm's handler patterns (`db/agentSessionGet` prefix, `$meta` forwarding, typed
errors). Require a native session with `engineSessionId` and a copilot account reported by
`engine.account.check`; call `engineSessionEvents`, render with the shared module and metadata from
the row, and return `{filename, content, contentType: 'text/markdown; charset=utf-8', sessionId}`.
Add `agentSessionExportUnsupported` (400) to `lukaot/error.ts` and rethrow missing session as
`agentSessionNotFound`. Grant `agentSessionExport` in `agentManage`, `agentMaintain` and `agentView`
in `meta/db/accessAuthorizationMerge.yaml`. Cover error paths and the row/route contract in
`server/test/test/testAgentSession.ts` (existing `test.agent.session` group): missing session, a
step-mode session, a native session with no engine id, and a successful render via a stub/fixture
where feasible. Ensure the handler is dispatched by the existing `orchestrator(session)` imports
pattern.

- verify: `cd realm/blong-agent && CI=1 blong ./index.ts integration`
- verify: `blong-dev lint --files` `realm/blong-agent/gateway/agent/agent.session.export.ts`
  `realm/blong-agent/orchestrator/session/agentSessionExport.ts`

agent.session.export gateway/orchestrator, typed error, capability grants and integration tests;
realm typecheck pass

### T-1161 — Offer Download markdown on the Agent sessions browse toolbar

> _2026-12-14 · realm/blong-agent · done · sha256:3a163a2d9fc4_

In `meta/model/agentSessionModel.ts` set the `session` table widget's `selectionMode: 'single'` and
add the toolbar entry after `New session` with:

- label `Download markdown`
- icon `pi pi-download`
- title `Download transcript as Markdown`
- enabled `current`
- method `agent.session.export`
- permission `agent.session.export`
- params `{sessionId: '${sessionId}'}`
- download `true`

Verify the row selection exposes `sessionId` as `current` and the button is disabled until a row is
selected. Add a Playwright spec `test/agentSessionExport.play.ts` (playwright intent already runs
`test.agent.ui`): open the Agent sessions page, intercept or fixture the `agent.session.export`
call, select the seeded row, click `Download markdown`, and assert the browser `download` event
carries the expected filename and Markdown body; also assert the button is disabled with no
selection. Keep the existing browse/transcript specs and snapshots stable.

- verify: `cd realm/blong-agent && blong-dev playwright`
- verify: `blong-dev lint --files` `realm/blong-agent/meta/model/agentSessionModel.ts`
  `realm/blong-agent/test/agentSessionExport.play.ts`

session table selectionMode single and Download markdown toolbar button; Playwright export spec and
full suite pass

### T-1164 — Prove the portal export route and download end to end

> _2026-12-14 · realm/blong-agent · done · sha256:df85a08c4348_

Planned in [the plan](https://github.com/feasibleone/blong/issues/516).

Add the realm's integration coverage (existing `test.agent.session` group and the guarded
`test.agent.copilot` case) for `agent.session.export`: capability/permission grant, the typed errors
for non-copilot/non-native sessions, a successful engine-events read and response shape, and no
mutation of the session row. Keep the Playwright download assertion from Group 2 in the browser run
and ensure the `playwright` intent's `test.agent.ui`/watch wiring still runs it.

- verify: `cd realm/blong-agent && CI=1 blong ./index.ts integration` and `blong-dev playwright`

Integration group covers errors, guarded copilot export success/no mutation; Playwright download and
full suite green

### T-1220 — Derive persona prompt ids with SHA-256

> _2026-12-17 · realm/blong-agent · done · sha256:76e423bc9d58_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix `js/weak-cryptographic-algorithm` at
`realm/blong-agent/orchestrator/chat/agentChatReceive.ts:73`. Change `createHash('sha1')` to
`createHash('sha256')`, keep the `pickpersona` prefix and the 24-hex-character truncation
(`digest('hex').slice(0, 24)`). The prompt id is recomputed from the channel key and the persona
tests call `pickPromptId`, so no hard-coded hash should need updating; add a test asserting the id
is stable for a fixed channel key and contains no colon. Note in the task closeout that in-flight
cards posted before deploy stop matching and are re-asked on the next message.

- verify:
  `cd realm/blong-agent && blong-dev test --timeout=180 "server/test/test/testAgentPersona.ts"`

Switched pickPromptId from SHA-1 to SHA-256 with prefix and 24-hex truncation; agent tests and lint
pass.

### T-1221 — Verify the cryptography change in blong-agent

> _2026-12-17 · realm/blong-agent · done · sha256:6b891858c5a6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Run the persona test and the package lint/typecheck; confirm the local CodeQL SARIF has no
`js/weak-cryptographic-algorithm` finding at `agentChatReceive.ts`.

- verify:
  `cd realm/blong-agent && blong-dev test --timeout=180 "server/test/test/testAgentPersona.ts"` and
  `cd realm/blong-agent && blong-dev lint --files orchestrator/chat/agentChatReceive.ts`

Agent package tests and lint pass; CodeQL not available locally.

### T-1342 — Build the BYOK completion simulator

> _2026-12-19 · realm/blong-agent · done · sha256:710bf8c1d3e8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

Add `server/test/byokSim.ts` exporting `startByokSim` (ephemeral localhost HTTP server, no fixed
port) and scenario turn types. Serve `POST /v1/chat/completions` in JSON or SSE based on the
request's `stream`, accept OpenAI messages including assistant `tool_calls` and `role: 'tool'`
results, return assistant text and/or `tool_calls` (`id`, `type: 'function'`,
`function.name`/`arguments`) with `finish_reason` and optional `usage`, and answer `GET /v1/models`
if the runtime asks (verify the exact request shape with a logging stub against the installed
runtime first; record the measured wire as fixtures). Keep a request/response log and a per-scenario
state object; turns are functions over the parsed request that read prior tool results (ticket id,
task ids, `askHuman` answer) to compose later calls. Unit tests in `byokSim.test.ts` cover JSON and
SSE responses, tool call followed by tool result, multiple tool calls, unknown path 404 and the
recorded log.

- verify: `cd realm/blong-agent && blong-dev test server/test/byokSim.test.ts`

Added server/test/byokSim.ts serving /v1/chat/completions in JSON and SSE with scripted turns over
real tool results, /v1/models, 404s and a request/response log; unit tests cover each path.

### T-1343 — Launch the real copilot runtime from a temporary state directory

> _2026-12-19 · realm/blong-agent · done · sha256:fc6cf4354df3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

Add `server/test/copilotRuntime.ts` that resolves the `copilot-runtime` binary
(`COPILOT_RUNTIME_BINARY`, then the installed
`/opt/copilot/current/package/prebuilds/<platform>/ copilot-runtime`, then the SDK's platform
package prebuild), picks a free loopback port, and spawns
`copilot-runtime --server --host 127.0.0.1 --port <port> --session-idle-timeout <ms>` with env
`COPILOT_HOME=<tmp>/copilot-state`, `HOME=<tmp>/home`, a random `COPILOT_CONNECTION_TOKEN`,
`HINDSIGHT_DISABLED=1`, no GitHub token vars and a `PATH` that contains `node` and `blong-dev`; set
cwd to the temporary repository. Wait for the port/health (ping or `engine.account.check` from a
test), capture stderr/stdout for failure messages, and stop the process group in teardown. Export a
`runtimeBinary()` probe so the tap entry can skip explicitly when no binary exists. Add a focused
test that starts the runtime and proves it answers a session (or skips when no binary is installed).

- verify: `cd realm/blong-agent && blong-dev test server/test/copilotRuntime.test.ts`

Added server/test/copilotRuntime.ts resolving COPILOT_RUNTIME_BINARY, the installed runtime and the
SDK prebuild, spawning on a free loopback port with temporary COPILOT_HOME/HOME/token and cleaned
GitHub tokens, waiting for stdout readiness and stopping the process group; the focused test drives
one real BYOK session.

### T-1344 — Prepare a temporary repository and an isolated test database for one run

> _2026-12-19 · realm/blong-agent · done · sha256:93e5a08e87a2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

Add `server/test/byokStage.ts` that creates a `mkdtemp` root containing: a git repository with
minimal `rush.json` (a small projects list), `.gitignore` covering `plans/` and `.blong_*`, root
`.github/memory` files seeded with their header shape (or left for `memory add`'s `ensureDoc`),
`.github/skills` copied/symlinked from the real repository for runtime config discovery, a local git
user and an initial clean commit on `main`, and no remote; a temporary `home` and `copilot-state`;
and a unique MySQL database name (`blong_agent_byok_<uuid>`) configured through the config env
convention (`blong_byok_srv__db__knex__connection__database`, with schema sync, seed and dbTest
enabled so the `plan` workflow/type rows and `testAdmin`/`testAgentCli` users exist). After the
suite starts, write the temporary repo's `.blong_callrc` from the manifest's gateway port (routes
for `core.counter.next`, `ticket.`, `chat.`, `agent.`, user `testAdmin`,
`plan.tracker: blong-ticket`, `plan.mirror: false`). Teardown drops the database and removes the
temp root. Add a check that no `.blong_callrc`/`.blong_devrc` above the temp root is reachable (temp
`HOME`) and that the counter route resolves to the test gateway.

- verify: `cd realm/blong-agent && blong-dev test byok.test.ts` (stage starts, counter resolves
  locally)

Added byokStage creating a temp git repo with rush.json, gitignored plans/ and .blong_*, seeded root
memory, linked .github/skills, temp HOME/COPILOT_HOME, unique MySQL database via blong_byok env
overrides, .blong_callrc writer and isolation check; byok.test.ts starts it and the counter resolves
to the test database.

### T-1348 — Resolve a chat session's workspace from its engine account

> _2026-12-19 · realm/blong-agent · done · sha256:ef3b3da66c65_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

In `orchestrator/chat/agentChatReceive.ts`'s `openOrCreateSession`, resolve the engine account once
with `engineAccountCheck`: if it answers a `workspaceRoot`, record that path as the session
workspace with `workspaceKind: 'remote'` (D-978, matching `agentTicketClaim` and
`agentSessionStart`); otherwise, when `workspaceMode !== 'none'`, prepare under the workspace
adapter using the new session id (safe directory name) and record `workspaceKind: 'local'` and any
`baseCommit`. Reuse the already-fetched `mode` so the account is not checked twice. Add a unit test
(or extend the existing session/persona tests) proving a copilot account's `workspaceRoot` is
recorded remotely and a local persona gets a session-id directory.

- verify: `cd realm/blong-agent && blong-dev test` (existing chat/persona groups plus new assertion)

openOrCreateSession checks the engine account once and records a remote workspaceRoot as
workspaceKind remote, otherwise prepares a local workspace under the session id with baseCommit and
records workspaceKind local; unit tests cover both.

### T-1350 — Add the byok test intent and tap entry that starts the simulator and runtime

> _2026-12-19 · realm/blong-agent · done · sha256:e3411eaf2052_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

Add a `byok` intent block to `realm/blong-agent/index.ts` with the chat realm child, the Slack
listener and `slackSim` config (ports from `@feasibleone/blong-chat/testPorts.ts`), the chat forward
`{'*': 'agent.chat.receive'}`, the `plan` persona preset (workspaceMode none, tools
askHuman/finish), `agentDispatch` settings (`engineAccount: 'byok'`, question method/close,
`workerStart: false`, `shellEnabled: true`), and `watch.test: ['test.agent.byok']`. Add
`realm/blong-agent/byok.test.ts` that starts the BYOK simulator, the runtime and the stage before
loading `./index.ts` with intents ending in `byok`, sets the env overrides for the engine
account/workspace/DB/ports, loads and starts the platform, runs `platform.test()`, and stops
everything plus drops the DB in `finally`; emit an explicit TAP skip when no runtime binary exists.

- verify: `cd realm/blong-agent && blong-dev test byok.test.ts`

Added the byok intent (chat realm, Slack listener/simulator, plan persona, engineAccount byok,
question methods, workerStart false, shellEnabled true, watch test.agent.byok) and byok.test.ts
starting the simulator/stage/runtime before loading the suite, writing the temp rc, verifying
isolation, running platform.test and tearing everything down with a TAP skip when no runtime binary
exists.

### T-1351 — Script the drafting, approval and execution turns for the BYOK model

> _2026-12-19 · realm/blong-agent · done · sha256:dc87282b2f0c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

Add `server/test/byokScenario.ts` with the four-phase scenario: write `plans/greeting/plan.md` via
`bash`, run `blong-dev plan draft`, ask the scope and approval questions through `askHuman`, run
`blong-dev plan init --no-claim` and commit the memory files on approval; after the execution prompt
run `blong-dev plan claim greeting`, ask the checkpoint question, write the feature file, show and
close the tasks with `blong-dev memory show`/`memory close`, run `blong-dev plan sync greeting`,
commit the change and run `blong-dev plan release greeting`. Turns extract the ticket id, task ids
and answers from real tool results and throw a clear error naming the request when the expected
tool/result is absent. The script ends each turn with assistant text so `agentChatReceive` sends the
reply to the channel.

- verify: `cd realm/blong-agent && blong-dev test byok.test.ts` (scenario unit checks or run)

byokScenario drives all four phases and the byok lifecycle test passes against the real runtime.

### T-1352 — Assert the draft and approval lifecycle in test.agent.byok

> _2026-12-19 · realm/blong-agent · done · sha256:9f81b0c54a9d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

Add `server/test/test/testAgentByok.ts` (`test.agent.byok`, wired in the `byok` intent) with steps
that: create the plan channel through `chat.channel.create` and assert the Slack simulator recorded
create/purpose/topic; post a signed person prompt and wait for the first `askHuman` card, answer it
via signed `block_actions`, and assert the session is native and owned by the `byok` account; wait
for the draft announcement and assert the ticket is in `backlog`, type/workflow/tag `plan`,
`mirrorId` null, channel fields set, description holds the whole plan, the front matter has the
ticket id and the Slack topic names the draft; click approve, wait for the approval announcement,
and assert the memory files contain the created task/decision entries with ids allocated from the
test DB counter, the plan file is trimmed to linked tasks, the temporary repo has a
`plan: greeting #<ticketId>` commit containing the memory changes and no remote/push, the ticket
description carries `@@T-` links, and no GitHub call was made.

- verify: `cd realm/blong-agent && blong-dev test byok.test.ts`

test.agent.byok asserts draft/approval lifecycle; byok.test.ts passes.

### T-1353 — Assert the execution lifecycle and isolation guarantees in test.agent.byok

> _2026-12-19 · realm/blong-agent · done · sha256:c1ed419f5552_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

Extend the group to post the execution prompt in the same channel and assert the same session
continues: while the checkpoint question card is open the ticket is `inProgress` with the
`plan-host:byok` tag and the `blong-e2e` assignee; after answering and completion the ticket is
`review`, the host tag and assignee are cleared, every task is closed in `todo.md` and ticked in the
plan/ticket, the feature file exists and is committed in the temp repo; the final Slack message
reports the outcome; the session row is `done`, `engineMode: 'native'`, `engineSessionId` set, and
runtime events include real tool executions; BYOK requests show model `byok-sim` and tools including
`bash`, `askHuman` and `finish`. Add isolation assertions: Hindsight disabled/no Hindsight request,
no `gh`/GitHub token/remote, production URLs absent from the temp rc/HOME, and the test DB's
`core_counter` row advanced while the production counter was never contacted.

- verify: `cd realm/blong-agent && blong-dev test byok.test.ts`

Execution and isolation assertions pass, including ticket review/assignee clearing, commits,
counters and runtime events.

### T-1354 — Document the BYOK simulator and the isolated agent e2e run

> _2026-12-19 · realm/blong-agent · done · sha256:89ef65005c99_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

Add a README section describing `byok.test.ts`, the runtime binary resolution and skip behaviour,
the temporary repository/database/state layout, how to add or edit a scenario turn, and the
guarantees (no real Slack/GitHub/Hindsight/production counter, real tool calls). Mention the `byok`
intent and the plan-channel workspace rule.

- verify: `blong-dev lint --files realm/blong-agent/README.md`

README documents the BYOK simulator, runtime skip, stage, scenario turns, guarantees, byok intent
and plan-channel workspace rule.

### T-1358 — Store channel sender metadata on agent session rows

> _2026-12-19 · realm/blong-agent · done · sha256:c8b8849e1b4e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/560).

Add `channelSentAt` (`type.dateTimeNull()`) to `session` in `realm/blong-agent/meta/type/schema.ts`,
select and order by it in `adapter/db/agentSessionFind.ts`, allow patching `channelKey` and
`channelSentAt` in `adapter/db/agentSessionEdit.ts`, and include it where `agentSessionAdd` builds
the insert. Add a small injected library function/helper in the agent orchestrator that sets a
session's `channelKey` from `channelKeyOf`-equivalent address fields and stamps `channelSentAt` to
now.

- verify: `cd realm/blong-agent && blong-dev test "server/test/test/testAgentSession.ts"`

agent_session gains channelSentAt; session add/edit/find handle it and channelSender.ts holds
channelKeyOf plus the best-effort recordChannelSender stamp; realm/blong-agent tests pass (373)

### T-1359 — Record session-originated channel sends as the channel's last sender

> _2026-12-19 · realm/blong-agent · done · sha256:a3b5738dacd2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/560).

After successful outbound sends in `agentSessionAnnounce` (started/finished/failed),
`agentQuestionAsk` (channel questions), and the chat reply/greeting paths in `agentChatReceive`
(thread the current session id into `reply`), update that session with its `channelKey` and fresh
`channelSentAt`. Do not record a sender when the platform refused the message. Keep this best-effort
so a failed timestamp write never hides or aborts the message itself.

- verify: `cd realm/blong-agent && blong-dev test "server/test/test/testAgentSession.ts"`

announce, ask and chat reply/greeting paths now stamp channelKey and channelSentAt after a
successful send via recordChannelSender; realm/blong-agent tests pass (373)

### T-1360 — Route inbound channel messages to the session that last spoke in the channel

> _2026-12-19 · realm/blong-agent · done · sha256:f59f75c19886_

Planned in [the plan](https://github.com/feasibleone/blong/issues/560).

Change `findOpenChatSession` and its callers in
`realm/blong-agent/orchestrator/chat/agentChatReceive.ts` to query sessions by `channelKey` without
the `source: 'chat'` filter, order candidates by `channelSentAt DESC` with fallback to
`lastActivityAt`/`createdAt` for legacy rows, and return the newest matching session that is open
(`sessionIsOpen`) and inside the persona's continuation window. Ensure the steer path, the
queued-turn path, and `openOrCreateSession` all use this resolved session id so a prompt after a
plan execution session's announcement reaches the execution session and not the planning session.

- verify: `cd realm/blong-agent && blong-dev test "orchestrator/chat/agentChatReceive.test.ts"`

findOpenChatSession queries by channelKey without source filter, orders by channelSentAt with
lastActivityAt/createdAt fallback, and /commands plus openOrCreateSession reuse the resolved
session; realm/blong-agent tests pass (373)

### T-1362 — Cover last-sender channel routing across planning and execution sessions

> _2026-12-19 · realm/blong-agent · done · sha256:018bea594d1d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/560).

Add tests in `realm/blong-agent/orchestrator/chat/agentChatReceive.test.ts` and the server test
suite that create two open sessions with the same `channelKey`, give the planning session newer
`lastActivityAt` and the execution session a newer `channelSentAt`, and assert inbound resolves to
the execution session (including the steer path and queued path). Add a test that an outbound
announcement/question/reply stamps `channelKey` and `channelSentAt`, and that a closed last sender
is not selected.

- verify: `cd realm/blong-agent && blong-dev test`

agentChatReceive.test.ts covers last-sender ordering, legacy fallback, closed candidates, window and
recordChannelSender; testAgentSession.ts covers announce/ask/reply stamping and inbound, steer and
queued routing to the execution session; blong-dev test in realm/blong-agent passes (385)

### T-1483 — Point the agent session export at the blong copilotSession subpath

> _2026-12-20 · realm/blong-agent · done · sha256:55613a476b67_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

Update `realm/blong-agent/orchestrator/session/agentSessionExport.ts` to import
`copilotSessionFilename`/`copilotSessionMarkdown` from `@feasibleone/blong/copilotSession`, and
update `tools/blong-dev/src/commands/session.ts` to the same helper if it consumes the moved module.
Remove `blong-lib` from the agent's runtime dependencies when no other source imports it.

- verify: `cd realm/blong-agent && blong-dev test && blong-dev lint`;
  `cd tools/blong-dev && blong-dev test -- session`

agentSessionExport imports @feasibleone/blong/copilotSession; blong-dev session CLI uses the same
subpath; blong-lib removed from agent runtime deps; session tests pass.

### T-1501 — Add lightweight Prometheus manifests for the dev cluster

> _2026-12-21 · realm/blong-agent · done · sha256:2599aabe2390_

Create `realm/blong-agent/prometheus/` with a `kustomization.yaml` listing the namespace
`blong-observability`, `ServiceAccount`/`ClusterRole`/`ClusterRoleBinding` granting
`get`/`list`/`watch` on `pods` across namespaces (for pod SD), a ConfigMap with `prometheus.yml`
(`global.scrape_interval: 1m`, `global.evaluation_interval: 1m`, a self-scrape job and the
`kubernetes_sd_configs` `role: pod` job keeping `prometheus.io/scrape="true"`, setting `__address__`
from pod IP + `prometheus.io/port`, `__metrics_path__` from `prometheus.io/path`, dropping
non-running phases and adding namespace/pod/node/suite labels), a 1Gi `prometheus-data` PVC, a
`prometheus` Deployment pinning an explicit `prom/prometheus:v3.5.0` (or the current stable tag
chosen at implementation) with `--config.file`, `--storage.tsdb.path=/prometheus`,
`--storage.tsdb.retention.time=7d`, small resource requests/limits and `/-/healthy` / `/-/ready`
probes, and a `prometheus` Service exposing port 9090 with `nodePort: 30035`. Keep the manifests
plain YAML with `imagePullPolicy: IfNotPresent` like `test/integration/`.

- verify: `kubectl kustomize realm/blong-agent/prometheus` renders every object; after
  `kubectl apply -k realm/blong-agent/prometheus`,
  `kubectl -n blong-observability rollout status deployment/prometheus --timeout=120s`,
  `curl -sf http://localhost:9090/-/ready`, and a `promtool check config` inside the Prometheus pod
  against `/etc/prometheus/prometheus.yml` succeeds.

Created realm/blong-agent/prometheus manifests; kubectl kustomize renders all objects, apply rolled
out deployment/prometheus, http://localhost:9090/-/ready is ready and promtool check config
succeeds.

### T-1502 — Apply and surface Prometheus from the k3d dev-cluster scripts

> _2026-12-21 · realm/blong-agent · done · sha256:100538ce3832_

Planned in [the plan](https://github.com/feasibleone/blong/issues/585).

In `realm/blong-agent/k3d-create.sh` and `k3d-up.sh`, after the existing `test/integration/` apply
(and backend wait), run `kubectl apply -k "${SCRIPT_DIR}/prometheus"` and wait with
`kubectl -n blong-observability rollout status deployment/prometheus --timeout=120s`; keep the
operation idempotent and tolerant of a missing manifests folder the way the scripts already tolerate
a missing `test/integration/`. Update the `EXTRA_PORTS` comment so `9090:30035` names Prometheus,
add `9090` to the host-port readiness check in `k3d-up.sh`, and print `http://localhost:9090` in the
final summary of both scripts. Do not change the existing backend port mapping names or ordering.

- verify: `bash -n realm/blong-agent/k3d-create.sh realm/blong-agent/k3d-up.sh`; run
  `bash realm/blong-agent/k3d-up.sh` on the dev host and confirm the script reports Prometheus ready
  and port 9090 listening, and `kubectl -n blong-observability get deploy,svc,pvc` shows the objects
  Ready/Bound.

Updated k3d-create.sh and k3d-up.sh to apply the Prometheus manifests idempotently with rollout
wait, check port 9090 and print http://localhost:9090; bash -n passes and the manifests were applied
on the dev cluster.

### T-1582 — Deploy Prometheus independently from test/integration

> _2026-12-21 · realm/blong-agent · done · sha256:cd8454cd9711_

Move the dev-cluster Prometheus manifests to test/integration/prometheus-deployment.yaml beside the
other backends and list it in test/integration/kustomization.yaml, in the blong-integration
namespace with a NodePort 30035 Service. Remove realm/blong-agent/prometheus and the separate apply
blocks from k3d-create.sh and k3d-up.sh so the normal test/integration apply and wait covers
Prometheus; keep port 9090 in the readiness check and summary.

Moved the independent Prometheus manifests to test/integration/prometheus-deployment.yaml with its
kustomization entry; k3d scripts now rely on the normal integration apply/wait, keep port 9090
checks and print http://localhost:9090.

### T-1649 — Read the session row continuously while the page is open

> _2026-12-26 · realm/blong-agent · done · sha256:01b164bcc90f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/632).

Add `src/pages/agentSession/sessionRow.ts` exporting `useSessionRow(sessionId, initialRow)` and use
it in `AgentSessionChat`, which passes the current row to `AgentTranscript` (whose `StatusBar`
renders it). The hook reads `agent.session.get` on `sessionId` change, then every 10 seconds while
`document.visibilityState === 'visible'`, stops its interval while hidden, reads immediately on
`visibilitychange` and window `focus`, and exposes a `refresh()` the composer calls after a
transition. Each answer replaces the whole row so fields that appear, change or clear (`planSlug`,
`planTicketId`, `planUrl`, `ticketId`, `ticketTitle`, `workerId`, `modelName`, `lastActivityAt`,
`updatedAt`, `metric`) follow the server. A failed read keeps the last row and retries on the next
tick. Remove the one-shot `agent.session.get` effect in `AgentSessionChat` and the active-only poll
effect in `AgentTranscript` (its `polledStalled` folds into the fresh row); keep the row from
`agent.session.start` as the initial value and keep the 4-minute `auth.session.get` keepalive.

- verify: `cd realm/blong-agent && blong-dev test "src/pages/agentSession/*.test.ts"` plus the
  Playwright task below

Added useSessionRow in src/pages/agentSession/sessionRow.ts; AgentSessionChat passes the live row to
AgentTranscript and the one-shot read and active-only poll are removed.

### T-1650 — Derive the session status once from the fresh row and the feed

> _2026-12-26 · realm/blong-agent · done · sha256:083f475bcffc_

Planned in [the plan](https://github.com/feasibleone/blong/issues/632).

Add `src/pages/agentSession/sessionStatus.ts` and `sessionStatus.test.ts`. The exported derivation
takes the fresh row status, the feed's latest mapped status and the row's
`lastActivityAt`/`updatedAt` (for `staleRunOf`), and returns the current status plus whether a new
active epoch began. Pin the rules from "The status and watch shape": feed `finished` + row `running`
→ `done`; row `failed` + feed `running` → `failed`; row moving `done` → `running` while the feed's
last status is `finished` → `running` and a new epoch; row `running` → `done` → `done`; a repeated
unchanged row status changes nothing; active row stale by `staleRunOf` → `stalled`; settled row with
an old timestamp is not `stalled`; no row and no feed status → `undefined`. `AgentTranscript` calls
it and reports the one value through `onStatus`; `StatusBar` gets the same value, and the composer
keeps no second status.

- verify: `cd realm/blong-agent && blong-dev test "src/pages/agentSession/sessionStatus.test.ts"`

Added sessionStatus.ts and its tap tests; AgentTranscript derives one status from the fresh row and
feed, reports it through onStatus, and the status bar renders it.

### T-1651 — The composer takes transitions from server answers, not optimistic state

> _2026-12-26 · realm/blong-agent · done · sha256:15f2c612cf2a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/632).

In `AgentSessionChat`, remove `setStatus('running')` from `send` and `retry`. Await
`agent.session.prompt` (its answer carries no status, so call the row hook's `refresh()` once it
resolves) and `agent.session.retry` (apply the `status` its answer carries, falling back to
`refresh()`); leave the last confirmed status and show the error when the call rejects. `stop` keeps
applying `answered.status`. Derive `running`, `active`, `failed` and `stalled` from the one reported
status so Stop shows for active or stalled, Steer only while active, Retry only while failed and
Send otherwise.

- verify: covered by the Playwright liveness task; `cd realm/blong-agent && blong-dev test` stays
  green

Removed optimistic running writes from send and retry; prompt refreshes the row, retry applies its
answer status and refreshes, stop keeps its answer, and controls derive from the reported status.

### T-1652 — Reopen a settled session's watch from its cursor when it turns active

> _2026-12-26 · realm/blong-agent · done · sha256:152239b7c625_

Planned in [the plan](https://github.com/feasibleone/blong/issues/632).

In `AgentTranscript`, keep the watch reconnect loop and its stop-while-settled rule (`@@D-1056`),
but key the watch on the active epoch from the status derivation so a transition from settled to
active reopens `agent.session.watch` with `{sessionId, tail: 500, after: cursorRef.current}`. The
merge by event identity makes the resumed tail safe, so the reopened stream adds only unseen events.
Do not open a watch while the session is settled, and keep the recorded-trace fallback and
`data-stream` states as they are.

- verify: covered by the Playwright liveness task; a session that finishes and is prompted again in
  the same page renders no duplicate sections

Watch effect keys on the settled-to-active epoch and reopens from cursorRef.current; the memory
telemetry ring now numbers records with a monotonic offset so the resumed cursor delivers unseen
events.

### T-1653 — Extract the transcript scroll-follow rules into a tested state machine

> _2026-12-26 · realm/blong-agent · done · sha256:5e92712439ff_

Planned in [the plan](https://github.com/feasibleone/blong/issues/632).

Add `src/pages/agentSession/transcriptScroll.ts` (pure, no DOM) and `transcriptScroll.test.ts`. The
reducer takes gesture direction, scroll samples `{top, height, clientHeight, user}`, layout height
changes and programmatic writes `{top}`, and returns `{stick, pin}`. Rules: a user-driven sample
whose `top` moved up by more than 2px turns stick off; a user-driven sample within 48px of the end
turns stick on; a layout change or programmatic write never changes stick and pins only while stick
is on; content that fits (`scrollHeight <= clientHeight + 1`) has an on stick. Pin the same cases in
tests: growth while stuck pins and stays stuck; shrink/collapse while stuck pins and stays stuck; a
user up-scroll unsticks and later layout growth does not pin; a user scroll back to the end
re-sticks; programmatic and layout samples leave stick unchanged; content that fits is stuck.

- verify: `cd realm/blong-agent && blong-dev test "src/pages/agentSession/transcriptScroll.test.ts"`

Added the pure transcriptScroll reducer and tests covering growth, collapse, user gestures,
programmatic writes and fitting content.

### T-1654 — Wire the transcript to user gestures and observe its content size

> _2026-12-26 · realm/blong-agent · done · sha256:5759068a3c61_

Planned in [the plan](https://github.com/feasibleone/blong/issues/632).

In `AgentTranscript`, replace `stickRef`, `lastTopRef`, the hand-written `onScroll` heuristic and
the `[rows.length, sections.length, stream.open]` effect with the reducer from the previous task and
one immediate pin on open. Observe every direct child of `.agent-transcript` with a
`ResizeObserver`, re-synced from a `MutationObserver` on child list changes, and pin to
`scrollHeight` in a `requestAnimationFrame` when the reducer says so. Mark the hook's own
`scrollTop` writes with the expected top so the resulting scroll event is classified as
programmatic. Attach passive `wheel`, `touchstart`/`touchmove`/`touchend`, `keydown` and
`pointerdown` listeners: a gesture opens a user-engagement window that each following scroll event
extends until scrolling goes quiet, and a pointerdown on the transcript's own scrollbar gutter arms
the same window until pointerup/pointercancel. Ignore gestures whose target is inside `.agent-code`,
`.agent-diff`, `.agent-table` or `.agent-diagram`. Expose `data-stick="yes|no"` on
`.agent-session-view`. The newest section's open-while-running rule (`@@D-1056`) and every card
header's click handler stay unchanged; their expansion and collapse now pass through the layout
path.

- verify: covered by the Playwright scroll task; `cd realm/blong-agent && blong-dev test`

Replaced the scroll heuristic and timers with the reducer, ResizeObserver on transcript children,
MutationObserver resync, gesture listeners, programmatic write marking and data-stick on the view.

### T-1655 — Contain the detail scrollers so they cannot move or unstick the transcript

> _2026-12-26 · realm/blong-agent · done · sha256:9b63830bff36_

Planned in [the plan](https://github.com/feasibleone/blong/issues/632).

In `src/pages/agentSession/agentSession.css`, add `overscroll-behavior: contain` to `.agent-code`,
`.agent-diff`, `.agent-table` and `.agent-diagram`; keep their `max-height: 24rem` and horizontal
scrolling. Ensure the gesture guard in `AgentTranscript` skips wheel/touch/key events whose target
is inside those boxes, so scrolling a detail's own box to its edge and past it neither scrolls the
transcript nor changes stick.

- verify: the Playwright scroll task's nested-scroller case shows the transcript `scrollTop` and
  `data-stick` unchanged

Added overscroll-behavior: contain to code, diff, table and diagram boxes and ignored gestures
targeting inside them.

### T-1656 — Prove the live session row and watch reopen against the portal

> _2026-12-26 · realm/blong-agent · done · sha256:ce727fbdb144_

Planned in [the plan](https://github.com/feasibleone/blong/issues/632).

In `realm/blong-agent/test/agentSession.play.ts` (or a new spec beside it), drive server-side
transitions through `portal.call` rather than adding gateway routes for the test. Give the
`playwright` intent in `realm/blong-agent/index.ts` a scripted `sim` engine account (the shape
`integration` uses) so a run can be started and prompted without a model key, or seed a running
session in `test.agent.ui` if `agent.session.stop` alone suffices. Cases: open a running session,
end it server-side (`agent.session.stop` or let the scripted run finish), and assert the status
pill, composer controls and activity time update without reload within 20 seconds; in the same page
call `agent.session.prompt` on the settled session and assert the pill turns `running`, Stop/Steer
appear, and the new prompt and events render below without duplicates; with a page open call
`agent.session.link` with `planSlug` and `planUrl` and assert the Plan link appears in the bar
without reload. Use `expect(...).toHaveText`/`toBeVisible` with timeouts, no fixed waits.

- verify: `cd realm/blong-agent && blong-dev playwright test/agentSession.play.ts`

Added the live-row/plan-link and settled-prompt watch-reopen Playwright cases with a scripted sim
engine account and seeded sessions; both pass.

### T-1657 — Prove the transcript stick through growth, collapse and manual scrolls

> _2026-12-26 · realm/blong-agent · done · sha256:341bd43fc116_

Planned in [the plan](https://github.com/feasibleone/blong/issues/632).

In the Playwright spec, open a session whose transcript overflows its box (a smaller viewport or a
longer seed). Assert growth within an existing section keeps the transcript at its last row
(`scrollTop + clientHeight` within a few px of `scrollHeight`) with `data-stick="yes"`, for example
by expanding a tall card or letting a long message and diagram render. Assert the active turn's
auto-expand and collapse on settle leaves `data-stick="yes"` and the transcript pinned. Wheel up
over the transcript and assert `data-stick="no"` with a moved `scrollTop`; expand content and assert
`scrollTop` did not move; wheel back to the end and assert `data-stick="yes"`. Expand a tall
`.agent-code` or `.agent-diff`, wheel inside it past its end, and assert the transcript `scrollTop`
and `data-stick` did not change.

- verify: `cd realm/blong-agent && blong-dev playwright test/agentSession.play.ts`

Added the Playwright transcript scroll case covering growth, settle collapse, wheel up/down and
nested diff scrolling; it passes.

### T-1658 — Verify the session page's unit tests, Playwright spec and lint

> _2026-12-26 · realm/blong-agent · done · sha256:bf8f84121ff8_

Run the realm's gates on the changed files from `realm/blong-agent`: `node --run typecheck`,
`node --run ci-lint --` with the changed files under `src/pages`, `blong-dev test` and
`blong-dev playwright test/agentSession.play.ts`. Fix every finding; do not rewrite the existing
transcript snapshots for an intended-invisible change (the additions are attributes and CSS
containment, and a visible diff needs a reason).

- verify: `cd realm/blong-agent && node --run typecheck`
- verify: `cd realm/blong-agent && node --run ci-lint -- src/pages`
- verify: `cd realm/blong-agent && blong-dev test`
- verify: `cd realm/blong-agent && blong-dev playwright test/agentSession.play.ts`

typecheck, changed-file lint, the realm unit suite and the full agentSession Playwright spec pass
with existing screenshots unchanged.

### T-1636 — Re-activate the ticket and assignee when a session continues

> _2026-12-26 · realm/blong-agent · done · sha256:88853d50b641_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

Add `orchestrator/ticket/agentTicketActivate.ts` (and a gateway validation if called from a session
route) extracted from `agentTicketClaim`'s activation steps: take
`{ticketId, sessionId?, workerId, githubLogin?}`, claim/renew the lease with `taskTicketClaim`, keep
the ticket's existing tags and add `plan-host:<workerId>`, move the ticket to `inProgress` only when
its state is `todo`/`backlog`/`review` (avoid a same-state edit), and call `taskTicketAssign` with
the account's `githubLogin` (best-effort with a warning). Call it before `agentSessionRun` from
`orchestrator/session/agentSessionPrompt.ts` (replacing its partial claim/edit and adding the
assignee and host tag), from `orchestrator/chat/agentChatReceive.ts` when the resolved `existing`
session has `source: 'ticket'` and a ticketId, and from `orchestrator/chat/agentChatQueuedRun.ts`
when a queued turn continues an existing ticket session. Leave chat sessions (`source: 'chat'`)
untouched. Update the execution section of `.github/skills/blong-plan/SKILL.md` so a follow-up on a
released plan re-runs `blong-dev plan claim <slug>` before changing anything, restoring the local
front matter, active pointer, ticket tag and assignee.

- verify: `blong-dev test server/test/test/testAgentTicket.ts`
- verify: `blong-dev test orchestrator/chat/agentChatReceive.test.ts`

Implemented and verified during plan execution.

### T-1637 — Keep the blong-ask fallback channel off session channel binding

> _2026-12-26 · realm/blong-agent · done · sha256:6deb7c2d6a18_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

Change `realm/blong-agent/source/channelSender.ts` so `recordChannelSender` accepts the deployment's
`questionFallback` and skips an address matching its platform, account (when the fallback names one)
and conversationId. Pass `settings` from `agentQuestionAsk`, `agentSessionAnnounce` and the chat
`reply` helper. In `findOpenChatSession` (`orchestrator/chat/agentChatReceive.ts`), when the queried
channel key is the fallback's, only `source: 'chat'` candidates are eligible so a legacy ticket row
cannot capture the channel. Add tests: a ticket session asking or announcing in fallback leaves its
`channelKey` unchanged; an inbound message in fallback continues the ad-hoc chat session and never a
ticket/plan session; a work channel still routes to the ticket session that last spoke there. Update
the fallback wording in `.github/skills/blong-ask/SKILL.md` and the planning page.

- verify: `blong-dev test orchestrator/chat/agentChatReceive.test.ts`
- verify: `blong-dev test server/test/test/testAgentSession.ts`

Implemented and verified during plan execution.

### T-1638 — Verify execution claims and question rules hold on a follow-up

> _2026-12-26 · realm/blong-agent · done · sha256:7b7ac90dec4a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

Add server-level coverage in `server/test/test/testAgentChat.ts` and
`server/test/test/testAgentSession.ts` for a ticket session released to `review` with its assignee
cleared: a channel message, a page prompt and a queued run each leave the ticket `inProgress` with a
lease, the worker's `plan-host:` tag and the account login as external assignee; the fallback path
leaves the ticket alone. Run the touched tests and lint the skill.

- verify: `blong-dev test server/test/test/testAgentChat.ts`
- verify: `blong-dev test server/test/test/testAgentSession.ts`
- verify: `blong-dev test orchestrator/chat/agentChatReceive.test.ts`
- verify: `cd ../.. && blong-dev lint --files .github/skills/blong-{plan,ask}/SKILL.md`

Implemented and verified during plan execution.

### T-1642 — Set the channel title from the agent session state

> _2026-12-26 · realm/blong-agent · done · sha256:d367d26dcf6b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

Add `channelTitleMethod` to `IAgentDispatchSettings` (default `chat.channel.purpose`) and a
best-effort helper in the agent realm that dispatches `chat.channel.purpose` with
`chatChannelTitle({title: ticketTitle, ticketState, sessionStatus})`. Resolve the channel from the
ticket row (`platformName`/`accountAlias`/`conversationId`) or the session's parsed `channelKey`;
skip the fallback address and skip chat-only sessions with no ticket. Call it when a ticket session
becomes active (`agentTicketClaim`, `agentSessionResume`, `agentSessionPrompt` activation), suspends
(`agentSessionSuspend` → ⏸️), and finishes/fails (`agentTicketRelease` / `agentSessionAnnounce` →
review/done/failed). Log a warning and continue if the chat realm refuses. Test the payload and
fallback skip in `testAgentSession.ts` and `testAgentTicket.ts`.

- verify: `blong-dev test server/test/test/testAgentSession.ts`
- verify: `blong-dev test server/test/test/testAgentTicket.ts`

Implemented and verified during plan execution.

### T-1644 — Persist the reasoning-lost diagnostic on the agent session event log

> _2026-12-26 · realm/blong-agent · done · sha256:5626fd6aeeb5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

`agentSessionRun` already logs each engine `events` entry through `logEvent`; assert that a native
engine result carrying a `diagnostic` event reaches `agent_event` and the session feed, and that a
failed run still writes its `failed` event with the diagnostic retained. Add the coverage in
`server/test/test/testAgentNative.ts` (or `testAgentSession.ts`); adjust the session feed projection
only if the new event kind needs a readable summary.

- verify: `cd realm/blong-agent && blong-dev test "server/test/test/testAgentNative.ts"`

Implemented and verified during plan execution.

### T-1646 — Extend the BYOK lifecycle for the ask-tool approval and delivery flow

> _2026-12-26 · realm/blong-agent · done · sha256:f30327eb800f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

Update `realm/blong-agent/source/byok/byokScenario.ts` and `server/test/test/testAgentByok.ts`:
scope and draft-review questions arrive as Slack prompt cards (using `slackPromptCards`), clicking
the confirm card runs `blong-dev plan approve` and the test asserts one commit whose subject starts
`plan: greeting #` and whose files are only memory files; on completion the delivery card is asked
and answered (choose `pr` or `commit`) and the test asserts the message prefix (`feat:`/`fix:`),
that the PR path creates a branch and leaves the checkout on `main`, and that the ticket ends in
`review`; answer a row directly with typed text once to assert the card is dismissed and the review
continues. Extend the simulator only if the new interaction needs it, and keep the run isolated (no
real Slack, GitHub or Hindsight).

- verify: `cd realm/blong-agent && blong-dev test "byok.test.ts"`

BYOK lifecycle updated and passing: scope/draft cards, typed review superseding the card, plan
approve commit with only memory files, delivery card with pr, branch commit/push, gh pr create and
switch back to main.
