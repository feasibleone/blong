# Frictions — realm/blong-agent

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `realm/blong-agent`; anything cross-cutting belongs in the repository-root
memory.

## Open

### F-655 — An integration run exits on CI, not on a timeout or a flag

> _2026-10-31 · realm/blong-agent · open · sha256:92306d854fec_

An integration run does not need a timeout and does not need an exit flag: the framework already
derives it, `integration.exit` is `isCI()` in blong-gogo/src/load.ts, so
`CI=1 blong ./index.ts integration` runs the groups and returns with a status. Three runs were
wasted waiting on `timeout 150` before that was read. The same runs then exposed a second lesson
worth keeping: a column that holds JSON comes back as the text that was written or already parsed,
depending on the driver, and `String(parsed)` is `[object Object]`, which fails as a JSON syntax
error two files away from the cause. The checkpoint transcript is now read through one helper that
accepts both shapes.

### F-656 — A fixture pool without a reset lets test order decide a claim

> _2026-10-31 · realm/blong-agent · open · sha256:33cca1b41ba7_

Two things made the agent realm's first groups pass for the wrong reason before they passed for the
right one. A fixture pool that only hands tickets out makes every test depend on the order the
groups ran in, so a claim in one group decided what a claim in the next one got; the pool now
answers `task.pool.reset` and each group starts from its first ticket. And a session leaves behind
by a step that used another worker id is a session this host cannot suspend or answer, so a lookup
by session had to name the worker too — `agent.session.find` takes `workerId`, and the resume
precondition compares it with the host on purpose. Both were silent: the first surfaced as a missing
ticket, the second as `resumed: false` from a session that was never ours.

### F-658 — A question lost its channel at the tool boundary

> _2026-10-31 · realm/blong-agent · open · sha256:ca7ad84165c0_

The seam test found a chain of three things, none of which any single-realm test could see. The
agent dropped the ticket's channel at the tool boundary — `agentToolRun` called `agent.question.ask`
without `platform`/`account`/`conversationId`, so the question parked under a fallback conversation
id (`ticketId`) that no answer would ever name. Chat minted its own prompt id, so the id this realm
had already checkpointed could not be the id the answer quoted; `chat.prompt.ask` now takes an
optional `promptId` from the caller. And the checkpoint is written before the ask, so a delivery
that arrives in the microseconds between the two finds nobody parked yet — the test retries the
delivery, which is what a platform does with a retry, and the parked promise stays the authority on
which one counted. The lesson is that a cross-realm seam fails on the ids and the addressing, not on
the logic: each side was correct alone.

### F-659 — One stale suspended session without a checkpoint failed a whole suite

> _2026-10-31 · realm/blong-agent · open · sha256:e257e251b4e4_

A tick that resumed every waiting answer threw agent.checkpointMissing for a row left behind by an
earlier notify run, and that single error failed the session group and every step after it, which
read as a regression from an unrelated change. A session that cannot be replayed must be skipped and
logged, and recovery purges it once it is stale, because one bad row is not a reason to stop the
loop. Clear the rows a test run leaves behind when the path under test is being changed.

### F-660 — A contributed port that the process Service already carries is a duplicate

> _2026-10-31 · realm/blong-agent · open · sha256:64ec470deabd_

Contributing k8sPorts http 8080 to make the gateway reachable produced a Service with the port
twice, because the generator appends rpc and http for every deployment and then appends the
contributed ports beside them. The gateway was reachable all along; what was missing from the run
was the kustomize realm itself, which loads only when the entry package declares
@feasibleone/blong-kustomize as a dependency. The symptoms of both were the same empty tree, so
verify the object before adding a key that names it.

### F-670 — A chat deployment started the ticket worker

> _2026-11-01 · realm/blong-agent · open · sha256:0599a6ce11d6_

The `slack` intent ran the agent worker, whose fixture tickets name an engine account the deployment
does not have; the tick asked a question through chat with it, the ask threw `slack.accountMissing`,
and the process died. The same worker recovery-scanned sessions left by tests and asked in their
simulated channels, which is where the `the conversation is not one the app can see` errors came
from. A conversation deployment claims no tickets, so `workerStart` is false there.

### F-671 — A colon in a prompt id broke every control that carried it

> _2026-11-01 · realm/blong-agent · open · sha256:0067f6c3c333_

A platform carries a question id inside an interactive element own id, and that id is split on
colons to be read back: `chatPromptSubmit:<promptId>`. A prompt id derived from the channel as
`pick:slack:blong-bot:C0CD...` therefore shifted every field after it, so a submit arrived with the
prompt id `pick`, matched nothing parked, and was forwarded as an answer nobody waited for. The
visible symptom is that clicking does nothing and the next typed message claims the pending question
instead. Keep a prompt id free of the separator.

### F-672 — An event payload was written wider than its column

> _2026-11-01 · realm/blong-agent · open · sha256:e689f23c36c0_

`agent_event.payloadJSON` is 8000 characters, and only one caller remembered to truncate: a suspend
or resume wrote a whole question or answer and the insert failed with Data too long for column
payloadJSON, taking down the run that was recording it. A trace field has one writer boundary, so
the truncation belongs in `agentEventAdd` where no caller can forget it.

### F-778 — the tap gate ran no group, so a ticket test rotted unseen

> _2026-11-20 · realm/blong-agent · open · sha256:14f89968a5d4_

The tap gate for `realm/blong-agent` ran no test group at all: `index.test.ts` booted the platform,
asserted two methods were attached, and stopped. The realm's groups lived only in
`integration.watch.test`, which a `blong ./index.ts` run reads and a tap entry does not, so every
group was executed by a CLI run and by nothing in CI. A ticket test drifted with the stack: it
matched `/workspace/` against `failure.code ?? failure.message`, and over a dispatch only the
rendered message survives, where the word carries a capital — green in the one place nothing ran,
red the first time a `blong ./index.ts dev integration` run executed it. The lesson is that a gate
which asserts a realm _boots_ is not a gate over the realm: wire `platform.test(undefined)` in the
entry so the same list a deployment runs is the one the report covers.

### F-828 — The documented account check had no route behind it and a payload flag the CLI never parses

> _2026-11-24 · realm/blong-agent · open · sha256:c6da4a990c53_

