# Decisions — realm/blong-agent

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`realm/blong-agent`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-700 — blong-agent: an engine is a framework adapter in blong-gogo

> _2026-10-31 · realm/blong-agent · active · sha256:5da4c0da4cf0_

The SDK client belongs to a base adapter in core/blong-gogo, src/adapter/server/agent.ts, because a
handler may not drive an SDK of its own. Four engine kinds sit behind that one adapter: Vercel AI
SDK, Mastra, DeepSeek Harness and a scripted sim. DeepSeek is driven through the published
@deepseek-ai/dsh-sdk-client, which spawns the dsh runtime over stdio JSON-RPC; the clone at
work/blong/deepseek-harness is the reference for its API and not a vendored dependency. The sim
replays a scripted dialogue so the tests need no network and no key. The harness is alpha and its
client a release candidate, so each kind is imported dynamically and a missing package fails one
account rather than the process. The methods stay three segments on the adapter's own namespace:
engine.step.run, engine.session.run, engine.session.close and engine.account.check.

### D-702 — blong-agent: a late answer is a database row, not a promise

> _2026-10-31 · realm/blong-agent · active · sha256:ae105e2c872d_

The hot path is blong-chat's parked promise, awaited with a thirty minute timeout passed as
timeoutMs. An answer that arrives after that promise is gone, or on a pod that does not hold the
workspace, must be forwarded by blong-chat to agent.answer.receive, which writes an agent_answer row
keyed by the prompt id. The worker that owns the session consumes the row and resumes from the
checkpoint, and a repeated delivery is idempotent on the prompt id. A broker may also wake that
worker the moment the row lands, but the row is the record and the tick poll is the fallback
(@@D-709). This needs one change in realm/blong-chat: an answer nobody is waiting for must honour
the configured forward instead of being acknowledged and dropped.

### D-704 — blong-agent: the worker is a group on the dispatch orchestrator

> _2026-10-31 · realm/blong-agent · active · sha256:d4a087da553d_

The background loop hangs off the realm's own dispatch orchestrator, orchestrator/agentDispatch.ts:
a worker group exposes agent.worker.tick, and the orchestrator's start opens an unref'd interval
behind an in-flight guard while stop clears it. Keeping the worker on the same orchestrator as the
methods it calls is what lets the loop reach them without a broker, and exposing the cycle as a
method is what lets a test drive exactly one claim and run without waiting on a timer. A cron
schedule cannot hold the awaiting call the hot path needs, and it cannot stop a second pass from
overlapping the first.

### D-705 — blong-agent: a recovered session asks the channel before it writes

> _2026-10-31 · realm/blong-agent · active · sha256:96cf99764ab5_

A boot janitor scans only the workspace directory of its own host and matches it against sessions
whose lease has expired. A match is not resumed silently: the channel is asked to confirm, because a
crash may have interrupted a write. Confirmation resumes from the latest checkpoint, a refusal
purges the directory and fails the ticket, and no answer leaves the session suspended for the next
boot rather than destroying work nobody judged. The same confirmation covers a repeat ticket, so a
resumed session states what it is about to do before it edits anything.

### D-706 — blong-agent: the realm is realm/blong-agent, the blueprint is core/blong-agent

> _2026-10-31 · realm/blong-agent · active · sha256:de31909bc6ab_

Two folders would otherwise share the name. core/blong-agent is an evaluation blueprint with no
package manifest, and the new realm is the package feasibleone blong-agent under realm/blong-agent.
The blueprint is worth adopting as a test inside the realm later, because it is the only measure of
how well the instructions produce a realm, and that adoption is explicitly out of scope for this
plan. Until someone does it, a path beginning with core/blong-agent means the blueprint and never
the realm.

### D-707 — blong-agent: the ticket is an adapter; fixtures now, blong-task later

> _2026-10-31 · realm/blong-agent · active · sha256:d2584f10cd53_

The pool belongs to a realm that does not exist yet: blong-task will own tickets, claim and lease,
so blong-agent holds no agent_ticket table. The agent reaches the pool through a task adapter whose
first implementation is a fixture list in the realm, seeded from YAML, exposing nextClaim, release
and edit; the worker's ownership rule lives on the agent's own session row, which records the worker
that holds the workspace. When blong-task lands it replaces that one adapter's implementation, and
the loop does not change.

### D-708 — blong-agent: a session names its engine mode, step or native loop

> _2026-10-31 · realm/blong-agent · active · sha256:9d2559f5890f_

DeepSeek Harness runs its own agent loop; the SDK client spawns the dsh runtime and a prompt returns
when the whole agent is idle. An adapter that insisted on one turn would fight that, so a session
records its mode: step, where the realm owns the loop and the adapter returns tool calls, or native,
where the engine owns the loop and reports its events. Both write the neutral transcript to a
checkpoint, and a native session also stores the engine session id, which is what resumeSession
needs after a restart. Vercel, Mastra and the simulator are step engines; DeepSeek is native.

### D-709 — blong-agent: a broker wakes the owner, the answer row is the truth

> _2026-10-31 · realm/blong-agent · active · sha256:2bf90c3663cd_

A broker is a wake-up, never the record: the answer is a row first, and a notification carrying the
session and prompt id tells the owning pod to look now instead of on its next tick. The notify
adapter has a redis implementation and a kafka one, chosen by configuration, kafka using a unique
consumer group per pod so every pod sees every message, and the tick poll remains the fallback that
makes a lost notification harmless. This keeps correctness in the database and latency in the
broker.

### D-710 — blong-agent: the agent may run commands; the container is the boundary

> _2026-10-31 · realm/blong-agent · active · sha256:b9d48416a92f_

The agent runs commands in its workspace, because a coding agent that cannot build or test is not
one. The boundary is the container rather than a command allowlist: execFile with an argv array and
no shell, the ticket directory as cwd, a wall-clock timeout, an output cap, a scrubbed environment
that carries no secrets, and one event row per command. The capability is switchable per deployment,
and the deployment runs it on a pod that mounts only the workspace volume.

### D-711 — blong-agent: a native engine brings its own tools, the realm brings the human

> _2026-10-31 · realm/blong-agent · active · sha256:450dbf5b8a0b_

DeepSeek Harness ships fs, shell and sandbox tools and runs them itself, so a native session already
reads, writes and runs commands with the ticket directory as its root; the harness enforces the
boundary the workspace adapter enforces for a step engine. Registering the realm's own tools with it
would mean serving MCP from the realm, a second protocol with no new capability, so that is a later
decision. What the realm must supply is the human: the client's onUserQuestion answers an ask and
onRequest handles an approval request, and both route to the same question handler the step path
uses. A native account therefore differs from a step account in who owns the tool loop and which
tools run, not in how a person is asked.

### D-712 — blong-agent: an adapter owns its namespace and may be instanced twice

> _2026-10-31 · realm/blong-agent · active · sha256:024d8941112c_

An adapter instance owns its namespace, and one base adapter may be instantiated more than once in a
process, which is what chat already does with slack and viber both extending adapter.webhook.
Methods are therefore named after the namespace and not after the realm: engine.step.run belongs to
the engine instance of adapter.agent, and a second instance named review answers review.step.run
with its own account map. The consequence for this realm is that a session must record the instance
it ran on as well as the account inside it, because the same alias may exist in both and a resume
that guessed the wrong instance would reach the wrong endpoint.

### D-717 — A k8s contribution belongs in the default activation block, not release

> _2026-10-31 · realm/blong-agent · active · sha256:b451a233c872_

A k8s tree is generated by a k8s run, which merges the default block and nothing else, so a
contribution declared under release is invisible to the generator and the tree comes out without the
volume, the Secret reference or the sizing. The division that works is: the k8s keys live in
default, where only the generator reads them, and anything that must differ between a checkout and a
deployment (the workspace root, which names the directory a claim is mounted at) lives in release,
where the deployment's value belongs. A realm that puts both in release gets a tree that silently
lacks its resources; one that puts both in default gets a checkout writing to a cluster path.

### D-724 — A persona is an agent row that names an account, never a secret

> _2026-11-01 · realm/blong-agent · active · sha256:998322d2e734_

A persona collects everything one needs to work: engine mode, model, parameters, allowed tools, step
and call ceilings, instructions, workspace mode and the continuation window. Credentials stay in the
account map, because a persona that carried `baseUrl` and `apiKeyEnv` would put secrets in two
places and the k8s env contribution is generated from accounts already. Resolution is persona over
account over the provider defaults from `agentProvider`, so a persona that names no account inherits
the realm default.

### D-726 — Persona presets are config, materialised by a production seed

> _2026-11-01 · realm/blong-agent · active · sha256:6ea827c0fc07_

The first personas are declared under `agent.persona.presets` and written to the table by
`agentPersonaPresetMerge`, which `meta/db/agentPersonaPresetMerge.yaml` dispatches on every start.
The merge inserts only what is absent, so a row edited later survives a restart, and an explicit
overwrite flag is what re-applies a changed preset. This is the shape an admin UI writes later, so
the UI adds rows rather than replacing a code path.

### D-728 — Summarising is the default compaction level, and the realm implements it

> _2026-11-01 · realm/blong-agent · active · sha256:13ff873ad53d_

Summarising is the default level and the only one this realm implements itself, because it is the
only level that works for every persona: a toolless persona has no workspace for a restart to
commit, and pruning alone does not keep a long conversation inside the window. At a threshold the
realm asks a model to condense the transcript up to the last kept turns, writes the next checkpoint
with that summary at its head in place of the turns it replaced, and counts the crossing on the
session, so a resume, a prune and the stats command all see the compacted transcript and no handler
has to know a summary exists. The cost is one model turn per crossing, which is why the threshold
sits well below the window and the persona may name a cheaper model for the summary. The threshold
is estimated locally from the transcript until the engine reports usage (@@T-594), and the three
engine-native routes stay unused because each is tied to one engine, one dependency or one harness
home.

### D-729 — A chat turn appends to the conversation session it continues

> _2026-11-01 · realm/blong-agent · active · sha256:5e664493a8f3_

A message continues the session its channel was last active in, while that activity is inside the
persona continuation window: the turn appends a user message to the latest checkpoint and runs from
there, because a run only reads its opening prompt when the transcript is empty. A spent turn leaves
the session done, and done is still continuable; only a window that has passed, or the new command,
closes it. A chat session carries its channel key as its ticket id and an empty workspace path,
because those two columns predate chat sessions and the schema sync adds columns rather than
relaxing them. The persona picker uses an id derived from the channel, so a caller can answer it
without having been told the id, and the consumer reads the channel row back when its caller did not
attach one, because writing a binding and reading it must not need two different callers.

### D-933 — The agent records which loop drove a session and whether a tick claimed

> _2026-11-20 · realm/blong-agent · active · sha256:00d93b3295f6_

`realm/blong-agent` declares two decisions and records them: `agentEngineMode` (which loop drives a
session — `native`, where the engine owns its own loop, or `step`, where the realm drives one turn,
its calls and a checkpoint at a time) and `agentClaim` (whether a tick takes a ticket — `claim`, or
`noAccount` when nothing could run what it took). Both are declared in `lukaot/signal.ts`, so the
arms are a closed set the compiler checks (`@@D-914`), and each is announced by a record beside it:
`agentSessionEngineChosen` at `info`, and `agentTicketClaimed` at `info` or `agentWorkerIdle` at
`warn`.

The rule this cost a cycle to learn: a decision's rationale belongs to
the **next record in the scope**, so `decide` is called immediately before the line that states its
consequence, never once at the top of a handler whose next step is an `await` over the pool — the
records that await writes would take the rationale away from the line that says what was decided.
The tick therefore calls a small `decideClaim()` beside each announcement rather than deciding once.
A signal at `debug` is a rationale nobody reads: the mode line is `info` for that reason.

`test/lukaot.reach.test.ts` asserts both on the records themselves: the claim carries
`decision.discriminator = 'agentClaim'`, its chosen arm, and the intent of the execution it served;
the session's mode line carries `agentEngineMode`. Sport's `sportGenderDerived` was moved onto the
same form — declared, with camelCase arms (`oneGender`) — because a bare string decision is accepted
but its arms are never validated.

### D-972 — One account per runtime host, not a pool inside one account

