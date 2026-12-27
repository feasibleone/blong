# Todo — core/blong-gogo

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`core/blong-gogo`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-127 — Implement the planned adapter idle handling

> _2026-09-22 · core/blong-gogo · open · sha256:f35ca35195d0_

Planned feature, not a defect (reworded from S20 at the maintainer request: keep the names, present
them as future work). patterns/handler.md documents idleSend, idleReceive and drainSend as the
intended lifecycle hooks for keep-alive and idle handling, and the page now marks them as planned
rather than current while saying which configuration is already written for them. To implement:
dispatch the three hooks from the adapter loop (idle after a configured quiet period on the send and
the receive side, drain when the send queue empties), read the idleSend and idleReceive
configuration keys that concepts/adapter.md:35, patterns/adapter.md and
test/framework/ctp/adapter/payshield.ts:10 already set, and give AdapterBase.drain, which is
subscribed to the drain event, real behaviour.

### T-142 — blong-gogo graceful shutdown test fails on its own

> _2026-09-24 · core/blong-gogo · open · sha256:2bf0e554d14a_

src/graceful-shutdown.spawn.test.ts fails with the CLI exiting 143 rather than 0, both in a full run
and when run alone, while the rest of the suite is green. Nothing in this session touched the CLI or
its shutdown path, so it looks pre-existing and environment-dependent: check whether the marker file
is flushed before the signal is delivered, and whether a loaded machine is enough to lose the race,
before changing the code.

### T-153 — Teach the browser guards about modules the loader imports dynamically

> _2026-09-26 · core/blong-gogo · open · sha256:54109b22b6de_

core/blong-gogo/scripts/browser-compat-check.mjs (node --run browser-check) is the only check that
catches a module a dev server cannot link, since it starts a dev server, opens Chromium and fails on
any console error, but nothing runs it and it needs Chromium. Wire it into CI for one suite, or
extend core/blong-browser/src/browserBundle.test.ts with a development-mode build so the modules the
loader imports dynamically become part of the graph it inspects — a static import inside one of them
breaks the page in dev while a production bundle stays silent. The source scan in
core/blong-gogo/src/browserEagerImports.test.ts covers the chain only; other node-only modules
belong in its NODE_ONLY list once they are known.

### T-154 — The slow-step margin does not reach the registry's start steps

> _2026-09-26 · core/blong-gogo · open · sha256:c40270dbf04d_

`log.slowMs` tunes the loader's steps and the retention store, and a runner may raise it for a
machine that is legitimately slow, but two callers of `withProgress` ignore it. `Registry.ts` passes
`getProgress` only for `create ports`, `start ports`, `ready ports` and `stop ports`, and
`core/blong-gogo/src/adapter/server/knex.ts`'s `ready` does the same for `schema table sync` and the
constraint pass, so all of them keep the compiled default of 1000ms and raising the margin cannot
silence them. If a slow startup ever warns under one of those labels, this is why. Give those calls
the configured margin — check first what the registry's `#config` carries, since the `log` block is
a platform-level sibling rather than part of the registry's section, while the knex adapter has the
same reach to `this.config`.

### T-183 — Log the gateway's effective port whether or not it was configured

> _2026-09-30 · core/blong-gogo · open · sha256:8c501fd927fc_

Gateway.ts only speaks about the port when it was chosen at random, and only as a warn that is
suppressed at logLevel info and above: a statically configured port is never logged, and a random
one is silent in dev. Starting a gateway for the Storybook live modes therefore leaves an agent to
poll ss for a port it cannot be told about, and a server-only entry (gateway.port 0) gives no clue
either way. Emit the effective port once at startup — the configured value and the bound value — at
a level that survives the dev intent's log level.

### T-216 — Fix the adapter's remaining error calls to use params

> _2026-10-05 · core/blong-gogo · open · sha256:db4793ef6901_

Every `_errors[...]({key: value})` call in core/blong-gogo/src/adapter/server/k8s.ts should pass
params, or its message keeps rendering placeholders. The API-error path was fixed while proving
that; the missingKey, missingResource and other calls were not.

### T-225 — A watch reply arrives empty across the request boundary

> _2026-10-05 · core/blong-gogo · open · sha256:042afe400ab4_

The cluster adapter watch verb answers {events: asyncGenerator, existing} and what reaches the
controller carries neither key: a probe logged no existing and no stream, on a watch that opened
successfully and repeated once a second at the pacing floor.

Now explained: the whole reply is dropped, not the stream within it, and only on the path that
crosses a transport — the deploy port's request call. A handler reaches the same adapter through the
in-process proxy and receives both the initial list and the generator intact (see T-227 for the
probe). That is why a watch opened correctly and delivered nothing: the adapter was fine, and the
values were gone before the controller saw them. The realm therefore runs its watch from a handler,
and the resync interval is no longer the only trigger that works.

### T-227 — The adapter replies null for a watch, and the generator dies there

> _2026-10-05 · core/blong-gogo · open · sha256:9d33741e9d25_

Probed at the call site: cluster.custom.watch answers the packet
`[null, {mtid: response, method: cluster.custom.watch}]`, while cluster.custom.find answers real
data with the same coordinates, so the routing, the resource type and the group/version/plural are
all right and only the watch reply loses its value. The adapter carries no codec, so this is not a
wire encoding step, and it is not the meta wrapping either: what is left is the reply path around
the adapter handler.

Characterised on the second attempt. The loss is not in the adapter and not in the generator: a call
that reaches the adapter through a handler proxy carries the stream whole, and the realm's
kustomize.watch.run now logs "watch: open with 1 existing, stream present" and reconciles from the
list it receives. The call the port makes, through the deploy port's request path, is the one that
answers null. So the defect to fix is narrower than "a reply cannot carry a stream": a reply that
cannot be carried is replaced by a null instead of raising, and the caller cannot tell a dropped
result from an empty one. Fix the silence first (the reply path should refuse a value it cannot
carry), then decide whether the transport should carry the generator rather than only data.

### T-228 — The k8s adapter's list answer carries no kind or apiVersion

> _2026-10-05 · core/blong-gogo · open · sha256:781bb9347752_

A find answer here holds only metadata, spec and status on each item, while the API server returns
kind and apiVersion per item as well. Every caller therefore has to know the type from its own
request, which is what the kustomize diff had to be taught to do after it read eighteen objects as
obsolete beside eighteen creations.

Decide whether the adapter should keep the type identity the server sent, or whether a list is
documented as type-blind, and say so in the adapter so the next consumer does not rediscover it.
Worth checking first whether the loss is in the client library turning the response into objects
rather than in the adapter, since the same reply feeds the explorer and the deployment UI.

### T-250 — An unreachable database can kill a process by event

> _2026-10-06 · core/blong-gogo · open · sha256:6ca604b13a58_

Found while fixing an unrelated failure and not fixed with it. The knex adapter's start wraps
ensureDatabase in try/catch and warns, and the intent is plainly to continue: schema sync will
surface the real failure. What actually happened when the host did not resolve was a process-ending
error with a stack of one frame (getaddrinfo) and no await above it, which is the shape of an
unhandled error event on the mysql2 connection rather than a rejected promise the catch could see.
Confirm it by pointing a dev run at a name that does not resolve with the old code path, then make
the failure arrive through the caller: attach an error listener the moment the connection exists, or
let ensureDatabase reject in a way that does not also emit. It matters because a warn-and-continue
that kills the process is worse than a throw, which at least says where it came from.

### T-272 — The pino implementation callSite path is unverified

> _2026-10-07 · core/blong-gogo · open · sha256:cfadd17c29ac_

Log.ts wraps the level methods of every logger it hands out when log.callSite is configured, yet a
pino demo run with the flag showed no site, so the logger that wrote that record did not come
through Log.logger. Find which path builds it and either route it through the wrapper or honour the
list where the logger is built. The semantic implementation is the one verified end to end.

### T-285 — The intents fixture ignores the config it is handed

> _2026-10-09 · core/blong-gogo · open · sha256:e00cd07656a9_

Fixing the unused-variable lint error in frameworkRealms.test.ts meant renaming a parameter, not
reading it: the helper is
`withConfig = (url, config) => server(() => ({url, children: [], config: {default: {}}}))`, so every
case that builds a different config hands it to a mock that serves a fixed `{default: {}}` and
ignores the argument. The parameter was named `config` and unused, which is exactly what a reader
notices as a smell and a lint rule as an error; it is now `_config` and the smell is gone from the
report but not from the test. Worth checking whether the cases differ only in what they pass (in
which case the mock should serve it) or whether the shared fixture is the point and the parameter
can go.

### T-316 — Debug mode should answer what the ACL guard would run for a call

> _2026-10-10 · core/blong-gogo · open · sha256:7906469f03a0_

`aclCheckSql` is pure and exported, but reaching it with a real configuration meant a throwaway
script that rebuilt the resolved ACL config by hand, printed the SQL and substituted the bindings
one by one; that script has been dropped with the rest of the investigation. The question it
answered — what does the guard actually run for _this_ call — belongs to debug mode, beside
`/api/sys/config`, `/api/sys/methods` and `/api/sys/rpc`: an `/api/sys/acl` that takes a method and
a record (or a table and an entity) and returns the resolved configuration (the guarded table, the
scope predicates, the path types), the SQL and bindings `aclCheckSql` builds for it, and whether the
action is guarded at all — an unknown `actionId` short-circuits the whole expression to `TRUE`,
which is itself the answer to a surprising number of "why was this allowed" questions. The party
investigation needed it because the entire per-request ACL cost is one 4 KB boolean expression with
four correlated `EXISTS` sub-queries, and reading that out of the source is not the same as reading
it for the call being debugged. It stays behind `systemDebug`, which must never be enabled in
production, and it should be read-only: it reports the SQL, it never runs it against a caller's
record.

### T-321 — The shutdown bound and the pod grace are the same 30 seconds

> _2026-10-11 · core/blong-gogo · open · sha256:301b70eedc8f_

runServer.ts bounds the graceful stop at timeoutMs ?? 30_000 and no call site passes one, while
neither the operator tree nor the suite tree writes terminationGracePeriodSeconds — the 30 the pods
carry is the Kubernetes default. The two bound the same interval from opposite ends, so if
platform.stop() ever hangs, blong's force-exit and the kubelet's SIGKILL land at the same instant:
SIGKILL can win, the pod dies 137 part-way through teardown, and the graceful shutdown timed out
marker that would have explained it is lost. Kubernetes' own guidance is that the application must
finish before the grace period does, which leaves two remedies with different owners — the internal
bound sits below the default (25s is the usual number) or the generator writes an explicit
terminationGracePeriodSeconds with a margin for every process it deploys. The signal path itself is
verified and needs nothing: the operator and a suite service each print the marker and exit 0 in the
same second the signal arrives, and the spawn test in this package proves it for the CLI through GNU
timeout.

### T-333 — The realm-declaration tests are red on HEAD too

> _2026-10-12 · core/blong-gogo · open · sha256:6ecd1d04afff_

src/frameworkRealms.test.ts fails on realm discovery and it is not caused by the gateway.skipSocket
split: with Remote.ts, Gateway.ts and load.ts restored to HEAD the same file fails worse (4 of 5
instead of 2 of 5, the count moving with ambient state because the fixture manipulates NODE_PATH and
temp directories). The two that fail in a normal run assert that registry.describe().realms includes
a realm the suite declares, under the cli intent, at lines 146 and 166. Deciding whether the fixture
or the loader is wrong needs its own session — a load of a fixture suite whose declared realm is not
in the registry is either a discovery bug or a fixture that no longer matches what the loader does.
It was found while verifying the split and left untouched.

### T-340 — Enforce required and nested config keys once the schemas are complete

> _2026-10-14 · core/blong-gogo · open · sha256:66f169efa573_

Config validation currently checks unknown top-level keys and type mismatches. Two checks are
deliberately deferred because the declared `validation` schemas predate enforcement and are
incomplete: `required` keys (testClient requires a `test` key its config never sets) and unknown
keys inside a declared nested object (`backend` gets `host`/`protocol`/`imports` from its realm,
none named in the schema). To finish: complete the schemas the repository ships (codec, adapter,
login, testClient, the framework realms), then enable the two checks in
`core/blong-gogo/src/configValidation.ts` - the schema is sealed only at the top level there, and
`required` errors are filtered in `validateConfigBlock`. Expect the same boot-failure sweep that
F-523 recorded; a suite that fails is a schema to complete, not a check to weaken.

### T-344 — A reload refuses a parent-declared key it would accept at startup

> _2026-10-14 · core/blong-gogo · open · sha256:09d7cf47029c_

The allow-list a module is validated against is captured when it loads, so the parent-declared half
of it is the parent's block as it was at startup. An rc edit that adds a key to a parent's block for
a child is therefore refused by that child's reload validator — with `unknown key` — even though the
same key is accepted at startup, so a legitimate new setting needs a restart.

To close it, thread the parent's block getter down alongside `blockOf`: the child already receives
its own candidate block by `blockOf(snapshot)`, and the parent could pass `Object.keys` of the
candidate's block for this child, computed from the same snapshot, so the check judges a reload with
the keys the reload actually declares. The keysOnEntry set needs the same treatment, or a group
config added by an edit stays refused.

### T-350 — Stop keying a realm child by its function name

> _2026-10-15 · core/blong-gogo · open · sha256:dc645f470b48_

A minification setting should not decide which realms exist. The loader in
`core/blong-gogo/src/load.ts` looks a child's config block up by the child function's name and skips
the child when there is no such key, so any build that drops function names loses realms silently —
this session lost the whole `ui` realm of a built Storybook that way (F-537). Ways out, roughly in
order of how much they change: make the loader load a child whose name is empty anyway (its own
`config.default` block applies, which for blong-browser is the same activation), accept
`{name, load}` objects as children so the key is declared rather than inferred from a function name,
or at least log a warning naming the child that was skipped instead of a debug line. Whichever is
chosen, the app build's `minify: false` and the Storybook build's should no longer be load-bearing.

### T-366 — Decide whether an inactive layer is skipped before it is imported

> _2026-10-17 · core/blong-gogo · open · sha256:4178412b8073_

Decided on 2026-12-11: skip the folder before importing it. The loader imports a realm's files first
and applies activation afterwards, so a process imports `server/test` in every intent and a module
there that imports a devDependency or reads the environment at module scope acts on a release
process (@@F-564). The skip is decided in `discoverLayerFolders` before a folder joins
`extraChildren`: a truthy config block for the folder (a suite config, a `--<realm>.<layer>` flag or
an explicit child) keeps it active, and otherwise its activation must name an active intent. The
well-known table's keys are intents by construction; a custom `layer.<platform>.ts` export is gated
only when every key is a known intent, because `test/blong-int-adapter/http/sim/layer.server.ts`
exports `{'adapter.http': true}`, which is a config block rather than an activation. The layer's
import-time registration and its `config.ts` defaults move with it, which is intended and is why the
placement check and the audit run before the skip is enabled across the tree. The test that pins it
is `core/blong-gogo/test/fixture/broken-realm`, whose inactive layer throws if it is imported, and a
flag that activates the layer proves it can still load; the kustomize deploy boot remains the
end-to-end proof. This entry closes when the task in `plans/primitive-conformance` lands.

### T-637 — Find the dispatch path that rethrows the error packet

> _2026-11-11 · core/blong-gogo · open · sha256:27d7c251f227_

Find the dispatch path that rethrows the `[error, $meta]` packet instead of its first element. The
gateway now unwraps one (gatewayCaught.ts), which fixed an error that arrived as {} at status 500
while declaring 400, but the guard is a belt over a still-unknown throw site: F-720 recorded the
symptom and the fix, not the origin. Read the places that swallow a send failure — loop.ts
handleError returns the packet, and busGateway re-raises a decrypted error with Object.assign(new
Error(), payload) — and decide per site whether it should throw the packet's first element or the
error it already holds. Removing the need for the guard is the point; keeping it as a boundary check
afterwards is fine.

### T-750 — An MLE message can be replayed; nothing in it says when

> _2026-11-21 · core/blong-gogo · open · sha256:c70508c37178_

MLE signs and encrypts a message but says nothing about _when_ it was made: the request is
JWS(payload) inside a JWE, the gateway `decryptVerify`s it and runs the handler, and there is no
`iat`, no `jti` or nonce, no sequence number and no cache of what was seen. A request body captured
whole therefore replays successfully for as long as its bearer token lives — and the bearer token is
the only thing bounding the window, because token replay itself is covered (sessions rotate the
refresh token, `docs/blong/docs/concepts/sessions.md`). Message replay is not.

It matters because MLE is the answer to an intermediary that can read bodies. That same intermediary
can resend them verbatim, so a call that is not idempotent by its own keys (a transfer, a role
grant) happens twice. Nothing in the protocol notices.

The fix is small and belongs in the protected header rather than the payload, so the AEAD tag covers
it: carry `iat` (clock) and a random `jti` in the JWE protected header beside `mlsk`/`mlek`; the
gateway refuses an `iat` outside a window and a `jti` it has already seen within it. The window's
memory is the part with a decision — an in-process bounded set is enough for one replica, while a
deployment with several needs a shared store (the `redis` adapter is already in these processes) or
a replay lands on another pod. Rollout needs a config gate rather than a surprise: a body without
`iat` is refused only once `mle.requireFreshness` is on, and the clients ship the header first.

Not to be confused with the stream work: a stream frame is a sequence, so its replay protection is
the frame counter (`@@D-948`), which is a different mechanism for a different shape.

### T-757 — Move the stub-generation pass out of schema(), after the load

> _2026-11-22 · core/blong-gogo · open · sha256:7c25fefbae44_

Move the generation pass out of `schema()` and into one sweep after the platform has loaded. Today
the pass pairs whatever exists when it runs: a definition is resolved as its layer loads and a group
folder is recorded when the watcher scans its realm, so a folder scanned after the definition is not
paired until the process restarts — the demo works because `orchestrator` sorts before `server`,
which is luck rather than a rule. A single sweep at the end of the load, or on `ready`, would remove
the ordering question and let the generator be tested without an API bundle being resolved first.
The dev gating that was part of this entry is done (D-963), and the scan reporting is done (D-961),
so what is left is the ordering alone. While there: the same folder is still scanned twice in one
load (two identical scan calls milliseconds apart), which is harmless now that nothing is reported
per scan but is a duplicate worth removing in the watcher.

### T-809 — A watching consumer costs 1.5 s of blocked time to close

> _2026-11-24 · core/blong-gogo · open · sha256:519577620ddb_

`topicWatch` now defers its close to the next tick, but the process is still blocked for the ~1500
ms `node-rdkafka` takes to disconnect (`F-834`). That is invisible to the reader today and fatal to
a server the day a watch becomes per-page rather than per-session: every page that closes costs one
and a half seconds of the process that answered it. Before `agent.session.watch` (T-793) opens one
consumer per viewer, decide between an unbounded `assign` per viewer, a small pool of assigned
consumers keyed by partition that is returned rather than closed, and closing on a worker thread —
and measure the close again either way.

### T-841 — A declared topic outside the instance namespace is skipped, not refused

> _2026-11-27 · core/blong-gogo · open · sha256:f5d263fad2ee_

A declaration the namespace guard refuses is skipped and reported rather than failing the start,
because one process can carry several Kafka instances on one broker and only the owner may
provision. The gap is that a typo in a realm's own topic name looks exactly the same: the
declaration is skipped with an info record and the `topics` block provisions nothing, so the mistake
surfaces at the first read that finds no topic. The asset group is `<realm>.kafka.asset`, so the
adapter can tell whose declaration it is reading; matching that name and refusing a name outside the
instance's namespace when the declaring realm is the instance's own realm would turn the typo into a
startup error without breaking the multi-instance case. Recorded while the declarative topic
provisioning was written (`@@D-1001`), which is where the skip is explained.

### T-842 — A declaration that raises a topic's partitions is reported, never applied

> _2026-11-27 · core/blong-gogo · open · sha256:b49349e3d20f_

`topicProvision` reports a topic whose partition count differs from its declaration
(`matches: false`) instead of changing it, because a broker cannot lower a partition count and
deleting a topic to reshape it destroys its records. The gap is the growing case: a realm that
raises `partitions` in its declaration gets no change and only a signal, so the extra parallelism is
never applied. Kafka answers `createPartitions` for an increase without touching the records, so the
provisioning step could grow a topic when the declaration asks for more partitions and keep the
report-and-leave for a declaration that asks for fewer. Written down with the first version of the
declarations (`@@D-1001`).

### T-843 — Transactional producers: the field is reserved, the operations are not written

> _2026-11-27 · core/blong-gogo · open · sha256:f47f542adf48_

A producer spec accepts `transactionalId`, and nothing reads it yet. Transactions are a capability
rather than a need: no realm writes with exactly-once semantics today (`@@D-1035`). Implementing
them means a producer per `transactionalId` — the id has to be unique per producer instance and set
at connect — `begin`, `commit` and `abort` operations on the client the logical topic resolves to
(`@@D-1035`), a `stop()` that aborts an open transaction instead of flushing it, and a decision
about how a caller brackets several sends into one transaction: an explicit
`transaction.begin`/`commit` pair on the port, or a marker in `$meta`. Until then `start()` refuses
a spec that sets the field, so no configuration can believe it has atomicity it does not have.

### T-844 — A consumer spec runs one member of its group per process, for now

> _2026-11-27 · core/blong-gogo · open · sha256:2f62f14ca3ac_

A consumer spec runs one member of its group per process (`@@D-1035`). More members is what buys
partition parallelism inside one process — a feed whose partitions outnumber the processes reading
it — and it is deferred because nothing needs it: the stream is one reader, and a viewer assigns its
partitions without joining a group at all. Implementing it means a `consumers: n` field on the spec,
n consumer instances sharing one physical group name (the tenant mapping still applies, `@@D-1003`),
each closed in `stop()` so no member lingers as a stale group member, and a record at start of how
many members joined so an operator can see the shape rather than infer it.

### T-848 — Land node-rdkafka#1162, with the local patch as the stop-gap

> _2026-11-29 · core/blong-gogo · open · sha256:4dd0e496b0d7_