`blong-dev call engine.account.check --account srv1` was the documented way to prove a runtime, and
it could not work three ways at once. The method is an engine-adapter handler with no gateway
validation file, so no gateway served it and a plain call answered `Not Found`; `--account` is not a
payload flag the command parses (only `--payload.<path>` is), so the payload would have been empty;
and with no `route` entry and no `--target` the call fell back to the only server the repository's
`.blong_callrc` declares, a deployment that answered `gateway.mleUndecoded` — the MLE hook refusing
an encrypted body on a path that does not decode MLE, which includes the not-found route and reads
as a cipher problem rather than a missing route. The route now exists in
`gateway/engine/engine.account.check.ts`. The lesson is that a documented `blong-dev call` line
needs a route behind it and the payload spelling the CLI actually reads.

### F-837 — A snapshot inside the pixel budget is never rewritten, even with --update-snapshots

> _2026-11-24 · realm/blong-agent · open · sha256:3cdc59528ddb_

The transcript picture kept showing numbers from a build that had already changed: the page rendered
`800 ms` while the committed PNG still said `300 ms`, and `blong-dev playwright --update-snapshots`
reported `1 passed` without rewriting the file. The cause is
`expect.toHaveScreenshot.maxDiffPixelRatio: 0.001` in the core Playwright config — a changed digit
in a 1280×1600 picture is a few hundred pixels, well inside the budget, so Playwright judges the
snapshot current and `--update-snapshots` (mode `changed`) writes nothing. The flag has to be
`--update-snapshots=all` to rewrite unconditionally, and `npx playwright test` reaches it directly
while the dev CLI's own flag did not. The lesson: when a snapshot is meant to change and the run
says it passed, check the file's mtime before believing the run, and never debug the page for a
value the picture is not reading.

### F-838 — A pattern subpath in a package's exports map does not resolve under the tap loader

> _2026-11-25 · realm/blong-agent · open · sha256:7efe7a5ca039_

`import bash from '@speed-highlight/core/languages/bash.js'` resolves under plain node and under
Vite, and under tap it fails with `ERR_PACKAGE_PATH_NOT_EXPORTED` naming `./languages/bash.js`,
because the package's exports key is the pattern `./languages/*.js` while the index `./languages` is
a literal key and resolves fine. The unit suite is the gate, so the per-language imports — the thing
that keeps a bundle to the grammars it uses — had to be replaced by the whole registry. The lesson:
before designing around a package's granular subpath exports, put one such import in a tap test file
and run it; a literal subpath resolving is not evidence that a pattern subpath will, and the failure
appears only in the suite, after the browser build has already worked.

### F-843 — blong ./index.ts dev never finishes starting, so a manual run is the playwright intent set

> _2026-11-25 · realm/blong-agent · open · sha256:bf6a46935db6_

`blong ./index.ts dev` — the command the skill calls the developer loop, and the port
`.blong_callrc` names for `local` — never finishes starting on this machine: the log stops after
every port's `adapter.ready` and nothing listens, which reads as a hang rather than as a refusal.

Two things were learned finding the run that does work. The intent list decides the rc file by its
LAST name, so `dev microservice` reads `.blong_microservicerc` (absent) and silently loses the dev
rc — `dev` has to be last, or `--config` names the file. And starting is what `integration` fixes:
it sets `canSkipSocket`, so a call resolves in-process instead of dialling a service name; without
it the run either stalls at the post-ready steps or, with `--resolution=false`, dies on `EAI_AGAIN`
for `rpc-core`.

The recipe that listens, keeps the dev rc's engine accounts and streams into the page runs
`blong-watch microservice integration dev --config .blong_devrc` with `--gateway.port=8080` and
`--resolution.portGateway=8080`. The browser runner's own list adds `playwright`, which is what a
spec wants and what a watched run should leave out: it switches the feed to the in-memory ring, so a
run somebody is observing publishes nowhere. Until `dev` alone is repaired, that is what a manual
run is, and `scripts/runTask.sh` and the session pattern doc both say so.

### F-875 — Three silent rootless-podman stalls stopped a k3d cluster from forming on a new host

> _2026-11-29 · realm/blong-agent · open · sha256:b4f3aae3877d_

Provisioning a worker host from copilot-runtime.sh alone left k3d stuck three separate times, each
with a different silent cause. First, user@.service delegates only cpu memory pids by default, so
rootless k3s died with "failed to find cpuset cgroup (v2)" while its container still reported Up and
nothing listened on 6443. Second, podman logs default to journald and a system user created by
copilot-runtime.sh cannot read the journal, and k3d starts nodes in sequence by waiting for a
"Successfully registered node" line, so it waited for ever with an agent container that was never
started. Third, netavark and aardvark-dns are only Recommends of podman, so podman fell back to CNI,
where container names do not resolve and the k3d agent could never reach its server by name. All
three are steps in blong-host.sh now, and so are two habits the diagnosis needed: the podman service
behind the socket caches containers.conf at startup, so a config change needs
`systemctl --user restart podman.socket`, and a config key the file does not know (backend instead
of network_backend) is ignored without a word.

### F-876 — Visual baselines drifted one percent on a host with almost no fonts

> _2026-11-29 · realm/blong-agent · open · sha256:b2a0513dbf2f_

Playwright ran on a fresh host but every spec that compares against a committed baseline failed on
about one percent of its pixels, which reads like a rendering bug rather than a missing dependency.
The host had eight fonts against fifty-eight on the development machine; installing
fonts-liberation, fonts-noto-color-emoji, fonts-freefont-ttf and fonts-unifont made the same three
marine species specs pass unchanged on a host that already had a desktop font set. Two things made
the diagnosis slower: the --with-playwright step of blong-host.sh used `npx playwright install-deps`
in the workspace root, where a pnpm workspace has no playwright binary, and the step ran as root
through `bash -c` with no nvm on PATH, so it failed with "npx: command not found" and only warned;
and a missing font leaves the page fully rendered and interactive, so only the pixel comparison
fails. The step now installs the font set from apt unconditionally and runs install-deps with the
dev user's node through the package-local binary.

### F-882 — Prompt sessions hit the not-null ticketId and the same-second release tie

> _2026-12-02 · realm/blong-agent · open · sha256:a398d5b6309c_