> _2026-11-23 · realm/blong-agent · active · sha256:d5dc21fc61e6_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

`agent_session.engineAccount` already pins the session to one account, and a resume must reach the
runtime that holds the session — so the pin has to be the host. `srv1` and `srv2` are two accounts
with one runtime each; `local` is a third, for a runtime started by hand on the developer host. The
realm runs in the dev cluster, so every account is reached over the network and none of them is a
co-located runtime. Choosing between `srv1` and `srv2` is the task adapter's job, later.

### D-974 — The realm's file and shell tools are not offered to a copilot session

> _2026-11-23 · realm/blong-agent · active · sha256:cded6988b80e_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

The harness edits files and runs commands on the runtime host. Registering `readFile` beside the
runtime's own `edit_file` would be two filesystems in one transcript, and the realm's tools would
act on the realm's `workspace.root`, not on the directory the agent sees. A copilot account declares
the tool names it can serve (`askHuman`, `finish`), and the realm filters with that list.

### D-976 — A native session parks by aborting its run, and resumes on a user turn

> _2026-11-23 · realm/blong-agent · active · sha256:2bf296884983_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

A tool result cannot be handed to a process that has gone; the harness keeps its own transcript, so
the answer is delivered as the next user message and the engine folds it in with everything else it
remembers. `IAgentSessionResult` reports `suspended` with the prompt id, the realm records the
suspension exactly as it does for a step engine, and the engine session id is kept.

### D-978 — A copilot workspace lives on the runtime host and the realm never prepares it

> _2026-11-23 · realm/blong-agent · active · sha256:8365fb138918_

An account names workspaceRoot, the working folder the servers keep, and a claim records it as the
session's workspace instead of running workspace.repo.prepare. The folder is the workspace rather
than a per-ticket subdirectory because the runtime refuses a session whose workingDirectory does not
exist, and nothing on the realm's side can create a directory on the runtime host: measured against
runtime 1.0.114, session.create fails with 'Directory does not exist or cannot be accessed', and the
SDK's file fetch requires the parent to exist already. One worker per runtime host is what makes one
folder enough, and the agent clones, pulls and pushes the repository in it with the harness's own
tools, so the servers carry a git credential and trust the folder. A workspaceKind on agent_session
marks the path remote, because the recovery janitor must never hand a server's directory to the
local workspace adapter. A per-ticket directory comes back when something on the host can create
one.

### D-980 — A native engine's command switch is a realm setting, because the adapter's never sees it

> _2026-11-23 · realm/blong-agent · active · sha256:6e298c9b4bac_

The harness runs its own shell, so workspace.shell.enabled on the workspace adapter never sees the
command. The realm carries agent.agentDispatch.shellEnabled (default true) and hands it to the
engine as allowShell. Measured against runtime 1.0.114, a coding-agent session does not consult
permissions.onRequest for the shell: echo hi ran in manual mode without a single permission request,
so a switch enforced only there was documented but not real. The switch is therefore the runtime's
own shell tools excluded from the session (bash, powershell, shell), and the permission handler
stays as a second line for a runtime that does ask. The cost is that a deployment disables two keys
instead of one; the alternative was a native engine silently bypassing the switch, which is worse.

### D-984 — blong-agent publishes engine.account.check on its gateway

> _2026-11-24 · realm/blong-agent · active · sha256:50376cba7601_

The engine adapter answers `engineAccountCheck` in `core/blong-gogo`, and the deployment docs told
an operator to call it by hand, but a gateway serves only the methods its own layer validates: the
method existed in the process and nowhere a caller could reach. The realm now carries
`gateway/engine/engine.account.check.ts`, a validation-only file beside the `agent.*` routes — the
implementation stays in the adapter, the gateway layer declares params and result, and the default
`jwt` auth is also what makes the MLE hook decode an encrypted body on that path. It is the first
route here whose subject is a framework adapter namespace rather than the realm's own, so the folder
is `gateway/engine/` and the method keeps the three segments `D-700` gives it.

### D-985 — The provisioning script takes its secrets from the environment file, not the command line

> _2026-11-24 · realm/blong-agent · active · sha256:120925a4a53d_

copilot-runtime.sh is run as root, so the obvious invocation is `sudo GH_TOKEN=... bash ...`. It
works — Ubuntu's default `%sudo ALL=(ALL:ALL) ALL` implies the `SETENV` tag, so the assignment
reaches the script — but sudo parses the assignment out of its own argument list and then waits for
the script, so `/proc/<sudo-pid>/cmdline` (world-readable, and printed by `ps aux`) carries the
token for the whole install, and the typed line is in the operator's shell history for good. The
script already reads `GH_TOKEN` and `COPILOT_PROVIDER_API_KEY` out of
`/etc/blong/copilot-worker.env` before rewriting it, so the documented flow seeds that file (0600
root) and passes nothing: rotation is an edited line and a re-run. The environment-variable form
stays accepted and is documented as the loud one; the earlier README recommended it, which is what
put two PATs and two provider keys in an install script and a history file.

### D-987 — Telemetry is one Kafka topic keyed by session id, and the session row remembers its partition

> _2026-11-24 · realm/blong-agent · active · sha256:157aa9240d3a_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

One topic avoids a topic per ticket (metadata, ACLs, retention per topic) while the key keeps a
session's events on one partition in order. The partition is learned once, from the delivery report
of the first event, and stored on `agent.session`, so a reader never hashes anything and two readers
agree.

### D-991 — The session UI is the agent realm's own browser platform, and its heavy parts load per page

> _2026-11-24 · realm/blong-agent · active · sha256:7060188e6750_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

Putting agent UI into `core/blong-browser` ships it to every portal, including those that never run
an agent; putting it into another realm splits one feature across two packages. The realm mirrors
what `realm/blong-viewer` does — `browser.ts` globbing `browser/**`, a `portalConfigGet` menu group,
and a `component` handler whose `component: async () => import(...)` is the page (`viewer.log` is
the worked example). That import is what keeps markdown, mermaid and the highlighter in a chunk of
their own: the portal shell never loads them, and neither does a person who never opens the tab.

### D-992 — History is what Kafka retains; MySQL carries the projection

> _2026-11-24 · realm/blong-agent · active · sha256:f1174571d036_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

Kafka holds the deltas for the topic's retention (7–30 days, deployment's choice) and is the only
complete record. MySQL keeps what a list and a header need without replaying a topic: the session
row, its partition, and a summary written by a projector consumer (turns, tokens, per-tool counts
and durations, last activity). A session older than retention renders its summary and says the
detail expired, which is the "old messages omit details" requirement.

### D-993 — `agent.event` stays the resume trace and is not the UI's source

> _2026-11-24 · realm/blong-agent · active · sha256:e23c3929c995_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

The resume path reads it to know what a session did before a checkpoint; it truncates payloads on
purpose. Feeding the UI from it would turn one store into two purposes and reintroduce the
truncation the page exists to avoid. The UI reads the stream; the resume reads the table.

### D-1004 — The projector folds a batch at insert, not from a second consumer

> _2026-11-24 · realm/blong-agent · active · sha256:d07929507720_

The projection runs inside `agent.telemetry.insert`, over the batch it just published, rather than
in a consumer of the topic. The plan called for a consumer that commits offsets; what the summary
needs is the events, and they are already in the process that reports them, so a second group member
on the feed would re-read what was just written and add a broker round trip to every deployment for
nothing. The reducer stays pure (`agentMetricProject`), so a consumer can be added the day a second
process must project events it did not publish — and the row it writes is already the shape that
consumer would upsert.

### D-1005 — The memory source lives in the realm until a second realm needs one

> _2026-11-24 · realm/blong-agent · active · sha256:d79d7909b385_

The memory ring a Playwright run watches is the realm's own module rather than a framework adapter,
which is what the plan asked for. Only this realm publishes a feed today, so a framework adapter
would be an abstraction with one implementation and a config key no other realm sets; the ring keeps
the contract the route needs (a tail, a cursor, a live sequence) inside `orchestrator/session/`.
When a second realm wants a memory source the module moves beside the Kafka adapter and both become
sources of one contract — the plan's own words, deferred until there is a second caller.

### D-1007 — The session list pages by a tie-broken cursor, because updatedAt is second-precision

> _2026-11-24 · realm/blong-agent · active · sha256:8b9be0a4c38a_

The projection's timestamps are MySQL `datetime`, which keeps whole seconds, so `agent.session.find`
ordering by `updatedAt` alone ties every row written in the same second and a keyset page that asks
for `updatedAt < cursor` silently drops the rest of that second. The route therefore orders by
`updatedAt desc, sessionId desc` and its `next` cursor is `<iso>|<sessionId>`, which the handler
reads back as a pair: the bare timestamp still pages a caller that passes one, and the pair is what
a page list hands back. The session id is the tiebreaker because it is the primary key and therefore
total - any monotonic column would do the same, but one already exists.

### D-1008 — the page takes no test seam; a scripted browser run needs the memory source

> _2026-11-24 · realm/blong-agent · active · sha256:fe65efb3d273_

The page reads `agent.session.find` and `agent.session.watch` through the handler proxy, so a
browser test needs a _server_ that answers both with a scripted conversation. The cheap seam would
be a fixture the page reads from `globalThis` when the gateway is absent, and it was rejected: a
production page that branches on a test global is a page whose tested path is not the path a
deployment runs. The alternative costs one server-side change - `agent.session.watch` choosing the
memory ring when `telemetry.source` is `memory` (`@@D-988`), and the ring being fed by the engine's
telemetry dispatch, which is what `T-795`'s ring was built for - and then the spec drives a `sim`
turn the way `test.agent.session` does. That is the shape the remaining browser work takes: the
source is chosen by configuration, never by the test.

### D-1009 — The transcript draws its own chat surface rather than adopting a chat kit

> _2026-11-24 · realm/blong-agent · active · sha256:42b744033bf1_

The page draws its own transcript: a status bar of chips and numbers, and a column of events in
which a message is prose, a reasoning block is a folded one-liner, a run of tool calls is one card
that opens to a row per call, and a state the session is waiting on is a callout. CopilotKit and
assistant-ui were both considered and not taken. Neither knows the shape this realm already reduces
its events into: they bring their own message and tool-call model and their own store, so the
adapter between `telemetryRing`/Kafka frames and their model would be a second definition of a
section — exactly what `sessionSections.ts` is for. They are also built to own the composer and the
assistant loop, which this page does not have: a session is opened and read, not typed into. What
the ready components would have given cheaply is the look, and that is CSS over the same markup; the
dependency is the expensive half.

The body above first said CopilotKit needs a runtime the deployment would host. That was wrong, and
reading `CopilotChatMessageView`'s reference page corrected it: the message view is presentational,
takes `messages` and `isRunning`, and requires no provider — the runtime belongs to the
chat-completion side, which this page does not have. The decision stands on the model mismatch
rather than on a hosted runtime, and the concepts the view documents were taken instead of the
component (`@@D-1010`). If a composer ever lands — a person steering a running session — the
calculus changes, and assistant-ui's primitives fit a React 19 page better than CopilotKit's runtime
does.

### D-1010 — The transcript borrows CopilotKit's message-view concepts without the component

> _2026-11-24 · realm/blong-agent · active · sha256:da0d3476e176_

`CopilotChatMessageView`'s reference page was read as a design source, and five of its concepts
shape the transcript although the component is not used (`@@D-1009`). Its roles are vocabulary, not
a model: `user | assistant | reasoning | activity`, so every section carries `data-role` and a
stylesheet can address a kind of turn without knowing which reduction produced it, and a run of tool
calls is one `activity` row instead of one box per call. Its cursor is the statement that a run in
progress is drawn once, at the end, and hidden when the last message is itself reasoning — reasoning
is the visible sign of work, so a mark beside it says the same thing twice; the page does the same
with `.agent-cursor`, keyed on the stream's running state and suppressed after a reasoning section.
Its `isLatest` is passed to the last row only, so a stylesheet can distinguish the message someone
is reading from the ones above it. Its grouped tool-call mode is the answer to a wall of
near-identical cards: a run of two or more calls folds to `Used 3 tools · bash ×2, edit`, and
opening the row gives one line per call, each opening to its arguments and output —
`toolGrouping.ts` folds the sections and `sessionRowsOf` is what the page loops over. Its interrupt
placement is the callout: the human-in-the-loop element is drawn after the messages rather than
inline, because it is what the run stopped on and not part of the work it did.