The fix is on the branch `fix/free-pending-messages-on-close` in `kalinkrustev/node-rdkafka`, one
commit, `fix(consumer): free pending messages before destroying the client`, based on
`Blizzard/node-rdkafka` master, carrying the fix together with an end-to-end spec in
`e2e/consumer.spec.js` that fails without it and passes with it. The pull request is
[#1162](https://github.com/Blizzard/node-rdkafka/pull/1162), open and mergeable against `master`,
and what is left is the maintainers' review.

Until it is merged, or if it is refused, patch the copy blong runs: `patch -p1` the
`node-rdkafka-pending-messages.patch` from `core/blong-gogo/.github/patches/` into
`core/blong-gogo/node_modules/node-rdkafka` and rebuild the addon with `npx node-gyp rebuild`, as
the folder's README says. It applies to the 3.6.1 that package resolves and to 3.7.0, and a
reinstall reverts it, which is the intent: the branch is the fix and the patch is the stop-gap that
keeps CI honest meanwhile. When the pull request is merged, take the release that carries it and
delete this entry.

### T-1020 — DeepSeek step mode rejects a replayed tool turn with no reasoning_content

> _2026-12-11 · core/blong-gogo · open · sha256:59c38e65cbff_

The step engine's DeepSeek run failed with
`The reasoning_content in the thinking mode must be passed back to the API`. The provider rule is
now pinned: a tool-loop request — one whose last message is a tool result — must carry
`reasoning_content` on its current assistant message with tool calls; absent and `null` both answer
400, and an empty string answers 200 (measured against the provider on 2026-12-13). An older
assistant turn without the field is tolerated once a later user message starts the request, so only
the current turn is enforced.

The runtime normally carries it: live runs, a retry after an injected 429, a completed background
compaction, empty custom-tool results and the persistent shell tools all replayed it through a
logging proxy against runtime 1.0.124. What remains unproven is the runtime path that drops it — a
restored turn loses it, but the realm appends a user message on resume, so that request is not a
tool loop.

The realm now recovers the turn instead of failing the session: `agentCopilot` sends a
system-sourced continuation so the refused turn keeps its tools and results, and a continuation that
is refused too ends the run for a person to continue (`@@D-1234`). A rewind was rejected because it
discards the turn and repeats non-idempotent tools. The prevention — a wire normalizer that makes
the field present by construction — is `@@T-1114`. This entry stays open for the missing capture: a
refused request recorded before recovery, so the rewrite or restore that dropped the field can be
named. Do not close it on the strength of a recovery that happened to succeed.

### T-1114 — DeepSeek reasoning_content still needs a wire normalizer in front of the runtime

> _2026-12-13 · core/blong-gogo · open · sha256:52bec42c427d_

The recovery in `agentCopilot` is a remedy, not a prevention: the runtime can still build a
tool-loop request whose current assistant message lacks `reasoning_content`, and every occurrence
costs a continuation turn in the transcript. A normalizer on the provider wire — an HTTP proxy named
as the account's `baseUrl` that sets `reasoning_content` to an empty string on every assistant
message carrying tool calls and changes nothing else — makes the field present by construction and
keeps thinking enabled.

Deploy it where the runtime can reach it: the runtime host's firewall denies `192.168.8.0/24`,
`10.0.0.0/8` and `172.16.0.0/12`, so `copilot-runtime.sh` should install it on that host, on a
loopback port beside the runtime, and the account should name that address. The provider accepts an
empty string and treats presence as the requirement, so nothing in the model's behaviour changes.
Until it exists, `agent.session.retry` and the continuation recovery are the safety net.

### T-1168 — Make the Dockerfile install layer survive release-please version bumps

> _2026-12-17 · core/blong-gogo · open · sha256:6c9e5b56a506_

Release-please bumps `version` in every changed package.json, and the framework Dockerfile
(`core/blong-gogo/docker/blong-gogo.Dockerfile`) copies each package.json in its manifest layer
before `rush install`, then copies the sources and runs `rush install` and
`rush build`/`rush deploy`. A release-please PR that changes only versions, changelogs and the
manifest therefore changes the content of the manifest COPY layer and every copy below it, so Docker
invalidates the cached `rush install` layer (about 2m07s, including node-rdkafka's native build) and
the build/deploy layer for every version-only release. The release PR image build cannot reuse the
feature PR's cached layers even though no source changed, and a promoted image from an earlier tree
would carry stale package versions.

What can be done: before the manifest and install layers, normalize the version fields of the
package.json copies in a staging step (for example copy them with a fixed placeholder version, or
generate normalized manifests) so the install and source layers hash independent of release-please
version bumps, then restore the real package.json files from the checked-out manifest into
`common/deploy` after `rush deploy` and before the final image stage copies
`/opt/blong/common/deploy`, or write the release version from the batch manifest at that point.
Verify what Rush actually reads during install and build (workspace ranges, shrinkwrap and `.rush`
state) so normalizing versions does not change dependency resolution, and add a check that the final
deployed tree carries the exact versions from the release manifest and that a source or dependency
change still invalidates the cached layers. The alternative is a Buildx cache key or context
transform that ignores version-only manifest changes while retaining the real files in the final
image. This is deferred from the release-pipeline optimization plan because the release-PR-tree
image and digest promotion already avoid the stale-version trap; revisit when the release-PR image
build is the remaining cost.

### T-1338 — Rate-limit the Blong gateway routes at the ingress boundary

> _2026-12-19 · core/blong-gogo · open · sha256:dd6a1e2875d8_

The CodeQL missing-rate-limiting findings on the fastify preValidation auth and MLE hooks were
suppressed because rate limiting stays an API gateway and ingress contract (D-1293). An in-process
limiter such as @fastify/rate-limit was deferred so it does not change auth and decrypt ordering;
revisit only if the edge contract changes.

### T-1340 — Extend generated procedures to remove, find, report and cross-realm writes

> _2026-12-19 · core/blong-gogo · open · sha256:e78eebe9dda3_

Generated multi-crud procedures currently implement get, add and edit for single-FK related details.
Extend the generator and adapter routing to remove, find, report, scan, dropdown.list, merge and
bulk operations, and to compose cross-realm or party writes such as the athlete person half inside
the procedure transaction when the party realm is available in the same database. Keep the resultset
pair contract and _core_* helper delegation.

### T-1413 — Define the procedure dialect interface and move MySQL syntax behind it

> _2026-12-20 · core/blong-gogo · open · sha256:a6b65c942910_

Planned in [the plan](https://github.com/feasibleone/blong/issues/570).

Split literal quoting, identifier quoting, JSON row source rendering, procedure header/body and
error-pair emission out of `procedure.ts`/`multiCrud.ts`. Keep the chain recording, parameter
declaration and payload normalisation shared. Add golden SQL tests proving the MySQL output is
unchanged.

- verify: `blong-dev test -- core/blong-gogo` and the golden fixtures still match.

### T-1414 — Decouple the recording compiler from a hardcoded `mysql2` knex instance

> _2026-12-20 · core/blong-gogo · open · sha256:6f3b19d02932_

Planned in [the plan](https://github.com/feasibleone/blong/issues/570).

Let the dialect supply the compiling knex client (or a compile-only client) so the builder does not
embed one dialect; cover with a unit test that builds a chain through a second client stub.

- verify: `core/blong-gogo/src/adapter/schema/knex/procedure.test.ts` covers the injected dialect.

### T-1415 — Add a second-dialect compile spike or full backend

> _2026-12-20 · core/blong-gogo · open · sha256:ae0ba026be2f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/570).

Choose either a compile-level spike (prove generated SQL shape for PostgreSQL/MSSQL) or a full
backend with a real integration test. Record the decision before coding.

- verify: the chosen spike/backend test runs and fails cleanly for unsupported features.

### T-1417 — Map procedure errors to typed errors with SQL state and error number

> _2026-12-20 · core/blong-gogo · open · sha256:8d83fcfcf5c8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/570).

Extend the error row handling so `sqlState`, `mysqlErrno`, operation and table reach the
`knex.procedure` error (or a dedicated typed error); keep the reserved `__error` pair contract.

- verify: `procedure.test.ts` and a real-MySQL failure test assert the typed error fields.

### T-1418 — Use the adapter audit contract for multi-crud audit-column detection

> _2026-12-20 · core/blong-gogo · open · sha256:aaa09d663dc3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/570).

Replace or back the suffix heuristic with the audit discovery result; add tests for columns whose
names end in `CreatedAt`/`UpdatedAt` but are not audit columns.

- verify: audit tests and `multiCrudExec.test.ts` pass, including a false-positive case.

### T-1420 — Add a generated-procedure drift check and regeneration loop

> _2026-12-20 · core/blong-gogo · open · sha256:ee801b625ea9_

Planned in [the plan](https://github.com/feasibleone/blong/issues/570).

Decide whether drift is checked in CI (`blong-dev`) and how hot reload regenerates changed
model/table schemas without a full migration restart. Start with the drift check; record the
hot-reload design separately if it needs a new lifecycle hook.

- verify: a test mutates a schema and the check reports the stale artifact; generated files stay
  deterministic.

### T-1584 — Publish @feasibleone/node-rdkafka 3.8.0 and run rush update

> _2026-12-22 · core/blong-gogo · open · sha256:d3cc3c715151_

Publish the `@feasibleone/node-rdkafka` 3.8.0 fork to npm and then run `rush update` in blong. The
fork lives at /home/kalin/work/blong/node-rdkafka and is pushed to origin/master;
`npm publish --dry-run` succeeds, but publishing failed with E401 and a 404 PUT because the token in
~/.npmrc is rejected by `npm whoami`. After refreshing the token, run `npm publish` in the fork and
then `rush update` in blong so `core/blong-gogo` resolves `@feasibleone/node-rdkafka` from the
registry. Until then, a temporary symlink at core/blong-gogo/node_modules/@feasibleone/node-rdkafka
points at the fork so the local Kafka tests pass.

### T-1585 — Add linux-arm64 prebuilds to @feasibleone/node-rdkafka if needed

> _2026-12-22 · core/blong-gogo · open · sha256:919597fb2d6e_

The `@feasibleone/node-rdkafka` fork bundles prebuilds only for linux-x64 (Node 24 ABI 137 and Node
26 ABI 147). Other platforms, architectures and Node versions fall back to `node-gyp rebuild`
through `lib/install.js`. If a blong deployment runs on linux-arm64, build those prebuilds with
`ci/build-prebuilds.sh` in an arm64 Debian bookworm builder with the librdkafka development
libraries.

### T-1586 — Log the declared error type and message in the error field of dispatch errors

> _2026-12-23 · core/blong-gogo · open · sha256:20a5630bff57_

On 2026-12-23 the agent deployment logged `error srv.db(knex) error ticket.ticket.renew` with an
empty `error` field every tick for hours; the declared error was `ticketNotClaimable`
(`Ticket ... cannot be claimed by ...: it is held by nobody`), but the pino pretty output printed
`error` with nothing after it, and `agent.task(http) error task.ticket.renew` likewise. The cause
had to be reconstructed from the database (`agent_session` was `suspended` while the ticket was in
`review` with `workerId` null). Make the dispatch error logger print the declared error's `type` and
interpolated `message` in the `error` field (the object is a Blong error whose `message` is
non-enumerable, or an array from the error factory), so an operator reading the log can see what was
refused without querying the database.

### T-1588 — Expand Watch._watch glob patterns before handing paths to chokidar

> _2026-12-24 · core/blong-gogo · open · sha256:47afa3447a32_

Watch._watch passes glob-shaped strings such as `<folder>/*.ts` to chokidar.watch(). chokidar 4+
removed glob support, so on chokidar 6 watching `./*.ts` emits no events (verified in the T-1451
watcher probe). Fix by expanding each glob to concrete paths or watching the parent directories and
filtering, then cover it with a watch reload test. Deferred from the major-dependency plan because
it changes pattern-watching behaviour.

### T-1589 — Build child realm config as a refreshable live view in loadRealm

> _2026-12-26 · core/blong-gogo · open · sha256:db71296da179_

Planned in [the plan](https://github.com/feasibleone/blong/issues/623).

In `core/blong-gogo/src/load.ts` hoist the `baseConfig` literal passed to `platformApi.loadConfig`
and, for a realm whose `loadConfig` returned no `configRuntime` while `api?.configRuntime` is
present, replace the plain `mergedConfig` with a `ConfigRuntime.liveLayerConfig` proxy whose
recompute merges `baseConfig` + `loadedConfigs` + `base` + the root snapshot's platform block +
`blockOf(runtime.rawSnapshot)`, then re-applies the discovered-layer activations without overriding
keys the live block now provides. Keep the root realm's runtime proxy and the browser path
unchanged. Cover the nested-child and optional-key cases through the threaded `blockOf` getter. Add
a unit test in `src/ConfigRuntime.test.ts` (or a small `liveRealmConfig.test.ts`) that builds the
child view over a real `ConfigRuntime`, reloads, and asserts both the handler slice and a
destructured node read the new value, and that a refresh with `enterConfig()` armed does not throw.

- verify: `cd core/blong-gogo && blong-dev test src/ConfigRuntime.test.ts`

### T-1590 — Recompute handler-group config.ts defaults from the live namespace

> _2026-12-26 · core/blong-gogo · open · sha256:93bfe3127d29_

Planned in [the plan](https://github.com/feasibleone/blong/issues/623).

In `core/blong-gogo/src/LayerLoader.ts` `_loadHandlers`, before writing
`mutableConfig[folderName] = merge({}, folderConfig, mutableConfig.namespace?.[folderName] ?? {})`,
register the folder default through the realm config's WeakMap registrar. In the live realm view
keep the registered defaults in a `Map` and reapply
`live[folder] = merge({}, defaults, block?.namespace?.[folder] ?? {})` on every refresh; the
registrar remains a no-op for a plain (browser) config. The `config.ts` default must survive a
config reload and the slice must move when the `namespace.<group>` override changes; keep the
existing precedence. No property is added to the config object, so diff keys and validation
allow-lists are unchanged.

- verify: add a child-realm folder-config case to `src/ConfigRuntime.test.ts` or
  `src/configValidation.load.test.ts`, then run
  `cd core/blong-gogo && blong-dev test src/ConfigRuntime.test.ts src/configValidation.load.test.ts`

### T-1591 — Reapply root realm folder config.ts defaults in ConfigRuntime.reload

> _2026-12-26 · core/blong-gogo · open · sha256:a45b0837608b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/623).

Store handler-group `config.ts` defaults registered against the root realm on the `ConfigRuntime`
(one list per runtime) and merge `merge({}, defaults, next.namespace?.[folder] ?? {})` into the
reload candidate after `mergeConfigs` and before `diff` and the validator run, so the installed
snapshot keeps the folder slice the initial load had and a changed `namespace.<group>` moves it.
This closes the same one-time-bake for the root realm that the child realm avoids with its live
view; do not change the initial load path, where `_loadHandlers` still writes the slice into the
proxy.

- verify: extend `src/ConfigRuntime.test.ts` with a runtime that registers a folder default, reloads
  a changed `namespace` override and asserts the default survives and the override moves; run
  `cd core/blong-gogo && blong-dev test src/ConfigRuntime.test.ts`

### T-1592 — Pass the attached ConfigRuntime into Watch's reloaded layerProxy calls

> _2026-12-26 · core/blong-gogo · open · sha256:ece42dbf5a0b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/623).

In `core/blong-gogo/src/Watch.ts` `_reloadUnit`, the layer-file, single-handler and handler-folder
`layerProxy(...)` calls pass no `configRuntime`, leaving `liveLayerConfig` at version `0`; pass
`this.#configRuntime ?? undefined` at each call so a handler group re-assembled from a changed file
keeps the live hook. Extend `src/Watch.test.ts` with a reloaded handler group whose config moves
after a runtime version bump, or assert the runtime argument reaches `layerProxy` through the
existing fake-port harness.

- verify: `cd core/blong-gogo && blong-dev test src/Watch.test.ts`

### T-1595 — Add live child config refresh tests in blong-gogo

> _2026-12-26 · core/blong-gogo · open · sha256:60571922d4c8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/623).

Add focused regression tests in `core/blong-gogo` for the loader-level wiring: a child realm with a
handler group whose `config.ts` default is overridden through `namespace.<group>`, and a nested
child, must read the reloaded value after a runtime version bump; assert a refresh under
`enterConfig()` does not raise `@@F-771`; assert the root folder-default survives `reload()`. Keep
the fixtures in `src/ConfigRuntime.test.ts` / `src/configValidation.load.test.ts` using the existing
temp-cwd and layered-realm patterns.

- verify:
  `cd core/blong-gogo && blong-dev test src/ConfigRuntime.test.ts src/configValidation.load.test.ts`

### T-1605 — Add the public passkey routes to the browser MLE codec

> _2026-12-26 · core/blong-gogo · open · sha256:45076b371131_

Planned in [the plan](https://github.com/feasibleone/blong/issues/622).

In `core/blong-gogo/src/codec/adapter/mle/ready.ts` add `loginPasskeyGetOptionsRequestSend` and
`loginPasskeyVerifyRequestSend` using `encryptPublic`, and `loginPasskeyVerifyResponseReceive` that
decrypts the result (and the error envelope, as `loginTokenCreateResponseReceive` does), feeds the
token through `readToken`, and delegates to `receive`. Cover the two public routes in the MLE codec
tests so a passkey call from the browser is encrypted and the resulting token reaches the in-memory
session.

- verify: `cd core/blong-gogo && blong-dev test && blong-dev lint`

### T-1617 — Verify Vault, Allure and Storybook wait paths on axios 1.23.0

> _2026-12-26 · core/blong-gogo · open · sha256:33a4f49f752d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/625).

Exercise the three axios consumers now that one override supplies 1.23.0 everywhere:
`core/blong-gogo`'s Vault adapter (`src/adapter/server/vault.ts`, via `node-vault`), Allure report
generation (`core/blong-allure`, `tools/blong-dev`, via `@allurereport/*`) and
`@storybook/test-runner`'s `wait-on` path (`core/blong-browser`, `demo/blong-marine`,
`suite/blong-suite`, `tools/blong-log`). The local Vault backend is exposed on `:8200`; run
`test/blong-int-adapter/vault.test.ts` against it and keep the `vault.notFound`/`vault.generic`
error mapping intact. If the Vault backend is unavailable, report blocked verification rather than a
pass. Also run `cd core/blong-gogo && blong-dev test` for the adapter unit surface and confirm a
Storybook test-runner `wait-on` smoke still waits on an HTTP port when Storybook is started.

- verify: `cd test/blong-int-adapter && blong-dev test vault.test.ts`

### T-1620 — Verify pacote and node-gyp tar extraction on tar 8.2.1

> _2026-12-26 · core/blong-gogo · open · sha256:4f0fd03927e2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/625).

The only tar consumer is tap's chain: `tap` 21.8.2 → `@tapjs/run` 4.5.12 → `pacote` 21.5.0 →
`tar` 7.5.13, plus `pacote` → `@npmcli/run-script` 10.0.4 → `node-gyp` 12.2.0 → `tar`. pacote calls
`tar.c()` in `lib/dir.js` and `tar.x()` in `lib/fetcher.js`; node-gyp calls `tar.extract()`.
tar 8.2.1 still exports `create`/`c` and `extract`/`x`, but verify the stream API and tap itself:
run the tap suites in `core/blong-gogo` and `test/framework`, and run a one-off
`pacote.extract`/tarball create smoke against a temporary directory if tap does not exercise
extraction. If pacote or node-gyp breaks on tar 8, stop and record a friction/decision rather than
reverting to a vulnerable tar 7.x.

- verify: `cd core/blong-gogo && blong-dev test`
- verify: `cd test/framework && blong-dev test --jobs=1`

## Done

### T-195 — Five helper modules still log a load error in their group folders

> _2026-10-04 · core/blong-gogo · done · sha256:78781de88d99_

The loader gives every file in a handler group the shape of a handler and logs an error-level line
for a module that is not one. Five predate this: gatewayUuid.ts (blong-gateway adapter/db), core.ts
(blong-core adapter/db), oidc.ts, account.ts and accessModel.ts (blong-access adapter/db). Each run
prints Watch error loading X probably a generic source code was put in a handler group folder, which
is five error-level entries every suite run and trains a reader to ignore the stream that expected
errors were just cleaned up. Either the loader should skip a module that exports no handler and no
library, or those files should become libraries.

All five modules are libraries now: gatewayUuid.ts, core.ts, account.ts, accessModel.ts and oidc.ts
default-export library() bundles, and their handlers take the members from lib (typed through the
bundle type). kukum grew a library primitive with an audit that finds a plain module in a group
folder; it reports nothing for the three realms, and a suite load prints no Watch error-loading
line.

### T-217 — Warn when a CLI config key matches no realm, port or framework key

> _2026-10-14 · core/blong-gogo · done · sha256:2feefdda293c_

A config override addressed one level too shallow is dropped in silence, which cost a long
investigation (@@F-370). The loader merges argv into the runtime config and then hands each port
only `mergedConfig[realm][port]`, so any key outside that slice is invisible: no validation error
and no log line. Emit a warning (or at least a debug log) when `--x.y=z` matches no realm, port or
framework key, so the next author sees the mistake in the first run instead of concluding that
config overrides do not work.

Implemented, more strongly than asked: a --x.y=z whose x matches no realm, port or framework key now
fails startup with the offending path named (@@D-547), and a key addressed one level too shallow
inside a realm or port is caught too (@@F-370). The one case deliberately left out of the check is
an rc-file key at the platform root, because a shared rc carries keys for every suite in the
repository.

### T-341 — Validate a config reload and reject an invalid snapshot

> _2026-10-14 · core/blong-gogo · done · sha256:3b96f00f29bb_

The startup path validates every module's config block, but a hot reload is not validated:
ConfigRuntime.reload() builds the new snapshot, installs it and then notifies subscribers, so an rc
edit that introduces an unknown key is applied. The decision was to reject such a reload and keep
the previous snapshot. To finish: give ConfigRuntime a validator hook run before the snapshot is
installed, and collect one validator per module during the load. Each validator needs a getter that
re-derives its block from a candidate snapshot - capturing the parent's getter as a closure is the
natural way, which means threading the getter (or a path) through loadRealm's recursion; its call
sites are the loader's child calls and folderAnalysis' wrapper. Until then, document that only
startup is validated.

Done. ConfigRuntime gained setValidator, run before the installed snapshot: a rejected candidate
keeps the previous configuration, reports the rejection and yields an empty diff. The loader
collects one validator per module through a block getter threaded down the recursion, and the
watcher is attached at the end of the load because it did not exist where it was attached before.
Verified end to end with the watcher on. Design: D-548; the wiring defect found on the way: F-524.

### T-345 — The graceful-shutdown spawn test failed once in CI and passes locally

> _2026-10-14 · core/blong-gogo · done · sha256:9e6ba1155f49_

The graceful-shutdown spawn test in `core/blong-gogo/src/graceful-shutdown.spawn.test.ts` failed in
CI run 618 ("exit code 0 (graceful shutdown), got 1") but passes locally, with and without the
config allow-list rules, and inside the full 782-test suite. The likely cause is the run's timing on
a loaded runner: the test gives the spawned `blong` 10 seconds before SIGTERM and 5 more with
`--kill-after`, and the fixture's cold start is close to that (measured 9s here), so a slow runner
kills it instead of letting it shut down. Worth confirming with a longer timeout or by asserting the
marker without the exit code, and worth checking F-314 (a port held by an earlier aborted run)
before reading it as a code failure.

Resolved by the test itself: the fixture now asks for an OS-chosen gateway port, waits for the
readiness line before sending SIGTERM, forces an exit if the teardown hangs, and appends the child's
output to the failure message. Occupying 8080 reproduced the CI failure exactly (EADDRINUSE, exit 1,
no shutdown marker), so the timing suspicion in this entry was wrong; the full reasoning is in
@@F-528, and the test now runs in 0.8s instead of 10.

### T-408 — Join the row's own resource name instead of a second query

> _2026-10-25 · core/blong-gogo · done · sha256:74bb69a17137_

The label joins now come from the row query, but the resource-backed display name still costs an
extra statement: `joinResourceNames` reads `core_resource` after the fetch on `find`, `get`, `add`
and the edge rows. It is the same shape as a label join —
`LEFT JOIN core_resource ON resourceId = <table>.<key>` selecting `resourceName as <object>Name` —
so the read paths can fold it into the query and the write paths can keep the lookup they need to
select a generated key back.

attachResourceName folds the core_resource left join into the find and get statements, keyed by the
declared primary key; the create and the edge rows keep the batched lookup for the reasons recorded
in D-619. Verified by the sport and access suites (116 + 32) and the rest of the realm suites.

### T-430 — Language in the gateway meta, taken from the header

> _2026-10-26 · core/blong-gogo · done · sha256:113ecf1bcc7a_

Read x-blong-language in Gateway.\_meta, falling back to the token's language claim, and put it in
$meta.language for every handler. Evidence: the Bulgarian browse pages answer translated rows while
English ones do not.

Gateway.\_meta reads x-blong-language first, then the token claim; requestLanguage() in knex gates
the joins.

### T-431 — Send the active language from the browser on every call

> _2026-10-26 · core/blong-gogo · done · sha256:998d2406b42e_

Add x-blong-language in codec.mle's send hook, from `html[data-language]`. Evidence: the Bulgarian
run's grid shows the translated record name, which only reaches it through the header.

### T-456 — Map a large maxLength to a longtext column

> _2026-10-28 · core/blong-gogo · done · sha256:48c11c0ec065_

Add one branch to the knex schema adapter so a string with maxLength above 65535 becomes text with
the longtext type, per D-661, and add the focused test beside the adapter. Prove the test fails
before the branch. Plan section 5.3.

utils.ts maps maxLength above 65535 to text(name,'longtext'); utils.test.ts covers 255 -> varchar,
1000 -> text, 65535 -> text, 8000000 -> longtext with 4 tap cases; ran green with npx tap
src/adapter/schema/knex/utils.test.ts.

### T-499 — Add the listening half to the webhook port

> _2026-10-29 · core/blong-gogo · done · sha256:c13c80093739_

Extend adapter/server/webhook.ts with a raw-body parser for JSON and form, route registration from
path and server, the identity then message then server chain, the reply and server modes, the
response config, the destination method and the Webhook.address local handler, plus typed errors and
a bounded duplicate-delivery guard modelled on ut-port-webhook @@D-676.

webhook.ts now has a receiving half: fastify route per path, JSON and form parsers that keep the raw
bytes, identity/message/server hooks, destination dispatch, server and reply modes, a bounded
delivery memory and a Webhook.address local method; the posting half is unchanged.

### T-500 — Share one config slice between both halves of the webhook port

> _2026-10-29 · core/blong-gogo · done · sha256:bce2677068b2_

Keep the posting half intact and let the receiving half read the same accounts, url, path and server
keys, so a platform port configures the pair in one activation block rather than two that can
disagree.

One IConfig slice carries both halves: url and tls for posting, listen, server, path, hook, mode,
response, destination and bodyLimit for receiving.

### T-501 — Add viber to the adapter switch list

> _2026-10-29 · core/blong-gogo · done · sha256:560f6c288456_

Add viber to the boolean validation and defaults in src/adapter/server.ts beside slack, so the
adapter realm can load the new port the same way it loads the others.

viber is a boolean in the adapter realm's validation and defaults beside slack.

### T-502 — Unit test the webhook receiver

> _2026-10-29 · core/blong-gogo · done · sha256:24f6c7b1bc01_

Cover a request reaching the identity hook with the raw body, a refused identity as 401, server mode
acknowledging before the message hook settles, reply mode answering with the server hook, a repeated
delivery being dropped, and port 0 reporting a real address.

src/adapter/server/webhook.test.ts: seven tests covering the hook order, a refused identity, the
challenge path, server mode, duplicate delivery, the memory cap and the body parser over fastify
inject; 25 assertions pass.

### T-503 — Verify the receiver package

> _2026-10-29 · core/blong-gogo · done · sha256:6161db8a5113_

Run blong-dev test in core/blong-gogo and blong-dev lint --files on the touched files; the receiver
is the foundation both platform ports stand on, so nothing in Group 3 starts before this is green.

blong-dev lint reports tsc, cspell and eslint clean; blong-dev test in core/blong-gogo is 816 pass,
6 skip, 0 fail (coverage thresholds are the usual partial-run errors).

### T-504 — Rewrite the Slack port over the webhook receiver

> _2026-10-29 · core/blong-gogo · done · sha256:9bb4b47fa717_

Replace adapter/server/slack.ts with a port extending adapter.webhook: the slackIn group verifies
X-Slack-Signature over the raw body, answers url_verification, maps event_callback messages and the
form-encoded payload of block_actions and view_submission; the outbound conversions build
chat.postMessage and views.open descriptors. Delete the @slack/webhook dependency and the
IncomingWebhook type @@D-676.

slack.ts now extends adapter.webhook with the slackIn group (identity, message, server) and the
slack group's requestSend conversions for chat.postMessage, views.open and auth.test plus a shared
responseReceive; @slack/webhook is gone from core/blong, blong-gogo, api-extractor and dts-gen
config, and the IncomingWebhook context type is removed.

### T-505 — Add the Viber port and its handler groups

> _2026-10-29 · core/blong-gogo · done · sha256:f339e8005e95_

adapter/server/viber.ts extends adapter.webhook with a viberIn group verifying
X-Viber-Content-Signature with a timing-safe compare, mapping message, conversation_started and
keyboard replies, sending send_message, and calling set_webhook at ready when a public URL is
configured. A control Viber cannot render is a typed error @@D-678.