`agent_session.ticketId` is NOT NULL in every database that predates prompt sessions, and the schema
sync adds columns rather than relaxing one, so the first live start failed every insert with "Column
'ticketId' cannot be null". The chat realm already stands its conversation key in for the ticket; a
prompt session now stands its own id in, and `source` is what says there is no ticket.

The same run exposed a second trap: a ticket keeps one row per attempt, and `updatedAt` is kept to
whole seconds, so several attempts tie. `agentTicketRelease` found the newest row by ticket and
updated whichever the sessionId tie-break put first, while the recovery test read the row it had
suspended and saw it still suspended. The release now takes a session id and every caller that has
one passes it; the ticket-only form remains for a claim that has no session yet.

### F-883 — The live start's transcript died with the harness's memory ring

> _2026-12-02 · realm/blong-agent · open · sha256:300236f8df75_

The first live nuc session persisted its row and its `agent_event` trace, but the Playwright
intent's telemetry source is `memory`, and the ring died with the harness process. Opening the
session later drew nothing: `agent.session.watch` had no records to send, while the trace held the
call, its result and the answer. The memory source is deliberate for a hermetic browser run; the
lesson is that a session meant to be read afterwards must run in an intent whose telemetry goes to
Kafka, and the page now falls back to `agent.event.find` when the feed yields nothing.

### F-884 — A live session froze while the agent worked, and no page said why

> _2026-12-02 · realm/blong-agent · open · sha256:4b644a4e6387_

A live session on nuc looked healthy and was not: the transcript stopped at its second minute while
the agent worked for ten, the header read TOKENS 0 for a run that had narrated paragraphs, and the
composer's Send stayed disabled after the run had ended. Four separate causes, none of them visible
from the page.

The watch ended on its own — a consumer error or an idle broker — and the page had no reconnect, so
the stream's end was indistinguishable from the session's.

The token count read only `message` events while the copilot runtime narrates through `reasoning`.
The browse list's Turns column read `agent_session.turnCount`, which is written once at insert and
never moves; the live number is in `agent_sessionMetric`.

And two edits did not reach the running process: `adapter/db/agentSessionFind.ts` kept answering the
old shape until the backend was restarted, so a change verified by reading the source was not what
the UI ran. Restart the backend after an adapter change before believing a result.

The server log also carried `Kafka answered no delivery report for ... in 10000ms` for a caller that
asked for 2000 ms: the adapter's `produceTo` dropped `params.timeoutMs`, so the caller's budget
never reached `messageSend`. It also warned about eleven `delivery-report` listeners on the kept
producer — ordinary concurrency, since each held send owns one until its report arrives, so the
ceiling is now lifted on the producer rather than the sends serialised.

### F-885 — The runtime's own logs are out of reach, so the trace is the only evidence

> _2026-12-02 · realm/blong-agent · open · sha256:8059580a6edf_

A native run's failure can be the runtime's to explain — a provider answering 400, a session that
stalls, a reasoning replay the provider refuses — and that side is not readable from the workspace:
the runtime is a separate host reached only through its authenticated connection, with no shell for
the realm and no log file it can open. So the only evidence of such a failure is what the realm
recorded, and a report that says "the engine failed" without it leaves the reader comparing timings.

That is why the kind keeps what the runtime says in the run's trace — its own error event, and the
skills it resolved (`@@T-854`) — and why an investigation that needs the runtime's side of an
exchange should arrange a way onto that host before it starts, rather than after it has run out of
things to read.

### F-910 — The agent portal had no ticket pages: the browser half was never named

> _2026-12-03 · realm/blong-agent · open · sha256:960a7cadc129_

The deployment hosts the ticket realm's server half for the agent's own work, and the portal showed
no ticket menu at all: the browser suite named chat, viewer, agent and access as children, and never
ticket, so the model pages were not registered and nothing generated their entries. The board's
entry comes from the suite's own menu block, which is the other half of the same omission — the
menus a suite adds are merged into the generated ones, so the block was simply missing rather than
wrong. Found by looking at the UI, not by a test: the tap suite loads the server platform only, and
the agent's Playwright spec clicks one method it knows, so nothing asserted that the realm's pages
reached the bar. A portal test that clicks a ticket page and reads the menubar is now what covers
it.

### F-925 — A busy host must be a live session, not any row that says running

> _2026-12-05 · realm/blong-agent · open · sha256:e4c58091fb38_

A busy window has to be a _live_ one. The first cut counted any session of the host in
`claimed`/`running`/`awaiting`/`suspended`, and the agent suite went red the moment it ran: a
process that was killed leaves a `running` row behind, a suspended session waits for a person
indefinitely, and a shared development database already held dozens of both — so the host read
itself as busy for ever and claimed nothing. The rule now counts `running` and `awaiting` inside
`busyTtlMs` (default five minutes), leaving a stale row to the recovery scanner, which is the layer
that decides what to do about one.

The same run found a second, unrelated cost: the assertion-driven fixtures of `realm/blong-agent`
create tickets through the ticket realm, and those now open at `backlog`, so every claim in that
suite was refused until the seed began naming `stateId: 'todo'`. And `ticket.ticket.claim` allowed a
second caller to take a ticket whose lease was still live, because the state no longer said who held
it — the lease is now the only thing that refuses, which is what the tests were asserting all along.

### F-933 — a deployed bundle with peakWindow in orchestrator/worker silently stops the worker tick

> _2026-12-08 · realm/blong-agent · open · sha256:2c120fb331d0_

The deployment at chat.feasible.one has claimed nothing since 16:22 on 2026-12-08, and the scenario
harness is what made it visible: a ticket sat in todo with the right tag for fifteen minutes. The
pod log holds the reason — Watch error loading orchestrator/worker/peakWindow.ts: probably a generic
source code was put in a handler group folder — and the deployed bundle still lists peakWindow.ts
and peakWindow.test.ts in orchestrator/worker/, while the working tree has both gone. The worker
group therefore fails to load, agent.worker.tick is not registered on the agentDispatch port, and
the tick interval's dispatch rejects every five seconds. Two things cost the time: the interval
ended in .finally with no .catch, so the rejection was silent, and a pool with a waiting ticket
looks exactly like an idle host. The dispatch now warns once when a tick cannot be dispatched; the
claim itself returns with the next image, which is built from a tree that no longer has the file.

### F-934 — a Slack refusal out of the ask path crash-looped the deployed worker