Not taken yet, each a lead rather than a gap: past fifty rows the reference virtualises, which would
matter for a long session and not yet for a seeded one; it renders a `user` turn from the ticket,
whereas this page shows the question only in an `awaiting` note, so a session whose ticket title is
not the prompt has nothing to render as the person's words; its work summary excludes time spent
waiting for approval, which is a more honest duration than summing calls; its slot system (a
component, a class name or partial props per slot) is how a host realm would restyle the view
without forking it, and is the right shape if this page is ever contributed by more than one realm;
and `transformMessages`/`groupMessages` are the seam a migration would hang on — a mapping from
`ISessionSection` to their message shape, kept in one module, which is what makes a later move to
the component a dependency swap rather than a rewrite. The reference's per-call display modes
(`grouped | line | stacked | turn | separate`) are also worth revisiting when a session runs more
than one kind of tool per turn: `grouped` is what this page does, and `stacked` may read better when
tool names repeat.

### D-1011 — The transcript colours code with a grammar library rather than a scanner of its own

> _2026-11-25 · realm/blong-agent · active · sha256:3a0ad2518779_

The page carried a hand-written scanner for bash, TypeScript, JSON, CSS and HTML (`@@T-799`), and it
coloured everything else flat — which stopped being acceptable as soon as an engine wrote Python,
YAML or a diff. `@speed-highlight/core` v2 is taken instead: ~1.5 kB of core, a few hundred bytes
per grammar, no dependencies, and its `tokenizeWith` is synchronous with the grammars passed by the
caller, so nothing is loaded on demand and a fence never renders flat for a frame while its grammar
arrives. Sugar High was the alternative the research named, and the size it quoted (~1.7 kB) is v1's
core: its own benchmark puts the TypeScript bundle at 5.16 KiB gzip, and its `highlight` returns an
HTML string. Speed-highlight is smaller, faster in both its own and the competitor's measurement,
and its callback hands `(text, type)` back, so the page keeps building spans rather than setting
`innerHTML` — a fence that contains markup stays text, which a unit test now pins. MicroLighter is
not taken: it needs post-mount DOM ranges, and this page re-renders on every streamed delta.

Two consequences are part of the decision rather than details of it. The whole fence is tokenized in
one call and then cut at the newlines the token stream carries, because a page that coloured each
line alone broke every comment or template literal that spans two — the renderer had to stop
highlighting per line for the highlighter to be right. And the grammars come from the package's
registry rather than one subpath per language, because a pattern subpath in its exports map does not
resolve under this repo's test loader (`@@F-838`); the registry is all 34 grammars, ~9 kB gzipped,
which is what one import and no second render cost. The palette is now two sets of `--tok-*` custom
properties selected by the portal's `.blong-app-dark` class, because the GitHub-light colours the
page had were unreadable on the dark palette's own code background.

### D-1013 — An adapter reaches one system, so the telemetry handlers are orchestrators

> _2026-11-25 · realm/blong-agent · active · sha256:11437bda67b1_

`agent.telemetry.insert` and `agent.session.watch` were written in `adapter/db/` because a method
the gateway or the engine reaches by name had to be one the `db` port answered (`@@F-833`). Both are
orchestrations: the first reads the deployment's choice of sink, creates the topic, produces to the
broker or appends to the ring, records the partition on the session row and folds the batch into its
metric; the second chooses between the topic and the ring, computes a tail, and frames records into
a cursor protocol. Written as adapters they reached the `kafka` adapter and the `db` adapter for the
next step — an adapter calling an adapter — and they imported the ring and the projection out of
`orchestrator/session/`, so the dependency ran upward as well. They now live in
`orchestrator/session/` and answer on the dispatch orchestrator instead of being forwarded to `db`,
calling their adapters the way the layer rule intends: `agent.session.get` is answered by the `db`
adapter, so the adapter is named (`db/agentSessionGet`) because its subject is the realm's namespace
and not the adapter's, while `kafkaMessageSend` and `kafkaTopicWatch` need no prefix at all — their
subject already is the `kafka` adapter's own namespace. The wire names, the frames and the stored
documents are unchanged, and `index.test.ts`, `test.agent.feed` and the Playwright spec pass without
an edit.

The rule the change follows, now stated in the adapter and orchestrator pages: an adapter reaches
one system, so it neither calls an orchestrator nor another adapter, and a handler that reads one
system, asks a second and writes a third is an orchestrator wherever it was filed. The wake was the
last such edge and it is gone too: the subscription now lives in the orchestrator that decides what
a message means (`@@T-816`), so an adapter that forwards a delivered event is the exception a
transport may force rather than a shape this realm uses. What still crosses freely is a type, which
is why `agentSessionMetricEdit` may name the orchestrator's `IAgentSessionMetric` without joining
its call graph. Repo-wide there is no other adapter→orchestrator import; `blong-access` has four
qualified calls, all of them `db/*` from inside the `db` group, which is one component using its own
handlers.

One clause above is now history: the insert no longer creates its topic. The declaration in
`meta/kafka/telemetry.yaml` and the base adapter's per-intent blocks are the only door, so a missing
topic is a provisioning failure that reports itself instead of one the first batch repairs
(`@@D-1040`). Everything else here — the placement of the two handlers, and why an adapter may not
call an adapter — stands.

### D-1015 — The answer wake's subscription belongs to the dispatch orchestrator

> _2026-11-25 · realm/blong-agent · active · sha256:88196275d509_

The answer wake's subscription is the dispatch orchestrator's: `orchestrator/agentDispatch.ts` opens
`notify.sub.watch` in its `ready()` and dispatches `agent.answer.wake` for each message, and
`adapter/notify/notifyAnswerWake.ts` is gone. Two details were forced. It is `ready()` and not
`start()` because the subscription is opened through another port, and a port registers itself while
it starts, so a call made from `start()` can find nothing to answer it — `ready()` is the phase the
loader runs after every port has started. And the adapter needed a subscription that does not
dispatch: `redis.sub.watch` answers an async iterable of `{channel, message}`, parses nothing and
knows nothing about wakes, so the channel is a sequence its caller reads, the way
`kafka.topic.watch` already was. The channel and the method are orchestrator settings
(`wake.channel`, `wake.method`), defaulting to empty and `agent.answer.wake` and set by the `notify`
activation alone: a deployment with no broker subscribes to nothing and `agentAnswerReceive`
publishes nothing, rather than dispatching at an adapter that was never loaded. A subscription that
cannot be opened is `agentAnswerWakeUnsubscribed`, a warning and never a failure, because the answer
row is still the truth and the tick still finds it.

### D-1017 — The agent deployment takes the chat deployment's place and keeps its hosts and its data

> _2026-11-25 · realm/blong-agent · active · sha256:a5e5c9db1e66_

The chat deployment's place is taken by this realm rather than by a second deployment beside it, and
the tenant's two addresses stay where they are: `chat.feasible.one` for the portal and
`chat-hook.feasible.one` for the Slack and Viber paths. A host is a DNS record, a certificate and a
Slack app's request URL that somebody owns; moving which process answers it is not a reason to move
any of them, and the tree already takes every host from the CR (`@@D-800`), so only the CR's suite
names change.

The data is the chat deployment's, dumped and restored under `blong-agent` before the first
converge, and the migration Job then adds the agent schema beside the chat tables rather than
replacing them — the account rows and the channel memory are the thing nobody wants to set up twice.
The database's name is the source's, while the tenant's rc carries the credentials, which is the
split `@@D-857` already makes for every deployment.

The chat realm stays a child of this entry and a runtime dependency rather than a devDependency, so
`chat.*` keeps answering on the same host and the artifact carries it: a call a developer's machine
makes to `https://chat.feasible.one` and a Slack message that asks an agent a question reach the
same dispatch, which is also the seam a future Slack trigger would use to start a ticket. What is
not carried over is the chat _deployment_: its CR is deleted once the new portal answers, and its
tree, scenario and release entry stay in the repository until somebody decides they are not needed
(`@@T-829`).

### D-1040 — The telemetry topic is provisioned, never created by the handler

> _2026-11-28 · realm/blong-agent · active · sha256:5b97a17e788d_

`agent.telemetry.insert` used to create its topic — one idempotent `kafka.topic.create` per process,
remembered in a promise — as a second door beside the declaration in `meta/kafka/telemetry.yaml`.
The door was removed: the base adapter's per-intent blocks already provision the declaration (`dev`
and `integration` best-effort, `upgrade` refusing to continue without it, `@@D-1001`), so the only
runs the create could still help were the ones whose provisioning _should_ have failed — a `release`
process whose `upgrade` Job never ran, or never reached the broker. In those, a create here repaired
the omission silently: the first batch published, nobody learned the step was missing, and the
deployment looked healthy until the retention or the partition count differed from the declaration.
Measured after the removal: deleting `kalin.blong.agent.telemetry` and starting the realm brings it
back from the declaration alone, so the door was also redundant in the ordinary case. A broker with
no such topic now costs the batch its two-second send timeout and reports it as `sourceUnavailable`,
which is the loud version of the same fact (`@@D-988`). This amends the clause of `@@D-1013` that
listed "creates the topic" among the orchestrator's steps.

### D-1047 — A worker host's blong checkout is the workspace root itself

> _2026-11-29 · realm/blong-agent · active · sha256:08e88f4691c6_

On a worker host the blong checkout is /var/lib/blong/workspaces itself rather than a folder under
it, because agentTicketClaim takes a remote account's workspaceRoot as the session workspace and the
agent clones and pulls into it. Two consequences follow: k3d-create.sh and k3d-up.sh derive the
repository root two levels up from realm/blong-agent rather than three, and a host must run rush
install and a build inside the checkout before any tap test runs, because the test packages import
@feasibleone/blong/dist/types.js which only a build writes. A targeted build with --to the test
package is enough for the suite.

### D-1054 — Agent sessions are model pages, with the chat as a component widget

> _2026-12-02 · realm/blong-agent · active · sha256:1a50da6e1e26_

The session screens are generated by the model system: `meta/model/agentSessionModel.ts` declares
Browse, New and Open, the browse table in the generated Editor is the list the hand-written page
used to draw, and the transcript survives as a `component` widget bound to `session.sessionId`. The
model is not public, because the realm's own `agent.session.add` and `agent.session.edit` handlers
carry shapes a generic CRUD validation would shadow; the UI's writes are two new routes with their
own validation files, `agent.session.start` and `agent.session.prompt`.

The New page's composer starts a session with `agent.session.start` and the Open page's composer
continues it with `agent.session.prompt`. Both answer as soon as the row exists or is marked
running, and the loop settles it from a detached promise, because a real task is minutes of turns
and a held HTTP connection is one a proxy will cut. A follow-up is appended to the checkpoint
history inside the run, guarded by `promptRecorded` so the chat realm's already-written turn is not
doubled. A prompt session stands its own id in for the not-null `ticketId` column, the way a chat
session stands its channel key in. The engine account is named in the composer because the
deployment's default may be empty and the page has no other field to dirty.

An empty feed is not an empty session. The Open page reads `agent.event.find` after a grace window
when telemetry has produced nothing, so a run whose ring ended with its process — or whose records
fell out of the topic's tail — still draws its calls, results and answers from the realm's own
trace. The feed stays the richer source and wins when it arrives.

Releasing a ticket now names the session, because a ticket keeps a row per attempt and whole-second
timestamps tie; the session id is the only unambiguous statement of which attempt ended.

The pages are tested by the realm's own Playwright spec against the real portal, and the start flow
was exercised once against a copilot runtime host. No realm Storybook was added: the component
widget needs the model form's context, and the Playwright harness already loads the composed browser
entry the pages run in.

### D-1055 — A native run's turn is a model response, and its tokens include reasoning

> _2026-12-02 · realm/blong-agent · active · sha256:8bda22aa8f13_

A native (copilot) run reports `status: running` once, at its start, while a step-engine run reports
it per model call: the same session measured 1 turn against 47 model responses. A turn is therefore
counted where a model response begins — the first text of a stream that follows a tool result (or
the opening `status: running`) — in both `agentMetricProject` (the row a list reads) and
`sessionMetrics` (the live header), since the two must not disagree. A batch boundary must not
become a turn boundary, so the projection persists its open/closed state as `open` inside the
`toolsJSON` column rather than in a new column that would need a schema sync.