viber.ts extends adapter.webhook with the viberIn group, send_message and keyboard prompt
conversions, a responseReceive that reads the body's status, and set_webhook for every account that
names a public URL at ready.

### T-506 — Test both platform ports

> _2026-10-29 · core/blong-gogo · done · sha256:9113712feb4e_

Signature accepted and refused for both platforms including timestamp skew, the challenge reply, a
block_actions payload mapped to an answer, an event_callback mapped to a message, the exact
chat.postMessage and send_message descriptors, and an unsupported control refused as a typed error.

chatPorts.test.ts: 32 assertions over signature acceptance and refusal for both platforms (including
a wrong secret, a stale timestamp and a changed body), the action-id round trip with a colon in the
value, the Block Kit for choice, confirm, multiChoice and text, the modal's checkbox and text-input
blocks, the Viber keyboard and its absence for free text, and the account lookup. Payload mapping is
proven end to end by the realm's tap groups.

### T-507 — Verify blong-gogo after the platform ports

> _2026-10-29 · core/blong-gogo · done · sha256:d6278444996b_

Run blong-dev test and blong-dev lint --files on the touched files, then blong-dev cspell add for
the vocabulary the ports introduce (viber, block_actions, view_submission, xoxb, ngrok) rather than
editing the dictionary by hand.

blong-dev lint is clean (tsc, cspell, eslint) and blong-dev test in core/blong-gogo is 848 pass, 6
skip, 0 fail; rush update refreshed the lockfile after the dependency removal.

### T-524 — Add slack.prompt.close to retire an expired prompt's controls

> _2026-10-29 · core/blong-gogo · done · sha256:3a04086b9ff4_

The webhook plan lists prompt.close as part of the Slack port, and the first pass skipped it: an ask
that times out leaves its buttons live, so a late click resolves nothing and reads as a broken
button. Implement it as a chat.update or chat.delete descriptor over the message timestamp the send
answer carries, and call it from the realm when chatPromptTimeout fires.

slack.prompt.close implemented: chat.update clears the controls on timeout, called from
chatPromptAsk; covered by the slide expiry test and the blocks unit test

### T-540 — Add the agent types to core/blong

> _2026-10-31 · core/blong-gogo · done · sha256:443526d0a50d_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`IAgentMessage`, `IAgentTool`, `IAgentStepRequest`, `IAgentStepResult`, `IAgentSessionRequest` and
`IAgentEngineAccount` in `types.ts`, with the TypeBox tool schema as the neutral form and
`mode: 'step' | 'native'` on the account (`@@D-708`).

### T-541 — Add the agent adapter and its engine group to blong-gogo

> _2026-10-31 · core/blong-gogo · done · sha256:9d4e62689c7a_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`src/adapter/server/agent.ts`: the `adapter.agent` base, the `accounts` map, lazy per-kind import,
TypeBox-to-JSON-Schema conversion and the four methods in an `engine/` group; plus the `agent`
boolean in `src/adapter/server.ts`, default `false`.

### T-542 — Add the Vercel engine kind

> _2026-10-31 · core/blong-gogo · done · sha256:36c9b9ce5155_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`VercelEngineAdapter`: `generateText` with tools declared **without** `execute`, so the SDK returns
the calls instead of running them, mapped into `IAgentStepResult`.

### T-543 — Add the Mastra engine kind

> _2026-10-31 · core/blong-gogo · done · sha256:e51e16d7acce_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`MastraEngineAdapter`: an `Agent` per turn with stub `execute` functions whose return value is
ignored, reading only the calls it reports.

### T-544 — Add the DeepSeek Harness engine kind

> _2026-10-31 · core/blong-gogo · done · sha256:ce953fce1bd1_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`DeepSeekEngineAdapter` over `@deepseek-ai/dsh-sdk-client`: spawn the runtime with the ticket
directory as its working directory, route `onUserQuestion` and `approval/request` to a configured
handler, `resumeSession` from a stored id, and reap the subprocess in `session.close` (`@@D-711`).

### T-545 — Add the scripted sim engine kind

> _2026-10-31 · core/blong-gogo · done · sha256:d4aa58f43263_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`agentSim.ts`: the scripted kind in both modes, and the only one the realm's tests use. A turn in
the script is `{text}` or `{toolCall: {name, args}}`.

### T-546 — Declare the engine dependencies and test the adapter

> _2026-10-31 · core/blong-gogo · done · sha256:e0a8a102c9cd_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`ai` and `@ai-sdk/openai` as dependencies, while the harness client and `@mastra/core` are imported
dynamically, so a deployment that configures neither carries neither; `rush update`; then unit tests
for the conversion, the script, the missing-package error and `session.close`.

### T-547 — Verify blong-gogo after the agent adapter

> _2026-10-31 · core/blong-gogo · done · sha256:67d23a211a09_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`blong-dev test` in `core/blong-gogo`, `blong-dev lint --files`, and a smoke that imports the module
without loading any engine package.

### T-548 — Add the workspace adapter

> _2026-10-31 · core/blong-gogo · done · sha256:7935c022d4b8_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`src/adapter/server/workspace.ts` and its group: `prepare`, `read`, `write`, `list`, `run`,
`rollback`, `remove`, plus the `workspace` boolean in `src/adapter/server.ts`.

### T-549 — Jail every workspace path

> _2026-10-31 · core/blong-gogo · done · sha256:483703767e49_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

Resolve every path against the ticket root, refuse `..` and absolute paths with
`agent.workspaceEscape`, and refuse a symlink that leaves the root.

### T-550 — Record the base commit and roll back with git

> _2026-10-31 · core/blong-gogo · done · sha256:037274c80c7f_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`prepare` records the base commit and copies the template when the source is not a repository;
`rollback` restores with `git checkout` and `git clean` in the ticket directory.

### T-551 — Run a command inside the workspace boundary

> _2026-10-31 · core/blong-gogo · done · sha256:7671dbacf2b4_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`run` with the `@@D-710` boundary: `execFile` and an argv array, the ticket directory as cwd, a
timeout that kills the process group, an output cap, an environment scrubbed to a configured
allowlist, and `agent.commandDisabled` when the deployment switched the capability off.

### T-552 — Instance the workspace adapter in the realm and test it

> _2026-10-31 · core/blong-gogo · done · sha256:705550480144_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`adapter/workspace.ts` with the activation defaults, and tests for the jail, the rollback, a
template copy in a temp directory, and a command that times out and is killed.

### T-553 — Verify blong-gogo after the workspace adapter

> _2026-10-31 · core/blong-gogo · done · sha256:6a7833639039_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`blong-dev test` in `core/blong-gogo`, `blong-dev lint --files`.

### T-593 — Build thunk: lazy prototypes with their handler groups

> _2026-10-31 · core/blong-gogo · done · sha256:a6dd8b03ef76_