> _2026-12-08 · realm/blong-agent · open · sha256:55b31d236aa0_

The v1.63.0 deployment went into CrashLoopBackOff within minutes: the pod started, the tick claimed
blong-sport (todo, whose last session had ended badly), the claim asked a person whether to continue
it, and chat.prompt.ask answered slack.refused — the conversation is not one the app can see. The
exception came back out of agent.worker.tick and Node exited on the unhandled rejection, six times
in ten minutes. Three things compounded: a question was asked for a ticket that names no
conversation, so the ticket id was sent as one; the ask's failure was not caught where the claim
depends on it; and the tick's dispatch ended in .finally with no .catch, so no failure was
survivable. The guards are in now — the claim only asks where somebody can answer, an undeliverable
question gives the ticket back, the budget gate skips itself without a conversation, and the
dispatch reports instead of dying — but the lesson is that a path which talks to a person is a
dependency on an external service and must never be the thing that takes a host down.

### F-935 — a card title is not the block limit, and a statement there read as half a question

> _2026-12-08 · realm/blong-agent · open · sha256:034076ba4ae0_

The first question the deployment asked, "continue the last session of this ticket", arrived in
Slack as a card titled "The last session of this ticket ended as running. Continue it from w…" — a
statement, cut mid-word, with the actual question in the part nobody could see. Two things had to be
wrong at once. The splitter only used the first sentence when the whole text exceeded the 150
characters a Slack block allows, so a hundred-character question went to the card whole; and the
card shows far less than the block limit — about sixty characters — which no limit in our code
described. The splitter now takes the first sentence whenever there is a second one, and the
questions the claim and the budget ask open with the question so the title is the part a person
answers. What would have found this sooner is a test that renders a real card rather than one that
measures characters.

### F-962 — A stuck ask_user and two overlapping runs made every prompt abort

> _2026-12-12 · realm/blong-agent · open · sha256:8f4c34bc688d_

A deployed session that is prompted again dies within seconds with
`The requested run was aborted before completion`, and the runtime journal names the cause
`abort {reason: user_initiated}` — which reads as a person pressing stop, so the investigation went
looking for a turn limit that was never there. Three things were established from the pod's log, the
runtime journal and the account config.

First, the reason is a default, not a witness: any client `abort()` records `user_initiated` unless
it passes a reason, and the adapter aborts in two places — `park()` when a question suspends the
run, and the idle watchdog when `account.timeoutMs` passes with no event. This deployment sets
`timeoutMs: 600000`, so the watchdog is live, and a model that called `ask_user` at 22:36:32 and
then heard nothing for ten minutes was aborted by it at 22:46:32.

Second, the question is never answered. On timeout `agentQuestionAsk` answers `suspended`, the
adapter parks by aborting, and the runtime's request stays in its `input-request-journal` — four
unanswered ones had accumulated (21:24, 21:28, 21:56, 22:36), so every later resume entered a
session holding pending input and died in seconds.

Third, the runs overlapped. `agentSessionRun` refuses a `suspended` session but never a `running`
one, so a second prompt started a second run at 22:43:52 while the 22:33:41 run was still waiting;
and `sessions`/`copilotClose` are keyed by workspace rather than by session, so the finishing run
disconnected whichever session object sat at that key and aborted the other run's live turn. One
stuck question therefore turned into four consecutive failures.

What the turn budget does is ask ("Should this session carry on with the ticket?") before the engine
is called and park the session; a run that reached `session.resume` and `assistant.turn_start` never
saw the gate, and the runtime reported `sessionLimits: null`. The fixes this points at are a
running-guard on the run, a session-keyed close, and answering or cancelling the runtime's pending
user-input request when a question is parked.

The recovery that worked on 2026-12-12: the runtime on the nuc was killed and restarted, and while
it was down the pending `input-request-journal` folders of seven sessions were moved aside, because
that journal is read back on resume; the agent pod was then restarted so its SDK clients and the
leaked run were replaced rather than reused. `plan init --dry-run` afterwards reported nothing left
to create and named the ticket and the channel it would open. The row a failed run leaves is
`failed`, which `agentSessionPrompt` accepts, so the session continues from a fresh prompt.

### F-963 — A run that waits for its own row left the host busy for a minute

> _2026-12-13 · realm/blong-agent · open · sha256:4f5587168bb7_

The agent suite reported 14 failures — the session, recovery, observability and ticket groups — and
a stash-based run on the untouched tree reported the same 14 names, which was read as proof that
they predated the change. They did not. The change under test had a real fault: the ownership wait
added to the run also waited when the caller had already put the row in `running`, so
`agentSessionStart` and `agentSessionRetry` left a session `running` for the whole minute the wait
lasts. Every later test then found the host busy, the tick refused to claim, and a test that read a
session id off a refused tick failed with `Session undefined does not exist`.

The baseline was confounded by the shared test database: the failing run had already left `running`
rows behind, and the next run inherited them, so the untouched tree looked just as red. A baseline
compared in the same database is not a baseline — it has to be measured on a clean one, or after the
stale rows have expired.

The real lesson is narrower and worth keeping: a run that waits for its own row is a deadlock with a
one-minute fuse. Every caller that marks a session `running` before it calls the run has to say so,
and the fix was a claim flag on `agentSessionStart` and `agentSessionRetry` beside the two paths
that already carried it. The suite went from 2 failing tests in CI to 329 of 329 passing, with no
test changed.

### F-983 — Chat sessions store a channel key in ticketId

> _2026-12-17 · realm/blong-agent · open · sha256:275778565cb3_

### F-999 — a revive pass revived a live chat run and left its host reserved

> _2026-12-19 · realm/blong-agent · open · sha256:475da076a2b9_

A deployed agent stopped claiming work while the tick logged that a chat turn was reserving each
host. The sessions page showed nothing active because the two stuck rows were `done`; they were
still being touched every twenty seconds by a heartbeat belonging to a run nobody could see. The
cause was a race: `agentSessionRun` marks the row `running` without moving `lastActivityAt`, and the
first heartbeat that writes it is twenty seconds later. `sessionIsStale` reads `lastActivityAt`, so
a run started on a session whose last activity was older than `busyTtlMs` looked abandoned to the
next revive pass, which started a second concurrent run on the same engine session. When one run
finished it closed the engine session and the other hung on `sendAndWait` (its ceiling is a day),
keeping its process-local worker reservation until the process died.