Tokens were zero for the same reason the turns were wrong: the copilot runtime narrates through
`reasoning` events, and the estimator read only `message`. Both kinds are output now, and the
finished `status` still carries the runtime's own `usage`, which the header prefers over the
estimate once it arrives.

### D-1056 — The transcript reconnects itself and shows the person's own prompts

> _2026-12-02 · realm/blong-agent · active · sha256:d6e773732286_

The server ends an `agent.session.watch` when its own consumer errors or goes quiet, and the page
took that for the end of the session: a run kept working for ten minutes while the transcript and
the header froze at the events of its second minute. The page now reopens the watch from the cursor
it already holds (the `after` token), backs off between attempts, and stops once an event says the
run settled. A reopened watch answers the tail and filters what the reader rendered, so the resume
is also the tail read.

A feed is not a status. An engine that fails before it reports anything — a provider answering 400,
a runtime that drops the socket — leaves the row `failed` with no event to say so, and a page that
trusted the feed showed a dead run as a running one forever. So while a run is live the page asks
`agent.session.get` once every ten seconds, and a status the row reports outranks the events.

A watch is also one long request, and the token that authorised it ages: a page left open stops
receiving when its next request is refused, which reads as a transcript that went quiet. One cheap
authorised call every four minutes (`auth.session.get`) restores the session from its cookie and
mints a fresh token, whether the run is working or not.

The person's own turns come from one place, and they have to. The run reports a `prompt` event into
the live feed and writes the same turn into `agent_event`, so a session watched while it runs and
the same session reopened later show the same words in the same place. The page used to keep its own
copy of what the composer sent, and a copy is a second source that one visit only sees: a follow-up
typed into the composer was in the transcript until the page was reloaded, and then the transcript
said the follow-up had never been asked — the trace had held it all along. The row's title is the
fallback only for a session whose events hold no prompt, a chat session or one recorded before this
rule, because drawing it beside a prompt event shows the opening task twice. A prompt is not counted
as output tokens.

The identity of an event is the topic's token, stamped on each event as its frame arrives, not the
engine's `seq`: a native run's reporter restarts `seq` at zero for every follow-up, so a merge or a
React key built on `seq` treated the second run as a repeat of the first and dropped everything
after the prompt.

The newest section opens by itself only while the run is in flight, and a card a person unfolded
stays unfolded until they fold it back. A settled transcript is a record: nothing unfolds on open,
because a record that expands a file buries the answer the reader came for. A call that has not
answered shows how long it has been going, measured against a clock that ticks every five seconds
while the run does — a row that showed nothing was indistinguishable from one that had hung.

How the transcript is drawn is a decision of its own (`@@D-1058`).

### D-1057 — A failed run says why, and the last turn can be retried

> _2026-12-02 · realm/blong-agent · active · sha256:ff15134c6c4a_

A run can fail without the feed saying so — a provider answering 400, a runtime dropping a socket —
and the page used to show it as running forever, with no attempt offered. Three things follow.

The failure is shown where the reader is: the detached run writes a `failed` event carrying the
reason into `agent_event`, the page reads that one row when its poll of `agent.session.get` reports
`failed`, and it renders as a note in the danger tone. The row's status pill alone was not enough —
a transcript that stops mid-sentence is a question the page has to answer.

`agent.session.retry` repeats the last turn. Only a failed session may be retried (the rest answer
`errorAgentSessionNotFailed`, 409), and the prompt is not passed by the caller: the one the run was
last asked with is read from the trace, because a retry that let a caller type a different prompt
would be a follow-up wearing the wrong name. What the retry does is the engine's: a native session
is resumed through the engine session id it stored, so the runtime re-sends the turn inside the
conversation it holds, and a step session continues from its last checkpoint. The realm invents no
second way to run a session; it asks the loop again with `promptRecorded` so the transcript does not
show the same words twice.

The composer carries the Retry button while the session is failed: it sits where the person would
type the next thing, and it disappears the moment the run is live again.

### D-1058 — The transcript is laid out as a conversation, not a document

> _2026-12-02 · realm/blong-agent · active · sha256:4f43503d29b2_

The transcript is laid out as a conversation, not as a document full of events. The column is capped
at 1400px, because a line across a very wide monitor is one a reader tracks with their neck; a row
fills that column edge to edge (a centred 78ch measure left a gutter on both sides that read as a
page still loading), while prose alone keeps a readable measure; nothing overflows sideways, and a
long output — a file, a command's log — is capped at 24rem and scrolls inside its own box rather
than burying what was said after it. The elapsed time of every row sits on its right edge.

A name keeps its room: a section's title holds up to half the row before it ellipses, and the
summary beside it takes what is left. Without that floor the flex line shrank a title to a couple of
characters the moment a command was long, which reads as a page that does not know what it is
showing.

A person's own prompt is a bubble on the right and the assistant's answer carries the accent edge on
its left, so the two ends of a turn face each other across the transcript. A single call is drawn
with the group's own header — same caret column, same wrench, same padding — because a run that
happens to hold one call otherwise sits a few pixels off the rows around it; a call inside a group
does not repeat the wrench, since the group's header already carries it. A caret is the icon the
state needs, not an icon that is rotated: `pi-angle-right` closed and `pi-angle-down` open, with no
`transform` on either.

Reasoning is markdown: models write lists, code and emphasis in their narration, and a page that
drew the asterisks and backticks literally was showing the source of a paragraph it could render. It
is muted, and it is not italic — a slanted paragraph of code-heavy prose is harder to read than the
answer it belongs to. A run of calls is named by its tools alone (`bash ×2, edit`): the count in
front of that was the length of a list already visible below it, and it pushed the names out of a
column with no room to spare.

A change's line counts are green and red from their own variables rather than from the syntax
palette — a string's green is not a verdict on a line — and a group of edits shows the sum of what
all its calls changed, not only what its last call did.

The sessions list is the table and nothing else: the model says `browser.detail: false`, which drops
the framework's master-detail panel rather than overriding the layout with a stylesheet, since the
page class a model page carries is every model's page (`@@D-1059`).

Following the bottom is judged by intent, not distance: the reader moved up, so they are reading;
the reader came back to the end, so they are watching. A transcript that grows under a reader who
never touched it is momentarily "not at the bottom", and measuring that distance is how the page
gave up following after the first batch. Opening a session lands at its newest line, with the scroll
repeated over the next second and a half while markdown, diagrams and highlighting land.

### D-1067 — The agent's task port stays the seam and blong-ticket answers behind it

> _2026-12-03 · realm/blong-agent · active · sha256:830dbed78b58_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`task.next.claim`, `task.ticket.release` and `task.ticket.edit` keep their names, so the loop, the
worker tick and the recovery scan are untouched; `task.ticket.claim` is added for a named ticket.
This is the swap `@@D-707` promised — when the fixture goes, one adapter's implementation changes.

### D-1079 — The claim's pool settings live in agent.agentDispatch.ticket

> _2026-12-03 · realm/blong-agent · active · sha256:ee681a0bf012_

The claim's own settings — the ticket type, the tag and the assignee login a worker accepts — live
under `agent.agentDispatch.ticket`, not in the top-level `ticket:` block the plan sketched.
`this.config` inside a handler is the slice of the port it answered on, so a value read through
`agentSettings` has to be in the `agentDispatch` block; the top-level `ticket:` block exists as
well, and its only job is to make the ticket realm a loaded child of the suite.

The settings are read in `agentTicketClaim`, which has the `agentDispatch` slice, and passed to the
task port as params: the task adapter answers on its own port, whose config is the `agent.task`
slice and never holds the claim's settings.

### D-1111 — Busy or peak means the ticket is labelled `queued`, and only its host picks it up

> _2026-12-05 · realm/blong-agent · active · sha256:fc35b7052239_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

The worker refuses to start when a session on this host is `claimed`, `running`, `awaiting` or
`suspended`, or when the account is inside a peak window; the ticket it would have started keeps its
`plan-host:` tag and gains `queued`. The next pass that may start looks for `plan-host:<me>` plus
`queued`, removes the tag, and claims. A label rather than a column because the person who assigned
the ticket reads it on GitHub, and because the pull already carries tags both ways (`@@D-1101`). The
pick belongs to the worker rather than to `orchestrator/schedule.ts` in `realm/blong-ticket`,
because only the host knows whether it is free; `schedule` keeps its pull and gains the config key a
deployment uses to shorten the wait.

### D-1112 — The prompt that starts an assigned session is deployment text

> _2026-12-05 · realm/blong-agent · active · sha256:1c38cf043070_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`ticket.prompt` in the agent's config carries the sentences with `{ticketId}`, `{ticketTitle}` and
`{ticketUrl}` placeholders, and the tick renders it instead of passing `ticketDescription`. The
coupling to `blong-dev plan claim` and the blong-plan skill therefore lives in a deployment's rc
file, not in the realm's code — which is what lets the same skill serve a harness that has no agent
realm at all.

### D-1116 — A pass that may not start reads the pool, it does not claim it

> _2026-12-05 · realm/blong-agent · active · sha256:febbdb0d8c68_

A busy or peak pass must tag the ticket it cannot start `queued`, and the tag is the queue: the
label the person who assigned the ticket reads, and the one the next free pass clears. To tag it,
the worker has to see the candidate without taking it — and the only way to look at the pool today
is `ticket.next.claim`, which takes the lease as it answers.

The plan therefore reads the pool twice: `ticket.next.peek` is the same candidate query as
`ticket.next.claim` with no write (same filters, same order, same conditional read), and
`task.next.peek` delegates to it as `task.next.claim` does. The worker calls peek when it may not
start, tags the row through `task.ticket.edit`, and claims through `task.next.claim` when it may. A
queued ticket is picked by the same pass that would have taken it, with `plan-host:<this host>` plus
`queued` looked for first and the tag removed in the edit that claims it.

The alternative — claim the ticket, tag it and hand it back — writes two claims and a state move for
a ticket nothing started, which is the noise a ticket's history exists to avoid.

### D-1117 — The sessions card's Playwright capture lives in the agent suite

> _2026-12-05 · realm/blong-agent · active · sha256:5db5f99cb867_

The sessions card is the one capture that cannot live in `realm/blong-ticket`'s Playwright run. The
widget calls `agent.session.find`, and the ticket package does not load the agent realm; adding it
would make `blong-ticket` depend on the package that depends on it. So the capture lives in
`realm/blong-agent/test/ticketSessions.play.ts`, whose portal composes the ticket pages and the
agent realm: the spec adds a ticket through `ticket.ticket.add`, starts a session through
`agent.session.start` (the route the New page uses), waits for the run to settle, opens the ticket
from the browse list and captures the card. The board's lane picker keeps its capture in the ticket
package, where the board and its seed already live.

### D-1121 — A running session heartbeats its row and its lease

> _2026-12-06 · realm/blong-agent · active · sha256:9c8cb9722add_

The lease is one minute and a session outlives it, so the hold is **renewed while the work runs**.
`agentSessionRun` starts an interval every `heartbeatMs` (20s) that touches the session's
`lastActivityAt` — which is what "busy" reads, so one long tool call (a build, a test suite, a
clone) no longer lets the host look idle and claim a second ticket — and extends the ticket's lease
through `ticket.ticket.renew`, a verb only the holding worker may call. A **parked** session is not
busy by design (an unanswered question must not idle the host), so the tick renews the leases of
this host's `suspended` sessions before it claims: the work waits for a person without another host
starting the same ticket. The timer is `unref`ed and cleared in the run's `finally`, so a finished
run neither holds the process open nor beats for a session it left.

### D-1133 — a ticket whose last session can be continued is resumed, not claimed again

> _2026-12-08 · realm/blong-agent · active · sha256:36bebad41a05_

A ticket is only started when its last session cannot be continued. The claim reads the ticket's
newest session before it prepares anything: a session that is suspended is waiting for a person and
the answer will resume it, so the claim leaves the ticket alone rather than opening a second session
beside it; a session that failed, or that is still running long after it last moved, gets one
question in the ticket's channel with resume and restart as the answers. Resume is the answer the
claim prefers and the one it hands back to the tick, because the checkpoint is what holds the work
that went wrong, and a restart spends a whole run to reach the same place. The question is asked
through agent.question.ask on the previous session, so an answer that arrives after the worker gave
up has a pending checkpoint to attach to and the tick resumes it like any other parked session.