Steps, in order. One, Watch gains a deferred close: the same body as load, returning a function that
imports and registers on first call, so a registration can be kept and applied late. Two, load.ts
reads thunk: string[] on the realm definition, scans each folder without importing, and registers
every entry in registry.ports as a lazy proxy that on first call applies the closure (module and the
sibling group folders whose group id matches the module's imports), then delegates to the registered
factory. Three, a fixture realm in the framework tests proves: nothing imported at boot (assert the
module was not evaluated), the first extends resolves module and groups, and the second call reuses
the factory rather than re-importing. Four, only then flip core/blong-gogo/src/adapter/server.ts
from children to thunk and run the four realm integrations; browser stays on import.meta.glob until
it has an answer of its own. built and flipped: thunk registers a resolver per `NAME.ts` in
registry.thunks, AdapterBase resolves extends from ports then thunks, and the adapter realm declares
thunk: `['./server']`; proved by a probe that kafka.ts is never evaluated in a full agent run, and
by no adapter.\* port starting

### T-614 — Give the adapter scan operation a gateway route

> _2026-11-06 · core/blong-gogo · done · sha256:d4050eddbd68_

The adapter answers subject.object.scan, but only through super.exec: the gateway has no route for
it, because routes are built from the validation map. Give the operation a first-class route the way
GET paths are generated, so a realm that wants deletion modes does not have to add a
subject.deletion.scan handler and its validation. Until then the realm-side handler in
realm/blong-sport is the pattern to copy.

subject.object.scan is now declared by the validation generator for every public model, so it has a
gateway route; the adapter answers it and the route is authorized as the object's remove through the
new GatewaySchema.authorizeAs, so no capability has to be seeded. The realm-side handler, its
validation and its capability line were removed from realm/blong-sport and the scan routes verified
against the dev database.

### T-630 — Refuse an encrypted body on a route that needs no auth

> _2026-11-10 · core/blong-gogo · done · sha256:a44b3cfa9bb5_

A gateway decodes MLE params only on a route that requires auth, and an encrypted body on a public
route is left as an opaque string. The framework then casts it, and the caller is told that required
properties are missing for a payload that carried every one of them — an error that blames the
payload and hides the cause. A better answer costs one check in the hook that already runs: when the
route does not require auth and the body looks encrypted, refuse it with a typed error naming the
route and the fix (send plain JSON, or require auth on the route). The hook is in
`core/blong-gogo/src/mle.ts`, which is where the diagnosis cost an afternoon (`@@F-710 @@D-802`).

routeDecodesMle, looksMleEncrypted and mleUndecoded in mle.ts; the hook refuses with
gateway.mleUndecoded and a 400; 40 assertions in mle.test.ts, decision D-803.

### T-655 — Raw bodies in the gateway

> _2026-11-14 · core/blong-gogo · done · sha256:280bc327f106_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`Gateway.ts` registers a catch-all content type parser that hands the handler a `Readable` when
`gateway.rawBody` is on, and honours a `bodyLimit` a route declares, so a upload is not capped at
fastify's 1 MiB (@@D-841). A raw route is a `GatewaySchema` of the `{method, path, response?}`
shape, and its params come from `operation.parameters` — the path, query and header entries
`operationParams` already reads. `RestFs` is the precedent for the parser; this is that pattern made
reachable from a realm's own `gateway` layer.

- verify: `blong-dev test` in `core/blong-gogo` posts 8 MiB through an `application/octet-stream`
  route and receives it, and a route without `bodyLimit` still refuses 2 MiB.

gateway.rawBody registers a stream parser (rawBody.ts), routes carry bodyLimit, and limitBytes
enforces the ceiling a stream parser ignores (F-730); 7 assertions including 8 MiB accepted and 2
MiB refused; docker manifests regenerated for the new package

gateway.rawBody registers a stream parser (rawBody.ts), routes carry bodyLimit, and limitBytes
enforces the ceiling a stream parser ignores (F-730); 7 assertions including 8 MiB accepted and 2
MiB refused; docker manifests regenerated for the new package

### T-664 — A streaming get in the framework's S3 adapter

> _2026-11-14 · core/blong-gogo · done · sha256:cfcbee5d654e_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`core/blong-gogo/src/adapter/server/s3.ts` gains a `stream` operation beside `get`: it answers
`{body: Readable, contentLength, contentType, etag, metadata}` instead of buffering
`transformToByteArray`, and accepts `range` so the caller can ask for a slice (@@D-838). The
existing `get` stays as it is — `release` and `commander` call it and expect a buffer.

- verify: `blong-dev test` in `core/blong-gogo` asserts a 4 MiB object arrives as a stream with its
  length, and `get` still answers a buffer.

core/blong-gogo/src/adapter/server/s3.ts gains a stream operation beside get: it asks
GetObjectCommand with an optional Range and answers {body: Readable, contentType, contentLength,
contentRange, acceptRanges, metadata, lastModified, etag}; get is untouched and still buffers
through transformToByteArray. Both answers come from exported shapers (s3BufferAnswer,
s3StreamAnswer) so the test pins them: a 4 MiB object arrives as a stream with its length and every
byte, and get still answers a 2048-byte array. Framework suite 1218 assertions, 0 failures.

### T-710 — Replace `SemanticLog` with lukaot and declare the framework's own signals

> _2026-11-18 · core/blong-gogo · done · sha256:9fa780b4036d_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

The framework's `this.log?.level?.(…)` sites in `core/blong-gogo` become declared `framework.*`
signals — the watcher's file events, the registry's port lifecycle, the gateway's key resolution —
in a vocabulary file the package owns, because a level call is no longer part of the API.
`ErrorFactory`'s notice becomes `frameworkErrorDeprecated`.

Scope, restated 2026-11-19, because two halves of it belong to other tasks and the title kept
promising them: the **11 payload-shaped sites** went to T-730 (`browser/http` 2, `webhook` 2, `loop`
5, `k8s` 1, `mle/ready` 1) because they are captures and not signals (@@D-906);
the **`SemanticLog.ts` and `semanticRecord.ts` deletions**, and the de-logging of
`AdapterBase.error()`, went to T-715 — the facade and the emitter move in one step (@@D-905), and
the de-logging rests on an error recording itself when it is constructed, which is only true once
the emitter is lukaot's (@@F-763).

DONE (2026-11-19): the call sites are finished. Fourteen conversions, one identifier each, so an
operator can silence a single case — `frameworkTcpConnectionLimit`, `frameworkS3ReportFetchFailed`,
`frameworkRedisDispatchFailed`, `frameworkRedisSubscribeFailed`, `frameworkViberSendRefused`,
`frameworkViberSendFailed`, `frameworkSlackRequestAccountMissing`,
`frameworkWebhookDestinationSlow`, `frameworkWebhookDestinationFailed`,
`frameworkWebhookHandlerFailed`, `frameworkLoopDisconnectedFailed`, `frameworkSlackAuthUnreachable`,
`frameworkSlackStoreRetryFailed`, `frameworkSlackMaintainFailed`. The seven that used to hand a
caught `Error` to `warn` now name the case that caught it, which was the point: the error could not
say what had failed, so it arrived as a payload. `frameworkErrorDeprecated` became the registration
notice, keeping its `deprecation` mtid and the callee's method in the header. Two narrowed port
types in `redis.ts` and `slackInIdentity.ts` gained `signal?: VocabularyProxy` — they had declared
only the `log` member they used, which is why the conversion did not type-check until the shape was
widened.

`grep -rn 'log?\.[a-z]*?\.\?(' core/blong-gogo/src` now finds the 11 captures T-730 owns and nothing
else. Suite green at 1262, `ci-lint` clean.

Progress (2026-11-18): 59 sites converted before this pass: `Watch.ts` (11), `slack.ts` (21),
`kafka.ts` (14), `knex.ts` (5), `runServer.ts` (2), `Remote.ts` (2), `ApiSchema.ts` (2),
`SystemDebug.ts` (1), `Mcp.ts` (1).

The seams, each found by something breaking: one registry with a child view per writer
(`signalView`), because identifiers, policy, counters and sites belong to the process while context
belongs to the binding; the envelope (`mtid`, `method`) declared on the entry and printed where the
printer looks (@@F-764); and `signal` reaching code two ways, `Internal.signal` for a component and
`IAdapter` for a port's own body, with a helper handed the vocabulary itself rather than a logger
face carrying it — `ILogger.signal` existed for one batch and was deleted once the helpers took the
object directly, since a face is levels and a name binding and building one per face made
`signalFor` recurse into `logger()` until the stack overflowed.

Its call sites were finished earlier; the two deletions it named went with T-715, and its de-logging
clause is superseded by @@D-907.

### T-711 — Register the lukaot layer and route its declarations to the registry

> _2026-11-18 · core/blong-gogo · done · sha256:3ff3a98afd71_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

Add `lukaot` to `WELL_KNOWN_LAYERS` in `core/blong-lib/layers.ts` with the `error` layer's
activation (`microservice`, `k8s`, `upgrade`), a row in the conventions layer table, and the kukum
primitive that scaffolds `lukaot/{error,signal}.ts`. Then find the seam that makes `error/error.ts`
reach `ErrorFactory.register`: its default export is a plain object, so `kind()` is empty and no
branch of `layerProxy`'s switch matches it — pin the current behaviour with a test first, then hand
both folders' declaration objects to the same registrar.

- verify: a framework test asserts a declaration in `lukaot/error.ts` and one in `lukaot/signal.ts`
  are both reachable from a handler's destructure, and that `error/error.ts` still registers.

Progress (2026-11-18): the layer is registered, the conventions table and the generated page carry
it, the kukum primitive scaffolds both declaration files, and the registrar now exists.

`declare()` sets the framework's kind symbol (`Symbol.for('blong:kind')`, non-enumerable) so a
declaration arrives as `object:vocabulary`; lukaot still imports nothing from blong. `layerProxy`
gained that case — the error half goes to `target.error` (the bound `ErrorFactory.register`) and the
whole declaration is pushed onto `result.vocabulary`, where the proxy will be built from it — and a
fallback case for a bare `object:` whose file is `error.ts`, which is what registers the legacy map.

That fallback is a behaviour change and it was worth making: `Errors.get(type)` returns a lazily
built default for an unregistered name, so every realm's `error/error.ts` has been silently ignored
— it threw with a generated message and no declared status. With the map registered, `blong-gogo`
(1241 assertions), `realm/blong-chat` (111) and `realm/blong-kustomize` (149) all still pass, so
nothing depended on the generated default.

What remains: the `signal` half. It needs a proxy a handler reaches as `this.signal`, built from the
vocabularies the loader collected and emitting through the port's log — and that runs into a bundle
question the next run must settle first: `layerProxy` and `Watch` are shared with the browser
loader, and lukaot's root reaches `node:async_hooks`, so the wiring has to be constructed where the
log is (the port's init, which is already server-side) rather than imported into the shared loader.
A unit test that drove `layerProxy` directly was attempted and abandoned — the closure it builds is
not invocable without the port — so the pin belongs at the loader level, in a fixture realm, which
is the same test the verify asks for.

lukaot is a well-known layer; declare() marks a declaration with the framework's kind symbol;
layerProxy registers a vocabulary's errors with ErrorFactory and keeps it on the layer result, and
registers a legacy error/error.ts map too (which had been silently dropped since the folder existed
— Errors.get builds a default for an unregistered name). signals.ts builds the flat vocabulary a
handler calls as this.signal from the layer's declarations, writing each record through the port's
own logger; the attacher is resolved lazily and never in the browser, so a process that declares
nothing loads nothing. blong-gogo 1255 assertions, blong-chat 111, kukum 669, blong-lib 224,
lukaot 21.

### T-712 — Load declared vocabularies and hand them to the runtime proxy

> _2026-11-18 · core/blong-gogo · done · sha256:75ee803c650b_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

`src/lukaotVocabulary.ts` composes the declarations found in each realm's `lukaot` layer — and,
until a realm is converted, in its `error` layer — into one registry per realm, merges the realm's
`lukaot.policy` config, and hands `Registry._createHandlers` the `signal` and `errors` proxies. The
`lib` proxy gains `signal`; `errors` keeps the camelCase lookup, the `errorX` spelling unconverted
realms use, and the "available errors" message.

- verify: a framework test asserts a handler reaches `signal` and `errors` by destructuring, and
  that an undeclared method is absent rather than throwing.

Progress (2026-11-18): the composition and the proxy exist, under a different name and a narrower
scope than the plan expected, and the difference is worth stating before the rest is built.

`core/blong-gogo/src/signals.ts` (not `lukaotVocabulary.ts`) composes the declarations a layer
shipped into one registry and attaches the **flat** vocabulary to the port as `port.signal` — flat
because the plan's call sites are `this.signal?.agentTicketSkipped?.({...})`, and the full proxy,
with `reachable`/`sites`/`dependencies`, is returned to whoever asks the coverage questions. Each
record is written through the port's own logger at the level the policy resolved to, with the
identifier and the values as bindings, so a signal stays a log line where logs already go. An error
signal returns the failure to throw.

The scope is one **layer**, not one realm, and that is deliberate rather than a shortcut: a port
serves one namespace, a namespace is one layer's handlers, and a handler calling a name its own
layer did not declare is the mistake the vocabulary exists to catch. A realm that spreads its
declarations across `lukaot/error.ts` and `lukaot/signal.ts` still gets one registry, because both
files arrive through the same `lukaot` folder; what it does not get is a registry shared with a
_different_ layer of the same realm.

What is left for this task: merging the realm's `lukaot.policy` config into the registry (nothing
reads it yet, so a configured level or sample has no effect), the `lib.signal` half (a `library()`
function has no port), and the test at the loader level — a fixture realm whose handler destructures
`signal` and `errors` and whose undeclared method is absent. The seam those need is in place: the
declarations reach `attachSignals` with the port, and the config is on `layerApi.config`.

signals.ts composes a layer's declarations into one registry, merges the realm's lukaot.policy
(raising, sampling, switching off; an unmatched key warns through the port's log) and attaches the
flat vocabulary as port.signal, with the same object on lib so a library() function calls
lib.signal.x. The full proxy is returned for the coverage questions. signals.test.ts pins 21
assertions: a line at the declared level with the identifier bound, an error signal returning the
declared type and status, no signal for a layer that declared nothing, two vocabularies composing, a
repeated name refused, policy applied, and an undeclared identifier absent rather than throwing.
blong-gogo 1266 assertions.

### T-713 — Re-point identity, progress points and the call channel at lukaot

> _2026-11-18 · core/blong-gogo · done · sha256:bdf1ee7600c8_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

Rename `semanticContext.ts` to `responseContext.ts` and re-point `checkpoint.ts`, `callTrace.ts`,
`AdapterBase.ts`, `Gateway.ts` and `Registry.ts`'s progress pair at lukaot. Nothing about the wire
changes: the header, its capability field and `$meta.forward` behaviour stay as they are.

- verify: the existing trace/leg/checkpoint tests pass unchanged, and a cross-process test still
  reads one flow drawn in the receiving process.

Done (2026-11-19): the rename. `semanticContext.ts` → `responseContext.ts`, its test beside it, and
every importer switched (`Watch`, `RpcServer`, `handlerProxy`, `Gateway`, `AdapterBase`,
`orchestrator/common/dispatch`, `loadServer`, plus the comments that named the file).

Not done, deliberately: the package re-point. The facade (`@feasibleone/semantic-log/attachable`'s
`vocabulary`), the capability helpers and `TRACE_HEADER` all stay on the old package until the
emitter moves (T-715) — each package owns its own `AsyncLocalStorage`, so identity bound through one
is invisible to records written by the other, and the flow and leg would vanish from every record
with no error (@@D-905). Suite green at 1262 after the rename, unchanged from before it.

Renamed to `responseContext.ts` with every importer; the package re-point rides with T-715
(@@D-905).

### T-715 — Point the loader at lukaot and take pino out of the framework

> _2026-11-18 · core/blong-gogo · done · sha256:7fb9093883e5_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

`load.ts` selects lukaot as the server's log, and `core/blong-gogo`'s dependencies no longer name
`@feasibleone/semantic-log`, `pino`, `pino-pretty` or `cacache`.

- verify: `cd core/blong-gogo && blong-dev test` passes, and `grep -rF 'semantic-log'` and
  `grep -rF '"pino"'` over the package both find nothing. **Both hold** (2026-11-19): the package's
  suite is 1203 assertions, and neither name appears in its source or its `package.json`.

DONE (2026-11-19). `src/LukaotLog.ts` is the framework's `ILog` over lukaot: one function translates
the two calling conventions, `$meta` is _moved_ onto `messageId`/`operation` rather than copied (a
copy printed the envelope twice — on the header and again as a detail block), `fatal` maps to
`error` because lukaot's `fatal` exits the process by contract, and `child` answers a pino-shaped
face because two components hand it to fastify as `loggerInstance`. It opens lukaot's cache from the
`{dir, limit}` block and starts the cluster service lazily, publishing `clusterUrl` so a realm's
port learns where to read its flows — the half whose absence made `blong.flow.find` fail before. One
service per process, its listener `unref`fed: a service per log instance gave every reader a
different ledger and kept a test process alive past its last assertion.

Deleted with the two variants: `SemanticLog.ts`, `SemanticLog.test.ts`, `semanticRecord.ts`,
`Log.ts`, `pino-pretty.ts`/`.mjs`, `pino-cacache.ts`/`.mjs`, `pino-pretty.test.ts`. The tests worth
keeping were ported to the new implementation (`log.level.test.ts`, `log.progress.test.ts`), and the
ones whose subject no longer exists (`SemanticLog.test.ts`) went with it — the suite lost 78
assertions and gained the 19 in `LukaotLog.test.ts`.

The facade moved in the same step (@@D-905): `responseContext.ts`, `checkpoint.ts` and `Registry.ts`
read `@feasibleone/lukaot/context`, `Gateway.ts` reads `TRACE_HEADER`/`withoutCapabilities` from
lukaot, and `loadServer.ts` attaches lukaot's own root as the vocabulary — one `AsyncLocalStorage`,
so an identity bound where a call is made is the one the emitter reads.

`core/blong` stopped borrowing pino's types: `Level`, `LevelWithSilent`, `LogFn` and `IChildLogger`
are declared there. `LogFn` had to become `(...args: unknown[]) => void` rather than a typed
two-argument shape — the framework's own helpers ask for `(...args: unknown[]) => void`, and a
narrower signature is not assignable to it despite accepting everything in practice.
`IChildLogger`'s members are required, not optional, because fastify's `FastifyBaseLogger` requires
them and an optional `child` is not a `FastifyBaseLogger`.

Two things stayed, and are recorded rather than quietly dropped. `log.impl` is still accepted and
ignored, because every deployment in the tree names `semantic` and refusing it would break them for
a word that now means nothing. And `AdapterBase.error()` keeps its line: the original task removed
it on the grounds that an error records itself when it is constructed, which is true of a lukaot
_error signal_ and not of an `ITypedError` from the framework's own factory — removing it would have
made a port's failures silent (@@D-907).

Suite 1203 green; `semantic-log` and `pino` appear nowhere in the package; the facade moved with the
emitter (@@D-905) and the de-logging of `AdapterBase.error()` was dropped with its reason (@@D-907).

### T-722 — Verify the framework's error and logging contract end to end

> _2026-11-18 · core/blong-gogo · done · sha256:0283e7e488b5_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

`src/contract.test.ts` holds the framework's error contract against the emitter that now writes it —
four promises, each of which a rewrite could quietly break. An expected error (`$meta.expect` names
it) is demoted to `debug`, and at `info` it is filtered exactly as it always was. An unexpected one
records at `error` with `type` and `statusCode` on the record, and with the message and stack in the
logger's error slot — the two things that were lost when the error was handed over as a
_bag of fields_: `Error`'s members are not enumerable, so the record had an empty message and no
stack at all (@@D-907). The caller gets back the very object it handed over, stamped with
`$meta.method`, so a caller can rethrow what was recorded. And a `silent` error writes no line and
retains nothing.

The method is exercised through `AdapterBase.prototype` rather than through a constructed adapter:
what is under test is `error()` and the log it writes through, and a full adapter would bring an
API, a registry and a queue to a question about one method. 14 assertions.

Building it found a real regression, and the fix is in the implementation rather than in the test.
Giving a level face only the members its threshold allowed looked tidier and broke the demotion:
`error()` asks a face bound at `info` for `debug`, found no such method, and wrote _nothing_ — so an
expected failure vanished instead of being filtered by the threshold. A level face now carries every
member and the logger decides, which is what the face promised before this implementation existed.
Three tests moved with it: the two that asserted the absent member, and the level test that read the
same shape.

Gates: `blong-gogo` 1230 assertions, lint clean.

Four promises asserted, 14 assertions; found and fixed a level-face regression where a demoted
expected error wrote nothing.

### T-731 — Review every AdapterBase.error call site and reduce them to one shape

> _2026-11-19 · core/blong-gogo · done · sha256:67ed699b322a_

`AdapterBase.error()` now writes a structured record (D-907), but _how it is used_ is worth a pass
of its own: every port funnels its caught failures through it, and the call sites differ in whether
they also throw, log and re-log, or answer the caller. A review should decide the intended shape —
one record per failure, written where the failure is created or where it is caught — and then reduce
the sites to it.

What to look at: `src/AdapterBase.ts` (`error()`), the ports that call it (`adapter/server/*.ts`,
`adapter/browser/http.ts`), `loop.ts`'s `handleError`/`streamError`, and the places that already
declared their own case-specific signal instead (`frameworkSlackAuthUnreachable` and its siblings) —
the second group is the shape the review should converge on, since a declared identifier is what
lets an operator raise or silence one case.

Blocked on nothing; it is a consistency pass, and doing it before the error factory becomes a
vocabulary would mean doing it twice.

The review converged the shape: one record per failure, written by `AdapterBase.error()` — silent
for an expected error's release path, the `frameworkPortFailure` identity carrying
`{type} failed in {method}` with the error object itself as the payload, and `$meta` optional so a
socket event can name its method and a caught failure need not. `adapter/server/tcp.ts` was the one
port composing its own line and now calls `this.error(error)`, and the orphan
`frameworkAdapterDispatchFailed` — declared, called from nowhere — is deleted (`blong-dev legacy`
reports 0 in `core/blong-gogo`). A component that knows its case keeps declaring the identifier for
it: that is what `frameworkSlackAuthUnreachable` and its siblings are, and the pass confirmed
nothing reaches for the level API instead.

### T-746 — A capture policy change still needs the port rebuilt

> _2026-11-20 · core/blong-gogo · done · sha256:783d56e5a11d_

The call switch now moves in a running process (log.calls is re-applied by the reload pipeline and
setCallRecording patches it directly), but the other lukaot observability switches do not: capture
policies are snapshotted when the log component is constructed and resolved per adapter instance
when the port is built, so a change to log.capture reaches nothing until that port is rebuilt - and
a log-only config change does not mark any port affected, so nothing rebuilds it.

What it needs is the same shape as D-941: a patch entry on the log component (setCapture, replacing
snapshotCapturePolicies' one-time snapshot with a mutable one), and the reload path asking the
instances that hold a resolved surface to re-resolve it - the capture view is per instance, so the
log cannot swap it alone. Worth doing together with whatever source comes next (an endpoint or the
database), because the two switches will otherwise be driven by different mechanisms and an operator
would have to know which is which.

Done: LukaotLog.setCapture replaces the policy snapshot and the resolver reads it per capture, so
the surfaces ports already hold obey a change immediately; configChanged re-applies log.capture as
well as log.calls, and frameworkCaptureChanged reports the switch. Test asserts one surface built
before the switch acting on both sides of it. Full runtime suite 1299 (1293 pass, 6 skip).

### T-748 — A log tail could stream, if a subscription were a realm method

> _2026-11-21 · core/blong-gogo · done · sha256:84025e294e38_

Explored because the viewer page polls `viewer.entry.find` once a second (`@@D-946`). The
recommended shape is that a subscription is a method of a realm rather than a transport a realm
opens: `viewer.entry.stream` declared like any handler, granted by the same `viewerRead`, in the API
schema, mockable, traced as a flow, and implemented as an async generator that yields the backlog
from `after` and then each record as the adapter receives it. The transport stays the framework's,
selected by a route option beside the existing `rawBody`, `bundle` and `meter`, so the realm never
imports `ws`, never sees a socket and never checks a token.

SSE read through `fetch` is the recommended transport over WebSocket, and the deciding argument is
authentication rather than throughput: `new WebSocket()` and `EventSource` cannot send an
`Authorization` header, so a socket would need the token moved into a cookie or a query string — a
new auth surface, which is what `@@D-946` rejected — while a `fetch` plus `ReadableStream` read
sends the same bearer as every other call. SSE also needs nothing installed, needs no upgrade
handling at the ingress, and a log tail is one-way; `LogViewer` already filters client-side, so a
server-side filter is another request carrying `after`.

What the work would touch: `core/blong-gogo` for the route option, the frame writer, abort on close,
an overflow policy and the flow a subscription mints and ends; `core/blong-browser` for
`remote.stream(method, params)` returning an async iterator (deliberately not folded into
`handler[...]`, whose return type is one value); `tools/blong-log` for `subscribe?` beside `load` in
`LogViewerSource`; `realm/blong-viewer` for a listener set in the store and `viewerEntryStream`; and
one ingress annotation for nginx response buffering.

Two limits to carry into it: the buffer belongs to the one process that receives the records, so a
page served by another replica streams nothing until the store is shared or every replica receives a
copy; and a subscription is a long-lived flow, so it must be ended at disconnect and given a TTL so
a revoked capability takes effect on reconnect.

**Open question, asked in `#blong-ask` because the owner was away:** adopt the stream now over SSE,
adopt it over WebSocket instead, or record this design and keep polling. Nothing is implemented
until that answer arrives.

### T-752 — A schema validation failure answers 500, not 400

> _2026-11-21 · core/blong-gogo · done · sha256:027919d50694_

The gateway answers a failed schema validation with 500 and an unhandled-error record. In the
deployed suite the runbook's own negative call, POST /rpc/access/access/edit with isActive set to
not-a-boolean, is what a reader sees in the login pod as gateway unhandled error with a stack. The
call is deliberate: portalChecks sends a payload no model allows and only requires the body to say
must be boolean, so the run is green while the pod reports a failure that means nothing. The cause
is the validator compiler in core/blong-gogo/src/Gateway.ts: it returns a plain Error from
Value.Check, with no statusCode and no type, so the error handler falls back to 500 and logs at
error level. A bad request should come back as a typed 4xx validation error that the expected-errors
rules can recognise, which also makes the log quiet for a caller's mistake. Changing this changes a
client-visible status code for every suite, so it needs its own change with the framework tests that
pin gateway error shapes, and portalChecks should then assert the status rather than the text.

Fixed: the validator compiler returns a typed gateway.validationFailed (400) carrying validation as
the list of field-and-message pairs the browser's Editor paints, and the problems in its message;
gatewayValidation.ts holds the conversion with its own tests. portalChecks now judges the refusal by
status and type and declares it in expect, so the deployment's log stays quiet. blong-gogo 1392 with
0 failures; blong-int-kustomize 15/15.

### T-754 — MLE seals an absent result as the text undefined

> _2026-11-21 · core/blong-gogo · done · sha256:0d604c824190_

In core/blong-gogo/src/mle.ts, preSerialization serialises where.result and where.error with
reply.serializeInput and seals whatever comes back. With the permissive schema a flow.find uses
(type.Unknown() compiles to an empty schema) fast-json-stringify renders an absent value as the four
characters undefined, so a handler that answers nothing ships a sealed envelope whose payload is not
JSON, and the browser reports a SyntaxError rather than the missing answer. The same defect exists
one layer down and is worth fixing there instead: a plain envelope is built as result: undefined,
JSON.stringify drops the key, and the client's jsonrpc receive refuses a body with no result at all
(jsonrpcEmpty) — so a handler that answers nothing has no valid answer in either shape, and MLE only
makes it unreadable. Answer null on the server (or a typed empty-answer error) for both shapes, with
a test per shape: a route declaring result: type.Unknown() and a handler returning undefined, once
plain and once sealed. Reproduce today with the blong-gateway realm: make a blong.\* read answer
nothing and the observedFlow spec fails with the parse error.

Fixed: gatewayAnswer.jsonRpcAnswer builds the JSON-RPC body with the result coerced by `?? null`, so
an empty answer keeps its key (the client's jsonrpcEmpty is gone) and the MLE hook serialises null
instead of the text undefined. mle.ts carries the same rule for a route that answers nothing on its
own. Two tests in gatewayAnswer.test.ts, one per shape: the body with its key, and the sealing
route's payload reading null rather than undefined. blong-gogo 1392 (1386 pass, 6 skip, 0 fail).

### T-756 — A quiet stream cannot be told from a dead one

> _2026-11-21 · core/blong-gogo · done · sha256:375e08754755_

A subscription to a quiet process tells the reader nothing, and the portal's log page cannot tell
quiet from dead. The sealed binary envelope has no keep-alive: `writeEventStream` writes `: ping`
only for the text envelope, because "a binary reader has no comment frame to skip harmlessly"
(`@@F-808` context), and the frame format has no keepalive flag. The response headers ride with the
first frame, and through the dev proxy they do not reach the browser until the first body byte, so a
page that has just subscribed shows `data-stream="closed"` until something is written — up to the
15s text heartbeat, forever on the binary one. That is what leaves
`realm/blong-viewer/test/viewer.play.ts`'s "the page receives wakes over a stream" red: the spec's
premise (the dev server writes records constantly) is false once the page has loaded, and its first
assertion waits on the call resolving, which waits on a frame that a silent process never writes.

Two repairs, and the choice between them is the user's:

- Give the binary envelope a keepalive. A new frame flag (a frame with no value) that
  `valuesOfFrame` skips, written on the same idle timer the text envelope uses. It flushes the
  headers, so a reader sees the stream open immediately, and it makes quiet distinguishable from
  dead for every binary consumer — the CLI, an agent, a page. Touches
  `core/blong-mle/src/streamFrame.ts` (the flag), `core/blong-gogo/src/gatewayStream.ts` (write it,
  and stop tying the heartbeat to the text envelope), and the readers. A protocol addition, so it
  needs a decision of its own.
- Make the spec write the record it waits for. The premise becomes true rather than assumed: after
  the page opens, the test performs one served call (which writes records), then asserts a wake
  arrives and the stream is open. The product keeps a 15s silence on a quiet process, which is
  defensible for a log tail but leaves the page's own diagnostic weaker than it reads.

Until one is chosen the spec stays red, and the three fixes beneath it (the packet shape in
`loop.ts`, the same packet in the route's `_streamFrames`, and the ten-second http timeout a stream
inherited) stay verified by the tap suites and the framework's 1354 tests.

Done as D-955: the binary envelope carries a keepalive frame (STREAM_FLAG_KEEPALIVE, written at open
and on each idle tick, never sealed, skipped by valuesOfFrame), and writeEventStream no longer ties
the heartbeat to the text envelope. The portal's log page now reports its stream open immediately on
a quiet process, and the browser spec asserts the subscription outlives the five-second fallback
instead of waiting for a record a silent process never writes. Four tests cover it (writer, sealed
route, silent stream, reader), blong-gogo is 1365 with 0 failures, and both packages lint clean.

### T-764 — Declare the Copilot SDK and dispatch its kind

> _2026-11-23 · core/blong-gogo · done · sha256:1cb1317b5707_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

`core/blong-gogo/package.json` gains `@microsoft/copilot-sdk`; `adapter/server/engine.ts` gains a
`case 'copilot'` in `stepOf` and `sessionOf`, `modeOf` defaults it to `native`, `engineCheck` pings
and `engineClose` disconnects. If the install drags an FFI binding into CI that the runner refuses,
stop and record the decision rather than working around it silently.

- verify: `node --run ci-lint` in `core/blong-gogo`, then a realm test run

@microsoft/copilot-sdk ^2.0.1 is a dependency (koffi build allowed in pnpm-config.json); engine.ts
dispatches the kind, defaults it to native, pings in engineCheck and disconnects in engineClose.

### T-765 — Build the session configuration a BYOK account produces

> _2026-11-23 · core/blong-gogo · done · sha256:052062fd0d2a_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

In `src/agent/agentCopilot.ts`, a pure `copilotSessionConfig(account, request)` returning the object
`createSession` takes: `model` from `modelName` (required by BYOK), `github.capi.enabled: false`,
`inference.defaultProvider: 'byok'` with one provider named `byok`, `systemMessage` from the run's
`instructions` in `append` mode, `workingDirectory` from `workspacePath`, and the tool definitions
the adapter can serve. Follow `deepseekOptions` in shape, so the test asserts a spec and not a
runtime.

- verify: `src/agent/agentCopilot.test.ts` asserts the provider block, a missing model and the tools

copilotSessionConfig builds the BYOK spec - capi off, one openai provider named byok, append system
message, workingDirectory - asserted in agentCopilot.test.ts.

### T-766 — Keep one runtime client per endpoint and prove it with a ping

> _2026-11-23 · core/blong-gogo · done · sha256:e07438b887a2_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

A module-level map keyed by `runtimeUrl|token`, `start()` on first use, `ping()` in `engineCheck`
inside a short bound so an unreachable server answers `{reachable: false}` instead of hanging the
claim. Reuse `agentEngineKey` for the token, so a deployment keeps it in a Secret (`@@T-578`).

- verify: the unit test covers the key, and `engine.account.check` on a bad URL returns
  `{reachable: false}`

Clients are cached per endpoint and token and started once; ping is bounded inside
engine.account.check; the token resolves through agentEngineKey. Endpoint and key are unit-tested,
the ping is proven only against a runtime.

### T-767 — Run a ticket as a Copilot session and report what it did

> _2026-11-23 · core/blong-gogo · done · sha256:67838eb1df23_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

`copilotSession(account, request)`: `createSession` when there is no `sessionKey` (with a
deterministic id from the ticket when the request carries one), `resumeSession` when there is;
`sendAndWait` with `timeoutMs`; collect `assistant.message`, `tool.execution_start` and
`tool.execution_complete` into the result's `events`; return
`{text, sessionKey, finishReason, suspended}`.

- verify: the unit test drives a stubbed client through create, resume and a suspension

copilotSession creates or resumes, sends with timeoutMs, collects assistant.message and tool events,
and returns text, sessionKey, finishReason and suspended; the stub test drives create, resume and a
suspension.

### T-768 — Route the runtime's questions back to the realm's tool boundary

> _2026-11-23 · core/blong-gogo · done · sha256:d8001752449b_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

Register `askHuman` through `defineTool` with the realm's JSON schema, and wire
`interaction.onUserInputRequest` to the same function; it dispatches `request.toolDispatch` with the
call and returns the answer text. When the answer carries `{suspended: true}`, return
`{textResultForLlm, resultType: 'failure'}` describing the parked question, `session.abort()`, and
report `suspended` with the prompt id so the realm suspends the session.

- verify: the unit test asserts one dispatch per question and the suspended result shape

askHuman and the runtime's ask_user both dispatch through the request's toolDispatch; a suspended
answer parks the session, aborts the run and reports the prompt id.

### T-769 — Apply the deployment's command switch to the runtime's own tools

> _2026-11-23 · core/blong-gogo · done · sha256:cdd7c7b61a52_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

`permissions.onRequest` approves by default and returns `{kind: 'reject', feedback}` for
`request.kind === 'shell'` when `request.allowShell` is false — the same statement
`workspace.shell.enabled` makes for a step engine.

- verify: the unit test asserts a rejection when `allowShell` is false and approval otherwise

copilotPermissionFor rejects a shell request when allowShell is false and approves otherwise,
asserted in the unit test.

### T-775 — Script a suspending native turn in the sim

> _2026-11-23 · core/blong-gogo · done · sha256:d3c4e214c1d2_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

`IAgentScriptEntry` gains `{suspend: {promptId?: string}}`, and `simSession` reports it as the
result's `suspended` with a `sessionKey`, so the realm's native suspension is exercised without a
runtime, a key or a network. Unit test it beside `agentSim.test.ts`.

- verify: `node --run test` in `core/blong-gogo` (or `blong-dev test` for the package)

IAgentScriptEntry gains a suspend entry carrying the prompt id and the question; simSession reports
it as suspended with a session key, keeps its cursor for the resume and starts over once a dialogue
completes. Asserted in agentSim.test.ts.

### T-776 — Unit-test the Copilot session configuration

> _2026-11-23 · core/blong-gogo · done · sha256:a667482724f2_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

`src/agent/agentCopilot.test.ts`: the provider block and model, the `append` system message, the
working directory, the tool subset, the shell rejection and the suspended result — stubbed client,
no network, mirroring `agentDeepseek.test.ts`.

- verify: the same package test run, with the new file reported

agentCopilot.test.ts asserts the BYOK provider block, the missing model, the append system message,
the working directory, the bridged tool subset, the command switch, create/resume and the suspended
result - 8 tests, 36 assertions.

### T-779 — A producer helper coalesces values into one frame within a time and size window

> _2026-11-24 · core/blong-gogo · done · sha256:2069f6840fef_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

`src/gatewayStream.ts` gains a helper a route wraps its iterable in: it holds values for
`maxWaitMs`, sends them as one batch (the `STREAM_FLAG_BATCH` path `@@D-949` already defines), and
splits a batch whose JSON would cross `STREAM_MAX_FRAME_BYTES` rather than let the writer replace
the stream with an error frame (`@@D-950`). The helper never reorders, and a single value larger
than the cap is refused with the same error the writer would raise, so the failure names the
producer.

- verify: `npx tap --disable-coverage src/gatewayStream.test.ts` in `core/blong-gogo` asserts a
  window, a size split and the oversized-value refusal.

coalesceStream in core/blong-gogo/src/gatewayStream.ts holds values for a window or a count, splits
at the frame cap and refuses a single oversized value; a StreamBatch brand keeps a handler's own
array from being flattened; the encoders may now return several frames so the text envelope keeps
one event per value. 50 assertions in gatewayStream.test.ts, 12 in the socket and reader suites.

### T-781 — A stream test proves values, ordering and abort over a real socket

> _2026-11-24 · core/blong-gogo · done · sha256:25b840aad6e2_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

`gatewayStreamHttp.test.ts` already opens a sealed stream over a socket; extend it with a batched
producer, a resume token and an abort, so the convention decisions 1 and 4 rest on has a test rather
than a comment.

- verify: `npx tap --disable-coverage src/gatewayStreamHttp.test.ts`.

gatewayStreamHttp.test.ts now runs a coalesced, sealed stream over a real socket: two batch frames
arrive in order, the first flagged SEALED|BATCH with its values flattened on the reader side, and
cancelling the body ends the producer (the generator's finally runs). 9 assertions.

### T-782 — The Kafka adapter takes its clients from a factory, so a test drives it without a broker

> _2026-11-24 · core/blong-gogo · done · sha256:7c2569761ef0_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

`adapter/server/kafka.ts` constructs `Kafka.KafkaConsumer`/`Producer` inline in three places. A
`clientFactory` on the adapter config (defaulting to `node-rdkafka`) lets a unit test hand over a
stand-in, which is the only way to assert the offset arithmetic and the assign call without a
cluster.

- verify: `npx tap --disable-coverage src/adapter/server/kafka.test.ts` with a fake factory.

IConfig.clientFactory, IKafkaClients/Consumer/Producer/Admin plus nodeRdkafkaClients;
readTopicMessages takes the factory. kafka.test.ts: 9 tests, 34 assertions over stand-ins.

### T-783 — {ns}.topic.offsets reports a topic's partitions and watermarks

> _2026-11-24 · core/blong-gogo · done · sha256:feff054e2b0a_

The operation answers `{partitions: [{partition, low, high}]}` from the topic's metadata and
`queryWatermarkOffsets`, so a route can compute a tail for every partition it needs. It deliberately
does not map a key to a partition: the adapter leaves librdkafka's default partitioner in place, so
a key's partition is a fact only a delivery report carries (`D-996`), and a recomputed hash would
point a reader at another session's events.

Verify with a unit test over the fake factory: the metadata call, the watermark map, and that no
partition is claimed for a key.

Done: `topicOffsets` reads the partition ids oldest first, then a watermark per partition, and
answers `{topic, partitions: [...]}` with exactly those three fields. A consumer needs a `group.id`
even when it never subscribes; without one `connect()` never answers `ready` (`F-830`).

### T-784 — `{ns}.topic.create` makes a topic with the partitions and retention it is asked for

> _2026-11-24 · core/blong-gogo · done · sha256:fcfa2fbf0e38_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

The performance group needs 12 partitions and every integration run wants a topic of its own; broker
auto-create answers both with one partition and an unset retention. The op takes
`{topic, partitions, retentionMs, cleanupPolicy}` and is idempotent — a topic that already has that
shape is a success, one with a different shape is reported rather than reshaped.

- verify: unit test over the fake factory asserts the create call's arguments and that a second
  identical call succeeds without a second create.

topicCreate asks for {partitions, retention.ms, cleanup.policy}, reports {created, partitions,
matches}. The shape is read before the create, so a second call never reaches the admin API; a
differently shaped topic is reported, not reshaped.

### T-785 — The Kafka adapter refuses a topic outside its own namespace

> _2026-11-24 · core/blong-gogo · done · sha256:87a0493c7539_

The adapter knows the namespace it is attached as (`agent.kafka`, `commander.kafka`), so
`topic.create`, `topic.offsets`, `topic.watch`, `topic.find` and `message.send` each validate that a
topic starts with `<topicPrefix>.<namespace>.` and answer an error naming the prefix otherwise — a
second realm cannot take a name the first one uses (`D-990`). The error is a plain one, deliberately
(`D-997`). `allowForeignTopic: true` is the documented escape, for the integration package whose
broker and topic belong to no realm and for the commander's explorer, both of which read names they
do not own.

- verify: unit tests assert the refusal for `blong.other.thing` on an `agent` adapter and that the
  flag admits a foreign name.

### T-786 — `{ns}.topic.watch` streams a partition from an offset, filtered by key

> _2026-11-24 · core/blong-gogo · done · sha256:cf281d31845b_

An exec operation whose handler is an **async iterable** (so the gateway streams it, `@@D-949`): it
connects an ephemeral consumer per partition it is given, `assign`s `{topic, partition, offset}`,
subscribes `data`, yields messages whose key matches, and disconnects on `$meta.abort`. It must not
join a group, must not commit, and must survive a rebalance-triggering broker event without losing
its assignment.

It takes a list of `{partition, offset}` starts, not one: the route reads the session's recorded
partition when it has one, and every partition's tail when it does not — the fallback `D-996`
describes, since a key's partition cannot be recomputed.

Verify with a unit test over the fake factory: assign-then-yield ordering per partition, the key
filter, and the disconnect on abort.

topicWatch is an async generator: it connects, assigns the given {partition, offset} starts with no
subscription, starts the consume loop, yields the records whose key matches, and disconnects on
$meta.abort or a broker error. Gateway.\_streamFrames now carries stream: true on the meta so a
route forwarding $meta to a port keeps the iterable.

### T-787 — `{ns}.message.send` returns the delivery report

> _2026-11-24 · core/blong-gogo · done · sha256:7283482dfaf6_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

Today a produce is fire-and-forget through the `stream` mode. A session's first event needs the
partition back, so `send` awaits `dr_cb` for the one message it is asked about (an opaque
correlation id, a promise per send) and answers `{partition, offset}`. `linger.ms` stays for the
batches that follow.

- verify: unit test asserts the report resolves the promise and that a broker error rejects it.

messageSend produces with an opaque correlation and dr_cb, awaits the delivery report for that
correlation and answers {topic, partition, offset}; a report with no partition is the send's own,
and a broker error rejects.

### T-788 — One agent telemetry event type, emitted by all four kinds

> _2026-11-24 · core/blong-gogo · done · sha256:52b5773c0375_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

`core/blong/agent.ts` gains `IAgentTelemetryEvent` (`sessionId`, `seq`, `kind`, `payload`, `at`) and
`IAgentSessionRequest.eventDispatch`. `copilotSession` maps the SDK's own events
(`assistant.reasoning_delta`, `assistant.message_delta`, `tool.execution_start`,
`tool.execution_complete`), `deepseekSession` maps the harness's, and the step kinds map
`streamText` parts (`reasoning`, `text-delta`, `tool-call`, `tool-result`). A kind that reports
nothing keeps working: the dispatch is optional.

- verify: `npx tap --disable-coverage src/agent/agentCopilot.test.ts` and the sibling kind tests
  assert the mapped event kinds for a scripted turn.

IAgentTelemetryEvent/IAgentEventDispatch/IAgentEventBatch/AgentTelemetryReport in
core/blong/agent.ts, plus eventDispatch on both request types. copilot maps reasoning/message
deltas, tool calls and state; deepseek maps harness events through an alias table and reports its
answer; sim reports each scripted entry; vercel reads streamText parts; mastra reports its turn
after it answers. 105 assertions across the four kind tests.

### T-789 — The framework batches events before dispatching them to the realm

> _2026-11-24 · core/blong-gogo · done · sha256:9058501840f3_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

The buffering sits in the engine adapter, not in each kind: it collects events for `maxWaitMs` or
`maxEvents`, flushes on either, dispatches one `{sessionId, events}` to the `eventDispatch.method`
the realm named, and flushes what is left when the run ends or is aborted. A flush failure must not
fail the run — telemetry is observability, not the work.

- verify: unit test asserts one dispatch for ten deltas inside the window, a forced flush on the
  size limit and a final flush on completion.

agentTelemetry.ts buffers per call: one dispatch per 75 ms window or 64 events, a final flush in the
finally of stepOf/sessionOf, batches dispatched in order, a failed batch dropped. 17 assertions.

### T-795 — The memory source is a ring per session, with the same read-from-a-token contract

> _2026-11-24 · core/blong-gogo · done · sha256:7960a797a634_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

A small adapter (or a `feed` lib) holding `Map<sessionId, {seq, event}[]>`, bounded, answering "from
this offset" and "wake me when something lands". It is what the Playwright spec drives and what a
machine without a broker names explicitly; nothing selects it because Kafka failed. The Kafka source
and this one answer the same contract, so the suite that asserts it runs against both - the Kafka
half skipping when the broker does not answer.

- verify: unit test asserts the bound, the token arithmetic and the wake; the shared contract suite
  passes against both sources.

Implemented as realm/blong-agent/orchestrator/session/telemetryRing.ts: a bounded ring per session
(5000 events), a tail and an `after` cursor, and a live sequence that ends on abort, with 17
assertions in telemetryRing.test.ts. It lives in the realm until a second realm needs one (D-1005);
the Kafka half of the same contract is the perf group's watch.

### T-870 — Answer issue and comment operations from the github driver

> _2026-12-03 · core/blong-gogo · done · sha256:b434130e02ea_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`adapter/server/github.ts` dispatches on the object as well as the predicate, so `github.issue.add`
(`repos.createIssue`), `github.issue.get`, `github.issue.edit` (`repos.updateIssue` — title, body,
state, labels, assignees), `github.issue.find` (`repos.listForRepo` with `state`/`assignee`/`since`)
and `github.issueComment.add`/`find` sit beside the release operations without colliding on
`get`/`list`/`create`. Reuse `mapGithubError` and the existing `missingParameter` checks. Verify:
`node --test   core/blong-gogo/src/adapter/server/github.test.ts` (Octokit stubbed) covers one call
per operation and a 422.

The driver dispatches on the object: github.issue.add/get/edit/find and github.issueComment.add/find
sit beside the release operations, a declared error is no longer relabelled generic, and
github.test.ts covers one call per operation plus the 422 and a missing parameter.

### T-908 — Pass the issue `status` through the GitHub adapter

> _2026-12-05 · core/blong-gogo · done · sha256:1e0f1f727e1a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`src/adapter/server/github.ts`: add `status?: string` to the issue params and send it in
`issues.create` and `issues.update`; nothing else changes, because the adapter hands the parameters
over untouched and the shape is verified. Keep `state` as it is — the two are separate parameters
and a caller that sends both in one PATCH gets both applied.

- verify: `realm/blong-ticket`'s `test.push` asserts the status the fake received and the fake
  records it from the body.

The GitHub adapter sends status on issues.create and issues.update; blong-gogo ci-lint clean.

### T-913 — Give an engine account a GitHub login and answer it from the account check

> _2026-12-05 · core/blong-gogo · done · sha256:e59c232da4da_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`IAgentEngineAccount.githubLogin?: string`, and `engineAccountCheck` in
`realm/blong-agent/adapter/engine.ts` returns it beside `mode` and `workspaceRoot`. A login is how
the assignee column names a person on the mirror, and the account is what knows which person this
host acts as.

- verify: an agent suite step asserts the check answers the configured login and nothing when the
  account names none.

IAgentEngineAccount carries githubLogin and peakHours; engineCheck answers both and
engine.account.check's route type passes them through.

### T-930 — A five-field cron parser answers the next occurrence in the job's zone

> _2026-12-08 · core/blong-gogo · done · sha256:f56919205a8a_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

`src/orchestrator/common/scheduleCron.ts`: `cronParse`, `cronValidate` and
`cronNext(expression, after, timeZone)` over `*`, `a`, `a-b`, `a-b/n`, `*/n` and comma lists, with
`7` accepted as Sunday. Day-of-month and day-of-week both restricted follow Vixie's OR rule. Names
are refused with a message that names the field. The zone is resolved through
`Intl.DateTimeFormat().formatToParts`, the search walks wall-clock fields with carry (not minute by
minute, so `0 0 29 2 *` stays cheap), and a candidate that does not format back to its own wall time
— a DST gap — is stepped past. A duplicated wall time fires once, at the earlier one.

- verify: `cd core/blong-gogo && node src/orchestrator/common/scheduleCron.test.ts`

cron parser and unit tests pass; no names, Vixie OR, DST cases covered

### T-931 — A missed occurrence is counted in cron steps, not against a process start

> _2026-12-08 · core/blong-gogo · done · sha256:8ec12a798f02_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

`src/orchestrator/common/schedulePlan.ts`: `schedulePlan({record, now, settings})` answers
`{action: 'wait' | 'run' | 'skip', occurrence?, scheduleNextRunAt}`, where a record whose
`scheduleNextRunAt` is in the future waits, one due by a single occurrence runs it, and one due by
several runs once when `scheduleCatchUp` is set and skips to `cronNext(now)` when it is not. Count
steps up to a cap (1000) and treat a longer gap as "many" rather than looping over a year of
minutes. `scheduleNextRunAt: null` answers `skip` with `cronNext(now)`.

- verify: `cd core/blong-gogo && node src/orchestrator/common/schedulePlan.test.ts`

schedulePlan and tests pass; missed occurrences counted in cron steps

### T-932 — The loop runs one pass over the jobs through injected effects

> _2026-12-08 · core/blong-gogo · done · sha256:258960fb6871_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

`src/orchestrator/common/scheduleLoop.ts`: a factory taking
`{settings, state, dispatch, now,   signal, log}` and answering `{tick(), refresh(), stop()}`. It
holds the job list, the per-job in-flight count and the retry instant; it claims, dispatches,
heartbeats until the call settles and completes with the outcome, truncating `resultText` and
`errorText`. A failed dispatch is a `failed` outcome, never a rejected pass; a failed store call is
logged and leaves the schedule running. Everything is drivable with a fake `dispatch` and a fake
clock, which is what the test does — no timer and no adapter.

- verify: `cd core/blong-gogo && node src/orchestrator/common/scheduleLoop.test.ts`

scheduleLoop and tests pass; claim, heartbeat, completion, signals covered

### T-933 — The memory store keeps jobs and outcomes with no database

> _2026-12-08 · core/blong-gogo · done · sha256:0a7d40034992_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

`src/orchestrator/common/scheduleMemory.ts`: an `IScheduleState` over a `Map` — the four methods
answered locally, `job` from settings synthesized into records whose `scheduleId` is the job's name,
claims honoured against a local `scheduleRunningCount` and `scheduleRunningUntil`. This is the mode
a test and a single-process tool use, and it is what proves the port never needs a store.

- verify: `cd core/blong-gogo && node src/orchestrator/common/scheduleMemory.test.ts`

scheduleMemory and tests pass; jobs, outcomes, claims and leases in memory

### T-934 — The schedule port reads its settings and arms one timer

> _2026-12-08 · core/blong-gogo · done · sha256:5461470ac8f8_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

`src/orchestrator/common/schedule.ts`: the factory, its `activation.default` (every default above,
`start: true`, `state: {}`, `job: {}`), `start()` that calls `super.connect()` then `super.start()`
and arms the loop unless `start === false`, `stop()` that clears the handle, and `configChanged()`
that rebuilds the loop instead of leaving the old interval behind. The port exposes `tick`,
`refresh` and `run(name)` on itself so a realm's handlers reach them through `this`, the way
`agentDispatch`'s handlers reach `port.dispatch`. Registered beside `dispatch.ts`: add
`schedule: type.Boolean()` and `schedule: false` to `src/orchestrator/index.ts`, the gate that file
uses for the other bases.

- verify: `cd core/blong-gogo && node --run test`

schedule base registered with config defaults, timer lifecycle and manual verbs

### T-935 — The framework declares a signal for each schedule outcome

> _2026-12-08 · core/blong-gogo · done · sha256:f2e12a40ca05_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

`src/frameworkSignals.ts`: `frameworkScheduleJobStarted`, `frameworkScheduleJobFinished`,
`frameworkScheduleJobFailed`, `frameworkScheduleClaimRefused` (debug), and
`frameworkScheduleRefreshFailed` — the identities `blong-dev log --signal` filters on, so an
operator can tell a job that never ran from one that ran and failed. The loop raises them through
the injected `signal`, and each keeps the sentence the loop would otherwise log.

- verify: `cd core/blong-gogo && node src/orchestrator/common/scheduleLoop.test.ts`

five framework schedule signals declared and raised by the loop

### T-966 — Discover the audit columns and stamp them beside the knex helpers

> _2026-12-10 · core/blong-gogo · done · sha256:3b440fafc509_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

New `core/blong-gogo/src/adapter/schema/knex/audit.ts`, beside `binary.ts` and `datetime.ts`:
`discoverAuditColumns(knex)` reads `INFORMATION_SCHEMA.COLUMNS` once and returns
`table -> {createdAt?, createdBy?, updatedAt?, updatedBy?, legacy: {...}}`, matching the prefixed
suffixes and the bare legacy names; `auditStamp(map, table, mode, $meta, now)` returns the prefixed
values for the mode (`create` = all four, `update` = the updated pair) plus the legacy mirror, with
the actor from `$meta.auth.actorId` and `now` the caller's `qb.fn.now()`. `ready()` calls the
discovery after the schema sync and **before the seed phase** — a seed is the first writer that
needs it and the sync is what creates the columns — and binds
`context.auditStamp(table, mode, $meta, now)` there, which is how a realm's custom db handler
reaches the same function. The binary/date/relations discoveries stay where they are. Unit test in
the same folder.

- verify: `cd core/blong-gogo && node --run ci-test -- src/adapter/schema/knex/audit.test.ts`

Added discoverAuditColumns and auditStamp beside the knex helpers, plus auditUpdateColumns for the
merge conflict branch; unit tests cover discovery, stamping, legacy mirror and actor replacement.

### T-967 — Fill the audit columns in every generic write

> _2026-12-10 · core/blong-gogo · done · sha256:e4595e42c824_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`knex.ts` calls `auditStamp` in `add`, `edit`, `insert`, `update` and `merge`, and on the detail-row
inserts those cases perform, passing `qb.fn.now()` and the map entry for the table; a table absent
from the map is written unchanged. A resource-backed table (`resource: true` in the resolved
options) gets its `core_resource` row stamped in the same transaction instead — `add` and `merge`
already write that row, so the stamp joins the existing statement rather than adding one. `merge`
puts the created pair in the rows and passes `{updatedAt: qb.fn.now(), updatedBy}` to `.merge()`, so
a re-run keeps the created pair. Caller-supplied audit values are overwritten.

- verify: `cd core/blong-gogo && node --run ci-test -- src/adapter/server/knex-audit.test.ts`

Generic add, edit, insert, update and merge plus detail-row inserts stamp the audit map;
resource-backed writes stamp core_resource in the same transaction and merge preserves the created
pair.

### T-968 — Dispatch seeds with the migration actor in $meta

> _2026-12-10 · core/blong-gogo · done · sha256:53bc4f54c7d6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`processSeedAssets` in `knex.ts` calls
`ctx.handle(params, {method, auth: {actorId:   MIGRATION_ACTOR_ID}})` for both `db.asset` and
`dbTest.asset` files, so every seed merge and every seed handler sees the actor. Keep the change to
the two `ctx.handle` calls; the asset parsing and ordering stay as they are.

- verify: `cd core/blong-gogo && node --run ci-test -- src/adapter/server/knex-audit.test.ts`

processSeedAssets dispatches YAML and JSON seed assets with $meta.auth.actorId set to
MIGRATION_ACTOR_ID.

### T-969 — Verify the audit writer across add, edit, merge and update

> _2026-12-10 · core/blong-gogo · done · sha256:b0121a0a7d36_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

A tap test for `adapter/schema/knex/audit.ts` and the adapter: `add` writes all four prefixed
columns; `edit`/`insert`/`update` write the updated pair only; `merge` keeps the created pair on a
second run and advances the updated pair; the timestamps are a `Raw`, not a `Date`; a
caller-supplied actor is replaced; a table absent from the map is untouched; a table with legacy
bare columns gets both; a resource-backed table writes `core_resource` and not the entity row. Use a
discovered map fixture for the helper and one live-DB assertion under the existing knex test
fixture.

- verify: `cd core/blong-gogo && node --run ci-test` — the package's full tap run, which includes
  `src/adapter/schema/knex/audit.test.ts` and `src/adapter/server/knex-audit.test.ts`.

Audit helper and adapter SQL tests cover add, edit, merge, update, actor overwrite and legacy
fallback; live realm tests and generated-procedure tests verify written rows carry the contract.

### T-983 — Verify every seeded schema declares the prefixed contract

> _2026-12-10 · core/blong-gogo · done · sha256:5422a00a71e3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

A test that loads each touched realm's schema module and asserts, for every table a seed merge
writes, that either the table declares the four prefixed columns or its PK is an FK to
`core.resource.resourceId`. It also asserts that no schema declares a bare `createdAt` without the
prefixed twin beside it. The table list is a constant in the test, so a new seed that forgets the
contract fails here rather than in production.

- verify: `cd core/blong-gogo && node --run ci-test -- src/adapter/server/knex-audit.test.ts`

knex-audit.test.ts proves every seeded schema declares the prefixed contract or is resource-backed
and that legacy createdAt has a prefixed twin.

### T-986 — Return the audit columns from the generic read path

> _2026-12-10 · core/blong-gogo · done · sha256:cfbda1db5a69_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`get`, `list` and `find` select the four columns under their prefixed names; for a resource-backed
table they come from the `core_resource` join that `joinResourceNames` already performs, so the
entity table needs no duplicate. While a table still carries its legacy bare column, the select is
`COALESCE(<object>CreatedAt, createdAt)` (and the updated pair), so a reader between the deploy and
the backfill still sees a value. Keep the keys out of the generated validation (the columns are
nullable, so a form may omit them) and out of the gateway's required set.

- verify: `cd core/blong-gogo && node --run ci-test -- src/adapter/server/knex-audit.test.ts`

Generic get and find select the prefixed audit columns with legacy COALESCE fallback, and read
resource-backed rows through the core_resource join.

### T-987 — Verify a written row reads back with its provenance

> _2026-12-10 · core/blong-gogo · done · sha256:6ac8e1ec634a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

Assert that a row written by `add` and then read by `get` returns the same four prefixed values, and
that a resource-backed row returns the values written on `core_resource`; assert a caller cannot
send an audit value and see it returned.

- verify: `cd core/blong-gogo && node --run ci-test -- src/adapter/server/knex-audit.test.ts`

Unit tests cover SQL provenance selection; access migration-user test reads back resource audit
columns, and live procedure and generic writes were verified in the dev databases.

### T-994 — Check a primitive's definition shape in one pure module

> _2026-12-11 · core/blong-gogo · done · sha256:3e2c9021586c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Add `core/blong-gogo/src/definitionCheck.ts` with the `checkModel`/`checkSchema`/
`checkValidation`/`checkApi`/`checkErrorMap`/`checkFactory` functions sketched in
[The runtime check](https://github.com/feasibleone/blong/issues/485#the-runtime-check). Each returns
`Problem[]` (`{kind, severity: 'error' | 'wip', message}`) from the one severity table; nothing in
the module imports the loader or writes a log. Call it from `core/blong-gogo/src/layerProxy.ts` in
the `function:model`, `function:schema`, `function:validation`, `function:api`, `object:schema` and
`function:fixture` cases, after the definition has been awaited, and write the result into
`target.result.problems`.

- verify: `cd core/blong-gogo && node --run test` with unit tests for each checker, including a
  model missing `object`, a schema table that is an array and a `constraints` array

Added definitionCheck.ts with
checkModel/checkSchema/checkValidation/checkApi/checkErrorMap/checkFactory and severity table; wired
into layerProxy.

### T-995 — Skip an inactive layer before it is imported, and record it

> _2026-12-11 · core/blong-gogo · done · sha256:622f928b44e2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

In `core/blong-gogo/src/load.ts`, change `discoverLayerFolders` to take the realm's merged config
and `configNames` and to decide before it pushes a folder: a folder with a truthy config block
loads; otherwise `activationActive` decides, and an inactive folder is not added to `extraChildren`,
so none of its files is imported. Keep the `layer.<platform>.ts` distinction from
[the decision](https://github.com/feasibleone/blong/issues/485#decisions-this-plan-takes) — a custom
export whose keys are not all intents loads as it does today. Record
`skipped: no active intent (not imported)` with the folder's `declared` intents. Gate
`discoverRealmTestMethods` by the same `integration`/`playwright` check the `test` folder uses, so
an isolated realm wrapper does not import `test/test` in a serving intent. This is the
implementation of `T-366`; close it when the task lands.

- verify: a fixture whose inactive layer module throws on import loads without that module running;
  an explicit `--<realm>.<layer>` flag makes it load and the module runs; the ledger names both
  outcomes

discoverLayerFolders now skips inactive folders before import, discoverRealmTestMethods gated by
test intents; fixtures prove skip and explicit activation.

### T-996 — Record each discovered, loaded and skipped layer in a shared ledger

> _2026-12-11 · core/blong-gogo · done · sha256:4173ff825d45_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Add `IDiscoveryReport` (in `core/blong-gogo/src/definitionCheck.ts` or a sibling `discovery.ts`) and
the ledger on the shared `api` in `core/blong-gogo/src/load.ts`, as described in
[The discovery ledger](https://github.com/feasibleone/blong/issues/485#the-discovery-ledger). Record
one outcome in every branch of the child loop and in `discoverLayerFolders`: loaded, no config
block, platform, no active intent (not imported), framework realm disabled, framework intent,
package not declared, already loaded, `.dev` group, missing entry. Record the layer's `declared`
intents and the process's `active` ones, and mark `unexpected` only for an explicit child that
loaded with no active intent. In the browser, record a group the realm's `children` glob or config
does not name — the case `@@F-569` paid for. Hand the completed report to
`core/blong-gogo/src/Registry.ts` through `setDiscovery`, beside `setRealmConfig`.

- verify: a load test over a fixture suite with one inactive layer, one `.dev` group and one
  disabled framework realm asserts the exact `layers` entries and reasons

Added IDiscoveryReport ledger on shared api and Registry, with realm/layer/port outcomes and skip
reasons.

### T-997 — Capture placement and shape problems from the loader into the ledger

> _2026-12-11 · core/blong-gogo · done · sha256:5cdc87693489_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

In `core/blong-gogo/src/Watch.ts` (`_loadHandlers` and `load`), look up `placementProblems()` from
`@feasibleone/blong-lib/placements` for every imported file and add the result to the file's ledger
problems. `Realm.addLayer` collects `result.problems` from each layer and appends them to the
registry's report. Reuse the existing `frameworkSourceEmpty` detection (a default export the loader
cannot classify) so the plain-module case is one problem with a file name rather than a second log
line. Emit each problem through `frameworkConformanceProblem` at warn level as it is collected, and
deduplicate by file+kind+message so a reload does not repeat one.

- verify: a fixture load with a handler at `orchestrator/foo.ts`, a `model()` in `adapter/db` and a
  plain module in `adapter/db` produces three warning records and three ledger entries naming the
  three files

Loader and layerProxy record placement/shape/plain-module problems into the ledger and emit
frameworkConformanceProblem warnings.

### T-998 — Verify the placement vocabulary and ledger match one fixture load

> _2026-12-11 · core/blong-gogo · done · sha256:b99b28b8fc54_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Run the package's tests and lint, then load a fixture suite with the intents the other tasks use.
The assertion is that a layer which the placement table rejects appears once in the ledger's
`problems`, and a layer which the table accepts appears in `layers` with `loaded: true`.

- verify: `cd core/blong-gogo && node --run test && node --run ci-lint`

Added conformance.load.test and definitionCheck.test; gogo tsc/lint clean.

### T-999 — Emit one discovery summary per process from the registry

> _2026-12-11 · core/blong-gogo · done · sha256:919a970252a5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Declare `frameworkDiscoverySummary` in `core/blong-gogo/src/frameworkSignals.ts` with the message
and `method: 'discovery.summary'`, then emit it once in `core/blong-gogo/src/Registry.ts` `start()`
after the `create ports` step, passing the report's arrays as params. Take the realm list from the
ledger's own entries, not from every `modules` key — `modules` also holds the framework components
(`codec`, `adapter`, `orchestrator`). Count ports that were not created because `config === false`
before they are deleted. Emit no record when the summary has already been reported by this process
at the same config version; on a reload that changes the set, emit once at `debug`. Keep the
per-layer `layer.add` debug lines unchanged — the summary is the count beside the per-problem
warnings, not a replacement for them.

- verify: a test loads the fixture twice (unchanged, then with a layer removed) and asserts one
  `info` record at startup and one `debug` record on the change, never one per layer

Declared frameworkDiscoverySummary and emit it once from Registry.start with arrays and skipped
count; reload change emits debug.

### T-1000 — Emit every problem as a warning and fail once, after the summary

> _2026-12-11 · core/blong-gogo · done · sha256:5983029591b4_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Add `conformanceGate(problems, configNames, mode)` beside `Registry.start` as sketched in
[The gate](https://github.com/feasibleone/blong/issues/485#the-gate). It emits
`frameworkConformanceProblem` for every problem that the loader did not already log, then throws one
`ConformanceError` carrying the array and a numbered message when there is an `error`, or a `wip`
outside `dev`. Wire it into `start()` after the summary and before `start ports`, and into the
reload path in `reload` mode, where it logs the aggregate and refuses the change. The temporary
`report` default is removed by the tree-cleanup task, not by a second policy.

- verify: the broken realm logs one warning per problem and the thrown error names all of them in
  one run; the same load under `dev` with only `wip` problems survives; the same load under
  `release` fails; a reload that adds an `error` records the warnings and leaves the process running

Added conformanceGate/ConformanceError: warns all problems then fails once; wired into
Registry.start.

### T-1001 — Expose the discovery report through the registry and the debug endpoint

> _2026-12-11 · core/blong-gogo · done · sha256:5ae3598a623e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Add `discovery?: IDiscoveryReport` to `IRegistryDescription` and return it from
`Registry.describe()` (`core/blong-gogo/src/Registry.ts`, beside `realmConfig`). Add
`GET /api/sys/discovery` in `core/blong-gogo/src/SystemDebug.ts` with the same `auth` config as
`/api/sys/modules`, returning the report. Extend `kukum.tree.find` to include it so a planner reads
the same answer the log has.

- verify: `SystemDebug.test`-style assertion that the route returns the report and that a registry
  with no ledger answers `undefined` rather than throwing

Registry.describe().discovery, /api/sys/discovery and kukum.tree.find carry the report.

### T-1005 — Add the deliberately broken realm and pin the runtime half

> _2026-12-11 · core/blong-gogo · done · sha256:65b0cad72b3d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Add `core/blong-gogo/test/fixture/broken-realm` with one case per failure mode — a handler at
`orchestrator/foo.ts`, a `model()` in `adapter/db`, a `schema()` returning an array, a plain module
in `adapter/db`, a `handlerGroup.ts` at the realm root, and a layer folder whose activation is
`{k8s: true}` and whose module throws on import — plus a `CASES.md` table naming which half sees
each case. Exclude the folder from `tsc` and lint, as kukum's `test/fixture` already is. Add tap
tests beside `definitionCheck.ts` for each checker (accept and reject) and a loader test that starts
the fixture under `integration`: assert one warning per case, the summary's problem count, and one
thrown error whose message lists every case; assert the `{k8s: true}` module never ran; add a
`wip`-only case and assert it survives under `dev` and fails under `integration` and `release`.

- verify: `cd core/blong-gogo && node --run test`

Added broken-realm and wip-realm fixtures, definitionCheck and loader tests pin warnings, aggregate
failure, skip and wip policy.

### T-1021 — Record each adapter's handler-group config in load order

> _2026-12-12 · core/blong-gogo · done · sha256:2f37a7b3fb12_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

`_attachHandlers` (core/blong-gogo/src/Registry.ts) already merges each group's `local.config` into
the adapter's `target.config` in the `adapter` branch. Add a
`#configContributions: Map<object, Map<string, object>>` keyed by the adapter, then by the group id
(`name`, e.g. `sport.db`), inserted in attach order — `Map.set` on an existing key keeps its
position, so a re-attach does not move it. Expose it as `configContributions(port)` and declare it
optional on `IRegistry` (core/blong/types.ts) so implementations stay valid. Do not change the
merge: `schema.tables` stays one flat map for CRUD and dropdown lookups.

- verify: `blong-dev lint --files src/Registry.ts ../blong/types.ts` from core/blong-gogo

Registry records each adapter group's config in #configContributions and answers
configContributions(port); IRegistry declares it optional.

### T-1022 — Order schema tables by realm then by the realm's own numbers

> _2026-12-12 · core/blong-gogo · done · sha256:ae579d2eb4ea_

New `core/blong-gogo/src/adapter/schema/knex/tableOrder.ts` exporting
`orderSchemaTables(tables, contributions)` and `IOrderedSchemaTable`. Walk the contributions in
order and read each `config.schema.tables`; the first appearance of a realm (the group id up to its
first dot) fixes its rank, and a key declared twice belongs to the later contribution. Sort by rank,
then `order` (number or `ISchemaTable.order`, default 0), then the key's position in the merged map;
unclaimed keys rank last and keep today's sort. Replace the inline sort in `ready()`
(core/blong-gogo/src/adapter/server/knex.ts) with the helper; resolve each entry with
`resolveTableSpec` once into a `resolved` list, and let `tableDefs`, the constraint pass, the
warning and both progress totals read that list in order. Log the ordered names once at `debug` so a
dev run can show the sequence. Update the `order` and `schema.tables` JSDoc in
`src/adapter/schema/knex/types.ts` to say the number is local to the realm and the realm's position
in the suite's children decides between realms, citing the decision id this plan creates.

- verify: `blong-dev lint --files` on `tableOrder.ts`, `server/knex.ts` and `schema/knex/types.ts`

### T-1023 — Warn when a foreign key crosses into a realm listed later

> _2026-12-12 · core/blong-gogo · done · sha256:cb62a054c4bb_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

`ready()` resolves the ordered entries once — `resolveTableSpec` already returns the definition the
table pass needs — and `misorderedForeignKeys(resolved)` reduces every
`definition.constraints.foreign` value to its target table (a string `subject.object.column` or
`{references}`), looks it up among the resolved entries, and returns
`{table, realm, target, targetRealm}` when both are claimed, the realms differ and the target's rank
is greater. In `ready()` log one `warn` per record in the style of `logKnexConnectionEvent`, naming
both realms and the fix ("list `<targetRealm>` before `<realm>` in the suite's children"); never
fail the sync and never report a same-realm target.

- verify: covered by `tableOrder.test.ts` in the next task;
  `blong-dev lint --files src/adapter/schema/knex/tableOrder.ts src/adapter/server/knex.ts`

misorderedForeignKeys reports a target in a later realm and ready() logs one warn per pair without
failing the sync.

### T-1024 — Prove tables are ordered realm-major and stable inside a realm

> _2026-12-12 · core/blong-gogo · done · sha256:122543a5c099_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

Add `core/blong-gogo/src/adapter/schema/knex/tableOrder.test.ts` (tap). Cases: two realms both
numbered 360/370 stay realm-major; a repeated number inside a realm keeps declaration order; a table
no contribution claims follows every realm in its own `order`; a key declared by two realms is
attributed to the later one; contribution order, not the merged map's insertion order, decides the
rank.

- verify: `blong-dev test "src/adapter/schema/knex/tableOrder.test.ts"` from core/blong-gogo

tableOrder.test.ts pins realm-major ordering, repeated numbers, unclaimed keys and contribution
order.

### T-1025 — Prove the contribution map keeps load order and ignores non-adapters

> _2026-12-12 · core/blong-gogo · done · sha256:7f4cea80d23e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

Add `core/blong-gogo/src/registry.configContributions.test.ts`, building the `Registry` with the
stub components `registry.lib.test.ts` uses. Register two `.db` methods that set `local.config`,
call `_attachHandlers({config: {}}, [/\.db$/], true)` and assert the map's keys are in registration
order; assert a non-adapter attach records nothing; assert re-attaching the same group keeps its
position.

- verify: `blong-dev test "src/registry.configContributions.test.ts"` from core/blong-gogo

registry.configContributions.test.ts pins attach order, non-adapter silence and re-attach stability.

### T-1026 — Prove a misordered cross-realm foreign key is reported

> _2026-12-12 · core/blong-gogo · done · sha256:704835439fd3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

Add to `tableOrder.test.ts`: a target in a later realm is reported with both realms; an earlier
target, a same-realm target whose local order is later, and a target no realm claims are all silent.

- verify: `blong-dev test "src/adapter/schema/knex/tableOrder.test.ts"` from core/blong-gogo

tableOrder.test.ts covers later-realm reporting and the silent earlier, same-realm and unclaimed
cases.

### T-1027 — Verify the ordering changes with the blong-gogo tests and lint

> _2026-12-12 · core/blong-gogo · done · sha256:afabec07a34c_

Run the two new test files and lint every file the group touched, from core/blong-gogo. This is the
group's definition of done; it proves the seam, the ordering and the warning together.

- verify: `blong-dev test` on `tableOrder.test.ts` and `registry.configContributions.test.ts`
- verify: `blong-dev lint --files` on the touched gogo files and `../blong/types.ts`

### T-1066 — Add the process metric registry as a framework component

> _2026-12-12 · core/blong-gogo · done · sha256:444b6c0c763a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/503).

New `core/blong-gogo/src/Metrics.ts`, an `Internal` subclass like `SystemDebug`: the config of §2,
the resolution of the process tags (`resolveTags(config, env)` — nothing when
`KUBERNETES_SERVICE_HOST` or `BLONG_NAMESPACE` is set, the configured set otherwise), the single
registry instance, and `forAdapter({realm, adapter, type})` answering the facade an adapter holds.
`load.ts` gains the item in the infrastructure list — `{name: 'metrics', deps: ['log']}` — and
`rpcServer` takes a dependency on it. Add `metrics: {}` to the framework `default` block beside
`systemDebug`, and `capture`/`ring` to the `dev` block so a dev run shapes history without a config
file.

- verify: `cd core/blong-gogo && blong-dev test` — `src/Metrics.test.ts` asserts the tags resolve to
  nothing in a pod and to the configured set outside one, that a component with `enabled: false`
  registers nothing, and that two adapters registering `calls` share one family.

Added core/blong-gogo/src/Metrics.ts component with resolveTags, config, forAdapter facades,
disabled mode and load.ts wiring; Metrics.test.ts covers tags/pod, disabled and shared family.

### T-1068 — Measure calls, latency, concurrency and errors in the base adapter

> _2026-12-12 · core/blong-gogo · done · sha256:37abfb5968a4_

In `AdapterBase.init()` build the facade once, from
`this._api.metrics?.forAdapter({realm, adapter, type})` — realm is the first segment of `config.id`,
adapter the whole id, type the `portType` the class already resolves. The facade turns those into
the `r`/`a`/`t` labels once, so a call site names only what changed. Then `handle()` counts one
`calls` (label `m`, and the `*` aggregate) and one `latency` observe around `run()`, and moves
`in_flight` up before and down in a `finally` — a `finally`, so a thrower still decrements.
`error()` increments `errors` with `{m: method, e: error.type}` plus the `*` aggregate; it is
already the port's single writer, so nothing else needs a hook. Of the predefined set that is
everything but bytes, which the transport answers. `handle()` is the one place that sees every
inbound call — the loop calls it, and a socket path calls it too — so a single hook covers both
directions the request names.

- verify: `cd core/blong-gogo && blong-dev test` — extend `src/AdapterBase.test.ts` with a test that
  one `handle({}, $meta)` moves `calls` by one, observes one latency, leaves `in_flight` at zero
  after it returns, and still leaves it at zero when the handler throws; plus one that `error()`
  counts `{m, e}` and `{m, e: '*'}`.

AdapterBase builds metrics facade in init and measures calls/latency/in_flight/errors with m/e *
aggregates in handle() and error(); AdapterBase.test.ts covers call, thrower and error paths.

### T-1069 — Count bytes in and out from the adapter loop

> _2026-12-12 · core/blong-gogo · done · sha256:a6ee3963a40f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/503).

`loop.ts` already calls `adapter.bytesSent?.()` and `adapter.bytesReceived?.()` at the two places
that see a frame — inside `if (adapter.imported.pack)` and `if (adapter.imported.unpack)`, which is
exactly the packed, length-prefixed transport. `AdapterBase` implements both to add to `bytes` with
`{o: 'in'|'out'}` and the `*` method aggregate. A transport whose frames are not packed, or that
sees its bytes inside an SDK (an HTTP adapter), calls `this.metrics.bytes.inc(n, {o})` itself —
which is the "specialised adapters update the bytes" the request asks for, and why the base hook is
not the whole story.

- verify: `cd core/blong-gogo && blong-dev test` — a test calling both hooks asserts the two
  directions and their `*` aggregate; the tcp test in Group 3 proves the loop calls them.

AdapterBase.bytesSent/bytesReceived add bytes with o direction and m=* aggregate; tested in
AdapterBase.test.ts and tcp round trip.

### T-1070 — Register the tcp adapter's connection gauge from its startup handler

> _2026-12-12 · core/blong-gogo · done · sha256:d9934431258b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/503).

This is the extension path the request describes, and the smallest true example of it:
`src/adapter/server/tcp.ts` registers `connections` (a gauge) in `start` and moves it in
`connect`/`disconnect`, so a process reports how many sockets it holds. It goes through
`this.metrics.gauge('connections')` — the adapter instance's own facade, which is what "the adapter
exposes the functions to update" means — and needs no new plumbing.

- verify: `cd core/blong-gogo && blong-dev test` — the tcp test asserts the gauge reads the number
  of live sockets after two connects and one disconnect.

tcp adapter registers connections gauge in start and updates it on connect/close/drop;
tcp.metrics.test.ts asserts two connects and one disconnect.

### T-1071 — Serve /metrics and /metrics/history on the private API server

> _2026-12-12 · core/blong-gogo · done · sha256:00b15ff9b72a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/503).

`RpcServer` takes `metrics` in its constructor api and registers two `GET` routes beside its
`POST /rpc/...` ones: `${routePrefix}` answering `text/plain; version=0.0.4` with
`render(registry, {tags, delta: q.delta === '1'})` and an `x-blong-metrics-seq` header, and
`${routePrefix}/history` answering `application/json` with `registry.history()`. Both routes carry
`config: {auth: false}` like the gateway's own probes, and the registration is skipped when
`metrics.enabled` is false, so a process can keep the port for its private API only.

- verify: `cd core/blong-gogo && blong-dev test` — `src/RpcServer.metrics.test.ts` starts the server
  on port 0, calls both routes, asserts the content types, one `# TYPE` line per registered family,
  a `?delta=1` second call that is shorter than the first, and the JSON shape of the history.

RpcServer serves GET /metrics (text/plain 0.0.4, x-blong-metrics-seq, ?delta=1) and GET
/metrics/history JSON with auth false; RpcServer.metrics.test.ts covers both routes.

### T-1072 — Register request metrics on the gateway and RPC fastify servers

> _2026-12-12 · core/blong-gogo · done · sha256:47ed4d4586dd_

Planned in [the plan](https://github.com/feasibleone/blong/issues/503).

Both instances get an `onRequest`/`onResponse` pair calling a shared helper
(`src/requestMetrics.ts`, so the two do not drift): `requests` (labels `m` = the route url, `c` =
the status), `request_latency` observed from the request start, and `request_in_flight` moved around
the reply. The label is the _route_ url rather than the raw url — a fastify route is already a
bounded set, and a raw url with an id in it is the cardinality trap the cap in Group 1 is there to
catch.

- verify: `cd core/blong-gogo && blong-dev test` — a test injects one request into a gateway
  instance and asserts `requests`, `request_latency` and that `request_in_flight` returns to zero.

Added shared requestMetrics.ts onRequest/onResponse helper wired into Gateway and RpcServer;
Gateway.metrics.test.ts covers requests, request_latency and zero in-flight.

### T-1073 — Register the node.js process metrics

> _2026-12-12 · core/blong-gogo · done · sha256:921ebb676590_

New `src/processMetrics.ts`, called by `Metrics.init()`: `node.uptime`, `node.memory`
(`kind = rss|heapUsed|heapTotal|external`), `node.cpu` (seconds, from `process.cpuUsage()`),
`node.event_loop_lag` (from `perf_hooks.monitorEventLoopLag`, one monitor at 1 s, `unref()`ed) and
`node.handles`, each registered as a gauge with a reader. This is the "important process metrics"
half of the requirement. The reader shape is what keeps them free of a timer of their own: a value
is taken when somebody reads it — a scrape, or a capture when a ring is configured — so a metric
that nobody reads costs nothing, and a process with no ring pays for a scrape and nothing else.

- verify: `cd core/blong-gogo && blong-dev test` — a test asserts each family appears in the
  rendered output with a numeric value, and that no timer is created while `enabled: false`.

Added processMetrics.ts reader-backed gauges for uptime, memory kinds, CPU, event-loop lag and
handles; Metrics.test.ts asserts numeric node families, disabled mode registers nothing.

### T-1074 — Prove the tcp adapter's byte counters with a socket round trip

> _2026-12-12 · core/blong-gogo · done · sha256:acb119d44e14_

Planned in [the plan](https://github.com/feasibleone/blong/issues/503).

A test that starts `src/adapter/server/tcp.ts` on port 0 with a minimal codec, connects a second
socket, sends one frame and asserts `blong_bytes_total{o="out"}` and `blong_bytes_total{o="in"}`
moved on both sides and that `msgSent`/`msgReceived` were called (they are the packet counts the
loop already reports). This is the "easy to implement and easy to test" property the request relies
on, and it is what proves the loop's two hooks reach the counters.

- verify: `cd core/blong-gogo && blong-dev test` — the new `src/adapter/server/tcp.metrics.test.ts`
  is green and fails if either hook is removed.

Added tcp.metrics.test.ts socket round trip proving bytes out/in counters and msgSent/msgReceived on
both sides.

### T-1075 — Verify blong-gogo's metrics surface passes tap and lint

> _2026-12-12 · core/blong-gogo · done · sha256:2bf726411313_

Planned in [the plan](https://github.com/feasibleone/blong/issues/503).

The group's definition of done: every new module covered, the suites green, the type graph clean.

- verify: `cd core/blong-gogo && blong-dev test && blong-dev lint`

core/blong-gogo blong-dev test (2054 pass, 6 skip) and blong-dev lint on changed files are green.

### T-1158 — Read a Copilot runtime session's events through the SDK

> _2026-12-14 · core/blong-gogo · done · sha256:8be37a395917_

Add `copilotSessionEvents(account, engineSessionId)` beside `copilotSession` in
`core/blong-gogo/src/agent/agentCopilot.ts` (lazily loaded, same `clientOf` and `sessions` map). If
the session is open, call `getEvents()`; otherwise `client.resumeSession(id, config)` with the
account's session config, call `getEvents()`, and disconnect only that session — never send a prompt
and never delete. Raise a clear error for an unknown session or an unreachable runtime. Expose it as
engine adapter method `engineEvents` in `engine.ts` and a new handler file
`adapter/server/engine/engineSessionEvents.ts` exporting `engineSessionEvents`
(`engine.session.events`, params `{account, engineSessionId}`, result `{events}`). Test with the
existing SDK/client stubs in `agentCopilot.test.ts` (open-session reuse, resume+getEvents+
disconnect, no prompt sent, error path) and add a guarded real-runtime assertion in
`server/test/test/testAgentCopilot.ts` after the existing run: export returns events with the
assistant message and does not append a new event to the session.

- verify: `cd core/blong-gogo && node --run ci-test`
- verify: `blong-dev lint --files` `core/blong-gogo/src/agent/agentCopilot.ts`
  `core/blong-gogo/src/adapter/server/engine/engineSessionEvents.ts`

copilotSessionEvents, engineEvents, engine.session.events handler and SDK/real-runtime tests;
blong-gogo ci-test pass

### T-1206 — Annotate gateway auth and MLE hooks as non-route handlers for CodeQL

> _2026-12-17 · core/blong-gogo · done · sha256:077a8ffbf937_

Fix the 2 `js/missing-rate-limiting` findings at `core/blong-gogo/src/jwt.ts` (lines 194-204) and
`core/blong-gogo/src/mle.ts` (lines 101-176) with inline
`// codeql[js/missing-rate-limiting] -- fastify preValidation hook, not a route` comments on the
flagged hook callbacks (state that rate limiting belongs to the API gateway boundary). Do not add a
rate-limit plugin to the hooks. Record the deferred in-process limiter as a memory todo for
`core/blong-gogo` during this task.

- verify: `cd core/blong-gogo && blong-dev test`
- verify: local CodeQL reports no `js/missing-rate-limiting` alerts in `jwt.ts`/`mle.ts`

Annotated fastify preValidation hooks with codeql suppression and recorded deferred rate limiter
todo T-1338; blong-gogo tests pass.

### T-1269 — Serve Swagger UI under each namespace's `/documentation/<namespace>` path

> _2026-12-17 · core/blong-gogo · done · sha256:978304ff9738_

In `Gateway.route`/`Gateway.start`, collect the distinct namespaces from the routed validations (the
first dotted segment of every non-wildcard method) and pass them to the swagger plugin. In
`swagger.ts`, keep the default `/documentation` registration and register an encapsulated child
Fastify plugin for each namespace at `/documentation/<namespace>` using the same `swaggerUi` options
and generator spec; verify the alias serves the UI HTML, `/json`, and static assets, not a second
spec. Unknown namespaces must continue to answer 404. Assert that `isPublic` allows the alias
without a session and that the default `/documentation` response is unchanged. This is the shape the
kustomize ingress paths rely on and it must not depend on layers or config beyond the validations
already present at gateway start.

- verify: `cd core/blong-gogo && blong-dev test`

swagger.ts registers an encapsulated swagger-ui plugin per routed namespace under
`/documentation/<namespace>`; Gateway.route collects namespaces via namespacesOf and passes them to
swagger; test pins HTML/json/assets, unknown 404 and isPublic

### T-1283 — Record each realm's package version in the registry

> _2026-12-17 · core/blong-gogo · done · sha256:675bac643865_

Planned in [the plan](https://github.com/feasibleone/blong/issues/542).

`Registry.describe()` currently exposes only the suite package (`pkg`), so the kustomize plan cannot
show the package version of the realm a namespace is served from. Extend the loader and registry
description to record each loaded realm's `package.json` version by realm name (`realmPkg` or
`realmVersion`), reading `mod.pkg` where the loader already resolves it. Add it to
`IRegistryDescription` in `core/blong/types.ts`, `Registry.ts` (`describe()` and a setter fed by
`load.ts`), and expose `realmPkg` through `IDescribeCapable`/`IRegistryView` in
`realm/blong-kustomize/plan.ts`. A realm without a readable manifest reports no version rather than
a suite fallback. Add tests in `core/blong-gogo` asserting the per-realm versions for a loaded suite
and the suite package staying separate.

- verify: `cd core/blong-gogo && blong-dev test`

IRegistryDescription.realmPkg and IRegistry.setRealmPackages added; load.ts records each realm's
mod.pkg by name separate from the suite pkg; Registry.describe exposes realmPkg; kustomize
IDescribeCapable/IRegistryView expose realmPkg; tests cover distinct realm/suite versions and
missing manifest

### T-1322 — Compile chained knex statements into a MySQL procedure body

> _2026-12-18 · core/blong-gogo · done · sha256:32fe3c2b09f7_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

Add `src/adapter/schema/knex/procedure.ts` with the recording query builder and deterministic MySQL
serializer. The builder accepts `IN` parameter declarations, `JSON_TABLE` derived sources (alias,
JSON path, typed columns and presence columns), chained statement operations compiled through
`toSQL()` with safe literal handling, and a procedure wrapper emitting `CREATE PROCEDURE`, a
`START TRANSACTION`, `COMMIT`, and the `DECLARE EXIT HANDLER FOR SQLEXCEPTION` rollback path. Reuse
`binary.ts`/`datetime.ts`/`utils.ts` codecs rather than duplicating value mapping. Keep all output
deterministic (no timestamps, stable ordering).

- verify: `cd core/blong-gogo && blong-dev test "src/adapter/schema/knex/procedure.test.ts"`

Added ProcedureBuilder and deterministic MySQL serializer in adapter/schema/knex/procedure.ts;
procedure.test.ts covers literals, bindings, chaining and compilation (54 pass).

### T-1323 — Emit metadata and data resultset pairs with a reserved error pair

> _2026-12-18 · core/blong-gogo · done · sha256:d92ec3b7f894_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

Add the resultset declaration and reader in `procedure.ts` (and export the reserved error name
constant). The compiler emits for each named resultset an odd single-row metadata resultset naming
the next resultset plus details JSON, followed by the even data resultset; an error rollback pair
uses the reserved `__error` name and `{errorName, errorMessage, errorDetails}` columns. The reader
normalizes the mysql2/knex `CALL` result shape into `{metadata, data}[]`, detects the reserved error
pair, discards partial pairs and surfaces the error row for typed mapping. Add unit fixtures for one
pair, empty data rows, several pairs, and an error pair after partial metadata.

- verify: `cd core/blong-gogo && blong-dev test "src/adapter/schema/knex/procedure.test.ts"`

Added metadata/data resultset pairs, reserved __error pair and collect/read/assert helpers;
procedure.test.ts covers normalization, error discard and trailing-null fields.

### T-1324 — Expose procedure building and ad-hoc execution on wrapped knex

> _2026-12-18 · core/blong-gogo · done · sha256:835fe73a88db_

Expose the procedure chain builder through `wrapKnex`/the knex schema module so adapter code and
custom callers can build and run a sequence without importing knex directly. Add the ad-hoc helper
that generates a unique safe random procedure name, creates it, calls it, reads the resultset pairs
and drops it in `finally` (success and error paths). Document that DDL implicitly commits so ad-hoc
procedures cannot wrap an existing caller transaction. Extend `json.test.ts`/new tests to prove
existing query/transaction wrapping is unchanged.

- verify: `cd core/blong-gogo && blong-dev test "src/adapter/schema/knex/*.test.ts"`

wrapKnex now exposes procedure, callProcedure and adhocProcedure; json.test.ts verifies wrapped
access and procedure.test.ts verifies ad-hoc create/call/drop cleanup.

### T-1327 — Generate multi-crud procedure SQL from a model and table schemas

> _2026-12-18 · core/blong-gogo · done · sha256:0fdd77fa451d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

Add `src/adapter/schema/knex/multiCrud.ts`. Given a model (`subject`, `object`, `keyField`, verified
`details`) and the resolved table schema map, build the `_<subject>_<object>MultiCrud` procedure for
`get`/`add`/`edit` using the chain builder: main row plus each detail's `added`/`edited`/`deleted`
`JSON_TABLE` sources, host key/FK scoping on writes, column filtering, presence-aware edits, schema
defaults on inserts, binary/date handling, read-back selects and metadata/data pairs in
main-then-details order. For resource-backed main tables, `nameColumn` models and models declaring
`edges`, emit calls to the `_core_*` helper procedures instead of inlining `core_*` writes; detail
tables carry no core bookkeeping. Reuse phase-2 detail verification rules and throw a clear
migration error when an opted-in model's table or FK does not match. Add golden unit tests for an
athlete-like model with participation, campaign and qualification details, multiple details,
resource-backed/edge-bearing models calling the helpers, binary/date columns, empty envelopes and
misconfigured details.

- verify: `cd core/blong-gogo && blong-dev test "src/adapter/schema/knex/multiCrud.test.ts"`

Added model-driven multiCrud.ts generator resolving main/detail tables and building JSON_TABLE
get/add/edit procedure; multiCrud.test.ts covers golden SQL, determinism, core helpers and
misconfiguration errors.

### T-1328 — Record loaded handler source paths for generated procedure files

> _2026-12-18 · core/blong-gogo · done · sha256:255e78cadd47_

Record the source file path of each loaded model/handler module in the server loader (`Watch.ts` ->
`layerProxy.ts` -> adapter `createHandlers`) through a shared metadata symbol, and pass it with the
model factory into the knex adapter's model collection. The procedure generator needs the model
file's directory to place `<procedureName>.sql` beside the model; the path must survive hot
reload/replaceHandlers without polluting handler names or JSON output. Add a loader/registry unit
test asserting a loaded model factory carries its source path and the adapter can read it.

- verify: `cd core/blong-gogo && blong-dev test "src/Watch*.test.ts"`

Watch attaches withSource metadata and layerProxy preserves source into createHandlers;
Watch.test.ts covers source propagation.

### T-1330 — Generate, write and sync model procedures during schema sync

> _2026-12-18 · core/blong-gogo · done · sha256:ef1a829f6da7_

In `src/adapter/server/knex.ts`, collect opt-in models from the adapter's `createHandlers`
`kind: 'model'` path (storing their specs and source paths on the adapter context, updating on
reload), then in `ready()` schema sync after tables and constraints generate their procedures from
the resolved table definitions and pass them to `schemaProcedureSyncImpl` alongside folder/inline
procedures, keeping core helper procedures (`_core_*`) ahead of generated model procedures in the
sync list. Write the deterministic `.sql` beside the model when the source path is known and
writable and content differs; skip writing (but still sync generated SQL) where the source is not
writable. Outside schema sync (release/microservice), build the same model-to-procedure map and
verify procedures exist, warning and falling back if missing. Cover
generation/file-write/idempotency and missing-procedure fallback in tests.

- verify: `cd core/blong-gogo && blong-dev test "src/adapter/server/knex*.test.ts"`

knex.ts schema sync orders core helpers before generated model procedures, writes deterministic
tracked .sql artifacts and syncs procedures, with release fallback verification; knex-models.test.ts
covers collection/artifact/fallback.

### T-1331 — Route generic multi-crud through an opted-in model's procedure

> _2026-12-18 · core/blong-gogo · done · sha256:30044350ab61_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

In the knex adapter's generic `exec`, add the procedure path for `get`/`add`/`edit` when the target
model opted in and its procedure is available: prepare the same server-owned payload (key
generation, FK stamping, schema column filtering, binary/date encoding), `CALL` the procedure on the
top-level query builder outside any outer transaction, parse the resultset pairs into the aggregate
`{main, detail…}` response, and map the reserved error pair to typed knex errors. Leave non-opted-in
models and existing legacy detail/transaction paths unchanged, and never invoke the procedure from
inside a caller transaction. Add unit tests using a fake query builder/CALL result for payload
normalization, pair assembly and error mapping, plus a regression assertion for the non-opted path.

- verify: `cd core/blong-gogo && blong-dev test "src/adapter/server/knex*.test.ts"`

Generic get/add/edit routes opted-in models through the generated procedure via multiCrudExec
payload preparation, CALL execution and response/error assembly; multiCrudExec.test.ts covers
payloads, CALLs and error mapping.

### T-1408 — Keep Watch and typebox-codegen out of the browser bundle

> _2026-12-20 · core/blong-gogo · done · sha256:5abc8b4a0c98_

Planned in [the plan](https://github.com/feasibleone/blong/issues/567).

Adjust `core/blong-gogo/src/load.ts` so the shared platform map does not construct the `watch` item
for `rootKind === 'browser'` (and the browser registry dependency list does not require it), keeping
`Watch.ts` reachable only on the server. Make `Watch.ts`'s dynamic import of
`@sinclair/typebox-codegen` opaque to the bundler (build the specifier from parts rather than a
foldable `const`), matching the `allurePackage` pattern in `src/chain.ts` (F-195/F-197). Add
`Watch.ts`/`typebox-codegen` to the `SERVER_ONLY` list in
`core/blong-browser/src/browserBundle.test.ts` so its removal is locked by a test. A browser boot
must still validate the config that names the watch block if it appears in a suite manifest.

- verify: `cd core/blong-gogo && blong-dev test`; rebuild sport and agent
  (`cd realm/blong-sport && npm run build`, `cd realm/blong-agent && npm run build`) and assert no
  `typebox-codegen-*` or `Watch-*` asset exists in either `dist/assets`

Removed watch from the browser platform (kept on server transport for tap), extracted browser-safe
LayerLoader and opaque Watch import, and verified portal builds contain no Watch or typebox-codegen
assets; gogo tests pass.

### T-1424 — Compute unknown config keys directly and drop TypeBox false-schema errors

> _2026-12-20 · core/blong-gogo · done · sha256:93cb75d52b67_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573).

In `core/blong-gogo/src/configValidation.ts`, detect unknown top-level keys by comparing the block's
own enumerable keys against `Object.keys(schema.properties)` instead of parsing the
`additionalProperties` error, preserving the `onlyUnknownKeys` filter for callers that still use it.
Filter out `Value.Errors` entries produced by a false schema (`keyword: 'boolean'` with `schemaPath`
ending in `/additionalProperties`, and the nested equivalents) while keeping type errors and
explicit `explain` messages. Keep nested objects open and `required` ignored per `D-547`/`T-340`.
Verify from `core/blong-gogo` with `blong-dev test src/configValidation.test.ts`.

validateConfigBlock computes unknown keys from block and composed properties, drops TypeBox 1.4
false-schema errors, retains onlyUnknownKeys.

### T-1425 — Resolve `?` config keys only for present, active components

> _2026-12-20 · core/blong-gogo · done · sha256:67ba768a5256_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573).

Add a shared optional-key resolver in `core/blong-gogo/src/configValidation.ts` (or a small sibling
module) that parses `name?`, detects active components from a supplied set, rejects an object
holding both `name` and `name?` at the same level (returning an issue naming both keys and the
level), merges optional under explicit only when they came from different sources
(`merge({}, optional, explicit)`), and drops optional keys for absent components. Wire it into
`load.ts` child resolution for realms/layers/framework children, into `childBlockOf` for reload
snapshots, and into `AdapterBase.init`/`layerProxy` config slices for adapter and orchestrator
ports. Make validation run on the resolved view while leaving raw snapshots reusable by reload.
Verify from `core/blong-gogo` with `blong-dev test src/configValidation.test.ts`.

Added per-source optional-key pair checker and resolver; wired into load child resolution,
childBlockOf, layerProxy slices and validation. Raw snapshots stay intact.

### T-1426 — Reject `name` and `name?` in the same configuration source

> _2026-12-20 · core/blong-gogo · done · sha256:79251690b8bd_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573).

Detect the contradictory pair before merge, where provenance still exists: add a recursive
per-source check in `core/blong-config/index.ts` (and call it for source config blocks and loader
parameters in `load.ts`/`ConfigRuntime.ts`) that rejects any object containing a key `k` and its
optional sibling `k?`, naming the source, dotted path and both keys. The check runs at startup and
on reload candidates. Ensure this is distinct from the resolver's cross-source merge, so `agent:` in
a realm's source and `agent?:` in `.blong_devrc` remain valid while `agent:` and `agent?:` in the
same file fail. Verify from `core/blong-gogo` with
`blong-dev test src/configValidation.test.ts src/configValidation.load.test.ts`.

blong-config records and checks each rc file and source before merge; ConfigRuntime and load check
source blocks and root loader parameters recursively.

### T-1427 — Judge every config key at the platform root, with `?` as the shared-rc opt-in

> _2026-12-20 · core/blong-gogo · done · sha256:aef8f432f7a1_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573).

Remove the `rootKeys`/argv-only narrowing in `load.ts`'s validation block so rc and source keys at
the platform root are judged like every other module's keys. Keep the `cli` intent's empty set and
the existing allow-list composition. Optional `name?` keys are accepted and resolved only when their
component is active; unmarked unknown keys for absent realms fail with the path and `unknown key`
message. Update the comments in `load.ts` and `configValidation.ts` that currently describe the root
narrowing (`D-547`, `D-555`). Verify from `core/blong-gogo` with
`blong-dev test src/configValidation.test.ts src/configValidation.load.test.ts`.

Platform root judges all keys; cli intent keeps empty unknown-key set; shared rc keys opt in with
trailing ?.

### T-1428 — Allow `?` keys for adapters and orchestrators present in a realm

> _2026-12-20 · core/blong-gogo · done · sha256:1dc640e439a4_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573).

Discover layer-member names from `adapter/` and `orchestrator/` folders (excluding
`layer.*`, `config.*`, test/play files and libs) and add them to the realm/module allow-list;
resolve `workspace?:`/`agentDispatch?:` through the same helper and pass the resolved block to the
port. An absent member's optional key is ignored; an active member's block is validated by its
`validation` schema in `AdapterBase.init`; an unmarked member key with no member stays an unknown
key. Keep handler-group `config.ts` keys working as before. Verify from `core/blong-gogo` with
`blong-dev test src/configValidation.test.ts src/configValidation.load.test.ts`.

Adapter/orchestrator route results supply layer member names to active set and allow-list; optional
member blocks resolve and validate through AdapterBase.

### T-1429 — Keep optional-key handling consistent when a config reload is validated

> _2026-12-20 · core/blong-gogo · done · sha256:15313c228c9c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573).

Ensure `ConfigRuntime.reload()`'s candidate snapshot goes through the same optional-key resolution
at the root validator (without mutating the snapshot installed after acceptance), so a reload whose
rc introduces `agent?:` succeeds while one introducing an unmarked unknown key is rejected. Cover
the path in `ConfigRuntime.test.ts` or the new loader test with a temp rc file. Verify from
`core/blong-gogo` with `blong-dev test src/ConfigRuntime.test.ts src/configValidation.load.test.ts`.

Reload candidates resolve optional keys through the validator without mutating the installed
snapshot; invalid keys and same-source pairs reject reload.

### T-1430 — Pin the typebox 1.4 error-shape regression in configValidation unit tests

> _2026-12-20 · core/blong-gogo · done · sha256:a7fa4d294e6f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573).

Extend `core/blong-gogo/src/configValidation.test.ts` with cases for the 1.4.x error stream: a
sealed schema with several unknown keys reports one unknown-key issue (not `schema is false`),
`onlyUnknownKeys` still narrows additional keys, a nested sealed schema does not leak a `boolean`
error, and type mismatches still report expected/actual. Add resolver unit cases for a single source
object holding both `agent` and `agent?` (top level and nested) — the issue names both keys — and
for the same pair from two different sources, which merges. Assert the exact issue count and paths
so a future typebox upgrade that changes the error vocabulary fails here. Verify from
`core/blong-gogo` with `blong-dev test src/configValidation.test.ts`.

Added unit tests pinning TypeBox 1.4 error behavior, per-source pair rejection and cross-source
optional merge.

### T-1431 — Add loader tests that prove invalid rc and source config cannot pass silently

> _2026-12-20 · core/blong-gogo · done · sha256:8e406213b570_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573).