The fix moves `lastActivityAt` when a run marks the row `running` (and on resume), refuses a second
live run for a session in the same process, and has the chat paths check the result of
`sessionSettle` instead of starting a run beside a still-live one. An `updatedAt` moved by an
unrelated edit must not count as activity, which is why `lastActivityAt` stays the activity clock.

### F-1035 — copilot-runtime starts with --headless and speaks non-streaming JSON

> _2026-12-23 · realm/blong-agent · open · sha256:371e0e264db2_

Measured against runtime 1.0.124: the ready banner is `CLI server listening on port N` with the
flags `--headless`, `--no-auto-update`, `--port <n>`, `--host 127.0.0.1`, `--no-auto-login` and
`--session-idle-timeout <seconds>`. There is no `--server` flag, and passing `--port` without
`--host` mis-parsed the following flag as the port. The model request is `POST /v1/chat/completions`
without a `stream` field, tool results arrive as `role: 'tool'` with `tool_call_id`, and
`/v1/models` is not probed. The harness and simulator fixtures follow the measured shape.

### F-1059 — dev cluster: kube-proxy netlink Message too large froze ClusterIP DNAT

> _2026-12-26 · realm/blong-agent · open · sha256:7a8ce17ecabe_

After a rollout every ClusterIP call from a pod on the agent node failed with EHOSTUNREACH
(`could not reach http://login.blong-agent.svc.cluster.local:8080/...`), while DNS and direct pod
IPs worked, and restarting the k3d cluster cleared it until the next deploy. Cause: kube-proxy in
iptables mode could not apply its rules — `Failed to execute iptables-restore ... Message too large`
— because the node's iptables tables had grown past what one netlink message carries, so its
KUBE-SVC chains stayed frozen on a deleted pod IP. Feeding the node's own `iptables-save -t nat`
back into iptables-restore reproduced it at line 990, and `nft` failed at the same size: the cap is
`net.core.wmem_max` (208 KB by default), not the rule count. Fixes: k3d-create.sh now starts
kube-proxy with `--kube-proxy-arg=proxy-mode=nftables` for server and agent, and blong-host.sh's
root phase raises net.core.wmem_max to 2097152 in `/etc/sysctl.d/99-blong-netlink.conf`. The sysctl
only takes effect for nodes created afterwards, so the cluster has to be recreated once. Friction:
the failure looks like an application networking bug and only one node's dataplane is broken, so a
restart looks like a fix.

## Resolved

### F-651 — A base adapter that skips super.connect leaves start pending

> _2026-10-31 · realm/blong-agent · resolved · sha256:9321bdfcbc86_

A base adapter that never calls super.connect() leaves its port queue without a loop, and the
platform's start then waits for a promise that never settles: the log still shows adapter.start and
adapter.ready, the listeners come up, and a tap test expires at thirty seconds with two server
handles open. This is what the first version of adapter.agent did, and the fixture task adapter
looked like the culprit only because it was the other base-less file in the tree; extending
adapter.http fixed it by accident, since http calls super.connect(). The fix in
core/blong-gogo/src/adapter/server/agent.ts is a start() that calls super.connect() before
super.start().

adapter.agent now connects in start(); the realm boots with agent.task and agent.engine attached

### F-653 — An upgrade built a gateway, and the gateway dialled every model

> _2026-10-31 · realm/blong-agent · resolved · sha256:518a5a1323c1_

A bare `blong ./index.ts upgrade` in the agent realm ended with RequestError getaddrinfo EAI_AGAIN
rpc-core on http://rpc-core:8091/rpc/ports/core/request and left agent_answer uncreated. The schema
was never the problem: `core/blong-server/orchestrator/subject/validation.ts` builds the gateway
validations for every `public: true` model and reads each spec with `handler[handlerName]({}, {})`,
a call through the handler proxy that names another namespace (`core.label.model`,
`core.translation.model`, `access.access.model`). The upgrade intent in `blong-gogo/src/load.ts` was
`{exit: true}` alone, so a migration run still built a gateway, and the gateway is what asks for
those validations — with no server started there was nothing to answer the call and the host stayed
a bare `rpc-core`. The first fix, `remote.canSkipSocket` in the realm's own upgrade block, worked
but answered the wrong question: the realm was buying in-process dispatch to make a step run that an
upgrade has no business running. The block now turns the serving components off — gateway,
rpcServer, apiGateway, restFs, systemDebug, mcp — the same set `cli` and `k8s` turn off (`D-713`),
and the realm flag is gone. Verified with the flag removed: the upgrade exits 0, no request leaves
the process, and all four tables exist.

### F-654 — An orchestrator cannot inject its persistence handlers by name

> _2026-10-31 · realm/blong-agent · resolved · sha256:8a1ba3bf80eb_

Group 6's first group, test.agent.session, is wired and runs against the integration intent, but
every step that reaches persistence fails with Handler 'agentAnswerFind' not found. The call is made
from an orchestrator handler through its injected handler proxy, and that proxy only knows the
caller's own folder (F-641); a probe step calling agentSessionFind from the test layer passes, so
the handlers are registered and the fault is the scope, not the registry. Adding `db` to the
orchestrator's imports made the names resolve and every call throw Database not available, because
the handlers then ran on the orchestrator's port and this.config.context.queryBuilder belongs to the
db adapter's instance; that is reverted. The fix is to call persistence through the port the handler
answers on, which the dispatch already routes to destination db: a small db(method, params, $meta)
helper over port.dispatch, and every injected persistence name replaced with its dotted wire name
(agent.session.get, agent.checkpoint.add, agent.answer.find, ...). Separately,
orchestrator/session/agentTools.ts is refused by the watcher as a generic source file in a handler
group folder; it needs to be a library() injected into agentToolRun.

Fixed with the documented shape: only the adapter whose namespace differs from the method needs the
prefix, so db/agentSessionAdd resolves while taskNextTask stays bare; two of the three test steps
now pass.

### F-783 — A ledger assertion matched by recency, and compared the runner's name

> _2026-11-20 · realm/blong-agent · resolved · sha256:a4658746fbc8_