### D-1134 — the turn budget is a session column and only the copilot kind is gated

> _2026-12-08 · realm/blong-agent · active · sha256:1164f816787c_

The turn budget belongs to the session, so it is a column on the session row rather than a counter
in the process: turnLimit records the ceiling the person last agreed to, turnCount keeps what has
been spent, and a continuation raises the ceiling by one budget instead of resetting the count. Only
the copilot kind is gated, because it is the kind whose runs are long and whose account already
carries the timeouts that describe them; the other kinds keep running unlimited until their turn
accounting has been looked at. A resume is the person deciding to go on, so it does not ask the same
question again: the gate is skipped for the one run a resume starts.

### D-1135 — the workspace is surveyed at prepare time and a foreign change is a question

> _2026-12-08 · realm/blong-agent · active · sha256:d353eb0eb719_

The workspace survey is taken where the workspace is prepared, because that is the one place that
knows what the directory holds now, and the answer is returned with the path and the base commit:
the branch it is on and the paths git reports as changed. A claim that finds either a branch other
than the one the clone was made on or changes nobody in this run made asks one question with discard
and continue as the answers before it lets a model near the directory. Discard resets the clone to
the base commit the previous session recorded, which is the state the earlier work believed it had,
and continue is what a person who put those changes there on purpose answers. The question is asked
on the session the claim just opened, because a question needs somewhere to park and a session is
what this realm parks.

### D-1136 — a question falls back to blong-ask, then to the transcript and a prompt

> _2026-12-08 · realm/blong-agent · active · sha256:f6ffd2ebc6fb_