Create `core/blong-gogo/src/configValidation.load.test.ts` with temporary suite/realm fixtures
(following `frameworkRealms.test.ts`): loading with an invalid rc/source key or wrong type must
reject with the path, while today's argv-only path would have passed. Include the root case —
`.blong_devrc` carrying an unmarked absent realm key rejects; the same key with `?` succeeds; a
present realm's `agent?:` block is applied and validated (a bad field fails, a good one reaches the
realm). Include the same-source rule: one rc file or source config block holding both `agent:` and
`agent?:` rejects with an issue naming both keys (top level and nested), while `agent:` in the
realm's source block and `agent?:` in `.blong_devrc` succeed and merge with the explicit block
winning. `- verify: cd core/blong-gogo && blong-dev test src/configValidation.load.test.ts`.

Added configValidation.load.test.ts covering rc rejection, optional realm keys, source type errors,
same-source pairs and cross-source merge.

### T-1432 — Add adapter and orchestration optional-key tests

> _2026-12-20 · core/blong-gogo · done · sha256:d601dc46b1bf_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573).

Extend the loader fixture with a module that exposes an adapter file and an orchestrator file with a
declared `validation` schema. Assert: absent member with `member?:` is ignored; active member with
`member?:` receives the block and passes its schema; active member with an invalid field fails at
`AdapterBase`; absent member with a plain `member:` is an unknown key.
`- verify: cd core/blong-gogo && blong-dev test src/configValidation.load.test.ts`.