The reach test looked for the flow ledger execution that carries agentTicketClaimed by taking the
first match, and the list is ordered by which execution was touched last. Every group in the package
runs a tick, so several executions carry that signal: locally the session group's tick was touched
last and the assertion passed, in CI the recovery group's was and it failed with expected
agent.worker.tick, actual test.agent.recovery.

The deeper mistake was the field it compared. A flow's kind is the name of the group the runner
opened - test.agent.session, test.agent.recovery - while the tick is the leg inside it, which is
what the diagram is drawn from and what is the same in every group. So the test now finds the
execution by the flow id its own record carries, and asserts the leg it was announced under rather
than the kind of whoever ran it. A list read by recency is a list to match by identity, and a
runner's name is not the realm's.

Fixed in test/lukaot.reach.test.ts: the execution is found by the flow id the claim record carries,
and the assertion is on the agent.worker.tick leg — the same in every group — rather than on the
kind, which is the runner's group name. Verified by three consecutive green runs of the package
(53/53).

### F-822 — The copilot intent's ad-hoc account was named local and shadowed the integration sim account

> _2026-11-23 · realm/blong-agent · resolved · sha256:3522ee1bab2d_

A verification run with the new intent left eight tests red. The `copilot` block added an account
called `local` for a runtime started by hand, and `config.integration` claims with an account of the
same name whose script the session group depends on. The accounts are one merged map across every
intent of an instance, so the later block replaced the scripted account and the group
dialled 127.0.0.1:4321 instead of replaying a script. The account is now `laptop`, and the lesson is
that an alias is a key shared by every intent, so a new intent must never reuse one. A run of the
suite with the intent's own accounts is what catches it; the integration run without the intent
cannot.

The account is now laptop across adapter/engine.ts, the README and the plan's sample; a run
with --intent copilot passes 25/25 where it failed 8 before.

### F-833 — agent.* is claimed by the db port, so a dispatched method must live in its group

> _2026-11-24 · realm/blong-agent · resolved · sha256:cda36617b69e_

A handler in `adapter/telemetry/` was never reached by name: the shared `srv.db` adapter claims
`agent.*` (its namespace), so `remote.dispatch('agent.telemetry.insert')` found the db port first
and the db exec built an insert into a table named after the method (`agent_telemetry` did not
exist). Moving the file to `orchestrator/telemetry/` did not help; placing it in `adapter/db/` — the
group whose handlers the db port imports — did, because that port answers by handler name before
falling through to `exec`. So a dispatched method must live in the group that serves the realm's
namespace, not merely in the realm, and a `Lib property ... not found` error afterwards proved a
second rule: an injected library function belongs to the group that declares it, so a handler in
another group imports it directly. Both cost a full restart-and-read cycle each, which is why they
are written down.

The constraint was real but the shape it forced was wrong: the dispatch forwards a method it does
not answer itself, so a handler the orchestrator defines answers before the forward happens. The two
handlers that were written in the db group to satisfy it are orchestrations and now live in
orchestrator/session/, calling their adapters with qualified names — wire names, frames and stored
documents unchanged, verified by the realm's tap suite, the integration run against Kafka and the
Playwright spec (D-1013).

### F-836 — A gateway route is not a method the page can call

> _2026-11-24 · realm/blong-agent · resolved · sha256:1730217d8f88_

`Portal.call` runs `window.__blongHandler[name]`, and that proxy binds the namespaces the _browser_
loads, not the routes the gateway serves. `test.run.start` is a gateway validation in
`realm/blong-test/gateway/test/`, so it is reachable over HTTP and invisible in the page; the first
attempt at seeding a browser spec through it failed with `remote.bindingFailed` and read like a
broken test realm. The same rule in the other direction is what made the fix cheap: a server `test`
group listed in the intent's `watch.test` runs at boot, through the watcher every integration run
already uses, and the spec then opens the page and reads what the server wrote. Lesson: to seed a
page, use what the run already does at startup, or a method the page's own namespaces carry; a
gateway route is not one.

Resolved by doing the opposite: the seeding is a server test group that the playwright intent's
watcher runs at boot, so the spec calls nothing to seed and the page needs no test surface.

### F-842 — A failing session step reproduces at HEAD, so it is the dev database and not the change

> _2026-11-25 · realm/blong-agent · resolved · sha256:4c5fbe6aabd3_

While verifying the wake move, `aStoredAnswerIsResumedByTheNextTick` failed in three consecutive
session-group runs, and the first suspicion was the change: the tick had claimed a second ticket
instead of resuming the parked session, so `next.resumed` was zero. The failure reproduces with the
task's own files stashed (`git stash push -m "T-816 wip" -- <the six touched files>`), so it belongs
to the machine's accumulated state rather than to the change — the dev database carried 375 claimed,
103 running and 41 failed sessions from earlier runs and aborted notify runs, and the pool's tickets
behave differently depending on which row a claim reaches. The lesson is the cheap check that
settled it: before debugging a failure into a change, run the same group with exactly the touched
files stashed, because a scoped stash costs a minute and a wrong diagnosis costs an hour. It also
means this step is a real fragility of the group — it depends on the first tick's session still
being resumable when the step suspends it — and the durable fix is for the step to assert the
suspended status before it adds the answer, naming which half broke.

The step suspends the session the tick it just ran opened, so the resume it asserts is the same
session: both boots of the realm's groups ran it green on the accumulated dev database, twice in one
log, alongside sixteen other steps with no failure. The fragility is not reproducible now; the
lesson the entry records — stash exactly the touched files before blaming a change — stays with it.

### F-844 — The session page was invisible because the capability map omits its own reads

> _2026-11-25 · realm/blong-agent · resolved · sha256:31043af0739d_

The session page could not be opened by any shipped role: `meta/db/accessAuthorizationMerge.yaml`
granted `agentSessionGet` and the write actions but not `agentSessionFind` or `agentSessionWatch`,
so the portal's own menu filter — which hides an entry whose `permission` the session does not hold
— dropped the Agent group entirely, and the page was unreachable with nothing failing anywhere. The
Playwright spec never saw it because its fixture grants every page (`blongPermissions: true`), so a
test that reads the page cannot notice a missing grant. Two facts made it look like a frontend bug
instead of a seed: the merged portal config still contained the group (the filter is applied at
render, not at merge), and `agent.session.find` answered over the gateway because a `blong-dev call`
token carries capabilities the browser's menu does not read the same way. Adding both reads to
`agentManage`, `agentMaintain` and `agentView` and restarting the backend is what fixed it — a YAML
edit alone does not, because the running process holds the map it built at boot.