A question now has three homes, tried in this order, and the ticket says which one it ended in. The
ticket's own conversation answers the case the plan tracker creates; failing that, the deployment's
questionFallback — the ad-hoc channel kept as blong-ask — so a ticket created outside plan init
still reaches a person; and when the platform refuses the ask anyway, as Slack does with a
conversation the app was never invited to, the question is written into the session's own transcript
as the last thing it said and the session ends there. The third case is a wait, not a failure: the
mark it leaves is prompt rather than ask, because what ends it is a prompt rather than an answer,
and agent.session.prompt now continues a suspended session whose checkpoint holds a pending
question, treating the prompt as that question's answer. The alternative — deciding from the absence
of a conversationId that nobody can be asked — was tried and is wrong: a question method that
ignores the conversation (the realm's own tests, a local ask) answers perfectly well without one,
and the decision belongs to the platform's reply rather than to a guess made before it.

### D-1137 — the turn budget travels on the ticket and the config is its fallback

> _2026-12-08 · realm/blong-agent · active · sha256:a1b38028e0bb_

The turn budget travels with the work rather than with the host. A ticket carries maxTurns, a
nullable column beside its state, and the claim copies it onto the session it opens, so the ceiling
the run reads is the ticket's own; the deployment's setting is the fallback for a ticket that names
none. That is what makes a limit testable: a scenario sends ten with the ticket it creates, and the
session reaches its ceiling on a deployment whose own budget is a hundred, with nothing rolled and
no config edited for the test. The plan document writes the same field, so a plan can name its
budget in its front matter and the ticket it publishes carries it, and a ticket can be edited to one
without a redeploy. The order is deliberate: the session's ceiling first, then the deployment's, and
a deployment that sets zero still runs without a limit for the tickets that say nothing.

### D-1138 — the runtime reads the workspace and the realm decides about it

> _2026-12-09 · realm/blong-agent · active · sha256:1eff54a32c74_

The workspace decision on a copilot account is made by two hooks that run in different places. The
reading half is a repository hook, .github/hooks/workspace-survey.json with its script beside it,
which the runtime executes on its own host in the session's directory: it runs git rev-parse and git
status, and answers with an additionalContext naming the branch and the changed paths. It does
nothing unless BLONG_AGENT_HOOKS is 1, because the same file runs for a person working in this
repository. The deciding half is a callback we own: agentCopilot hands createSession a hooks object
whose onPreToolUse asks agent.session.gate once, before the first tool call of any kind, and the
realm asks the person continue or stop through the same ask the rest of the deployment uses; an
unanswered question parks the session exactly as the model's own question does. The gate holds every
tool rather than only the ones that write, because a read shows a modified file and the instructions
and skills are already in the conversation by the time the first tool is chosen. It is passed only
for a first run on a workspace the realm cannot see: a resumed run has a person's answer behind it
and a local workspace was surveyed when it was prepared.

### D-1139 — the hook folder is named, not discovered

> _2026-12-09 · realm/blong-agent · active · sha256:e70ca6b4708f_

The hook folder is .github/blong-hooks at the repository root: beside the other repository
configuration, out of the conventional .github/hooks that Copilot discovers for anybody working in
the repository, and still inside the checkout so the relative path a session is given resolves
against the workspace clone it works in. A session is told where the folder is rather than
discovering it (hooks.directories, from agent.agentDispatch.hookDirectories, default
.github/blong-hooks), and enableRepositoryHooks stays off; there is no environment switch, because a
folder nobody names is loaded by nobody.

### D-1140 — a session announces its start in the ticket channel unless it will ask there

> _2026-12-09 · realm/blong-agent · active · sha256:1c721f28f61f_

A session says in its ticket's conversation that it has started. The message is posted by
agent.session.announce through the deployment's reply method, carries the ticket's link when the
ticket has one, and names the host doing the work. It is posted only when nothing else will be said
there: a run that gates asks the workspace question before its first tool call, so the question is
the message; a resume carries the answer a person sent, so the channel already shows something; and
a session a ticket did not open has no ticket channel. A ticket that names no conversation announces
into the channel kept for questions (questionFallback, #blong-ask), because that room is about the
agent's own work and saying nothing is the failure this exists to fix. The reason for all of it is
that silence is how three faults went unnoticed: a finished ticket claimed again, a lease returning
from the dead, a worker crash-looping after a refused question. A refused announcement is a warning
and never a failure, because the work is the point and the line is a courtesy.

### D-1141 — a release hands the ticket to review, never closes it

> _2026-12-09 · realm/blong-agent · active · sha256:fb7659b1fc29_

The agent releases a finished ticket to review instead of closing it, and the claim moves the ticket
to in progress when the work starts. Three things follow. The release passes review,
ticketTicketSettle accepts review as a target, and the plan workflow needs no new edge because
inProgress to review has always been in it: todo to review was a shortcut for a ticket that never
left todo, and the right answer was to make the first move rather than to allow a jump over the
middle of the board. A session's own row still ends done when it released to review, because it
finished the work it was given; only a failed or handed-back release ends the row failed. The failed
paths still release as failed, which is the not-planned state and stays a closing. Closing on
success was wrong because a closed ticket cannot be picked up by the follow-up a review turns into,
and because a run that closes hides the handover a reader needs to see.

### D-1142 — a question waits half an hour for the run and three days for a person

> _2026-12-09 · realm/blong-agent · active · sha256:ead0ab08e465_

A question has two windows, and they are separate settings. questionTimeoutMs, half an hour by
default, is how long the run holds its host waiting: when it expires the session parks suspended and
the worker is free for other work. questionLifetimeMs, three days, is what the ask tells the chat
realm, so the card stays answerable long after the run stopped waiting. The ask therefore races its
own gate rather than the channel's window, and when the gate fires it keeps listening: an answer
that arrives tomorrow is handed to agent.answer.receive, which writes the answer row and wakes the
session the tick resumes. When something else resumes the session first - a follow-up prompt from
the page, an operator, a second answer - the resume withdraws the question through
questionCloseMethod (chat.prompt.close by default), which closes the card and rejects the parked ask
with chat.promptClosed so the late-answer path knows the session moved on instead of posting a stale
answer. The chat realm gained that verb, pendingWithdraw to find a question by prompt id alone, and
the parked entry now remembers the message id so the card can be edited from outside the ask that
posted it.

### D-1143 — the plan prompt names the ticket id and shows its address beside it

> _2026-12-09 · realm/blong-agent · active · sha256:2866666aecb2_

The plan prompt names the ticket's id and shows its mirror address beside it, in that order. The id
is the handle the blong-plan skill claims by; the URL is the mirror's address once an issue exists,
which the claim does not take and which a ticket with no mirror does not have at all. So the id is
what the prompt depends on and the address is context: it is there because a person reviewing a
session's transcript wants to open the issue the model was told about, and a prompt that reads as
one instruction plus one reference is easier to audit than one that hides where the work came from.
With no mirror the parentheses come out empty and the id still stands. The alternative - giving the
placeholder the portal's own address - was rejected because it means a portal base URL in the
realm's config for a sentence a reader never sees.

### D-1144 — a run announces its ending, and a failure hands the ticket to review with an error tag

> _2026-12-10 · realm/blong-agent · active · sha256:302af949630a_

A session says how it ended in the same conversation it was announced in: Finished with the run's
own last word, or Failed with its reason, in starts channel or the fallback questionFallback when
the ticket names none. One handler posts all three, so the start and the ending cannot disagree
about where they go. Alongside it, a failed release no longer closes the ticket: the run's row is
failed, but the ticket keeps its lease-free open state - review, with an error tag and the failure
as the summary - because a runtime that died is not a person deciding the work will not happen, and
a plan killed one step short is exactly the work a person wants to pick up. A closed issue is the
one thing a later follow-up cannot reopen by itself.

### D-1159 — A chat channel's workflow binding replaces the persona question on join

> _2026-12-10 · realm/blong-agent · active · sha256:6e192b2c15e1_

A Slack channel reaches the agent as conversation, not as plumbing. The port drops the system
messages a channel generates (purpose, topic, name, leave, archive) and the app's own messages,
identified by the user id `auth.test` returns at start. One join is kept: the app being added to a
channel by a person, which Slack marks with an inviter; it arrives as `kind: 'event'` with
`event: 'channel.join'` and the inviter as the sender. The app joining a channel it created carries
no inviter and is dropped, so plan init never triggers an onboarding even before the channel row
exists. On the event the agent resolves a persona: a channel with a workflow binding
(`bindingKind: 'workflow'`, `bindingKey: 'plan'`) binds silently, which is what makes a plan channel
skip the question; any other channel asks. A persona picked from the question never runs the model —
the person selected a person, they did not ask anything — so the turn returns as `bound` and the
next real message is the first prompt. A typed message can no longer answer a choice prompt:
`pendingForConversation` only claims questions of kind text, which is what the wrong answer came
from (a channel-description event taken as the selection).

The channel reaches the tools as data, not as an argument. Every command a session runs inherits
`BLONG_CHANNEL_ID`, `BLONG_CHANNEL_NAME`, `BLONG_CHANNEL_PLATFORM` and `BLONG_CHANNEL_WORKFLOW`,
merged into the environment at the workspace command boundary, and `blong-dev` defaults its own
options from them — `plan init` records the channel with no flag. Instructions still name the
values, because the model chooses the command; the environment is what makes the value correct when
it does. This is the general contract for any workflow: a tool reads the ambient channel, and the
model never has to repeat an id it was told once.

### D-1164 — Provisioning rerun merges the env file and restarts only on change

> _2026-12-11 · realm/blong-agent · active · sha256:f7e83c36c9ce_

Running `copilot-runtime.sh` again had to be safe on an installed host, and it was not: it rewrote
`/etc/blong/copilot-worker.env` from a fixed list, so a variable the operator had added — the
`BLONG_MASTER_KEY` this host needed — disappeared on the next run, and every run reinstalled the
same release and restarted the worker even when nothing had changed, which drops the sessions the
worker is holding.

The environment file is now merged: the lines the script owns (`HOME`, `COPILOT_HOME`,
`COPILOT_CONNECTION_TOKEN`, `COPILOT_PROVIDER_API_KEY`, `GH_TOKEN`, `GIT_TERMINAL_PROMPT`,
`BLONG_MASTER_KEY`) are updated where they stand, a duplicate of an owned key collapses to one line,
and every other line is kept as written. `BLONG_MASTER_KEY` is minted with `openssl rand -hex 32` —
64 hex characters, the length AES-256 takes (`core/blong-lib/secret.ts`) — only when the file has
none, and kept otherwise, because rotating it would stop every value the host already sealed from
opening. A worker that must open values sealed by the realm still needs the realm's key copied in,
and the run says so when it mints one. The file is written through a temporary name and renamed, so
a half-written secret file cannot be read by a unit that is starting.

Three other steps stopped being unconditional. A release already unpacked under
`/opt/copilot/releases` is not downloaded again, which also stops the installer deleting a directory
the running process still has open. The unit is rendered to a stand-in first and written only when
its text differs, and `systemctl restart` follows only an installed release, a changed unit or a
changed environment file — a run that changed nothing reports that the worker keeps its sessions.
The recursive chown over `/var/lib/blong` happens on a first run only; later runs own the three
directories the script names, because re-walking every checkout on an upgrade is minutes of work.

The firewall step still leaves an allow rule for an orchestrator address it was given earlier; the
run now prints how to find and delete it, rather than deleting rules it cannot attribute.

Verified by running the environment merge in isolation against a file with a hand-written key, a
duplicated `GH_TOKEN` and a foreign variable: the key and the foreign line survive, the duplicate
collapses, and a second render is byte-identical. `bash -n` parses the script, and an unprivileged
run exits at the root check before touching anything.

### D-1175 — A chat session continues after a failure and takes its channel's name

> _2026-12-11 · realm/blong-agent · active · sha256:9f00b183c18e_

A chat session is a conversation, and everything here keeps it one. A message continues a session
whose status is anything but `closed` — `done`, `failed`, `running`, `awaiting`, `suspended`,
`claimed` — because a run that ended in failure still holds the transcript the next turn needs. The
deployed run showed what the old rule cost: the engine failed on a DeepSeek reasoning error, the
person wrote again, and a fresh session opened with none of the context, so the work restarted from
nothing and the agent asked what it was supposed to do. A conversation now ends only when somebody
says so, through `/new` or a persona switch, both of which close it. The rule is `sessionIsOpen` in
`realm/blong-agent/orchestrator/chat/agentChatReceive.ts`, tested in the file beside it.

The session takes its channel's name. A conversation forwarded before any channel row existed was
named after the conversation id, which is what the session list showed as a hash and the platform
channel id. The row is often named later — `plan init` creates the channel — so on the next message
the session is renamed to the channel title, while an id fallback or an empty title is what gets
replaced and a name a person chose is left alone (`takesChannelName`, same file).

A plan channel answers with the plan's instructions, not with its persona's. The persona still
answers, but a deployment's chat preset ("you review code and say what to change") read as the task
itself, and a plan session went looking for code the plan never mentioned; the instructions passed
to the run are therefore the persona's only when the channel's binding is not `workflow`. The same
seam surfaced twice more: the chat message is now written into the session feed like any other
prompt, so a Slack turn appears in the transcript as a user prompt instead of only in the Slack
thread; and `copilot-runtime.sh` links `node` and `blong-dev` into `/usr/local/bin` from a login
shell, because the copilot-runtime process inherits a system PATH that holds neither and the MCP
context server never spawned on the host.

The DeepSeek `reasoning_content in the thinking mode must be passed back to the API` failure is not
answered here. It comes from the BYOK completions the copilot runtime replays for the step engine,
and no realm code assembles that request; what the realm could do, and now does, is keep the session
so the next message continues it instead of starting over. Recorded as a todo rather than claimed as
fixed.

### D-1184 — The agent monolith runs the lukaot service in its own process

> _2026-12-12 · realm/blong-agent · active · sha256:3ec977cc1839_

The framework's `release` block disables the in-process lukaot cluster for a reason that is about
splitting, not about release: a split deployment would start one service per replica, and the
service is meant to be deployed once beside the processes whose records it assembles. `blong-agent`
is a monolith — one pod, one replica — so the records that service assembles are that pod's own,
which is exactly what its Observe pages describe. The service therefore starts in the portal's own
process (`log.cluster: {enabled: true, port: 9455}` in the suite's `release` block), and the
observer adapter reads it at the address the loader publishes on the manifest, so no Kubernetes
Service, volume or second workload is needed. The alternative — a deployed service and
`log.cluster.url` pointing at it — is what a split deployment needs, and it stays available because
the switch lives in the suite rather than the realm: the reader already prefers the manifest's
`clusterUrl` and falls back to `127.0.0.1:9455`. Reconsider when this suite splits or gains a second
replica, because each replica would then hold a ledger of its own and the pages would show only
whichever pod answered.

### D-1195 — A step asked of a harness carries its transcript, its dispatch and its channel

> _2026-12-12 · realm/blong-agent · active · sha256:ec87df608641_

A step asked of a harness is one turn of a conversation the harness keeps, and the realm's step
request carried none of what makes that true. `nativeAsStep` rebuilt the request from the last user
message alone: no engine session key, so every realm step opened a _cold_ harness session that knew
nothing of the turns before it; no tool dispatch, so the harness's own `askHuman` and `finish`
answered "this session has no tool dispatch to reach the realm" and the model fell back to the
runtime's own `ask_user`, whose "The person has not answered yet." it read as a person being away;
and no channel, so `blong-dev plan init` in that session saw no ambient channel and created a second
Slack channel while the person was talking in the first.

The request now names three things separately. `sessionKey` stays the realm's dialogue name (a
scripted kind keys its script by it, so a realm session id handed to a harness asks it to resume a
session it never created); `resumeKey` is the harness's own transcript, recorded on the session row
as `engineSessionId` from the first turn that answers one; `toolDispatch` reaches `agent.tool.run`
exactly as a native run's does; and `channel` carries the chat channel so the harness session
exports `BLONG_CHANNEL_*` and starts the context server. `IAgentStepResult` answers the session key
back, which is what the realm stores.

The lesson is about the seam, not the fields: a request that converts one mode into another has to
carry everything the target mode needs, and only the target's own tests find out. The step request
was tested against a step engine that ignores those fields, so nothing failed while every deployed
plan-channel session ran context-free.

### D-1212 — The CLI that links a plan to its session gets one capability of its own

> _2026-12-12 · realm/blong-agent · active · sha256:994df1c84b1b_

A plan published from a chat session is linked back to the transcript that published it, and the
caller is `blong-dev` running inside that session. It holds `Chat Admin` and `Ticket Admin`, which
grant everything those realms serve and nothing the agent realm does, so `agent.session.link` was
refused with `Authorization denied: method "agent.session.link" not allowed` — while the same
gateway answered the channel-topic call in the same run, because `chat.` was granted.

The realm now seeds one role for it: `Agent CLI`, carrying `agentCli` (the single method
`agentSessionLink`) and `loginCapability`. One capability wide on purpose — a CLI needs no session
list, no ticket claim and no answer delivery; it needs to say which plan a session published, and a
grant that is broader than the call it serves is a privilege nobody asked for. The seed lives in the
realm's own `meta/db/accessAuthorizationMerge.yaml` because the file's basename is what dispatches
the seed method (`access.authorization.merge`): a second file named after the role would have
dispatched a method that does not exist.

The capability may be written as `agentSessionLink` or `agent.session.link` — the gateway normalises
both to one lowercase token with no dots, `methodId` stripping them — so this realm keeps its
handler-name convention while the chat realm keeps its dotted one, and neither reads as a mistake.

The other half is the route: the runtime host's `.blong_callrc` sent `agent.` to `local`
(`http://localhost:8080`, where nothing listens), so `agent.session.link` had no target at all. It
now routes `agent.` to the deployment that serves it — the same one the channel topic already
reached.

### D-1236 — A worker's identity is its engine account alias

> _2026-12-13 · realm/blong-agent · active · sha256:df1384b6e751_

T-1116 assumed that a worker is its engine account, so `plan-host:<worker>` would be the filter a
tick uses. The deployed data contradicted the code: in `blong-agent` on 2026-12-13,
`agent_session.workerId` held a `blong-agent-` name followed by a per-rollout hash, one per pod per
rollout and eight distinct values in six days, because `agentWorkerTick` read
`params.workerId ?? thisHost()` and the port's clock dispatches `agent.worker.tick` with `{}`, so
the id was `$HOSTNAME`. The tickets carried `plan-host:nuc`, which is `blong-dev`'s `thisHost()` —
`BLONG_HOST` when a deployment set it, else `os.hostname()` of the process that ran the command —
and `nuc` resolves to 192.168.8.183, the address of the `nuc` engine account. The plan host was the
machine the plan tool ran on and the worker was the realm pod, so a filter defaulted to
`plan-host:<workerId>` would have matched none of the existing tickets.

Adopted on the owner's ruling: a worker's identity is its engine account alias, and the workers a
tick owns are the `kind: copilot` accounts in `agent.engine.accounts` (`@@D-1270`). Each copilot
alias is both a worker host and an engine account; the tick asks `engine.account.list` and runs one
pass per account, so a deployment with `nuc` and `minisforum` serves both. A call that names
`params.workerId` or `params.engineAccount` narrows the tick to one pass under that identity. The
default `agent.agentDispatch.engineAccount` is for Slack conversations, not worker selection.
`agentSessionStart`, `agentSessionPrompt`, the chat receive path and the recovery scan take the
account too, falling back to the host name only where a row has no account at all. The claim's pool
filters are `ticketFilterOf(settings.ticket, workerId)` — the deployment's own `tagName` wins,
otherwise `plan-host:<account>`. A worker with no account and no explicit id is refused by
`agentWorkerUnnamed` rather than claiming under an empty tag.

The tag has to name the same value, so the account travels into the session's commands as
`BLONG_HOST`, where `planOwnership.thisHost` already reads it first. `agentChannelEnv` exports it
beside `BLONG_CHANNEL_*` and `BLONG_GITHUB_LOGIN`, and it survives the two shapes that have no
conversation: a ticket session may name no channel and still needs its host. A native engine's
command inherits its runtime host's environment instead of the realm's, so the value rides the
session's channel socket — `channel_context` serves it, `blong-dev`'s `adoptAmbientHost` puts it
where the synchronous `thisHost()` reads, and the MCP server is still only started for a run that
has a conversation.

Two defects fell out of the pod identity and are closed by the same change. A claim written under a
pod name went stale on the next rollout, because the tag named a pod that no longer existed. And a
parked session was orphaned by a rollout: the answer path resumes only where `session.workerId`
matched, so a suspended session was never resumed while the tick kept re-claiming its ticket and
returning `{ticket}` with no session from `agentTicketClaim`'s `previousStatus === 'suspended'`
branch.

Point 6 of the same model was not implemented: a prompt on a `review` ticket ran the session without
moving the ticket and without a lease, so the board said review while work happened and the pool
could hand the ticket to a worker whose claim saw the previous session `running`, not abandoned, and
opened a second session on it. `agent.session.prompt` now takes the ticket's lease and moves it to
`inProgress` before the run, skipping the move when it is already there. For that to be possible
`ticket.ticket.claim` accepts a `review` ticket — a named claim, which a person makes by prompting
the session — while the pool's `ticket.next.claim` still never hands one out (`@@F-936`), and the
release needs the lease to match the row's `workerId`.

The owner's ruling on unclaimed tickets: a ticket in `todo` with no `plan-host:` label is unassigned
and is offered to any idle worker; a ticket carrying `plan-host:<alias>` is offered only to the
worker whose alias that is. The presence of the label is the assignment, and the lack of one leaves
the ticket open to any idle worker.

Verified by `realm/blong-agent` 335/335, `realm/blong-ticket` 98/98, `core/blong` 31/31,
`core/blong-gogo` 1911/1911 and `tools/blong-dev` 2264 passed (2 skipped), with new cases for the
host filter, the reviewed-ticket prompt, the pure filter rule and the host environment. Two steps
that had depended on whichever free ticket an earlier run left behind now seed a pool tag of their
own, and the tick takes a `ticket` override for it.

A checkout that is not a session's — a person at the machine, a CI job, a host that runs no agent at
all — has no `BLONG_HOST` and no socket to ask, so its claim names the machine: `--host`, else
`os.hostname()`. That is deliberate and is what the plan file is for on such a host: the claim
records who holds the folder, and a worker on that machine, if one is ever started there, is called
the same thing. Only a session's command is told a different value, and only because the worker that
will take its ticket is the engine account rather than the machine the runtime happens to be on.

### D-1241 — `Agent CLI` and `Admin` hold the allocation capability

> _2026-12-13 · realm/blong-agent · active · sha256:9122ae587603_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

The `blong-dev` login in the repository's `.blong_callrc` already holds `Agent CLI` (`D-1212`), so
the CLI needs no new account; the capability is added to the `agentCli` capability it already
carries. `Admin` receives the same capability, because an administrator writing memory from a
checkout is the same need through a different login. No other role is widened: `agentMaintain` and
`agentView` stay as they are.

### D-1268 — The Agent sessions browse page gains row selection and a `Download markdown` button

> _2026-12-14 · realm/blong-agent · active · sha256:00c2373f44ed_

Planned in [the plan](https://github.com/feasibleone/blong/issues/516).

In `meta/model/agentSessionModel.ts`, set the `session` table's `selectionMode: 'single'` so a row
click becomes `current`, and add a toolbar button with `icon: 'pi pi-download'`,
`enabled: 'current'`, `method: 'agent.session.export'`, `params: {sessionId: '${sessionId}'}`,
`permission: 'agent.session.export'` and `download: true`. The generated gateway handler
`gateway/agent/agent.session.export.ts` validates `{sessionId: uuid}` and returns the document from
`orchestrator/session/agentSessionExport.ts`: it reads the row with `db/agentSessionGet`, requires
`engineMode === 'native'`, `engineSessionId` and a `copilot` engine account
(`engine.account.check`), calls `engine.session.events`, renders with `copilotSessionMarkdown` and
returns a filename like `copilot-session-<short-id>.md`. Unsupported or missing sessions throw a
typed error declared in `lukaot/error.ts` (for example `agentSessionExportUnsupported`), never an
empty file.

### D-1270 — A worker is a kind:copilot engine account, and the tick runs one pass per account

> _2026-12-15 · realm/blong-agent · active · sha256:8dd2a2c2cd45_

A worker is a `kind: copilot` account in `agent.engine.accounts`, one per runtime host, and
`agent.worker.tick` runs one pass per copilot account when called without an explicit `workerId` or
`engineAccount`. `engine.account.list` exposes the configured accounts and kinds.
`agent.agentDispatch.engineAccount` is only the default account for a Slack conversation or other
non-ticket session, not the worker identity. Tickets still name their account through
`plan-host:<alias>`; an unassigned ticket is offered to any idle copilot worker. This corrects
D-1236, which let the default `engineAccount` select the single worker.

### D-1278 — A crashed agent session is revived, not left running

> _2026-12-17 · realm/blong-agent · active · sha256:40b8fc8d44ee_

A process killed mid-run leaves the session row in running while the engine runtime may still hold
the transcript. The realm now writes the engine session id as soon as the engine creates its
session, recovers a lost id from the runtime session list and stored events by matching the last
prompt, and lets the worker tick revive stale active rows of its host with a continuation prompt. A
session that keeps dying without completing a step is left failed after three attempts so a person
can decide, and the prompt route takes over a stale row instead of refusing it as busy. Chat
sessions ask the engine account for its default mode instead of writing step, because a native
copilot account was recorded as step.

### D-1297 — Persona prompt ids move from SHA-1 to SHA-256 without a compatibility shim

> _2026-12-17 · realm/blong-agent · active · sha256:1a34ddd37285_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

`pickPromptId` in `realm/blong-agent/orchestrator/chat/agentChatReceive.ts` derives 24 hex
characters after a `pickpersona` prefix from the channel key. Switch `createHash('sha1')` to
`createHash('sha256')`, keeping the prefix and truncation. Prompt ids identify in-flight cards and
the tests compute them through the same function; cards posted before the deploy stop matching and
the next message asks again. Carrying old hashes forward would keep weak crypto for no durable
benefit.

### D-1317 — Stopping and steering a live agent session

> _2026-12-17 · realm/blong-agent · active · sha256:ccddfaae354c_

Stopping and steering use a process-local live-run control registered by agentSessionRun. A stop
sets its flag before withdrawing a pending question, aborts a native engine through
engine.session.stop (Copilot session.abort) or lets a step loop stop at its next boundary, releases
a pooled ticket to review, and writes status stopped so the next prompt continues the same session
with its transcript and engine session id intact. Steering uses the SDK's message modes through
engine.session.steer: Copilot takes immediate steering into the current turn, and a step run injects
a queued prompt before its next model request. Slack and the portal send a prompt during a running
turn through agent.session.steer; agent.session.stop and the Slack /stop command stop one. A stopped
session is a new status rather than a suspended one because there is no pending question to answer
and a prompt must continue it directly.

### D-1343 — Chat sessions use a worker pool and a ticket-backed queue

> _2026-12-18 · realm/blong-agent · active · sha256:76103d3297ad_

A Slack chat turn that needs a new session selects a worker from the pool of `kind: copilot` engine
accounts instead of using the configured default account. A persona's engineAccount is a hard pin
and is never substituted; an existing session keeps its worker. A worker is busy while it has a
fresh active session, so the pool runs one session per worker and queues the rest.

The queue reuses the ticket table with a `chat` ticket type, `stateId: todo`, no mirror
(`mirrorId: null`), and the prompt in the ticket description. A pinned worker is encoded with a
`chat-host:<account>` tag, which the ticket pool's existing host-tag filter already understands; the
rest keep the metadata in `externalJSON`. Queue tickets stay visible on the board where the user
asked, but are never mirrored by default.

Peak hours are respected for chat too: a chat turn queues while every eligible worker is inside its
peak window or busy, and the worker tick claims it once one is free. The selector uses a
process-local reservation to cover the gap before the session row exists; the ticket pool's
conditional claim settles cross-process races.

### D-1344 — Inbox answers are looked up through this worker's parked sessions

> _2026-12-18 · realm/blong-agent · active · sha256:24f9a4c27114_

The worker tick's inbox pass now lists this worker's suspended sessions first and asks for each
session's unconsumed answers. The previous query read the oldest ten unconsumed answers across the
whole table, so stale answers left by earlier runs for other or dead sessions filled the batch and a
newly stored answer for the worker's own suspended session was never resumed. The per-session lookup
keeps unrelated rows from starving the worker, and the tick still verifies the session's status and
worker before resuming.

### D-1356 — Worker githubLogin is mirrored as the GitHub issue assignee

> _2026-12-18 · realm/blong-agent · active · sha256:94cae236cc12_

When an agent worker claims a ticket, its configured account githubLogin is written to the ticket as
an external assignee and pushed through the mirror, so the GitHub issue shows the worker that picked
it up. Existing assignees are kept; the assignment is an add rather than a replacement. When the
worker releases the ticket with an outcome, the release carries the same githubLogin and
ticketTicketSettle removes that external assignee row in the same transaction, then the release push
clears it on the issue. The clear is scoped to the finishing worker's login, so a human assignee on
the issue is not erased and a lost lease cannot clear another worker's assignment.

### D-1365 — The simulator stands in for the model provider, not the runtime

> _2026-12-19 · realm/blong-agent · active · sha256:024660704e8a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

A local HTTP server answers the OpenAI chat-completions wire the runtime already targets through
`copilotSessionConfig`'s BYOK block (`inference.defaultProvider: 'byok'`, `baseUrl`,
`wireApi: 'completions'`). The real `copilot-runtime` binary still owns the loop, its tools, the
transcript and the event log. A stubbed SDK or an extended `agentSim` would bypass the runtime the
requirement explicitly names and would prove a different loop.

### D-1366 — The scenario scripts assistant turns and consumes real tool results

> _2026-12-19 · realm/blong-agent · active · sha256:c3b11bb380e4_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

Each scripted turn receives the parsed request, including the tool results the runtime sent back,
and returns assistant text, tool calls, or both. That lets a later `bash` command interpolate a
ticket id, task ids or a human answer that came from a real tool result instead of hard-coding
values the runtime is supposed to discover. The simulator never executes a tool: `bash`, file tools,
`skill` and `askHuman` are executed by the real runtime and realm.

### D-1369 — A chat session takes its workspace from its engine account

> _2026-12-19 · realm/blong-agent · active · sha256:2ed34b947d74_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

A plan channel is a chat session (`source: 'chat'`), and `openOrCreateSession` today calls the local
workspace adapter with the channel key (`slack:demo:C…`), which fails the workspace adapter's
safe-id check when a persona asks for a workspace, and gives a remote runtime a path it cannot see.
Mirror the claim/prompt-session rule: ask the engine account for `workspaceRoot` and record that
path with `workspaceKind: 'remote'`; otherwise prepare under the workspace root using the session id
(a safe directory name) and record `workspaceKind: 'local'`. The temp runtime's account points
`workspaceRoot` at the temporary repository.

### D-1371 — Every run owns a temporary repository, state directory and database

> _2026-12-19 · realm/blong-agent · active · sha256:6eb9583e6f0f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

The test creates a fresh git repository (minimal `rush.json`, `.github/memory`, `.github/skills`
discovered from the real repo, `.blong_callrc`, no remote), a temporary `COPILOT_HOME` and `HOME`
for the runtime process, and a fresh MySQL database created, schema-synced and seeded through the
config system. The workspace `.blong_callrc` routes `core.counter.next`, `ticket.`, `chat.` and
`agent.` to the test gateway with `testAdmin`; the runtime environment sets `HINDSIGHT_DISABLED=1`
and clears GitHub tokens. Nothing reaches production Slack, GitHub, Hindsight or the production
counter.

### D-1372 — The lifecycle test is its own tap entry that fails in CI without a runtime binary

> _2026-12-19 · realm/blong-agent · active · sha256:9537384a5078_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

`byok.test.ts` runs in its own process, loads the suite with the `byok` intent, and uses the shared
flow rather than adding to `index.test.ts` (whose integration watch list is driven by other groups
and whose port/config assumptions differ). It resolves the runtime binary from
`COPILOT_RUNTIME_BINARY`, then the installed location, then the SDK platform package. Outside CI a
missing binary marks the test skipped with an explicit TAP skip, so a developer's machine needs no
runtime; in CI the group does not skip and fails, so a runner that lost the binary cannot pass
silently.

### D-1373 — Questions are answered in-run; suspension stays covered by focused tests

> _2026-12-19 · realm/blong-agent · active · sha256:500eee79f15c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

The lifecycle answers `askHuman` cards within `questionTimeoutMs`, so the native runtime turn
receives the answer as the tool result and continues the same run. This gives deterministic
observation points (ticket `inProgress` and assignee while a question card is open). The
park/suspend/cold-resume path remains covered by `testAgentNative` and `testAgentChat`.

### D-1375 — Channel target is the session newest on outbound channel send

> _2026-12-19 · realm/blong-agent · active · sha256:64bd3622edb3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/560).

The chat realm's channel binding is opaque to that realm, and the agent realm already owns session
identity and `channelKey`. A dedicated outbound timestamp is needed because `lastActivityAt` moves
on inbound receipt and approval too, which would keep the planning session looking newest after the
execution session has spoken.

### D-1376 — A ticket or plan session that speaks in a channel becomes its target

> _2026-12-19 · realm/blong-agent · active · sha256:51f9b5829b9c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/560).