Added layered realm fixture tests for adapter/orchestrator optional keys, AdapterBase validation and
absent-member handling.

### T-1433 — Add reload tests for optional keys and rejected invalid configs

> _2026-12-20 · core/blong-gogo · done · sha256:d5917fc6e3c8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573).

Drive `ConfigRuntime.reload()` (or the root validator via the fixture) with a temp rc file:
candidate snapshot with `foo?:` for an absent component is accepted; candidate snapshot with an
unmarked unknown key or a declared type mismatch is rejected and the previous config remains
installed. Verify from `core/blong-gogo` with
`blong-dev test src/ConfigRuntime.test.ts src/configValidation.load.test.ts`.

Added ConfigRuntime reload tests for accepted optional keys, rejected unknown keys, type mismatches
and same-source pairs.

### T-1435 — Update the config validation decision and memory references

> _2026-12-20 · core/blong-gogo · done · sha256:2e2f914c1f1a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573).

Record the new decision through `blong-dev memory` (under the plan), supersede or amend `D-547`'s
root argv-only/exemption description, and update comments in `configValidation.ts`/`load.ts` that
cite the old rule. Keep `T-340` for required/nested enforcement.
`- verify: blong-dev memory check --refs` and `blong-dev memory comply`.

Updated D-547 to cite D-1419..D-1423 and refreshed comments; reference and compliance checks pass.