The capability map grants agentSessionFind and agentSessionWatch to agentManage, agentMaintain and
agentView (meta/db/accessAuthorizationMerge.yaml), and the portal's Agent group has been open in
every session since. What the entry records stays the part that mattered: the Playwright fixture
grants every page, so a spec cannot notice a missing grant, and a YAML edit needs the process
restarted because it builds the map at boot.

### F-845 — The session page spec takes the newest row, so a manual run's feed sessions displace its seed

> _2026-11-25 · realm/blong-agent · resolved · sha256:6a08fe84fe5b_

`test/agentSession.play.ts` opened with `list.locator('tr[data-session]').first()` and expected it
to be the session `test.agent.ui` seeded at boot, which holds only while nothing writes a newer one.
A manual run starts the same intent set the runner does — `microservice integration dev playwright`
— so the integration groups' feed test writes its own sessions a moment after the seed, and the spec
then read `feed-oldest` instead and failed on `toContainText('Render the session')` before it took a
screenshot. It is the same class as F-842: a spec that depends on the database's newest row rather
than on its own fixture. The fix is to find the seeded row by what the seed wrote (its title, or the
id the seeding group returns) instead of by position; until then the spec passes only where the
database is fresh, which is why CI is green and a developer's machine is not.

The spec finds its row by the title the seed writes — `Render the session` — instead of by position,
so a newer session from any other run no longer shadows it. The deeper half turned out to be the run
rather than the row: Playwright reuses a server already on the backend port, and a dev backend
without the `playwright` intent seeds nothing, which is recorded and closed as T-826. The suite is
green on its own ports.

### F-846 — A long native task dies at 60 seconds because the SDK waits that long for session.idle

> _2026-11-25 · realm/blong-agent · resolved · sha256:7ea02276b6c9_

The first UI tour run (session 601c2578) aborted with
`Timeout after 60000ms waiting for session.idle` after seven tools and 45 s of work, and the run
looked like a model that gave up. The copilot SDK waits 60 s for `session.idle` by default, so any
task whose steps sleep or run a slow command is cut off however long the realm allows.
`timeoutMs: 600000` on the account in `.blong_devrc` is what fixes it, and the account is the right
home because the wait belongs to the runtime connection rather than to the run, and a second connect
clamp of 10 s sits in the same place.

Both accounts in .blong_devrc carry timeoutMs: 600000, and every run since has outlived the old
ceiling — the last two finished at 120 s and 90 s of tool time with no idle timeout. The entry keeps
the reason it belongs on the account: the wait is the runtime connection's, not the run's.

### F-847 — A local dispatch answers with a pair, and nothing said so: a question's answer arrived as ok true

> _2026-11-25 · realm/blong-agent · resolved · sha256:1b55589288a9_

A native run asked a person a question and the model was told `{"ok": true}`. The realm was right
the whole time — the checkpoint held the question and the echo had answered in 84 ms — and three
readings of the code found nothing, because `api.remote.dispatch` answers a local request with the
pair the framework packs a decoded result into, `[payload, {mtid: "response"}]`, while the engine
read `result` off it and fell back to its own acknowledgement. What settled it was three lines of
logging around the call: the pair was in the log on the first run. The lesson is to print the value
a boundary returns before reasoning about it, and the fix is one exported helper,
`engineDispatchResult`.

engineDispatchResult unpacks the framework pair in the engine adapter, and the runtime's tool call
id now travels into agent.tool.run, so the checkpoint names the pending call. Five assertions pin
the unwrap, two pin the bridge, and a live run shows the model reading the person's answer.

### F-848 — A page module that gains an import needs a hard reload, or the browser reports the name as undefined

> _2026-11-25 · realm/blong-agent · resolved · sha256:fe024d8c4035_

Twice in one session the page failed with `sessionEventsMerge is not defined` and
`wrappedOf is not defined` after a sibling module gained a helper: Vite hot-updated the importing
module and kept the cached copy of the imported one, so the new name resolved to nothing and React
dropped the tree into its error boundary. Neither failure was a code fault — a reload with a
cache-busting query fixed both — and each one read like a real defect for a minute. When a change
adds a name across two modules of the page, reload before judging the error.

Nothing in the code can prevent it: Vite updates the importing module and keeps the cached copy of
the one that gained a name. The entry keeps the workaround it cost a minute to learn — reload with a
cache-busting query before judging such an error — and the page no longer fails this way in a normal
run.

### F-897 — The upgrade intent alone writes the unsuffixed database

> _2026-12-03 · realm/blong-agent · resolved · sha256:6eb239caa69e_

The test database is named after the active intents: a run with `dev` gets `blong-agent-kalin`, a
run without it gets `blong-agent`. `blong ./realm/blong-agent/index.ts upgrade` passes the upgrade
intent alone, so it created the ticket tables in `blong-agent` while `node index.test.ts` (which
passes `dev`) read `blong-agent-kalin` and reported the tables as missing.

Run the upgrade with both: `blong ./realm/blong-agent/index.ts dev upgrade`. The same applies to any
suite whose tests set up their schema this way.

The intents rationale now says a short-lived intent does its job against whatever the other intents
configured, so an upgrade must be run with the intents the reader uses (dev upgrade). The behaviour
itself is left alone: an unsuffixed database is the right target for a deployment upgrade, and
deciding it from the command instead of the configuration would be the riskier change.

### F-902 — A k8s generation run binds the suite's webhook ports

> _2026-12-03 · realm/blong-agent · resolved · sha256:6d67b340afb4_

A `k8s` generation run wrote its tree and then died:
`listen EADDRINUSE: address already in use 0.0.0.0:8096`. The intent is short-lived and serves
nothing, but every adapter in the suite still starts, and a webhook adapter that declares
`listen: true` binds its port during generation. On a machine where that port is already forwarded
or held, the run fails after doing its work, which reads as a generation error. Recognise it by the
tree being written and the failure naming a port the suite's own webhooks use; retry with the
webhook's listen turned off rather than suspecting the config.