The bug is the `source: 'chat'` filter in `findOpenChatSession`: an execution session is a ticket
session. Recording its channel key when it announces or asks lets the same continuation path (steer,
answer, continue transcript) serve it without creating a parallel routing mechanism.

### D-1377 — Only open sessions are candidates; a closed session is never revived

> _2026-12-19 · realm/blong-agent · active · sha256:5a30bdcc0d47_

Planned in [the plan](https://github.com/feasibleone/blong/issues/560).

`sessionIsOpen` already defines which sessions a message continues (`@@D-1175`); `/new` or a persona
switch still closes the conversation, and with no open last sender the next message opens a new
session.

### D-1459 — Prometheus discovers annotated pods with Kubernetes SD, not ServiceMonitor

> _2026-12-21 · realm/blong-agent · active · sha256:1e79167f4f6e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/585).

The dev cluster is a lightweight single-process Prometheus, not the Prometheus Operator: adding the
operator and its CRDs is a second control plane for a dev convenience. `kubernetes_sd_configs` with
`role: pod` reads the standard `prometheus.io/scrape` / `prometheus.io/port` / `prometheus.io/path`
annotations directly, so the annotation on a Deployment pod template is the whole contract and no
second object has to be generated beside each suite.

### D-1463 — Prometheus keeps 7 days of samples on a 1Gi PVC