### T-1436 — Raise blong-gogo's newer-minor and patch dependency ranges

> _2026-12-20 · core/blong-gogo · done · sha256:4883ee89f01f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/574).

Edit `core/blong-gogo/package.json` to the target ranges in `dependency-audit.md`: the 21
non-typebox newer-minor rows from section 1 plus the 15 patch-only rows from section 2. Leave
`typebox` at its current `^1.4.10` (the #573 migration has landed; no typebox change belongs here)
and the seven major-only packages untouched. Do not change scripts or workspace dependencies.
Because `ensureConsistentVersions` is enabled, every workspace package declaring one of the shared
target dependencies was aligned to the same range (`@@D-1497`).

- verify: `git diff -- core/blong-gogo/package.json` lists only those 36 ranges; `typebox`,
  `typescript`, `got`, `chokidar`, `uuid`, `openapi-types`, `@kubernetes/client-node` and
  `@apidevtools/swagger-parser` are absent from the diff.

### T-1439 — Prove TypeBox remains on 1.4.10 after the lockfile refresh

> _2026-12-20 · core/blong-gogo · done · sha256:107624777f58_

Planned in [the plan](https://github.com/feasibleone/blong/issues/574).

The #573 TypeBox 1.4 migration has already landed on main: every workspace package declares
`typebox` at `^1.4.10` and the lockfile resolves `typebox@1.4.10`. This plan must make no TypeBox
manifest, resolution or source change. Re-check every typebox importer in
`common/config/rush/pnpm-lock.yaml` after the update; if the lockfile moves TypeBox off 1.4.10 or
adds a second typebox version, stop and revert before running tests (`@@F-424`, `@@D-1426`).

- verify: `grep -n "typebox@" common/config/rush/pnpm-lock.yaml` shows only 1.4.10, and `git diff`
  contains no typebox range, lockfile resolution or source change from this plan.

Lockfile has only typebox@1.4.10 and this plan changes no typebox range, resolution or source.

### T-1440 — Pass blong-gogo lint and typecheck with the new toolchain

> _2026-12-20 · core/blong-gogo · done · sha256:51bc44744c60_

Planned in [the plan](https://github.com/feasibleone/blong/issues/574).

From `core/blong-gogo` run `blong-dev lint` (eslint, tsc, cspell, markdownlint) to exercise the
upgraded `@types/node`, TypeScript, heft and plugin resolution, and run
`node docker/manifests.mjs --check` to confirm the Docker manifest list is still in step. Fix only
errors caused by the upgrade, not pre-existing lint debt.

- verify: `cd core/blong-gogo && blong-dev lint && node docker/manifests.mjs --check` exits 0.

blong-gogo lint (tsc, cspell, eslint) and docker/manifests.mjs --check pass; fixed
@types/node 24.19.5 ELDHistogram and readFileSync typing.

### T-1441 — Pass blong-gogo's tap suite on the upgraded runtime

> _2026-12-20 · core/blong-gogo · done · sha256:39f4df5821be_

Planned in [the plan](https://github.com/feasibleone/blong/issues/574).

Capture a baseline before the manifest edit if one is not already recorded, then run
`cd core/blong-gogo && blong-dev test` after the lockfile refresh. The upgraded Fastify plugins, AWS
SDK, `ai`/`@mastra/core`, `jose`, `ioredis`, `mysql2`, `lru-cache`, `undici` and `yaml` are all
exercised by this suite. Distinguish any pre-existing environment failure recorded in package memory
(for example `T-142` for the graceful-shutdown spawn test) from a regression. Do not weaken tests to
make the upgrade pass.

- verify: `cd core/blong-gogo && blong-dev test` exits 0 with no new failing or skipped test
  compared with the baseline.

blong-dev test exited 0: 3004 total, 2998 pass, 6 skip, 0 fail; no new failure against the run.

### T-1443 — Pass the browser and Playwright legs on the new Chromium revision

> _2026-12-20 · core/blong-gogo · done · sha256:4e944fc643e3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/574).

Playwright's override moved from 1.63.0 to 1.66.1, so Chromium's revision changed. Run
`cd core/blong-gogo && node --run browser-check` (set `CHROMIUM_PATH` if the default binary is
absent) to prove the Vite dev server and browser imports load without console errors, and run
`cd core/blong-realm && blong-dev playwright` to let the preflight install/use the new browser and
exercise a real Playwright spec. If the preflight cannot download the revision, report the
environment blocker rather than weakening the browser check.

- verify: `cd core/blong-gogo && node --run browser-check` reports zero errors, and
  `cd core/blong-realm && blong-dev playwright` exits 0.

blong-realm blong-dev playwright passed 9 tests (Chromium 1260 preflight), and browser-check with
CHROMIUM_PATH set and the suite backend on 8080 reported zero errors.

### T-1444 — Confirm upgrade-minor 574 landed and capture the blong-gogo baseline

> _2026-12-20 · core/blong-gogo · done · sha256:7cb1cb06e4bb_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

Confirm `upgrade-minor` (#574) has landed in `core/blong-gogo/package.json` and
`common/config/rush/pnpm-lock.yaml` (its tasks T-1436 through T-1443 closed, TypeBox still at 1.1.8,
Playwright/tap overrides in place); if it is still open, stop and wait or rebase rather than racing
the same manifest. Then run the package's lint (tsc, cspell, eslint) and tap suite on that state
before editing a manifest. Record any pre-existing failure in the task note so later failures stay
attributable to this plan; the package currently has 112 test files.

- verify: `cd core/blong-gogo && blong-dev lint && blong-dev test`

upgrade-minor #574 landed (commit 51abbd61, T-1436..T-1443 done; TypeBox is 1.4.10 and stays there).
Baseline on this tree: blong-dev lint passed (tsc/cspell/eslint); blong-dev test exited 0 with 3003
pass, 6 skip, pre-existing incomplete coverage warnings.

### T-1445 — Upgrade swagger-parser 13 and openapi-types 13, keeping OpenAPI references working

> _2026-12-20 · core/blong-gogo · done · sha256:b3f5eae507f7_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

Update `@apidevtools/swagger-parser` to `^13.1.0` in `core/blong-gogo/package.json` and
`openapi-types` to `^13.1.1` there and in `core/blong/package.json` (both dependency entries). Run
`node common/scripts/install-run-rush.js update`. Add `src/loadApi.test.ts` covering an internal
`$ref`, an external JSON/YAML file `$ref` and a merged multi-document dereference so JSON Schema Ref
Parser 15 behavior is observed rather than assumed. Adjust `loadApi` only if a test shows changed
behavior.

- verify: `cd core/blong-gogo && blong-dev lint`
- verify: `cd core/blong-gogo && blong-dev test src/loadApi.test.ts src/ApiSchema.test.ts`
- verify: `cd core/blong-gogo && blong-dev test src/swagger.test.ts`
- verify: `cd core/blong-gogo && blong-dev test src/codec/adapter/openapi/request.test.ts`
- verify: `cd core/blong && blong-dev lint && blong-dev test`

Upgraded swagger-parser ^13.1.0 and openapi-types ^13.1.1 in blong-gogo and openapi-types in
core/blong; rush update updated the lockfile. openapi-types 13's SchemaObject union required
narrowing in ApiSchema.ts. Added src/loadApi.test.ts (internal, external JSON+YAML, merged
multi-document, YAML file location): 4/4 pass. ApiSchema, swagger, openapi request tests pass;
blong-gogo and core/blong lint and tests pass.

### T-1446 — Upgrade @fastify/deepmerge to 4 and refresh the lockfile

> _2026-12-20 · core/blong-gogo · done · sha256:843701b41b04_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

Set `@fastify/deepmerge` to `^4.0.0` in `core/blong-gogo/package.json` and run
`node common/scripts/install-run-rush.js update`. Confirm by grep that no source or test imports it;
if one does, adapt for v4. Node 24 satisfies the v4 supported baseline.

- verify: `cd core/blong-gogo && blong-dev lint && blong-dev test`
- verify: `node common/scripts/install-run-rush.js check`

Upgraded @fastify/deepmerge to ^4.0.0, rush update refreshed the lockfile, rush check reports no
mismatched dependencies, grep confirms no source/test imports, blong-gogo lint passes; full tap
suite runs in T-1454.

### T-1447 — Upgrade uuid to 14 and verify browser and server crypto

> _2026-12-20 · core/blong-gogo · done · sha256:a6653c6681f6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

Set `uuid` to `^14.0.3` in `core/blong-gogo/package.json` and `core/blong-lib/package.json`, then
run `rush update`. The call sites import `{v4}` only; confirm server paths (`Gateway`, `loop`,
`knex`, `webhook`) and the browser bundle both use global `crypto` under Node 24 and Chromium. Add a
focused assertion only if a runtime path is not already covered by an existing test.

- verify: `cd core/blong-gogo && blong-dev lint && blong-dev test`
- verify: `cd core/blong-lib && blong-dev lint && blong-dev test`

Upgraded uuid to ^14.0.3 in blong-gogo and core/blong-lib; rush update and rush check pass.
blong-gogo and blong-lib lint pass; blong-lib tests 552 pass (existing incomplete-coverage warnings
only). Browser bundle check is T-1455 and full gogo suite is T-1454.

### T-1448 — Upgrade p-queue to 10 and verify queue-backed adapters and registry reload

> _2026-12-20 · core/blong-gogo · done · sha256:852af6f5da45_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

Set `p-queue` to `^10.0.0` in `core/blong-gogo/package.json`, `core/blong-chain/package.json` and
`tools/blong-ttk/package.json`, then run `rush update`. Confirm no code in the package subscribes to
queue events or calls `.clear()`; adapt any discovered `EventEmitter` usage to `addEventListener` or
remove the dependency on the event.

- verify: `cd core/blong-gogo && blong-dev lint`
- verify: `cd core/blong-gogo && blong-dev test src/AdapterBase.test.ts`
- verify: `cd core/blong-gogo && blong-dev test src/registry.configContributions.test.ts`
- verify: `cd core/blong-gogo && blong-dev test src/registry.lib.test.ts`
- verify: `cd core/blong-gogo && blong-dev test src/registry.validation.override.test.ts`
- verify: `cd core/blong-chain && blong-dev lint && blong-dev test`
- verify: `cd tools/blong-ttk && blong-dev lint && blong-dev test`

Upgraded p-queue to ^10.0.0 in blong-gogo, core/blong-chain and tools/blong-ttk; rush update and
rush check pass; no event/clear usage found (only new PQueue({concurrency}) and .add()). gogo lint +
AdapterBase/registry tests pass (43 pass, 1 skip); blong-ttk lint + tests 178 pass; blong-chain lint
passes and tests 188 pass / 1 pre-existing intentional-failure demo (examples/error-demo.test.ts).

### T-1449 — Upgrade got to 16 and replace the removed isStream option

> _2026-12-20 · core/blong-gogo · done · sha256:8e41eb061dda_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

Set `got` to `^16.3.2` in `core/blong-gogo/package.json` and run `rush update`. Replace the
`isStream: !!stream` option in `src/adapter/server/http.ts` with a `got.stream(url, options)` branch
when `$meta.stream` is set, preserving the non-stream promise path and the `http.generic` error
mapping. Audit all got options and types for v15/v16 removals (`promise.cancel`, `isStream`,
`searchParameters`, `followRedirects`, `auth`, `OptionsOfUnknownResponseBody`), check any
`responseType: 'buffer'` consumers for `Uint8Array` vs `Buffer`, and confirm `strictContentLength`
and header-copying defaults do not break existing mocks. Ensure the stream path has a test that
exercises the HTTP adapter, not just a mocked adapter.

- verify: `cd core/blong-gogo && blong-dev lint && blong-dev test`

Upgraded got to ^16.3.2. Replaced isStream with got.stream() when $meta.stream is set; moved url to
got(url, options) in http.ts, webhook.ts and keycloak.ts (v16 forbids url in options). Awaited the
non-stream got call inside try so async option failures keep http.generic mapping. Added
src/adapter/server/http.test.ts covering response, stream and error mapping; lint +
http/webhook/jsonrpc tests pass (46 pass, 3 skip). Full gogo suite runs in T-1454 and HTTP
integration in T-1456.

### T-1450 — Upgrade ky to 2 and verify browser and server request semantics

> _2026-12-20 · core/blong-gogo · done · sha256:c9d900bf3837_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

Set `ky` to `^2.3.0` in `core/blong-gogo/package.json` and `core/blong-browser/package.json`, then
run `rush update`. Confirm remaining uses are outside hooks/`prefixUrl`; verify `busGateway`'s
`.json()` calls only hit JSON-RPC responses that always carry a body and handle an empty/204 answer
where one can occur. Check `adapter/browser/http.ts` `searchParams` behavior when the input URL
already has a query, and add or update a focused test for query merging and non-JSON/empty answers
if existing coverage does not exercise them.

- verify: `cd core/blong-gogo && blong-dev lint && blong-dev test`
- verify: `cd core/blong-browser && blong-dev lint`
- verify: `cd core/blong-browser && node --run test`

Upgraded ky to ^2.3.0 in blong-gogo and blong-browser; rush update/check pass; both packages lint.
Adapted ky.create fetch callback to ky2's Request input, handled empty/204 and non-JSON JSON-RPC
answers in busGateway/GatewayClient, and added src/adapter/browser/http.test.ts covering query
merging and empty/non-JSON answers (25 pass with GatewayClient tests). Browser suite/build verify in
T-1454/T-1455.

### T-1451 — Upgrade chokidar to 6 and verify watcher lifecycle and reload

> _2026-12-20 · core/blong-gogo · done · sha256:bebd49e0b4bf_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

Set `chokidar` to `^6.0.1` in `core/blong-gogo/package.json` and `core/blong/package.json`, then run
`rush update`. Run the existing `Watch` tests, then add or extend a lightweight watcher test that
watches a temporary directory with the same option shape (`cwd`, `ignoreInitial`, `ignored`) and
asserts an event arrives and `close()` ends the watcher cleanly. Note that `Watch._watch` already
passes glob-shaped strings despite chokidar 4+ removing glob support; do not expand scope to
redesign pattern watching, but record a friction or todo if the upgrade exposes that existing gap.

- verify: `cd core/blong-gogo && blong-dev lint`
- verify: `cd core/blong-gogo && blong-dev test src/Watch.test.ts`
- verify: `cd core/blong && blong-dev lint && blong-dev test`

Upgraded chokidar to ^6.0.1 in blong-gogo and core/blong; rush update/check, both lints and
core/blong tests pass. Added Watch.test.ts chokidar lifecycle test (ready, add event relative to
cwd, close terminal). Confirmed the existing gap: Watch._watch glob-shaped paths (e.g. './*.ts')
emit no events under chokidar 6; recorded follow-up todo T-1588 instead of widening scope.

### T-1452 — Upgrade @fastify/static to 11 and pin the dotfile default

> _2026-12-20 · core/blong-gogo · done · sha256:12df13efa5b9_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

Set `@fastify/static` to `^11.0.0` in `core/blong-gogo/package.json` and
`core/blong-asset/package.json`, then run `rush update`. Add a case to `src/static.test.ts` creating
a dotfile in the static root and asserting it answers 404 under `/s` while `index.html` still
answers 200. Confirm `core/blong-asset` tests still cover serving its routes with the new dotfile
default.

- verify: `cd core/blong-gogo && blong-dev lint`
- verify: `cd core/blong-gogo && blong-dev test src/static.test.ts`
- verify: `cd core/blong-asset && blong-dev lint && blong-dev test`

Upgraded @fastify/static to ^11.0.0 in blong-gogo and core/blong-asset; rush update/check pass.
Added static.test.ts dotfile case: /s/.env answers 404 while /s/index.html answers 200. gogo and
blong-asset lint pass; static.test (8 pass) and blong-asset tests (138 pass) pass.

### T-1453 — Upgrade @kubernetes/client-node to 2 and verify cluster operations

> _2026-12-20 · core/blong-gogo · done · sha256:ad69c1b7c230_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

Set `@kubernetes/client-node` to `^2.0.3` in `core/blong-gogo/package.json` and
`core/blong/package.json`, then run `rush update`. Typecheck the `KubeConfig` options and dynamic
method dispatch in `src/adapter/server/k8s.ts`; update the version note in
`src/adapter/server/k8s.test.ts` once the error shape has been rechecked against v2. Run the unit
tests and then the integration adapter against the live k3d cluster so the undici transport, watch
and error mapping are observed on a real API server.

- verify: `cd core/blong-gogo && blong-dev lint`
- verify: `cd core/blong-gogo && blong-dev test src/adapter/server/k8s.test.ts`
- verify: `cd core/blong-gogo && blong-dev test src/adapter/server/k8sResourceType.test.ts`
- verify: `cd test/blong-int-adapter && blong-dev test k8s.test.ts`

Upgraded @kubernetes/client-node to ^2.0.3 in blong-gogo and core/blong; rush update/check pass.
Rechecked ApiException shape (still {code, body, headers}) and updated the version note in
k8s.test.ts. gogo lint + k8s unit tests (86 pass) pass; core/blong lint pass. Live k8s integration
test test/blong-int-adapter/k8s.test.ts passed (7 pass) against the k3d cluster.

### T-1454 — Run the full lint and test suite across every touched package

> _2026-12-20 · core/blong-gogo · done · sha256:a3fe13331a74_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

After all batches land, run the full package lint and tests plus every sibling package whose
manifest moved, then boot the framework through the workspace link. This is the regression gate that
proves the combined changes did not interact.

- verify: `cd core/blong-gogo && node --run ci-lint`
- verify: `cd core/blong-gogo && blong-dev test`
- verify: `cd core/blong && blong-dev lint && blong-dev test`
- verify: `cd core/blong-browser && blong-dev lint && blong-dev test`
- verify: `cd core/blong-lib && blong-dev lint && blong-dev test`
- verify: `cd core/blong-chain && blong-dev lint && blong-dev test`
- verify: `cd core/blong-asset && blong-dev lint && blong-dev test`
- verify: `cd tools/blong-ttk && blong-dev lint && blong-dev test`
- verify: `cd test/framework && blong-dev test --jobs=1`

Final verification passed: gogo ci-lint + test 3022 pass/6 skip; core/blong lint + 48 pass;
blong-lib lint + 552 pass; blong-asset lint + 138 pass; blong-ttk lint + 178 pass; framework boot 3
pass. blong-browser lint + vitest 1004 pass (blong-dev test invokes tap, which the package does not
use). blong-chain lint pass and tests 188 pass with the pre-existing intentional failure demo
examples/error-demo.test.ts.

### T-1455 — Verify the browser bundle and browser runtime for ky and uuid

> _2026-12-20 · core/blong-gogo · done · sha256:5d025eeeb386_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

Run the browser bundle test that builds the framework's browser graph with Vite, then run the
browser compatibility check against the suite on the Chromium revision installed by #574's
Playwright 1.66.1 override. Use the downloaded Playwright Chromium when `/usr/bin/chromium-browser`
is absent (discover it with `ls ~/.cache/ms-playwright/chromium-*/chrome-linux*/chrome`), and fall
back to `cd suite/blong-suite && node --run build` plus the browser tests when no browser can
launch; record the fallback in the task note.

- verify: `cd core/blong-browser && node --run test -- src/browserBundle.test.ts`
- verify: `cd suite/blong-suite && node --run build`
- verify: `cd core/blong-gogo && node scripts/browser-compat-check.mjs`

browserBundle.test.ts 4/4 pass after allowing json-schema-ref-parser's guarded dns/promises import;
full blong-browser vitest 1004 pass; suite Vite build succeeds. browser-compat-check ran with
Chromium 1260 against the live suite gateway and reported only the pre-existing favicon.ico 404
(F-1054), with no ky/uuid runtime errors.

### T-1457 — Refresh and audit the Rush lockfile and version consistency

> _2026-12-20 · core/blong-gogo · done · sha256:d7693a6bdc89_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

Run `node common/scripts/install-run-rush.js update` after the final manifest edits (plain update,
never `--full`, which would re-solve unrelated ranges), then run rush check and rush install.
Inspect the diff of `common/config/rush/pnpm-lock.yaml` and confirm that only the ten target majors
and their required transitive changes moved, `typebox` stays at 1.1.8, and #574's Playwright/tap
overrides are unchanged; revert accidental churn before hand-off.

- verify: `node common/scripts/install-run-rush.js check`
- verify: `node common/scripts/install-run-rush.js install`
- verify: `git diff --stat common/config/rush/pnpm-lock.yaml`

rush update (plain), install and check pass. All ten target majors are declared in blong-gogo and
shared siblings; typebox stays at 1.4.10; Playwright/tap overrides unchanged. Lockfile churn is the
ten majors plus their transitive graph (swagger-parser/ref-parser, got, k8s
client/node-fetch->undici deps, chokidar transitive updates, p-queue). @types/node@26.6.12 appears
only transitively from @kubernetes/client-node 2.0.3 per D-1513.

### T-1477 — Inject `sqlDateTime`, `cipherPair`, and the model helpers through the runtime lib

> _2026-12-20 · core/blong-gogo · done · sha256:e695aa5d6dc4_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

Move `validation`, `withDefaults`, and `modelWarnings` from `core/blong-mock` into `core/blong` (a
model-helper module exported from the runtime API), have `blong-mock` re-export them for its mock
generation, and add those plus `sqlDateTime` and `cipherPair` to the `lib` object built in
`Registry._createHandlers` and to `ILib` in `core/blong/types.ts`. Both server and browser
registries must receive the same names; no realm may import `blong-lib` or `blong-mock` for them.
Keep the helpers pure enough for the browser platform.

- verify: `cd core/blong-gogo && blong-dev test && blong-dev lint`;
  `cd core/blong-browser && ./node_modules/.bin/vitest run src/model`

Moved validation/withDefaults/modelWarnings into core/blong; blong-mock re-exports them; Registry
lib injects sqlDateTime, cipherPair and the three model helpers; ILib extended; registry.lib tests
cover them.

### T-1478 — Verify the runtime helper surface and lib injection

> _2026-12-20 · core/blong-gogo · done · sha256:529012720d89_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

Run the tests and lint for the packages changed by the foundation: `core/blong`, `core/blong-gogo`,
`core/blong-lib`, `core/blong-mock`, and `core/blong-browser`'s model tests. Confirm the new subpath
exports are declared for packaging and that the browser build pulls no server-only helper.

- verify: `cd core/blong && blong-dev test && blong-dev lint`;
  `cd core/blong-gogo && blong-dev test && blong-dev lint`;
  `cd core/blong-mock && blong-dev test && blong-dev lint`;
  `cd core/blong-browser && ./node_modules/.bin/vitest run src/model`

core/blong 207 tests pass, core/blong-gogo registry tests pass, blong-mock and blong-lib tests pass,
browser model vitest 36 pass; lint green; publish-able subpaths declared.

### T-1493 — Decrypt failed token-refresh responses and preserve the server error type

> _2026-12-21 · core/blong-gogo · done · sha256:87a6312a4f37_

Planned in [the plan](https://github.com/feasibleone/blong/issues/584).

In `core/blong-gogo/src/codec/adapter/mle/ready.ts`, update the automatic `refresh()` path so it
decrypts `body.error` as well as `body.result` before inspecting `body?.error`. Build the thrown
error from the decrypted error's `type`, `message` and `statusCode` (falling back to
`rpc.refreshFailed` and 401 only when absent), keep `auth: true`, and clear the in-memory tokens on
refusal. Add a tap test in `core/blong-gogo/src/codec/adapter/mle/ready.test.ts` (or the nearest
existing codec test harness) that feeds an encrypted `login.refreshTokenExpired` error through the
refresh path and asserts the thrown error has that type, the server message, 401 and cleared tokens;
also assert a missing type still yields `rpc.refreshFailed`.

- verify: `cd core/blong-gogo && blong-dev test "src/codec/adapter/mle/*.test.ts"`

ready.ts refresh() decrypts body.error before inspecting it and keeps server type/message/status;
added ready.test.ts covering encrypted refusal, fallback type and cleared tokens.

### T-1500 — Verify the refresh-error decryption with a codec-level regression test

> _2026-12-21 · core/blong-gogo · done · sha256:ed2eec9a5227_

Planned in [the plan](https://github.com/feasibleone/blong/issues/584).

If not already covered by the Group 1 codec test, add a test around `mle/ready.ts` (or the codec
test harness) that constructs the server's encrypted error envelope for `login.refreshTokenExpired`,
runs the automatic refresh path, and asserts the thrown error is classified as
`login.refreshTokenExpired` with status 401 rather than a generic `rpc.refreshFailed`; assert
`refreshToken`/`token` are cleared and a subsequent call carries no Authorization header. Keep the
existing MLE codec flow test green.

- verify: `cd core/blong-gogo && blong-dev test "src/codec/**/*.test.ts" "src/mle.test.ts"`

ready.test.ts proves encrypted refreshTokenExpired survives, fallback rpc.refreshFailed, cleared
tokens and no Authorization header on the next call; existing MLE tests pass.

### T-1522 — Resolve referenced types in Watch generated handler schemas

> _2026-12-21 · core/blong-gogo · done · sha256:05fe158cc391_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Extract `_generate` from `core/blong-gogo/src/Watch.ts` into a testable module. Parse each handler's
`type Handler` plus the local type aliases/interfaces it references (and imported sibling type
declarations where the import is resolvable), generate TypeBox only for the resolved set,
deduplicate or scope colliding type names, and report an error naming handler and type when a
reference cannot be resolved instead of emitting `Type.Unknown()` or an undefined identifier.
Generate the ambient `ISchema` block from the result with plain `Parameters<name>[0]` signatures and
no artificial index signature. Add unit tests for local interfaces, imports, optional/nullable
fields, duplicate type names, unsupported `unknown` and unresolved references; cover `Watch` wiring.

- verify: `node --run ci-test` in `core/blong-gogo`

Extracted schemaGen.ts from Watch._generate; resolves local and sibling-imported types, scopes
duplicate names, rejects unknown/unresolved references, emits clean ambient ISchema and maps
undefined union branches to null; 27 generator tests pass and Watch wiring is covered.

### T-1549 — Fix the coverage package map and merge every gogo contributor

> _2026-12-21 · core/blong-gogo · done · sha256:03ffa58f9d86_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

`run-coverage.sh` currently maps `blong-core` to the missing `core/blong-core` and `semantic-log` to
the missing `core/semantic-log`, and omits packages that already produce coverage. Correct the
paths, add the verified contributors (`test/blong-int-sql`, `test/blong-sim-api`,
`test/blong-sim-tcp`, `test/blong-int-kustomize`, `realm/blong-agent`, `realm/blong-kustomize`,
`realm/blong-chat`, `core/config-hot-reload`, and any of `realm/blong-sport`, `core/blong-chain`,
`core/blong-lib` that produce gogo references), and add their `--include` globs. `realm/blong-agent`
and `realm/blong-chat` are also the carriers for #559's BYOK and Slack coverage once that plan
lands. Add a check that fails when a package's `.tap/coverage` references `blong-gogo/src` but its
package is not in the merge set.

- verify: `cd core/blong-gogo && blong-dev test src/mergeCoverage.test.ts`
- verify: `cd core/blong-gogo && blong-dev lint --files run-coverage.sh src/mergeCoverage.test.ts`

Fixed package map (blong-core to realm/blong-core, dropped semantic-log), added 42 verified
contributors with generated includes and per-package reporting; added contributor guard plus tests
in mergeCoverage.test.ts.

### T-1550 — Record the fresh merged coverage baseline by area and file

> _2026-12-21 · core/blong-gogo · done · sha256:09234779a192_

Ran unit-only and merged coverage at `3fdb9c02`; recorded commands, totals and area table in the
plan's `evidence-baseline.md` (gogo 69.63%, merged 61.69%; 75% target retained).

### T-1567 — Fill low-cost unit gaps left by integration

> _2026-12-21 · core/blong-gogo · done · sha256:2e3c8259b7b5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

After the integration groups, use the merged report to find zero/near-zero modules that are pure or
awkward to reach over HTTP: `GatewayClient.ts`, `ResolutionDiscovery.ts`, `loadBrowser.ts`,
`timeout.ts`, the JSON-RPC/OpenAPI codec error branches and `adapter/impl/*` helpers. Add only
focused tests that close real branches; do not duplicate behaviour already asserted by the
integration suites. `test/blong-sim-tcp` and `test/blong-sim-api` should already cover the TCP and
OpenAPI adapter paths once merged.

- verify: `cd core/blong-gogo && blong-dev test` and `blong-dev lint`; list the modules whose unit
  tests changed and the branch each closes.

Added focused unit tests for GatewayClient (send/decorate/service.get/errors), timeout
(startRequest/timeout/cancel), loadBrowser module load, JSON-RPC receive
(errors/progress/http/empty), and OpenAPI load/ready (swagger+openapi bundles, namespace guard,
dispatch). All tests pass; ResolutionDiscovery could not be imported because ut-bus is not installed
in this workspace.

### T-1575 — Add the literal-safe SQL scanner and statement formatter

> _2026-12-21 · core/blong-gogo · done · sha256:e75ba0792248_

Planned in [the plan](https://github.com/feasibleone/blong/issues/590).

Create `core/blong-gogo/src/adapter/schema/knex/sqlFormat.ts` exporting `formatSqlFragment(sql)` and
the shared scanner. The scanner treats `'...'`/`"..."` strings (with doubled-quote and backslash
escapes), backtick identifiers, `N'...'`/`X'...'`/`B'...'`/`_charset'...'` literals and
`--`/`#`/`/* ... */` comments as opaque; only code spans are transformed. Uppercase the
generated-SQL keyword set, reflow existing whitespace runs into 4-space indented clauses, list items
and blocks (`SELECT` list, `FROM`, `JOIN`, `ON`, `WHERE`, `GROUP BY`, `HAVING`, `ORDER BY`, `SET`
assignments, `JSON_TABLE ... COLUMNS`, `AND`/`OR`, `IF`/`ELSEIF`/`ELSE`/`END IF`, `BEGIN`/`END`),
and keep `formatSqlFragment(formatSqlFragment(sql)) === formatSqlFragment(sql)`. Never create or
remove a whitespace separator so `normalizeSQL(formatSqlFragment(sql)) === normalizeSQL(sql)` for
generated statements. Add `sqlFormat.test.ts` with literal/identifier preservation
(`'Rock and Roll'`, `'$."athlete"."athleteId"'`, `''` and `\'`, a backticked `and`, `N'...'`,
`X'abcd'`), layout, idempotence and normalized-equality cases.

- verify: `cd core/blong-gogo && blong-dev test "src/adapter/schema/knex/sqlFormat.test.ts"`

Added sqlFormat.ts scanner and formatSqlFragment with literal-safe preservation, layout, idempotence
and normalizeSQL tests.

### T-1576 — Add a compile-only pretty MySQL query compiler for procedure text

> _2026-12-21 · core/blong-gogo · done · sha256:5213cd3836c9_

Planned in [the plan](https://github.com/feasibleone/blong/issues/590).

Create `core/blong-gogo/src/adapter/schema/knex/prettyCompiler.ts` with `PrettyQueryCompiler`
extending knex's `QueryCompiler_MySQL` (formats `query.sql` in `toSQL()` with `formatSqlFragment`,
preserving bindings), `PrettyMySQLClient` extending `Client_MySQL2` whose `queryCompiler()` returns
it, and a `prettyKnex()` factory with no `connection` so no driver or pool starts. Load the knex
internal modules through `createRequire(import.meta.url)` with a local minimal type. Keep the module
internal to the schema/knex procedure path; do not touch the runtime knex creation in
`adapter/server/knex.ts` or `adapter/schema/knex/json.ts`. Test that select/insert/update/delete
builders compile to pretty SQL with unchanged bindings, and that a plain
`KnexLib({client: 'mysql2'})` instance still produces the stock lowercase compiler output.

- verify: `cd core/blong-gogo && blong-dev test "src/adapter/schema/knex/prettyCompiler.test.ts"`

Added compile-only prettyCompiler.ts with PrettyQueryCompiler, PrettyMySQLClient and prettyKnex;
tests pin stock mysql2 compiler and unchanged bindings.

### T-1577 — Format every generated procedure in `ProcedureBuilder.compile`

> _2026-12-21 · core/blong-gogo · done · sha256:990b2101b74c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/590).

Point `sqlCompiler()` in `procedure.ts` at `prettyKnex()`. In `compile()`, format each recorded
statement once after `inlineBindings` (knex chains, `qb.raw` fragments and `metadataSql`) and indent
the handler, transaction and body inside the `CREATE PROCEDURE … BEGIN … END` wrapper; keep the
generated header comment and single-line parameter list intact. `runAdHocProcedure` continues to use
the same builder. Extend `procedure.test.ts` for the pretty chained/adhoc output, determinism and
the ad-hoc create/call/drop flow, and add a `utils.test.ts` (and/or `schemaMysql` sync) assertion
that `normalizeSQL(extractProcedureBody(pretty))` equals the unformatted body so
`schemaProcedureSyncImpl` skips an unchanged formatted procedure.

- verify: `cd core/blong-gogo && blong-dev test "src/adapter/schema/knex/procedure.test.ts"`

ProcedureBuilder now compiles through prettyKnex and formats handler, transaction and statements;
utils/procedure tests cover layout, determinism and normalizeSQL stability.

### T-1578 — Make multi-crud raw blocks render cleanly through the formatter

> _2026-12-21 · core/blong-gogo · done · sha256:c85639d9586a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/590).

`multiCrud.ts` emits compounded raw fragments: the `IF pOperation … ELSEIF … END IF` dispatch,
per-detail `IF EXISTS … SIGNAL …` guards, `INSERT … SELECT … FROM JSON_TABLE`,
`UPDATE … SET … WHERE`, `DELETE … JOIN …` and resultset `SELECT`s. Split the dispatch/compound
blocks at top-level semicolons where the formatter needs statement boundaries, without changing SQL
tokens, aliases or JSON paths, and verify clauses, `SET` assignments, `SELECT` columns and
`JSON_TABLE` `COLUMNS` entries are rendered one per indented line. Extend `multiCrud.test.ts` with
layout and token/normalized-equality assertions alongside the golden comparison.

- verify: `cd core/blong-gogo && blong-dev test "src/adapter/schema/knex/multiCrud.test.ts"`

Multi-crud compound blocks render through the formatter with indented dispatch, clauses, SET
assignments, SELECT lists and JSON_TABLE COLUMNS; layout and token/normalized tests added.

### T-1579 — Update the procedure golden fixtures to the pretty layout

> _2026-12-21 · core/blong-gogo · done · sha256:8e0280df8018_

Planned in [the plan](https://github.com/feasibleone/blong/issues/590).

Regenerate `core/blong-gogo/src/adapter/schema/knex/fixtures/procedure.chained.sql`,
`procedure.adhoc.sql`, `procedure.adhoc-run.create.sql`, `procedure.adhoc-run-fail.create.sql`,
`multiCrud.athlete.sql`, `multiCrud.auto-increment.sql`, `multiCrud.no-details.sql` and
`multiCrud.resource-edge.sql` from the generator; never hand-edit them. Update assertions that
assume single-line lowercase SQL (the `multiCrud.test.ts` regexes need `m`/multiline patterns, and
`json.test.ts` checks the `CREATE PROCEDURE` line) while keeping the semantic assertions. Confirm
two generations are byte-identical and every fixture satisfies the normalized-equality invariant.

- verify:

  ```bash
  cd core/blong-gogo && blong-dev test "src/adapter/schema/knex/multiCrud.test.ts" "src/adapter/schema/knex/procedure.test.ts" "src/adapter/schema/knex/json.test.ts"
  ```

Regenerated all eight procedure/multiCrud fixtures through the generator and updated multiline regex
assertions.

### T-1643 — Capture the runtime turn behind a reasoning-lost provider failure

> _2026-12-26 · core/blong-gogo · done · sha256:dd63b5866529_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

In `core/blong-gogo/src/agent/agentCopilot.ts` track every `assistant.message` event's shape
(whether `model` is present, `reasoningText` length, tool names, messageId) even when its content is
empty. When `REASONING_LOST` matches — from the thrown error, the recorded `session.error` or an
idle run with no content — capture the runtime event tail (prefer `current.getEvents()`, fall back
to the tracker) before attempting the one continuation. Append a `diagnostic` event whose payload
carries the reason `reasoning_content_lost`, the provider's status code, message, originating
message id and turn id, the last assistant message's model flag, reasoning length, tool names and
synthetic marker, the preceding events with any shell id and description, and the recovery state,
and report the same as a feed note; on continuation success/failure record `recovered` or `failed`.
A `synthetic` marker is true when the last assistant message carries tool calls but no
`model`/`reasoningText`, which is the `read_bash` shape seen in the upgrade session. Keep D-1234's
one-continuation rule. Add tests in `agentCopilot.test.ts` replaying
`system.notification (shell_completed)` → synthetic `assistant.message (read_bash)` →
`session.error 400` and asserting the diagnostic event/note names the synthetic turn, shell id and
recovery outcome.

- verify: `cd core/blong-gogo && blong-dev test "src/agent/agentCopilot.test.ts"`

Implemented and verified during plan execution.

### T-1645 — Verify channel titles and failure diagnostics across packages

> _2026-12-26 · core/blong-gogo · done · sha256:c314331c0cd0_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

Run the touched packages' tests and lint the changed TypeScript; assert the chat purpose route is in
the capability seed and the agent title updates stay best-effort.

- verify: `blong-dev test` passes in `core/blong`, `realm/blong-chat`, `realm/blong-agent` and
  `core/blong-gogo`

Implemented and verified during plan execution.

### T-1625 — Add `/healthz` and `/readyz` probe routes with threshold checks to RpcServer

> _2026-12-26 · core/blong-gogo · done · sha256:e41f1d393892_

Planned in [the plan](https://github.com/feasibleone/blong/issues/627).

Add `core/blong-gogo/src/probe.ts` with the probe configuration types, default resolution (`enabled`
true; `readiness.metrics` defaulting to `{request_in_flight: {max: 100}}` only when absent), the
check evaluator (using `metricKind`/`read`, unknown metric failing with `reason: 'unknown-metric'`,
metrics disabled reporting checks skipped) and route registration. Extend `RpcServer`'s `IConfig`
with `probe` and register the routes in `start()` beside `#registerMetricsRoutes()`, with
`config: {auth: false}`, `cache-control: no-store`, and 200/503 status codes and the JSON body shape
in the plan. Add a `setReady(ready: boolean)` method and a ready flag that starts false, so
`/readyz` answers 503 `{status: 'starting'}` until set. Add `src/probe.test.ts` covering liveness
while thresholds fail, the default check, a breached max, a min bound, explicit map replacement and
`{}` disabling checks, unknown metric, metrics disabled, and the starting gate, using
`new RpcServer({port: 0, host: '127.0.0.1'}, {log, metrics})` like `RpcServer.metrics.test.ts`.

- verify: `cd core/blong-gogo && blong-dev test`

probe.ts adds config resolution, evaluator and routes; RpcServer registers /healthz and /readyz with
auth disabled and no-store; probe.test.ts covers the contract

### T-1626 — Skip probe requests in the request metrics hooks

> _2026-12-26 · core/blong-gogo · done · sha256:ecfc1e36c88c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/627).

Extend `registerRequestMetrics` in `core/blong-gogo/src/requestMetrics.ts` with an optional `ignore`
path set; when a request's route url is in the set, `onRequest` and `onResponse` must not touch the
started map, `request_in_flight`, `request_latency` or `requests`. Pass the probe paths from
`RpcServer.start()` when probes are enabled. Keep the `Gateway` call unchanged. Add assertions in
`src/probe.test.ts` that calling `/healthz` and `/readyz` leaves `request_in_flight` at 0 and does
not add `requests` series for the probe routes.

- verify: `cd core/blong-gogo && blong-dev test`

registerRequestMetrics takes ignore paths; RpcServer passes /healthz and /readyz when probes are
enabled; probe test asserts no request series for probes

### T-1627 — Gate readiness on platform start and stop

> _2026-12-26 · core/blong-gogo · done · sha256:b5dc0f011944_

Planned in [the plan](https://github.com/feasibleone/blong/issues/627).

Add `setReady?: (ready: boolean) => void` to `IRpcServer` in `core/blong/types.ts`. In
`core/blong-gogo/src/Registry.ts`, call `this.#rpcServer?.setReady?.(true)` at the end of `start()`
after the gateway and watcher have started, and `this.#rpcServer?.setReady?.(false)` at the start of
`stop()` before the gateway stops. Cover the gate in `src/probe.test.ts` by asserting `/readyz` is
503 before `setReady(true)` and 200 after, and 503 again after `setReady(false)`.

- verify: `cd core/blong-gogo && blong-dev test && cd ../blong && blong-dev test`

IRpcServer.setReady optional; Registry.start marks ready after gateway and watch, stop clears it
before gateway stops; test covers the gate

## Retired

- T-810 — retired 2026-11-27 — id collided with realm/blong-agent; re-filed as T-841
- T-811 — retired 2026-11-27 — id collided with realm/blong-kustomize; re-filed as T-842