The k8s block of realm/blong-agent/index.ts sets listen: false on chat.slack, chat.viber and
ticket.githubWebhook, so generating a tree no longer binds a port. Verified by holding 8096 with a
plain net server and running blong ./index.ts k8s: exit 0, 23 files written, no Server listening
line, 0 listeners on 8096 and 8097, and the webhook servicePort still present in the tree.

### F-931 — A fixture row under the shared host id broke the newest-session lookup

> _2026-12-06 · realm/blong-agent · resolved · sha256:3c932326b69c_

A test group wrote a session row under the same worker id the neighbouring group's fixture helper
looks up, and the helper took the newest row of the host as its own. The row stood in for a busy
host, was never run, and therefore had no checkpoint; the helper's consumer resumed it and failed
with agentCheckpointMissing. Locally the two groups happened to run in an order that hid this, so
the suite was green while CI was red on the same commit. Two lessons. A fixture row that stands in
for something else — a busy host, an occupied slot — belongs under an id of its own, never under the
id of the fixture that is being exercised, because a lookup by that id cannot tell the two apart.
And a helper that picks the newest row of a host must pick one it can actually use: filter by the
property its consumer needs (here, a session with a checkpoint) rather than assuming the newest is
the one that was left behind. Group concurrency defaults to ten in core/blong-chain, so any two
groups in one package may interleave at any line.

The busy-host fixture now runs under its own worker id, and latestSessionId probes the host's newest
five sessions for one that has a checkpoint. Agent suite 38/38 tap and 279/279 package, ticket
65/65, three consecutive local runs green.

### F-937 — a test that needs a session must claim the ticket it seeded

> _2026-12-09 · realm/blong-agent · resolved · sha256:d16fa868c34a_

Two gate cases I added claimed off the pool and asserted that a session came back. Locally the pool
happened to be empty and they passed; in CI an earlier step had left a parked ticket in it, and a
claim of that one answers the ticket without a session - the ticket is waiting for a person, not for
a worker - so the assertion failed with "a session is open to gate". The realm is right to answer
that way; the test was wrong to rely on which ticket the pool ranked first. The rule the suite
already carried in testAgentTicket (claim the ticket you seeded, by id, and say why) is the one the
new cases needed, and a comment there about the same hazard did not stop me repeating it one file
over. Any step that needs a session must seed its ticket and claim it by id; a pool claim is only
right for a step whose subject is the pool itself.

Fixed: both gate cases seed a ticket and claim it by id (testAgentSession.ts), with the reason
written beside them, and the agent suite is green locally at 312/312.

### F-938 — the SDK's sixty-second wait default killed healthy plan runs

> _2026-12-10 · realm/blong-agent · resolved · sha256:1d778786ebc8_

Two plan scenario runs died with Timeout after 60000ms waiting for session.idle, and the ticket
ended Not planned. The realm passes the account timeoutMs to the adapter as an idle window and
enforces it with a watchdog that aborts a runtime gone quiet, but sendAndWait was called with no
timeout of its own and the SDK defaults that to 60000 ms of total time - so a run doing real work (a
plan claim, a release, a push) was killed at sixty seconds while the watchdog watched events arrive.
The lesson is that a default is a policy: reading the signature of the call that has a default is
part of using it, and the number that matters was documented nowhere because nobody had passed it.

Fixed in core/blong-gogo/src/agent/agentCopilot.ts: sendAndWait is given SESSION_IDLE_CEILING_MS (a
day) so the SDK's default cannot end a working run, and the account timeoutMs stays the idle window
the watchdog enforces. Pinned by a test that asserts the argument, and the realm's release on
failure now hands the ticket to review with an error tag instead of closing it (D-1144).

### F-976 — Playwright export spec had to seal its own MLE response

> _2026-12-16 · realm/blong-agent · resolved · sha256:3c6f91782f0f_

The browser transport runs codec.mle in the playwright intent, so a page.route plain JSON result
fails decryption. The spec reads the client key from localStorage mle-jose, signs the fixture with
devSignKey/devEncryptKey through createMleCrypto and returns the encrypted result; the click,
download and filename path are still the real ones.

Sealed fixture response written with createMleCrypto in the Playwright spec; spec passes

### F-977 — Agent realm integration verify needs the dev intent to reach its database

> _2026-12-16 · realm/blong-agent · resolved · sha256:1ce5eac4e2a2_

Running blong ./index.ts integration alone selects the blong-server default database
blong-agent-default and gateway defaults that do not exist on the dev host. The groups run under
blong ./index.ts microservice integration dev, matching index.test.ts, and land in the
blong-agent-copilot database.

Recorded in plan decisions/frictions; integration run uses microservice integration dev

### F-1038 — The runtime inherited CI endpoint variables and needed an allowlisted environment

> _2026-12-23 · realm/blong-agent · resolved · sha256:271de51d3e14_

The runner's environment leaked into the spawned runtime twice: GitHub Actions exports
`GITHUB_API_URL`, `GITHUB_GRAPHQL_URL` and `GITHUB_SERVER_URL` to every step, and the reports site
exports `CI_REPORTS_BASE`, whose value names `feasible.one`. Each broke the isolation assertion on
CI while passing locally, and a blacklist only chased the next variable. The spawn now builds the
runtime's environment from an allowlist of OS shell variables (PATH, HOME, TMPDIR, locale, Windows
system names) and sets only `COPILOT_HOME`, `HOME`, `COPILOT_CONNECTION_TOKEN` and
`HINDSIGHT_DISABLED` itself; `GITHUB_ACTIONS` and `CI_REPORTS_BASE` are asserted absent in the test.

copilotRuntime now sandboxes the runtime environment to OS shell variables and sets only its own
COPILOT_* values; isolation test names CI variables as absent.

### F-1061 — Playwright hover and ring seq gaps cost the scroll-follow verification

> _2026-12-27 · realm/blong-agent · resolved · sha256:2c5669503987_

Two things cost iterations in the scroll-follow work. Playwright hover auto-scrolled the transcript
while the wheel engagement window was still open, so a programmatic scroll was classified as user
and turned sticking off; the spec now moves the pointer to the transcript padding instead of
hovering content. Separately the memory telemetry ring used the engine's restarting `seq` as its
cursor offset, which made the liveness spec's reopened watch unable to deliver the new prompt; the
ring now numbers each record with its own monotonic offset.

Fixed the ring offset and moved the scroll spec pointer off hover auto-scroll; full agentSession
Playwright spec passes.