> _2026-12-21 · realm/blong-agent · active · sha256:4988b02bad97_

Planned in [the plan](https://github.com/feasibleone/blong/issues/585).

`--storage.tsdb.retention.time=7d` bounds the data, and a small local-path PersistentVolumeClaim
makes the bound meaningful across pod restarts (the dev cluster already provides `local-path`). The
Deployment requests small CPU/memory limits so it stays lightweight beside the back ends.

### D-1491 — A parked session whose ticket lease is gone is stopped, not renewed for ever

> _2026-12-23 · realm/blong-agent · active · sha256:18511377cc2a_

When the worker tick renews the leases of this host's suspended sessions, a ticket that no longer
names the worker — the lease expired and `ticket.ticket.expire` moved it to review and cleared the
holder (`@@D-1269`), or another worker holds it — answers `ticketNotClaimable` (or `ticketNotFound`
when the row is gone). The renewal can never succeed, so retrying it every tick logged the same
refusal at error level three times per tick for ever while the parked row stayed suspended. The tick
now stops such a session through `agent.session.stop` with the reason that the lease is no longer
held: the stop withdraws the question, marks the session `stopped` and leaves the work for a person
to continue with a prompt. Any other renewal failure is still left for the next tick, because a
database that could not answer once is not a lost lease. Observed on 2026-12-23 in `blong-agent` on
a session parked since 2026-12-21 on a ticket that had been moved to review on 2026-12-21 20:31.

### D-1546 — The fallback channel is never a session's channel target

> _2026-12-26 · realm/blong-agent · active · sha256:64b34a8e1a1e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

The last-speaker routing from `@@D-1376` is right for work channels and wrong for
`questionFallback`: a ticket session that asks or announces in `#blong-ask` would make that room its
target, so the next ad-hoc message there would continue the ticket rather than the channel's chat.
`recordChannelSender` skips the fallback address, and inbound routing for the fallback key considers
only `source: 'chat'` rows so legacy ticket rows cannot capture it either. The fallback stays the
room for questions from any session, associated with none of them.

### D-1547 — Continuing ticket-backed work re-activates the ticket and plan claim

> _2026-12-26 · realm/blong-agent · active · sha256:98a23a52dd3c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

A finished plan is released: the lease is gone, the ticket is in `review`, the `plan-host:` tag and
account assignee are cleared (`@@D-1113`, `@@D-1356`). A follow-up is active work again, so one
activation helper shared by `agentSessionPrompt`, `agentChatReceive` and `agentChatQueuedRun`
re-leases the ticket, moves it to `inProgress`, keeps its tags while adding `plan-host:<worker>`,
and assigns the account's `githubLogin`. The plan's local claim is restored by
`blong-dev plan claim <slug>` from the skill, which also rewrites the ticket's tag and assignee; the
realm cannot read the gitignored plan file.

### D-1550 — Session liveness rides the existing read and watch routes, not a new push surface

> _2026-12-26 · realm/blong-agent · active · sha256:78d6e53aebf0_

Planned in [the plan](https://github.com/feasibleone/blong/issues/632).

The page needs the whole session row (linked ticket and plan, host, model, metrics, last activity),
which `agent.session.watch` does not carry; the watch is per-session telemetry, and the row is one
indexed read. A 10-second `agent.session.get` while visible, paused when hidden and re-read on
visibility/focus, plus a watch reopen when the row turns active, covers both directions with no new
gateway route or broker contract. The cost is up to 10 seconds to notice another tab resuming a
settled session, narrowed for a returning reader by the focus/visibility read.

### D-1551 — The session row is read for as long as the page is open, not only while it looks active

> _2026-12-26 · realm/blong-agent · active · sha256:18ed07d3e486_

Planned in [the plan](https://github.com/feasibleone/blong/issues/632).

`AgentTranscript` today polls only while the status is active and stops on settle, which makes the
inactive-to-active direction impossible to see. The poll moves into one `useSessionRow` hook that
reads immediately on `sessionId` change, then every 10 seconds while
`document.visibilityState === 'visible'`, and each answer replaces the whole row, so fields that
appear, change or clear on the server follow without a reload. The composer's one-shot fetch and the
transcript's active-only poll are removed. The 4-minute `auth.session.get` keepalive stays.

### D-1552 — One derived status, taken from server-confirmed answers, feeds the bar and the composer

> _2026-12-26 · realm/blong-agent · active · sha256:09d6c9ee17a6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/632).

Two status copies (the transcript's `liveStatus` and the composer's `status` state) plus optimistic
`running` writes let a late poll answer override a transition the server has not confirmed. The
derivation becomes one pure function over the fresh row and the feed's latest status; the composer
keeps no copy and performs no optimistic write — `send` and `retry` await their route (both answer
after the row is marked running, because the run is detached) and apply the returned or refreshed
status, `stop` keeps the status its route answers, and a rejection leaves the last confirmed status
with the error shown.

### D-1553 — A settled page keeps its cursor and reopens its watch when the session turns active again

> _2026-12-26 · realm/blong-agent · active · sha256:8dad5f772eba_

Planned in [the plan](https://github.com/feasibleone/blong/issues/632).

The watch loop's stop-on-settle rule stays (`@@D-1056`), because a settled session should make no
watch request, but it must be restartable: when the fresh row moves from settled to active the page
reopens `agent.session.watch` with `{sessionId, tail: 500, after: cursorRef.current}`.
`sessionEventsMerge` already de-duplicates by the frame token, so the resumed tail adds only unseen
events. No watch is opened while the session is settled.

### D-1554 — Follow-the-bottom is decided by user gestures, not by a scroll-position delta

> _2026-12-26 · realm/blong-agent · active · sha256:314e1e03b99f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/632).

A scroll event cannot tell a reader from a collapsing card or a browser clamping `scrollTop`;
treating every decrease of `top` as "the reader moved up" is what loses the stick when the active
turn collapses on settle or a card toggles. The follow state becomes a pure reducer
(`transcriptScroll.ts`) whose inputs say whether a scroll sample is user-driven — an active wheel,
touch or keyboard gesture on the transcript, or a drag whose pointerdown landed on the transcript's
own scrollbar — or layout/programmatic. Only user-driven samples change stick: an upward move past
2px turns it off, landing within 48px of the end turns it on. Layout changes and our own `scrollTop`
writes never change stick; content that fits the viewport is stuck, because there is no off-end
position. This refines the follow rule of `@@D-1058` while its layout rules stay in force.

### D-1555 — Content-size observation re-pins the transcript, not section counts or timers

> _2026-12-26 · realm/blong-agent · active · sha256:d438e0498e00_

Planned in [the plan](https://github.com/feasibleone/blong/issues/632).

The current pin runs only on section-count changes and fixed retries, so growth within one section
never reaches it. Every direct row of `.agent-transcript` is observed with a `ResizeObserver`
(re-synced from a child-list `MutationObserver`) and any size change pins to the bottom in a
`requestAnimationFrame` while stuck. This covers streaming deltas inside an existing section, late
markdown/mermaid/highlighting and card toggles, and replaces the 120/450/1500 ms retries with one
immediate pin on open.

### D-1556 — Nested detail scrollers contain their overscroll and gestures

> _2026-12-26 · realm/blong-agent · active · sha256:7dbb202ed222_

Planned in [the plan](https://github.com/feasibleone/blong/issues/632).

`.agent-code` and `.agent-diff` scroll vertically inside the transcript, and `.agent-table` and
`.agent-diagram` scroll sideways. Reaching the edge of one chains the scroll into
`.agent-transcript`. They get `overscroll-behavior: contain`, and the transcript's gesture listeners
ignore wheel/touch/key events whose target is inside one of them, so reading a long output never
moves the transcript or turns sticking off.

### D-1562 — The memory telemetry ring numbers records by its own monotonic offset

> _2026-12-27 · realm/blong-agent · active · sha256:7ee65630886d_

The feed reconnect cursor names a record's partition and offset. In the memory source a record's
offset was the event's engine-local `seq`, which restarts at zero on every call and on the prompt
event, so a reopened watch after a cursor could drop a new turn and merge could treat it as a
repeat. The ring now assigns each appended record a monotonic per-session offset while leaving `seq`
on the event untouched, and `agentSessionWatch` builds ring frames from that offset. This keeps one
cursor contract across the Kafka and memory sources and makes the settled-to-active watch reopen
answer only unseen events.

### D-1579 — A resumed session run resolves its channel from the session row

> _2026-12-27 · realm/blong-agent · active · sha256:9440fa2af0a0_

agent.session.prompt, agent.session.retry and agent.session.revive call agent.session.run without a
channel, and the row they continue already carries the conversation it last spoke in: channelKey,
with a chat session's ticketId as the legacy fallback. agent.session.run now resolves the run
channel from the row before building the instructions and the engine request, so the model keeps its
Channel id instructions and a resumed native session starts its channel context server again.
chat.channel.find is asked beside the stored address, best-effort, so the channel name and workflow
binding survive the resume; a deployment without the chat realm still gets the stored address.

## Superseded

### D-699 — blong-agent: the engine port is one model turn, not one agent run

> _2026-10-31 · realm/blong-agent · superseded · sha256:929d8a84cb00_

Adapters implement a single model turn: they receive the neutral transcript and the tool definitions
and return assistant text and tool calls, executing nothing themselves. The realm owns the loop, so
the transcript it checkpoints is engine-neutral and a session can change engine, or resume on
another host, by replaying that transcript. This is the only shape that makes DeepSeek Harness
resumable, because a Cordis context lives in RAM and cannot be serialised. The cost is that every
turn re-sends the transcript, and a runaway loop is bounded by an explicit step limit rather than by
the SDK.

the one-turn contract is the step mode; a native engine keeps its own loop

Superseded by `D-708`.

### D-701 — blong-agent: the realm owns the ticket pool and leases it in the database

> _2026-10-31 · realm/blong-agent · superseded · sha256:bf67698a4ca9_

Tickets are rows in agent_ticket, claimed with one conditional update that sets workerId and
leaseExpiresAt, so two workers cannot take the same ticket and a dead worker's lease expires on its
own. A claim is refused when the ticket names a workspace that does not exist on this host, because
the only process that may touch those files is the one holding the volume. No broker is involved in
the first pass: the database is both the pool and the lease record.

the pool is blong-task's; agent reaches it through a fixture task port

Superseded by `D-707`.

### D-703 — blong-agent: the workspace is a per-ticket git-rollback directory

> _2026-10-31 · realm/blong-agent · superseded · sha256:84ceb68be722_

A ticket gets workspaceRoot slash ticketId, created from a configured template and recorded with the
base commit it started from. Every tool resolves its path inside that directory and refuses an
escape, because a model writing a parent path is the ordinary case rather than the attack. Rollback
is git checkout plus git clean inside that directory, and the agent executes no shell command in the
first pass: a build or test tool is a later capability that needs its own decision.

the shell is allowed inside the container boundary

Superseded by `D-710`.

### D-1462 — The Prometheus manifests live in `realm/blong-agent/prometheus/` in their own namespace

> _2026-12-21 · realm/blong-agent · superseded · sha256:863d0af342e0_

Planned in [the plan](https://github.com/feasibleone/blong/issues/585).

The k3d scripts already live in `realm/blong-agent` and are dev-cluster tooling; putting the
manifests beside them keeps `test/integration/` as the CI back-end set that the shared CI job
applies unchanged. The Prometheus objects go in namespace `blong-observability`, separate from
`blong-integration`, with their own Kustomization so both `k3d-create.sh` and `k3d-up.sh` apply it
idempotently.

Superseded by the two-way deployment: independent manifests live in test/integration and the
BlongDeployment service in realm/blong-kustomize/services.

Superseded by `D-1486`.

## Retired

- D-966 — retired 2026-11-23 — A duplicate of D-706, created when the plan's decision list carried a
  shifted id
- D-1000 — renumbered to D-1004, D-1005, D-1007 (2026-11-24)
