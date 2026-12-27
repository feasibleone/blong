# Decisions — core/blong-gogo

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`core/blong-gogo`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-028 — The mongodb adapter adds a string id to every document

> _2026-08-23 · core/blong-gogo · active · sha256:318f4f49b70b_

Mongo `_id` is an ObjectId, which scalar flattening drops, so the commander had no unique label or
key for a row. The adapter's `{...doc, id: String(_id)}` is an intentional, small contract change;
the CRUD test mask and the mongodb tap snapshots were updated to match. Tap snapshots are
order-sensitive, so `id` has to be the LAST field of the projected document.

### D-043 — A later validation file replaces an earlier one for the same method

> _2026-08-18 · core/blong-gogo · active · sha256:d387cdb0277b_

`Registry._validations()` now replaces a later-registered validation per `methodParts` key — the
plan's primary option — instead of adding an explicit `override` flag on gateway files. Replacement
is minimal and deterministic, and it also fixes the ut-function.merge TypeBox `Kind`-symbol
corruption where nested `details` arrays threw "Unknown type". No existing code relied on same-key
merging.

### D-044 — $subject/$object placeholders are resolved by the framework

> _2026-08-18 · core/blong-gogo · active · sha256:5212b241429d_

The kopi template's `$subject`/`$object` placeholder names are valid identifiers everywhere they
appear, so a scaffold-time content rewrite was rejected and the fix is framework-side. `methodParts`
in `lib.ts` and `capitalize` (four call sites) became `$`-aware, which makes the derived names
consistent with the `$subject$Object...` file names. This is the "stripping/absorbing the `$` at the
proper places" that was asked for.

### D-045 — The graceful-shutdown timer bounds the stop, not the run

> _2026-08-18 · core/blong-gogo · active · sha256:6dca0335f532_

The 30-second timer was moved from handler creation into the signal handler. Left where it was, it
self-destructed any long-running `blong`/`blong-watch` server 30 seconds after start — the root
cause of the Playwright webServer backend dying mid-run.

### D-046 — `remove` deletes FK-constrained detail rows before the master

> _2026-08-18 · core/blong-gogo · active · sha256:4137962079ea_

A master with children could not be deleted because the foreign key was non-cascading. The generic
`remove` now deletes FK-constrained detail rows first, which is consistent with `edit` replacing its
children.

### D-047 — Three framework warnings turn silent stalls into named methods

> _2026-08-18 · core/blong-gogo · active · sha256:e9da73533934_

Permanent, intent-agnostic diagnostics that gate themselves on trouble: `Registry._matchMethods`
warns when a handler factory exceeds 3 seconds and names the method; `Remote` warns when a
`canSkipSocket` lookup finds no local method; and `blong-server/subject.ts` warns when a derived
model handler name matches no registered file, naming the closest match. These would have pinpointed
the `$`-mismatch hang and the `_validations()` stall immediately instead of after an investigation.

### D-048 — The gogo-kopi cycle is broken by moving createRealm into gogo

> _2026-08-21 · core/blong-gogo · active · sha256:56be859781a9_

`blong-kopi` must stay a runnable, testable realm — its `index.test.ts` loads `blong-gogo`, and it
demonstrates RBAC through `blong-access` — so the cycle had to break elsewhere. The root cause was a
`gogo`/`kopi` two-cycle plus access: `gogo.deps → blong-kopi` (scaffolder re-export),
`kopi.devDeps → gogo`, `kopi.devDeps → access`, `access.devDeps → gogo`, introduced when kopi gained
its framework devDependencies. The chosen fix (option 1) dropped `gogo → kopi`: `blong-gogo` now
owns `createRealm` (`src/kopi.ts`, moved from `blong-kopi/kopi.ts`) and resolves the template from
either the monorepo sibling `core/blong-kopi` or a publish-bundled `template/` generated ONLY at
publish time by `scripts/copy-template.mjs` (gitignored, shipped through gogo's `.npmignore`). gogo
is a sink; `blong-dev`/`blong-kopi`/`access` form a chain with no back-edge, `rush update` succeeds,
kopi tap is 6/6 and blong-gogo 259 pass. The `blong-kopi/kopi.ts` twin kept at the time for direct
use was later deleted because it had ZERO consumers (the CLI's `bin/blong.ts` and the runtime's
`load.ts` both import gogo's `src/kopi.ts`), and the template file enumeration moved into a shared
`core/blong-gogo/src/template-files.ts` (`TEMPLATE_FILES_IGNORE` plus `listTemplateFiles`) used by
both `src/kopi.ts` and `scripts/copy-template.mjs`, so the two can no longer drift.

### D-049 — Resource-backed CRUD and graph edges are opt-in in the knex exec

> _2026-08-19 · core/blong-gogo · active · sha256:f38880d095ab_

blong-access had about 18 `adapter/db` handlers that only did resource-backed CRUD
(`coreResourceEnsure` on add, a name join on find/get, resource rename on edit, cascade on remove,
and `core_triple` `hasRole`/`hasCapability`/`hasAction` edge sync), so the built-in knex `exec`
absorbs them, opt-in via `ISchemaTable.resource: true` and `ISchemaTable.edges[]`. `add` generates
server-side PKs for `uuid`/`ulid` default markers and for resource-backed not-null PKs (FK to
`core.resource`, no default, PK absent), creates `core_type` plus `core_resource`, strips the
virtual `${object}Name` from the insert and joins the name onto the result; `find`/`get` join the
name, `edit` renames the resource, and `remove` cascades entity row to resource row plus the
declared edges (including `reverse` bindings). Because it is opt-in, realms that declare nothing are
unaffected; role CRUD is now fully generic (10 handlers deleted) while the user and capability
handlers stay custom. `exec` also gained `ulid` handling, and the `uidNotNull`-PK caveat is
documented in the blong-schema skill. Fixed on the way: the remove order (FK), a reverse-only edge
binding clobbering the master key, the edge name join on Buffers, and a missing `${object}Name` on
the add result. Verified: tap 22/22, Playwright 19/19, both packages' lint.

### D-050 — The exec `get` lost its edges to an in-place row mutation

> _2026-08-19 · core/blong-gogo · active · sha256:e55f22f86151_

The new integration tests found a real bug: `get` read `masterKey = row?.[keyName]` AFTER
`prepareResultRow(row, …)` had mutated the row in place (Buffer to base64 string), so
`Buffer.isBuffer(masterKey)` was false and the declared edges were never attached. Fixed by
capturing the raw PK before the mutation. `resolveTableSpec` was also widened to accept an
`undefined` tableConfig.

### D-060 — The access audit id reaches the handler via an awaited preHandler

> _2026-08-20 · core/blong-gogo · active · sha256:0462c2d028eb_

`access.audit.record` now returns `{inserted, auditIds}` with the ULID keys it generated.
`recordAccessAudit` in `core/blong-gogo/src/jwt.ts` sets the first one on
`request.auth.credentials.auditId`, and the gateway's `_meta()` spreads credentials into the
handler's `$meta.auth`, so `$meta.auth.auditId` is available to the business handler. To make the id
reliable the preHandler hook now AWAITS the audit insert where it used to fire and forget: failures
are still caught and never fail the request, but every access-checked request pays a database write
on the request path. Denied (403) requests are still audited before the error is thrown, so both
outcomes are recorded, and the id is per-request only because the credentials object is re-created —
the bearer cache is not polluted. Verified: tap access 37/37 (including the new `auditIds` ULID
assertion), gateway 20/20, party 15/15, kopi 6/6, Playwright 21 passed.

### D-061 — Transient MySQL connection loss is retried in the knex adapter

> _2026-08-21 · core/blong-gogo · active · sha256:ad811c7ddff8_

Intermittent `PROTOCOL_CONNECTION_LOST` (`fatal: true`) in GitHub Actions failed random packages,
one or more at a time. MySQL is a k8s Deployment in k3d (`mysql/mysql-server:8.0.32`, 768Mi,
`max_connections=151` defaults) and the knex adapter had no pool tuning, no keepalive and no retry,
so a single transient drop during schema sync or seeding was fatal. The adapter
(`core/blong-gogo/src/adapter/schema/knex/json.ts`) gained `isRetryableConnectionError` plus
`withConnectionRetry`, which re-executes builders through `clone()` and `raw()` by re-invocation
with linear backoff, gated by an explicit `knex.retry` config enabled ONLY in the `ci`/`dev` blocks
of the shared `srv.db` adapter (`core/blong-server/adapter/db.ts`) and never in prod; mysql2
`enableKeepAlive` and tarn's `pool.maxConnectionLifetimeMillis` are enabled in the same non-prod
blocks. An `onConnectionError` logging hook (`logKnexConnectionError`) reports diagnostics even when
retry is off. v1 does NOT retry whole transactions, only inner builder and raw queries, to avoid
re-running user callbacks with external side effects, and MySQL's `max_connections` and memory were
left alone until diagnostics show `ER_CON_COUNT_ERROR` (1040) or OOMKilled, because the observed
signature points to a pod restart or an idle drop rather than connection exhaustion. Verified: full
blong-gogo `tsc --noEmit` green, 89/89 tap tests including the new retry and connection-error cases,
`ci-lint` clean on the changed files.

### D-062 — The redis adapter's stop() must disconnect, not only quit

> _2026-09-07 · core/blong-gogo · active · sha256:7d7676e9abd3_

The redis adapter's `stop()` called `quit()` on a lazy or still-connecting ioredis client, which
left the 6379 socket open and made tap exit with `timeout!`. `adapter/server/redis.ts` now calls
`disconnect()` after `quit()` — best-effort and idempotent.

### D-101 — Introspection is data-only and optional on the registry interfaces

> _2026-09-12 · core/blong-gogo · active · sha256:f9e970a2fd10_

`Registry.describe()` and `Watch.describe()` return plain serializable data (realms, ports, groups,
folders, files) from `IRegistry` and `IGateway` as optional methods, so existing implementations and
mocks stay valid. `Watch` gained a separate `#discoveredFiles` map rather than being asked to expose
`#handlerFiles`, because the latter drives hot-reload decisions and must not change.

### D-111 — Process lifetime became per-intent config instead of a CI check

> _2026-09-12 · core/blong-gogo · active · sha256:9599b2188375_

`runServer` now asks `platform.exit` instead of evaluating
`process.env.CI && !intents.includes('playwright')` in two places. The flag is declared per intent
in `load.ts`'s synthetic config: `integration` keeps `Boolean(process.env.CI)` so CI stays the
single source for that intent, `playwright: {exit: false}` retires the last hardcoded intent-name
string, and `db` and `cli` are `true`. It is resolved onto `IRegistry.exit` right before `load()`
returns, next to where `api.configRuntime` is attached, because the runner only ever holds the
registry and something had to carry the value across.

### D-112 — A framework intent's false survives every later source merge

> _2026-09-12 · core/blong-gogo · active · sha256:0097f9690b5e_

The standalone-realm wrapper's convenience ports were defeating `cli`. Rather than pattern-match
intent names, the resolved framework configs are retained and any top-level `false` they declare is
re-applied after the merge. Only `cli` sets top-level `false`s today, so the rule has no effect on
any existing intent, but it states the right invariant: an intent that switches a component off must
not be overridable by a template's defaults.

### D-113 — The cli intent disables listeners and watching, not the load

> _2026-09-12 · core/blong-gogo · active · sha256:aacdd230ebfd_

`gateway`, `rpcServer`, `apiGateway`, `restFs`, `systemDebug`, `mcp` and `resolution` are `false`,
and `watch: {enabled: false}` is used deliberately rather than `watch: false`, because the load step
that records handler folders and files — the data behind `Registry.describe()` and therefore behind
`method.find` and `tree.find` — runs in `Watch.start` regardless; only chokidar is gated by
`enabled`. Dispatch stays in-process through `remote: {canSkipSocket: true}`. Verified by running
`blong cli` against a minimal suite: exit 0 and nothing bound, while a default run still opens the
rpc server and the gateway.

### D-114 — The CI check is a browser-safe function, not a ci intent block

> _2026-09-12 · core/blong-gogo · active · sha256:7ed9b6ab7498_

The browser bundle loads `load.ts` too, so `Boolean(process.env.CI)` threw
`ReferenceError: process is not defined` and broke the entire browser platform. The tempting fix was
to stop reading the environment and drive the flag from the `ci` intent, which `runServer.ts`
already injects, through a `ci: {exit: true}` block. That was rejected: intents are merged in
command-line order, so a `ci` block setting `exit` would override `playwright: {exit: false}`
whenever the Playwright runner adds its intent before `ci`, silently breaking Playwright in CI. The
chosen fix is `isCI()` reading `globalThis.process?.env?.['CI']` — a function, not a module
constant, so the tests that set `process.env.CI` at runtime still pass; a constant is captured at
import time and would have failed `exit.intent.test.ts` and its nine tests.

### D-115 — The cli intent currently only supports a realm-only suite

> _2026-09-12 · core/blong-gogo · active · sha256:58647acfb701_

The claim that `cli` is framework-level, so any realm or suite is drivable from a terminal, was
verified false as written: `blong-login/orchestrator/login/token.ts` reads `gateway.config()` at
handler-creation time, and `cli` sets `gateway: false`, so any suite containing the auth realm fails
to load with a `TypeError` reading `config` — reproduced in `demo/handler-test-poc`. The intent's
real contract today is "a realm-only suite", which is what Stage 4 needs: `core/blong-kukum/cli.ts`
is the kukum realm alone and `blong cli` there exits 0. If `cli` should ever work on a full suite,
fix `blong-login` to read the gateway lazily rather than weakening `cli`, because a config-only
gateway would re-open the question of which components `cli` switches off — the question the
false-wins rule exists to settle.

### D-116 — A library function's this now carries platform and registry

> _2026-09-12 · core/blong-gogo · active · sha256:43554c211f00_

`Registry._createHandlers` seeds `lib` with `error`, `assert`, `render`, `timing` and
`@feasibleone/blong-lib`, and that object is what `this` is inside a `library()` function. The plan
assumed `this` would be the port with no framework change, which was measured false: the lib proxy
hands an attached function back raw and only binds `port` in its not-yet-attached fallback path,
confirmed by a throwaway probe. Rather than accept an inconsistent `this` that works only for
not-yet-attached libraries, `platform: this.#platform` and `registry: this` were added, mirroring
the port API which already exposed both. This is what lets a library function reach the platform at
all, which the modular-CLI goal needs, since a `library()` factory is given only `config`,
`handler`, `errors`, `schema`, `gateway` and `apiSchema`. Blast radius is two additive keys on one
object, verified against the full `blong-gogo` suite and lint; the rejected alternative was passing
the platform as an explicit parameter through every binding.

### D-117 — The cli intent loads the handler-bearing layers too

> _2026-09-12 · core/blong-gogo · active · sha256:b4f2e356a63e_

Without this, a `cli` process loaded a realm with no handler layers, because `WELL_KNOWN_LAYERS`
bound them to `integration` only, so there was nothing to dispatch to. `cli` still skips the
listeners, the watcher and the test machinery; it just no longer skips the realm. Fixing it in the
layer map rather than by passing `['cli','integration']` to `load` was deliberate: the false-wins
reconciliation forces any top-level `false` from a framework config, and `integration.exit` is
`isCI()` — false outside CI — so the extra intent would have silently cancelled `cli`'s
`exit: true`. Follow-up: the two prose tables that mirror this map, `_shared/conventions.md` under
`[LAYER_DEFAULTS_TABLE]` and `docs/concepts/layer.md`, still show `integration` only.

### D-118 — A CLI resolves its method with findHandler, not the prefix match

> _2026-09-12 · core/blong-gogo · active · sha256:198a447facc6_

`Remote` is not reachable from the registry's public surface, but `findHandler` resolves the same
entry `Remote._findMethod` would. The guard must be `findHandler` returning a function, because
`handles()` matches only the namespace prefix and answers `true` for `kukum.bogus.thing`, so it
cannot distinguish a real method. Calling the handler directly skips gateway validation and
checkpoints, which a CLI does not need: it constructs its own parameters, and kukum is
unauthenticated.

### D-119 — CLI results own stdout, and framework logs are configured down

> _2026-09-12 · core/blong-gogo · active · sha256:e135f8b621c8_

pino writes to fd 1 directly, so overriding `process.stdout.write` — the obvious trick — does not
catch framework logs; that was verified by trying it. Instead the `cli` path sets
`{log: {level: 'warn'}, apiSchema: {logLevel: 'warn'}}` on the suite and `{cli: {logLevel: 'warn'}}`
on the orchestrator, whose `default` block asks for `info`. `--output=json` therefore stays
parseable while real warnings still surface.

### D-139 — The CLI plumbing moved into blong-gogo, component log levels did not

> _2026-09-12 · core/blong-gogo · active · sha256:87d22c948602_

`core/blong-gogo/src/cli.ts` (exported as `@feasibleone/blong-gogo/cli.ts`) now owns what
`bin/kukum.ts` had hand-rolled: `parseArgv` and `wantsHelp`, `resolveMethod` including the
`handles()` prefix versus `findHandler()` distinction, `isCliEntry`, and `runCli`, which does help
and usage, `load(suite, name, name, ['cli'])`, start, dispatch, keeps stdout for the result while
forwarding everything else to stderr, handles `--output=json|text` with the TTY default, exit codes
and `registry.stop()` in a `finally`. `bin/kukum.ts` went from 273 to about 200 lines, almost all of
it kukum's own usage text, argument-to-method mapping and result rendering, and the new
`bin/blong-cli.ts` demo is about 90 lines. The `cli` intent block in `load.ts` also defaults
`log: {level: 'warn'}` and `apiSchema: {logLevel: 'warn'}`, so a realm no longer has to remember
them. A component's own `logLevel` was deliberately NOT moved: it lives in the component's
`activation` and the framework does not know component names, so every command-driven component
still declares `cli: {logLevel: 'warn'}` and the rule is documented in
`docs/blong/docs/patterns/cli.md` rather than changed. Verified: CLI output byte-identical to the
pre-extraction baseline, kukum 490 of 490, blong-gogo 261 pass and 6 skip.

### D-175 — ACL enforcement has two entry points and one error family

> _2026-09-16 · core/blong-gogo · active · sha256:6355ca208b23_

The generic CRUD gates get/edit/remove (403 acl.denied, 404 acl.notFound for reads so existence is
not leaked), filters find before paging and filters the auto-bound dropdown lists; add is checked
against the scope named by the tables addScope declaration. Realm handlers reach the same SQL
through the adapter port (aclCheck, aclFilter) because the runtime package is not a library
dependency of a realm. Both throw the same acl.\* error names declared in the realm error map and in
the adapter error map, so a caller sees one name wherever the check runs.

### D-178 — Self-scoped tables guard records whose scope points at them

> _2026-09-16 · core/blong-gogo · active · sha256:a437667779da_

party.organization cannot use the forward scope form: the graph is unit --belongsTo--> organization,
so an organization has no scope edge, would count as unscoped, and would fall back to RBAC (i.e.
stay unguarded). Reverse traversal (enumerating the units that belong to it) was rejected: the scope
of an organization IS the organization, and the unit-to-org direction only says which units it owns.
acl.selfScope: true therefore makes the record its own scope - scope set = the record plus its
parent scopes through access.effectiveScope - with no unscoped fallback. Admin holds the
organization scope in the party seed, which is what makes the two seeded organizations
differentiate.

### D-181 — Wildcard ACL rule: targetKind all anchored on the access.any node

> _2026-09-16 · core/blong-gogo · active · sha256:6e7ca7148227_

Approved by the user as option A. An access_acl row with targetKind all matches every record of
every guarded table, in the record and scope paths and on add; targetId points at a bare sentinel
resource named (all records) of type access.any so the foreign key and the ACL Rules page stay
uniform, and core.resource.ensure now supports a table-less bare node. A deny still wins over it.
The access realm seeds an allow-all rule for the Admin role over the guarded party actions in its
production reference data, so an administrator is never narrowed - which is also what makes a newly
created organization readable by its creator. test.acl.flow keeps its out-of-scope proofs by adding
a testViewer login (a principal with no grant) and by writing its own organization deny at runtime.

### D-223 — Call traces get their own channel, gated by config and a signed grant

> _2026-09-19 · core/blong-gogo · active · sha256:b7ec6ae0a854_

Call-phase records (start/end/error/received) currently ride the level API: the gateway's note(),
handlerProxy.recordedCall and AdapterBase.handle all write through port.log.info, so they print
whenever the level admits info, and there is no switch of their own. Owner decisions: (1) they move
to log.calls, a channel on the log internal with phase methods and no level parameter, reached from
a port as port.log.calls - on by default everywhere, stdout off by default and opt-in via config,
with a per-flow opt-out for high-TPS flows, because the flow ledger and the diagrams are built from
these records so there is no fallback if they stop being produced; (2) the per-request capability is
x-blong-grant, a signed-only JWT with {cap, exp}; (3) the gateway verifies it once at the earliest
hook and forwards a plain marker inside meta.forward, downstream processes trust it; (4) it is
minted by a framework CLI intent (blong grant calls) so it ships with the runtime image; (5) the
second cause of the noise is fixed too - SemanticLog.child ignored options.level, so the gateway's
logLevel: warn never silenced it (Gateway.ts passes level to child), and fastify's own request
logging dumped the whole request including the Authorization bearer at info. Opt-out mechanism
concluded: by flow, decided at flow minting from config matched against the entry method, fixed for
the flow's life, carried in meta.forward so every process in the flow agrees, and checked at every
emission point so nothing of an opted-out flow is ever written. Recorded in the flow's config rather
than per call, because a per-call decision could opt out of one hop and leave the rest of a high-TPS
flow recording.

### D-224 — A realm a suite names is no longer loaded twice

> _2026-09-19 · core/blong-gogo · active · sha256:097ca20ab271_

Fixed by recording each realm's url inside loadRealm into a Set carried on the shared api: the
suite's children are realm _factories_, so the parent's wrapper could never read a url off them, and
the framework's frameworkRealms list therefore reloaded every realm a suite had already named (see
the friction entry). Impact to be aware of: each named framework realm was loaded twice, so every
handler group was registered twice and every subject.validation provider twice. Single-loading them
changes _registration order_, which is what made eight blong-access Playwright specs pass again: the
second blong-server copy had been registering server.subject.validation after the realm's explicit
gateway overrides (access.access.validation), so Registry.\_validations() replaced those overrides
with the auto schemas that require capabilityId/roleId/userId. Anything that depended on a doubled
registration - a portal contribution counted twice, a handlerCount of 2 - now behaves as one. The
snapshots that changed for this reason were regenerated deliberately.

### D-225 — Browser realms stay named in a suite's entry

> _2026-09-19 · core/blong-gogo · active · sha256:7007fa31fedd_

Asked whether blong-suite/browser.ts could drop the references to blong the way server.ts does,
since the loader auto-includes the framework realms. It cannot, and the asymmetry is structural: the
server's auto-inclusion resolves each specifier at _runtime_ from the suite's location
(createRequire), while a browser suite is bundled by Vite, which has to see the specifier in the
source it transforms - loadBrowser.ts's createRequire throws, resolveFromSuite swallows it and the
realm is skipped silently. A plugin, a virtual module or an import.meta.glob would each build the
edge at _build_ time and were all rejected for the same reason: they only exist under Vite, so the
tap runner (which loads a browser suite through Node, where the loader _can_ resolve) would see a
different graph. Owner decided to leave the browser entry as it is: it keeps one child function per
realm, with the config block and the unused validation entry dropped. Options if this is revisited:
a Vite-side injection in defineBlongViteConfig (framework-owned, invisible to suite authors) beside
the loader's runtime one.

### D-227 — Call records no longer depend on the component's log level

> _2026-09-19 · core/blong-gogo · active · sha256:45c368fdec26_

A consequence of moving the call records onto their own channel: they used to be written through
port.log.info, which a component above info simply does not have - a port configured at warn
produced no call records at all, silently, and the gateway's notes were only visible because
SemanticLog.child ignored its level option (fixed in the same session). Now the channel is
level-free by construction, so every component that records a call produces the record, and the two
realm baseline screenshots that show record-derived data (blong-template, blong-digest) changed for
that reason and were regenerated deliberately. The template page now shows the gateway's call-error
template with its context (gateway) and the error detail, which is what it showed before the
gateway's level stopped admitting info - so this restores the pre-existing picture rather than
inventing a new one. Anything reading record counts should expect more of them, not different ones:
the templates are the same set.

### D-228 — The embedder's log is held by the runtime, not extended by it

> _2026-09-19 · core/blong-gogo · active · sha256:cd7f8efb0948_

semantic-log's LogBase owns the emitter's construction, one logger per component, retention, the
cluster sink and init/stop. blong cannot extend it: load.ts decides a module is a component by
testing 'prototype instanceof Internal', and semantic-log knows nothing of Internal (nor should it).
So SemanticLog still extends Internal and _holds_ a LogBase, and the two hooks it would otherwise
override are LogBaseOptions: 'envelope' (the $meta a call record carries) and 'translate' (reading
$meta out of a call site's arguments). Reconsidering this means changing that detection or marking
the class with system() - not changing the base.

### D-231 — What stayed in blong, and why the boundary is where it is

> _2026-09-19 · core/blong-gogo · active · sha256:a350836e7fc0_

After the move, blong keeps: the $meta envelope (records and call sites), the binds-downwards
logger() contract and ILog's shapes, the call gate (callTrace.ts: config, opt-out patterns, blong
grant), resolveHome/thresholdOf (pino vocabulary). semantic-log owns: LogBase (construction,
per-component loggers, retention store, call-channel plumbing, cluster sink, init/stop), the pino
dialect (logCall.ts), the call channel (capability.ts), the service's start and cluster opener, and
the attachable facade. Two things stayed that a reader may expect to have moved: blong's pino Log
(it writes through pino transports, so the package owns nothing of it) and semanticContext.ts's
identity/leg/participant logic (~250 lines) - that is the framework's dispatch vocabulary, not the
emitter's.

### D-233 — Colour is decided by the intent rather than by the file descriptor

> _2026-09-19 · core/blong-gogo · active · sha256:2f41fb39f7e5_

Playwright starts the backend with stdout piped, so isTTY() is false and the dev block left the
records plain - while the runner relays those same lines into the terminal and colours its own
output beside them. A piped stdout is therefore not evidence that nobody is watching. The playwright
intent now sets log.color true, and a new ci intent (which the same webServer passes last when CI is
set) sets it false again for a run whose output is captured. Verified on the gateway suite: 99 ANSI
escapes in the runners log lines, 0 with the ci intent, and the tap runner passes neither intent so
its plain output is unchanged.

### D-236 — The test-group flow wraps the scenario, not the dispatch

> _2026-09-21 · core/blong-gogo · active · sha256:74254848cc85_

A test group answers with its steps and they run afterwards, so the flow had to be minted around the
dispatch and the chain, per group. The alternatives were rejected: one flow for the whole run
interleaves unrelated scenarios into one diagram (the groups run in parallel), and a flow per step
would mint executions no one asked for - a step is not an entry. The groups are therefore run inside
their own flow rather than built first and chained after.

### D-239 — A dispatch hop is declared and recorded by the dispatcher itself

> _2026-09-21 · core/blong-gogo · active · sha256:5aa8ea5c81ab_

The hop a dispatch orchestrator forwards is now declared (caller = the namespace it answers for,
i.e. namespaceOf($meta.method), so a shared dispatcher does not credit it to the process) and
recorded through the call channel inside that leg. Recording as well as declaring is the point: the
ledger reads records, and a leg the caller never wrote inside is one it only ever sees as the
callee's receipt. The alternative - emitting a synthetic declaration in the ledger from the leg id -
was rejected: the ledger would be inferring a call nobody made it aware of.

### D-242 — A test group names its flow's phase

> _2026-09-21 · core/blong-gogo · active · sha256:865395adc1d4_

Watch binds the group's display name as the flow's phase around the whole chain (the emitter's step,
exposed through the attachable vocabulary as withStep because blong may not import the emitter
directly). A test group is the entry that owns its flow, and its display name is what a reader sees
in the test list - so the band reads the same as the run does. It is bound around the steps, not
around the dispatch that builds them, because the flow wraps the execution. The vocabulary gained
step for this: the phase mechanism existed, but nothing outside semantic-log could set one.

### D-244 — The public surface declares its calls as `public`, not `gateway`

> _2026-09-21 · core/blong-gogo · active · sha256:b37c5a26eb0a_

The identity the HTTP route declares as the caller of its hop is `public`, not `gateway`. The name
is the logical unit that answered the request - the API surface - and it had to move because
`gateway` is also the namespace the gateway realm answers as: a leg whose caller was `gateway`
calling `gateway.*` drew the surface and that namespace as one participant, and the call as a
self-hop, which is the confusion the name caused in every diagram of that realm. `public` is a unit
of its own: not the process (`blong` - one process hosts a whole suite) and not the namespace being
served. Measured on the gateway realm artifact after the rename: participants `public`, `gateway`
and `db`, with `public->>gateway: public.gateway.bundle.find`, then its answer, then the hop this
realm makes to `db`.

### D-252 — lib.checkpoint is undefined in production, lib.decide never is

> _2026-09-23 · core/blong-gogo · active · sha256:cdf33e3a5f07_

`$meta.checkpoint` is absent in production and `lib.checkpoint` is `undefined` there, while
`$meta.decide` and `lib.decide` are attached in **every** mode. The asymmetry is the point: a
missing point costs a note — and the absent slot is what makes the optional chain free — whereas a
missing branch would skip the work, so `decide` cannot be gated, and a second non-recording variant
would only grow the surface: the recording is a consequence of selecting, not a separate mode. This
is why `createAttachCheckpoint` now always returns an attacher (it used to return `undefined` in
production, so nothing could be attached to a dispatch's `decide`) and why
`Registry._createHandlers` computes `recording` once from `checkpointMode` and uses it for both
`assert` and `checkpoint`.

### D-271 — Allure reporting hangs off the watch config and writes one result per group

> _2026-09-26 · core/blong-gogo · active · sha256:882d034c8589_

Allure reporting for handler tests is wired in `core/blong-gogo/src/chain.ts`, which is where the
`TestExecutor` for a test group is built, and it is configured under the framework's `watch` key —
the component that runs the groups. CI turns it on and generates the HTML report; a dev run is asked
for it through the same key.

Three decisions are worth keeping.

The test case is the group, not the step. A reader calls the group a scenario ("order checkpoint"),
so one result is written per group when it finishes, with the group's steps nested inside it and the
points and branches those steps announced nested deeper. Writing a result per step as well would
describe the same work twice; `allureResultWrite` still exists for a suite that reports a single
step.

The session is process-scoped and lazy, because `allureSessionStart` clears its results directory: a
per-group session would wipe the groups before it. The first group that runs starts it and the
runner's `endAllureSession` closes it once every group has reported, which is why the ending call
lives in `Watch` (the run owner) rather than in the group runner.

The CLI that generates the report is the one this package depends on, resolved from the package's
own `node_modules` rather than from `PATH`, so results are never rendered by a different Allure than
the one that wrote them.

### D-278 — Every load step is measured and warns past log.slowMs

> _2026-09-26 · core/blong-gogo · active · sha256:ff44bb8dc4ff_

Every step of a root load is now measured, and a step that takes longer than `log.slowMs` (default
1000, `SLOW_STEP_MS` in `blong-lib`) is reported at warn level — while it runs, once it crosses the
margin, and again on completion with the elapsed time.

The steps are the suite factory, the config load, layer discovery, every component's import and its
start, and every child realm; import and start are separate labels because an import is the module
graph and a start is the component's own init, and a delayed start that named only `load log` would
not say which to look at. `withProgress` carries the behaviour, so every operation that already
reported progress now also warns when it was slow; its first report lands at the margin rather than
one interval later, which is what makes a slow step visible at one second instead of at five.

The log component is the one step with nothing to log through while it runs — it _is_ the log — so
the loader keeps a bootstrap logger that writes to stderr until it exists. That gap was where the
worst delay hid: nine seconds of nothing, then a burst. The store reports its own slow step through
the logger that is opening it, which is the only channel available at that point and the right one.

`log.slowMs` is the single knob: the loader reads it for its own steps and passes it to the store as
the default for `log.cache.slowMs`. Setting it to 0 turns the warnings off in both.

### D-284 — Allure is guarded on the platform, not on the import failing

> _2026-09-26 · core/blong-gogo · active · sha256:6a0fbe9efa95_

The Allure session is guarded on the platform kind before the lazy import is attempted:
`IChainOptions` gained a `platform` field, `Watch.ts` passes `this.#platform.platform`, and
`canWriteReport()` allows `server` and an absent platform (a direct chain run in Node) while
refusing `browser`. A refusal is reported once per run as a warning that names the platform and says
no report will be produced, and a failed start is dropped rather than left as a rejected session, so
the end of the run has nothing to close and a later group neither awaits a failed promise nor
repeats the message. Rejected alternative: attempt the import and report the failure as a
configuration error, which preserves the accidental case where a browser-flavoured platform loaded
in Node _can_ write the files. It was rejected because the platform is what decides whether the
integration can work at all in a real browser, because the framework's own documentation says a
browser run's results come from the Playwright producer (`allure-results`) rather than this one
(`allure-results-tap`), and because the attempt costs a per-group failure and a dead code path in
the browser bundle for a report that is duplicated in the server load of the same package: the chain
derives `historyId` from the group's full name, so two producers writing the same group read as
retries of one test case rather than as two results.

### D-288 — The EIP chain is reached only through a dynamic import in a browser graph

> _2026-09-26 · core/blong-gogo · active · sha256:f4ce21e63b6d_

Watch.ts now imports the chain for its types and ends the Allure session through a dynamic import,
rather than making @feasibleone/blong-chain's EventEmitter import survive a browser link. Reasoning
the code does not show: the chain is loaded lazily wherever it is used, the group runner imports it
the same way, so nothing gets slower; the browser build already tolerated the edge, so the dev
server's eager link was the only casualty; and a browser-safe base class would have changed emitter
behaviour silently in exchange for keeping a dependency no browser code path needs. The invariant is
guarded by a source scan, src/browserEagerImports.test.ts, because the bundle guard cannot see a
module the loader reaches through a dynamic import — it never enters the built graph.

### D-289 — The captured-run intent is derived from CI, not required from every entry

> _2026-09-26 · core/blong-gogo · active · sha256:040b341bfd4d_

The `ci` intent is derived from `isCI()` in `activeConfigs` rather than required from every entry.
Reasoning the code does not show: the intent means the same thing the environment says — nobody
watches this output — and the loader already derives `exit` from `isCI()` in the same assembly, so
an entry that has to remember the intent is a trap for the next package (this one produced no report
for eight packages while the entries that did remember worked). It is appended _after_ the named
intents, which is where a caller that passes it puts it: the Playwright webServer passes `ci` after
`playwright` so the `playwright` block's colours win, and appending it earlier would have flipped
that. The entries that still pass it keep working (the block merges twice identically), and a
package that wants different captured-run settings overrides the block, since the framework's
synthetic blocks merge before the module's own config.

### D-301 — The handler config reads through a versioned live proxy

> _2026-09-28 · core/blong-gogo · active · sha256:e1a9d547a59d_

The live handler config needed a decision before implementation: what should a live handler config
read through? The handler config is mergeLayerConfig of the module slice (`moduleConfig[name]`) and
the port namespace config (`port.config[namespace]`). Settled and implemented on 2026-09-28. The
decisive fact is that the loader hands the layer the runtime's own config proxy, so the module half
is live by construction and only the copy made it stale: mergeLayerConfig is now wrapped by
ConfigRuntime.liveLayerConfig, which re-merges when ConfigRuntime.version moves and hands the
closure a createConfigProxy instance carrying a before-read hook, so a node destructured at startup
refreshes on its own reads and not only when the root is touched. The port-config re-render half of
the original recommendation was dropped as wrong: re-rendering a port from the values it was started
with is a no-op, and re-rendering it from the runtime slice would discard the context the knex
adapter builds in ready and configChanged. The reload behaviour is asserted through the exported
applyConfigReload in Watch.ts, driven from Watch.test.ts with fake ports.

### D-322 — Every CRUD write case is one transaction, not just the removal

> _2026-09-29 · core/blong-gogo · active · sha256:6de4792ae0c4_

The removal case was made transactional on its own, and the question that followed — what about add
and edit — was the right one: they had the same shape, several statements on the pool, so a create
could leave a core_resource row with no entity behind it (the ghost resource of the retired note,
whose name is then taken for good) and an edit could rename a record and never change the
assignments submitted with it. Both now run in one transaction, and so does merge, which writes the
resource rows it looks up and then the table rows. What made the paths safe in the meantime is worth
noting: the edge writes inside add and edit already went through the transactional syncGraphEdges,
so the flattened paths never disagreed with the graph — the half-applied state was in the record and
its details, not in the authorization view. The remaining gap is realm-side: the access realm's own
add and edit handlers interleave their writes with a call to the db/coreResourceEnsure handler,
which uses its own connection and therefore cannot join a transaction, so making those atomic needs
that helper to become a library function first.

### D-325 — A handler group is reachable from super in its original spelling

> _2026-09-29 · core/blong-gogo · active · sha256:86cd5fe9e551_

The framework used to store a realm handler group's members on the group's local object under their
normalised names only (methodId lower-cases and strips dots), so the prototype chain a handler
literal inherits from held the lower-cased name and not the camelCase one. `super.<name>` is a
JavaScript property lookup and is case-sensitive, so a camelCase delegation silently resolved to
undefined; only the synthetic procedure handlers were stored under both keys (attachHandlers in
adapter/schema/knex/schemaTable.ts), which is why the docs' super.sqlItemListActive example worked
while super.mathNumberSum did not. layerProxy now stores both spellings for every
handler/model/fixture member, mirroring attachHandlers, and leaves validations on the normalised key
alone because Registry.\_validations iterates local and a second spelling of each schema would
register a second name for it that methodParts cannot split. Both spellings on one object are
deliberate: findHandler lower-cases what it is given, super does not.

### D-357 — Expected errors now work through the public gateway

> _2026-10-04 · core/blong-gogo · active · sha256:b477f065e881_

Three changes make a caller's declared failure arrive and be honoured. The RBAC refusal is a typed
error (gateway.notAllowed, gateway.noActions) with the message kept as it was, because matching is
on error.type and a plain Error could never be declared. The JSON-RPC body schema now declares
expect, without which validation stripped the field before the route could read it and the feature
looked unimplemented. And the gateway error handler reads the declaration from the request body,
because a refusal raised in a hook (authentication, RBAC) never reaches the route handler that
resolves expect for the meta. The expectedErrors flag is unchanged and still the security boundary:
the test run enables it through the dev and integration intents.

### D-366 — a namespace Service publishes the RPC port

> _2026-10-05 · core/blong-gogo · active · sha256:dd762c000eb3_

An orchestrator namespace is served by RpcServer on the RPC port, 8091 by default, not on the
gateway port, so the generated per-namespace Service exposes 8091 with targetPort rpc and the
Deployment exposes both rpc (8091) and http (8080) with tcpSocket probes on rpc. GatewayCodec asks
the resolver for `rpc-<namespace>`, so ResolutionK8s strips that prefix and returns
`<namespace>.<namespace>.svc.cluster.local`. A suite opts in with resolution.impl: kubernetes,
mirroring how the log component picks its implementation.

### D-390 — release replaces prod, and turns the semlog links off

> _2026-10-06 · core/blong-gogo · active · sha256:7f5195e8fa0d_

The new release intent replaces prod rather than sitting beside it: one name for one idea, the
configuration uat, staging and prod share, so what is tested is what ships. It also suppresses the
semlog:// links, which needs a knob of its own because two producers mint them, the semantic refs
and the pino pretty printer, and the semantic package must not be imported at all in that intent. No
alias for prod is kept.

### D-407 — A database with no counters owes no rebuild

> _2026-10-06 · core/blong-gogo · active · sha256:db4e3c545aee_

The path refresh drain queries core_counter at startup, and it now answers instead of throwing when
that table is not there: a database with no schema has no counters, so nothing can owe a rebuild,
and a process that was only asked to plan, which is what the k8s intent is, connects to the
deployment database to read its configuration and must not die because the schema has not been
created yet. The match is deliberately narrow, errno 1146 or sqlState 42S02 or ER_NO_SUCH_TABLE,
because a broken connection is a different failure and must still be loud, and both cases are pinned
by a test. The generation run still exits 1 outside a cluster for an unrelated reason: the suites
microservice connection names the host db, which only resolves inside one, so the k8s intent should
eventually not connect at all.

### D-431 — `db` is not an intent; the schema work belongs to `upgrade`

> _2026-10-07 · core/blong-gogo · active · sha256:30cc7e22a876_

The framework carried a db intent whose only effect was exit: true, so it named no work at all and a
run that used it connected to the database and did nothing, while the docs described it as database
creation and seeding and the generated migration Job carried it. The user's hint settled it: db was
introduced by accident and caused misalignments, so it is gone from load.ts, from both intent tables
and from the docs, and upgrade is the intent that brings a database up to date. The exit for upgrade
lives in the framework block beside cli and k8s, because when a run is over is the framework's
business, while what the run does is the owning adapter's: schema.sync and schema.seed in the db
adapter of the blong-server realm, the same block being available to any other adapter that declares
it. Alternative considered and rejected: keeping db as a deprecated alias, which leaves two names
for one intent and the ambiguity that produced the misalignment.

### D-432 — Exclusion groups are declared on the entry and refused by the loader

> _2026-10-07 · core/blong-gogo · active · sha256:e0d910497bcd_

The framework documented exclusion groups as designed but unimplemented, which left the one
combination worth catching - dev with release - to merge silently, the later block winning wherever
the two overlap. A suite now declares intentsExclusionGroups on its own server() definition, and
loadRealm tests the active intents against every group right after the definition is materialised
and before a single config source merges, so a refused run costs one message that names both
intents. A group allows at most one active member rather than a fixed pair, because the field reads
as pairs either way and a set is what the check needs. Alternatives rejected: warning instead of
refusing, which leaves a process that is neither the one nor the other and merely says so in one
line of startup log; and reading the groups from the merged config, which is only available after
the merge the check exists to prevent. The declaration is a definition field and not a config block
on purpose: no intent should be able to switch off the check that guards it.

### D-442 — The gateway pair is resolved once at load and handed to both readers

> _2026-10-07 · core/blong-gogo · active · sha256:7630bfb1fa11_

The bridge that defined accessors from gateway.public to remote.client is gone: load.ts resolves the
pair into gateway.sign and gateway.encrypt and copies the same material to remote.client before any
component is constructed, so neither reader has to wait for the other. Load time is what removes the
ordering question the accessors existed for, because the rpc client builds its MLE crypto at
construction and the gateway publishes only when it registers its plugin. A half that nothing
configured is generated here, with the specs and the warning text shared with Gateway.ts, which
keeps the same last resort for a gateway built without the loader. The config is read from
configRuntime.rawSnapshot rather than the proxy, because a read through that proxy returns a path
proxy and resolving one of those writes the path into itself.

### D-443 — The framework prunes the envelope rather than the renderer skipping it

> _2026-10-07 · core/blong-gogo · active · sha256:f563c6a3c0b8_

semanticRecord.toLogCall lifts mtid and method into the record's own slots and now removes those two
members from fields., dropping the envelope entirely when nothing else is in it. The alternative was
teaching the semantic renderer to skip members the header already shows, which would have left the
duplicate in JSON mode and in the retained store. Members that were not lifted stay, including a
value that is not text, because a method that never reached a slot is nowhere else on the record.

### D-444 — A log line names its caller by message pattern, not for every record

> _2026-10-07 · core/blong-gogo · active · sha256:9971a1dcc91a_

log.callSite is a list of regular expression sources matched against a record's message, and a match
adds site, the first frame outside the logging path, to that record. A list rather than a switch
because the interesting line is one particular message and naming the caller of everything buries
it, and nothing is captured for a message that matches none of them. The translation interpolates
pino's printf shape now and always names the caller of a call in it, because no call site in this
repository writes that shape, so one arriving is a dependency's; that is how the fastify bearer-auth
refusal, which logged unauthorized: %s with the reason dropped, was placed. The semantic
implementation matches the formatted message; under pino the match is made where the framework
builds each component logger, because pino has no hook that sees a message.

### D-448 — The mle write-back publishes public halves, not the signing keys

> _2026-10-08 · core/blong-gogo · active · sha256:b5b18b4f5ac8_

Asked whether the two lines that write the resolved pair back into `config.sign` and
`config.encrypt` are needed: they are not needed for signing, and the comment that justified them
was wrong. `mle.keys` is the public half of the pair (`core/blong-mle/src/crypto.ts`: `keys` exposes
the PUBLIC JWKs, while `signEncrypt`/`decryptVerify` are bound to the instance's private keys), so
those two lines do not put the process's signing keys on those paths — they put the public halves
there, over the material the loader resolved, which is what the paths hold otherwise. HEAD does not
have them at all: they arrived in an uncommitted session, and `git log -S` finds no commit that
introduced them. Nothing in the framework reads those paths for private material: `Gateway.ts` uses
them for truthiness and hands the same config to the plugin, whose crypto is built before the
write-back runs. The reload question is settled by a test rather than a reading: the gateway
implements no `configChanged`, so the runtime creates the port again (`Watch.ts`), the gateway
merges the incoming config into its own `#config` class field, and the write-back is a property
assignment on that copy — the pair it replaced keeps its private half, so a rebuilt instance
resolves the pair again and can sign. The decision is to keep the lines, with a comment that says
why. One claim had to be corrected rather than kept: this endpoint reading said the lines keep
private material out of "a `/api/sys/config` snapshot", and that endpoint serves
`configRuntime.rawSnapshot` (`SystemDebug.ts`), the merged snapshot itself, where the loader's
material sits with `d`. The fix is at the boundary rather than in the snapshot, because the pair is
legitimately part of the configuration the endpoint exists to show: the route now answers with the
snapshot redacted, and only values that are JWKs lose members (`d`, `p`, `q`, `dp`, `dq`, `qi`, `k`,
`oth`), so a config property merely named `d` still arrives. The guardrail stands on its own —
`systemDebug` is never enabled in production. Tests hold all of it in `core/blong-gogo/src`:
`mle.test.ts` (the route and the published copy publish no private member, and the write-back
repoints the property while the material it replaced stays intact), `gatewayKeys.test.ts` (a rebuilt
gateway over the same source resolves the pair again and can sign) and `SystemDebug.test.ts` (the
config route serves the pair without its private half and leaves the rest of the configuration
unchanged). F-427 records the misreading that led here.

### D-449 — A separator stays in the wire name and the lump spelling is dropped

> _2026-10-08 · core/blong-gogo · active · sha256:01ab717bdd44_

`methodParts` keeps the underscore or hyphen it was given, because the separator is what says which
words form one part and the k8s adapter needs it to rebuild the client spelling. The consequence is
deliberate: a compound kind written as one lump can no longer be split back, so it fails with
`k8s.noMethod` naming the method it built instead of quietly matching nothing, and `METHOD_RESOURCE`
is gone rather than kept as a fallback. Every in-repo wire name, the adapter tables and the realm
`RESOURCE_TYPE_BY_KIND` moved to the separator form in the same change, so nothing in the repository
depends on the old spelling.

### D-497 — A one-off topic read waits for its group assignment

> _2026-10-10 · core/blong-gogo · active · sha256:e9bbea228280_

A one-off `topic.find` now waits for its consumer group's assignment before it reads. The read used
to set a 3s consume timeout and consume immediately from `ready`, but the broker holds a group's
first rebalance for `group.initial.rebalance.delay.ms` (3s by default), so the consume landed before
the assignment and came back empty for a topic that had messages — which is how the commander's
`message` level read empty while `topic.list` listed the topic beside it. `start()` waits for its
own assignment for the same reason, so the read now polls `assignments()` the same way, gets a 5s
consume timeout that covers a fetch, and gives up on a 20s deadline; the promise always settles with
an array, because the caller's contract is "an empty topic, never a malformed RPC response". The
cost is the join itself — roughly 3s per read, since every read uses a fresh group id so that
`auto.offset.reset: earliest` keeps reading from the beginning. The alternative was the seeder's
group-free approach, assigning partitions with explicit offsets, which is faster but needs
per-partition watermarks and reimplements assignment; the group read covers every partition and is
what the rest of the adapter already relies on.

### D-501 — An update carries the fields the server owns, not just the manifest

> _2026-10-10 · core/blong-gogo · active · sha256:0a0ee33ee075_

`apply` reads the object before it writes it and then threw the read away, replacing the object with
the manifest alone. A `spec` key the manifest does not name is either one nobody asked for — the
server defaulted it — or one the server _assigned_, and a replace that omits it asks the API to
clear it. Most kinds tolerate that and land back on the same default, which is why the blind replace
went unnoticed for so long. A bound `PersistentVolumeClaim` does not: its `volumeName` is assigned
when the claim binds and its `storageClassName` is defaulted at creation, the tree names neither,
and the kustomize e2e was refused on every pass after the first with
`spec is immutable after creation` (status 422) — a release that never reported Ready over two
fields the tree had no opinion about. The update body is now the manifest laid over the object the
read returned, merging the first level under `spec` only: that is where the server-owned fields live
(`volumeName`, `storageClassName`, a Service's `clusterIP`), while a declared object — a pod
template, an env list — stays the manifest's whole, so a field dropped from the tree still
disappears. The race path (a create that answered `409 already there`) re-reads and does the same,
so there is one update semantic rather than two. What the merge cannot express is removing a field
declared directly under `spec`; no tree in this repository needs that, and a reconciler that did
would have to carry last-applied state the way `kubectl apply` does.

### D-520 — The shutdown bound is reported, not changed

> _2026-10-11 · core/blong-gogo · active · sha256:aeefaca020e0_

Verifying the signal path found that blong's graceful-shutdown bound and the Kubernetes default
grace period are both 30 seconds, so a hung teardown is SIGKILLed at the instant its own timer
fires. Left as found and reported instead of edited, because the two numbers have different owners:
the bound is runServer.ts and applies to every deployed process, while the grace is written by
whichever tree deploys one, and moving the default would change the exit path of every realm at
once. The question for the user is which half moves — the bound below the default, the generated
terminationGracePeriodSeconds above it, or both — and whether the bound should be readable from
config at all, since no call site passes one today.

### D-530 — The browser keeps its MLE pair in localStorage

> _2026-10-11 · core/blong-gogo · active · sha256:53537bacebf0_

A caller opens its session with the pair it presents at login, and every later call is verified
against the signing half of it, so a reload that mints a new pair signs with a key the session never
saw and the gateway answers Decryption failed with a signature failure underneath. The codec already
wrote the pair to localStorage and never read it back, which is what made a page that logs in by
reloading fail on its first call; the read is restored. The cost is real and belongs in the open: a
private JWK in localStorage is readable by any script on the origin, so a cross-site scripting
foothold there is a signing key. The alternative is to let the caller's keys travel with every call,
which means the authenticated request has to carry them the way a public one does, and only the
process that verified the token may trust them.

### D-537 — Two skip settings, and the session step answered through the resolver

> _2026-10-12 · core/blong-gogo · active · sha256:cef0f1b5c34e_

canSkipSocket answers whether this process may answer a call, and it now takes a regular-expression
source as well as a boolean, so a process can resolve part of what it can reach and send the rest
out. That is the local half. The routing half is skipGateway, in GatewayCodec's own config, checked
in gateway() where the decision about a gateway is actually made: it names the methods a gateway
must not carry, in the same three shapes, and it replaces the hardcoded identity.checkInternal name
that used to sit there (F-497). A skipped method falls back to the ordinary path, and what that
resolves to is the resolver's answer, which is why the two settings compose instead of overlapping:
a method kept out of the gateway is then answered in-process or sent to the namespace by
canSkipSocket alone. The framework's own session step needed one more piece to be in that group. The
codec asks for the caller's session from inside its verification, and it was handed the raw
transport, so it could only ever dial — past the resolver, past canSkipSocket, and straight at an
identity namespace the operator does not publish. It is now handed a caller that goes through the
resolver (RpcClient), so the process that verified the token answers its own question, and a
deployment that runs an identity service still reaches it. Proven in the cluster: with no identity
Service in blong-system at all, the operator's portal logs in and the three-test spec passes,
RECONCILE 200 included. An earlier attempt put a gateway.skipSocket beside the gateway port and had
the loader derive a second value for the resolver; it was replaced by this, which keeps one setting
per question and needs no bridge.

### D-547 — Config validation: opt-in schema, composed allow-list, top-level only

> _2026-10-14 · core/blong-gogo · active · sha256:1993e93c612f_

Config validation is wired as: every module's config block is checked for unknown top-level keys,
and a module that declares a `validation` schema also gets type checks. The allow-list is the
module's children, the keys its own source config blocks name, the names of the ports and layer
members it registered, and the framework keys. Three choices were forced by reality rather than
preference.

The platform root used to judge only the keys the command line introduced, because a shared rc file
couples many suites. That narrowing is superseded: the root judges every key now, shared rc keys opt
in with a trailing `?` when the component is present and active (@@D-1420 @@D-1422), unknown keys
are computed from the block and the composed allow-list rather than TypeBox's error shape
(@@D-1419), and an optional key and its non-optional twin may not share one configuration source
(@@D-1421). The same convention extends to adapters and orchestrators as layer members (@@D-1423).

Ports are opt-in on a declared schema: the slice a port receives is its parent realm's declaration
of it, so a port with no schema cannot distinguish a parent-declared key (backend gets host,
protocol, imports from its realm) from an override.

Required keys and nested unknown keys are NOT enforced: the declared schemas predate enforcement and
are incomplete (codec declares Object({}) and still carries k8s; testClient requires a key its
config never sets). Enforcing them fails valid configuration. A todo tracks tightening this.

### D-548 — A config reload is validated before its snapshot is installed

> _2026-10-14 · core/blong-gogo · active · sha256:19a4085b817a_

A config reload is validated before its candidate snapshot is installed. ConfigRuntime gained a
validator hook (setValidator) that runs after the candidate has been merged and before it replaces
the current snapshot; a throw rejects the reload, keeps the previous configuration and reports the
rejection, and reload() returns an empty diff so the caller neither installs nor acts on it. The
loader registers one validator per module, each holding that module's declared schema, its composed
allow-list and a getter that re-derives its block from a whole candidate snapshot: the root's getter
is the snapshot itself, and a child's indexes its parent's getter by the child's name. The getter is
threaded through loadRealm's recursion as a trailing parameter rather than a path, because a realm
wrapped in its own minimal suite re-enters loadRealm for the same logical level and a path could not
survive that. The root registers the combined hook and, in the same place, attaches the runtime to
the watcher: the watch component is built by the load's component loop, so the earlier attachment
was a no-op and config-file changes were ignored entirely (F-524).

### D-554 — The allow-list includes the keys the parent and a handler group put in the block

> _2026-10-14 · core/blong-gogo · active · sha256:2afa4b02bace_

The allow-list a module's config block is judged against has four sources, and two of them are not
in the module's own source. One is the parent's block for it: `loadConfig` merges `parentConfig`
last, so every top-level key of the block a module received was written as `<name>.<key>` by its
parent's config, or by an rc file or the command line addressing the parent — a suite root declaring
`commander: {showParentRow: true}` for its child realm is the documented way to tell a realm what
its pages render, and the realm's own source never names the key. The other is what the loader
merged in while the children loaded: a handler group carrying its own `config.ts` becomes a key of
its realm's block under the group's folder name (`orchestrator/cfg/config.ts` → `cfg`), which the
realm's source does not declare either. Both were missing when the check first shipped, and each
broke a real suite: `realm/blong-commander` lost its whole Playwright leg to
`unknown key 'showParentRow'`, and `test/framework/nscfg` failed on `unknown key 'cfg'`.

The lesson is that the allow-list is not "what the source says" but "what the module's structure
legitimises", and the loader itself is part of that structure: the keys it merged into a block
before validation are structure, not configuration. A key is therefore unknown only when no child,
port, declared config block, parent block or group config accounts for it — which is still the
`--x.y=z` addressed one level too shallow (@@F-370 @@D-547).

Accepting the parent's keys weakens one case on purpose: a typo addressed to a child
(`--commander.showParentRows=1`) now reaches the child and is accepted, because the child cannot
tell it apart from a legitimate key its parent wrote. Catching it needs the parent's declared schema
to be complete for that child and the check to seal the child's block one level down, which is the
step T-340 describes.

A third shape reaches a module through the parent and is worth naming, because it is what broke
`realm/blong-access` and `realm/blong-gateway`: a layer folder with no `layer.*.ts` activates as
`{default: true}`, and that value is merged into the block of the component the layer loads — so the
framework's own `orchestrator` component was judged to have an unknown key `default`, which failed
both suites at load, before a single test ran (three seconds of "test process exited with code 1").

### D-555 — A cli run's command line is the command's interface, not configuration

> _2026-10-14 · core/blong-gogo · active · sha256:c2b97b5186f7_

The root's unknown-key check is narrowed to the keys the command line introduced: an argv key is the
one kind of override the developer typed for this run, so it is the one that may be judged and the
one an rc file's foreign keys must not drown out. A suite run through the framework's CLI plumbing
inverts that. `runCli` parses `process.argv` itself and passes the flags to the handler as params,
while the same flags also reach the config through the generic argv merge — so `--value` and
`--output` arrive at the root as top-level keys that nothing legitimises, and judging them named
every command flag an unknown key: `demo/blong-cli` lost 7 of its 14 contract tests to
`blong-cli: Invalid configuration for blong-cli: unknown keys 'value', 'output'`.

Under the `cli` intent the narrowed set is therefore empty. Nothing at the root is judged on the
command line, while type checks and the checks of every nested module are unchanged. What is given
up is the naming of a mistyped child on a cli invocation's command line — the one report nothing
else in such a run would produce. That is the trade the intent's semantics ask for: a process that
exists to run one command has its command line as its interface, and its own parser is the authority
on what a flag means.

The same shorthand arrives from the other side and is worth knowing when a block is read: a layer
folder without a `layer.*.ts` gets the activation `{default: true}`, which is merged into the block
of the component it loads — that is why a module may legitimately carry a top-level `default`.

### D-580 — Framework realms load before suite children

> _2026-10-18 · core/blong-gogo · active · sha256:67d76c6a720b_

The loader used to append the framework realms after the suite's children. That put a suite's own
test runner before access and blong, whose auto-provisioned test dispatches also claim the test
namespace; the last port to claim it served the method, so test.run.start never reached the runner
and the gateway serialized an undefined result. The framework realms are the foundation, so they now
load before any suite child, and a suite that names one still gets it once because loadedRealmUrls
skips the duplicate.

### D-619 — A read projects the resource name in its own statement

> _2026-10-25 · core/blong-gogo · active · sha256:d53a0c2b4889_

A row's own display name is projected in the statement that reads the row: the read adds one left
join to core_resource keyed by the table's declared primary key and selects resourceName under the
virtual name field, the same shape a requested label already uses. The create and the edge rows keep
the batched lookup instead, for two different reasons: the create has just written the resource row
and uses the name it actually holds, which may be the existing one it did not overwrite, and an edge
binding's table may carry a display column of that name which must win over the joined one. The
change is invisible on the wire, so the proof is the realm suites that browse resource-backed tables
and filter their details by name.

### D-646 — The suite version is the loaded package's, not a config value

> _2026-10-27 · core/blong-gogo · active · sha256:03754d47bcf1_

A suite's version is a fact about the package it lives in, so the framework reports it:
`Registry.describe()` carries `pkg`, published by the loader from the root module's manifest
(`mod.pkg`, which the loader fills from `createRequire(url)('./package.json')` when the entry
declares none), and `planFromRegistry` takes `suite.version` from it when the config names none.
Before this, the generator's fallback asked the _kustomize realm's_ own manifest first and always
answered, so a suite's version could only be stated in its entry — and `realm/blong-sport/index.ts`
carried a `pkg` read and `version: pkg.version` for that reason. Now a release bumps `package.json`
and nothing repeats the number; the entry declares no `pkg` and no version, and the plan reports the
manifest's. A version the config names still wins, because a CR is entitled to deploy a revision the
artifact does not carry.

### D-661 — A maxLength above 65535 maps to a longtext column

> _2026-10-28 · core/blong-gogo · active · sha256:fbfff67d4640_

A screenshot stored as a data URL does not fit MySQL TEXT, which is what a string with a maxLength
above 255 is mapped to today, so the schema adapter gains one branch: maxLength above 65535 asks
knex for text with the longtext type, which knex already accepts as a second argument. The
alternative was to store the image outside the database, and the requester chose the longtext
column, so the mapping is what makes that choice workable without a bespoke column type in every
realm. sqlTypeToTypebox already reads LONGTEXT as a string, so a round trip through schema sync
keeps the same TypeBox type and no other layer needs to know. The rule is driven by the declared
maxLength alone, so an existing table with a large maxLength changes type on the next upgrade and
nothing else moves.

### D-686 — A Slack port checks its tokens at ready and drops the descriptor

> _2026-10-29 · core/blong-gogo · active · sha256:296470b29697_

The Slack port checks every configured token with `auth.test` from its `ready` hook, the way the
Viber port registers its webhook there. Nothing needed registering — a Slack app's Event
Subscriptions URL is a dashboard setting — but a rotated token that the configuration did not follow
failed on the first message a person sent, which is the worst place to learn it. The call logs a
warning rather than throwing, so a process started before the app exists still serves, and the
descriptor handler that had been written for the check was deleted: nothing called it, and two
implementations of one HTTP call is one too many.

### D-688 — The Slack port points its app at the tunnel on every start

> _2026-10-30 · core/blong-gogo · active · sha256:1a33913d1d21_

A Slack app's request URLs are app settings, and an ngrok hostname changes more often than anything
else in a local chat setup, so the port rewrites them at startup instead of asking for a dashboard
visit per restart. The address is not configured: the port asks the ngrok agent
(`127.0.0.1:4040/api/tunnels`, `ngrokAgentUrl` when it is elsewhere) which tunnel forwards its own
listening port, taking the https one when both protocols forward it and ignoring a tunnel for
another port, because a machine often runs one tunnel per listener. Then, for every account with a
configuration token, it probes that tunnel, exports the manifest with `apps.manifest.export`, and —
only when the app does not already point there — writes `settings.interactivity.request_url` and
`settings.event_subscriptions.request_url` and sends it back with `apps.manifest.update`. The skip
is part of the decision rather than an optimisation bolted on: `apps.manifest.update` is one of the
most tightly rate-limited calls Slack has, and a process that restarts on every deploy would
otherwise spend that budget writing a manifest that says exactly what it already says, while
`slackManifestPointsAt` demands all three settings match — interactivity enabled and both URLs equal
— because one left on an old hostname is an app that receives half of what it should. `ngrokUrl` on
the account remains as an override for an agent somewhere else or a fixed hostname, and an account
that names its own `url` — a simulator, a proxy — is never repointed, because nothing publishes it.
Viber needed no manifest: `set_webhook` was already called at ready and now takes the same
discovered address. Every failure is a warning — the process serves what it can and the next restart
retries.

### D-689 — A webhook ack that varies by payload is a port hook

> _2026-10-30 · core/blong-gogo · active · sha256:146b30432745_

An answer that depends on the payload is decided by a hook on the receiving port, not by a special
route or a second listener: `IWebhookHooks` gained `acknowledge`, which runs on the request after
the identity and before the realm, and `undefined` leaves the port's configured `response` standing.
The alternatives were rejected for what they cost elsewhere — a separate Slack interactivity path
would duplicate the signature check and the account lookup that `slack.in.identity` already
performs, and teaching `webhookAnswer` about form bodies would put one platform's protocol inside
the shared receiver. The hook is also what makes the answer stable for a retry: the ack is computed
once, so a duplicate delivery is answered exactly as the original was. Per-port rather than
per-route because a port is what a deployment configures, and the handler beside it
(`slackIn.acknowledge`) is where a platform's rules live.

### D-698 — The gateway takes params by name, not by position

> _2026-10-31 · core/blong-gogo · active · sha256:55f0b57ee485_

The public gateway keeps by-name params: `params` is the one value the method's schema declares, and
a handler takes that object. Positional params are the _internal_ RPC server's shape, where a call
is a list of a handler's arguments with `$meta` last (`rpc.http` posts `[[100, 20, 3, 0.4], {}]`
to 8091), and copying that shape into a gateway example is what made the two look interchangeable.
There is no need to accept the array form: no committed gateway example sends a wrapped value to a
method that has a schema — `test/framework/gateway.http`'s `[100, 20, 3, 0.4]` is a method whose
params really are `number[]`, and `demo/blong-hello`'s `[{...}]` "worked" only because that demo
exports no `Handler` type, so nothing validated it and the array was passed through and ignored. The
price of the union that made both forms legal was visible everywhere: every gateway route's body
schema became `anyOf` in the published OpenAPI, and a call the documentation does not promise was
silently accepted, to spare a caller a 400 that names the expected shape. An example is a claim
about the contract, not the contract; when one disagrees, the example moves.

### D-713 — The upgrade intent starts no gateway, socket or introspection surface

> _2026-10-31 · core/blong-gogo · active · sha256:b3b7f68777d9_

The `upgrade` block in `core/blong-gogo/src/load.ts` carried only `exit: true`, so a migration run
still built a gateway — and the gateway is what asks for the generated validations, a sweep that
reads every public model through the handler proxy (`core.label.model`, `access.access.model`). With
no server started there was nothing to answer that call, so every bare upgrade ended in
`getaddrinfo` on `rpc-core` (`F-653`). The block now turns off `gateway`, `rpcServer`, `apiGateway`,
`restFs`, `systemDebug` and `mcp`, the set `cli` and `k8s` already turn off, because a migration has
nothing to serve and a listener opened during one is a liability rather than a facility. The
framework's block wins over a realm's own intent list, which is intended and already true of `k8s`
for the realms that name `gateway` there: a realm that genuinely needs a serving component mid
upgrade should report it as a finding, not inherit one by accident.

### D-714 — A local model rides the OpenAI-compatible provider, not an Ollama kind

> _2026-10-31 · core/blong-gogo · active · sha256:b9ac6599282b_

A real local model is wired with the `vercel` account kind and a base URL, not with a dedicated
Ollama provider. Ollama serves an OpenAI-compatible `/v1`, so `createOpenAI({baseURL})` already
reaches it: the account names the model, the host and a placeholder key, and nothing else in the
adapter changes. A provider package (`ollama-ai-provider-v2`, or `ollama-ai-provider`) would add a
dependency for the same HTTP call. What the choice does not give is Ollama's own options (`num_ctx`
and friends): those are a provider-specific knob, and a deployment that needs them can add a `kind`
rather than bend this one — the account map is per intent, so the second kind costs nothing where
the first is used.

### D-715 — A tool call written as text is read back, not dropped

> _2026-10-31 · core/blong-gogo · active · sha256:acbc8bb38fd3_

A local model may answer with its tool call instead of making it. qwen2.5-coder:14b on Ollama's
OpenAI-compatible endpoint replied with a JSON body `{"name":"writeFile","arguments":{...}}` as text
and `finishReason: stop`, so the realm ended the session exactly at the step where the work was
supposed to happen — a failure that looks like the model ignoring its instructions. `agentVercel`
now reads a call out of the reply when the SDK reported none (`vercelSalvage`): it is the same
`IAgentToolCall`, run through the same tool boundary, and a name the caller did not declare is
ignored rather than guessed at. Two unit tests cover the salvage and the system-turn split, and the
realm's real-model group covers the round trip through a live model.

### D-718 — The dsh runtime is an image pin, not a monorepo dependency

> _2026-10-31 · core/blong-gogo · active · sha256:b2f43555ebe9_

Installing @deepseek-ai/dsh beside the client makes rush update fail with ERR_PNPM_IGNORED_BUILDS,
because its install scripts need an approval the rush configuration does not grant, and granting it
is a repository-wide decision about running third-party build scripts. The client spawns a dsh
runtime the adapter never resolves itself (dshBin is deployment configuration), so the image is
where the pin belongs: the realm's README names the package and the version, and a deployment that
runs a deepseek account installs it beside the client. The requirement is unchanged; only the place
it is recorded moves.

### D-720 — An implementation module lives in a folder the loader does not scan

> _2026-10-31 · core/blong-gogo · active · sha256:eb3903f9b783_

adapter/server is not a directory of related modules but a list of base adapters and the handler
group each one serves: the loader scans it and imports every code file in every process that carries
the adapter realm, which is all of them, so a module without a default export is imported and
dropped — cost without registration — and a module with one becomes a child. The engine kinds and
the shared helpers therefore live elsewhere: src/agent/ for the kinds, reached only through the
computed await import in adapter/server/engine.ts, and src/adapter/impl/ for the helpers an adapter
imports (acl, pathRefresh, slackManifest, ngrokTunnels, workspaceFs, workspacePath).
folderShape.test.ts pins the folder to adapter instances and to group folders named after the base
that serves them, with no exceptions — the inbound half of slack and viber moved into slack/ and
viber/ for that reason, and the agent base became engine so its folder had a module of the same
name. The scan itself is load-bearing and was kept: removing children: `['./server']` and resolving
extends by convention made every extended instance lose its methods, because a base's handler groups
are children of the adapter realm and that is what registers them — the failing call was
workspace.repo.prepare not found. A lazy base would therefore have to load its groups with it
(T-593). The rule that stands: a heavy package is imported inside the function that needs it
(D-700), and anything that is not an instance belongs in a folder nothing scans.

### D-721 — thunk is a realm key; the auto-manifest stops at group ownership

> _2026-10-31 · core/blong-gogo · active · sha256:71818abdf54c_

The mechanism is there: RealmImpl.addLayer writes a component's factory into registry.ports at load
time and createPort later replaces that entry with the instance, which is what an extends name
resolves against; both call sites already await, so a promise-returning port entry is a valid lazy
prototype, and late registration stays safe because addModule pushes into live maps and Watch.load
returns the (api) => api closure that performs it. What cannot be auto-created by scanning is the
group side: a base's methods are its handler-group folders, and which folders belong to which base
is declared by the base's own imports (the agent base selects the engine group, slack selects its
in-bound one), which is only readable after importing the module. So a thunk folder has two honest
options: load a base's groups together with it by reading its imports after the import and
registering the matching sibling folders, or accept a naming convention. The first is the design to
build, proved against a fixture realm before the adapter realm migrates. The key belongs on the
realm definition rather than on blong-gogo, because base adapters are expected to move into the
realms that need them: an extends name is already realm-qualified, so a prototype a realm ships is
reachable with no change in the registry.

### D-722 — A prototype is not a port: thunks live in their own map

> _2026-10-31 · core/blong-gogo · active · sha256:4ac3142ae1b6_

Registry.start walks the ports, so registering a lazy base in ports does not defer it — it starts
it. The first attempt did exactly that and every base started, then kafka threw on a config section
the base never gets as a port. A prototype therefore needs a second map: registry.thunks holds a
resolver per name, start ignores it, createPort does not reach it, and AdapterBase's extends
resolution asks ports first and thunks second. The resolver registers the base's handler group as
methods — those are the base's methods, and an instance imports them — but never registers the
module as a layer, because a layer becomes a port. The realm declares thunk: `['./server']` instead
of children, and because every group folder is now named after its base the resolver needs no
manifest: each base module pairs with the group folder of the same name

### D-723 — kind drives the loop, provider says what the model speaks

> _2026-11-01 · core/blong-gogo · active · sha256:b7d64fad2bba_

An account now answers two questions instead of one. kind says who owns the loop (sim, vercel,
mastra, deepseek); provider says what wire format the model answers in, defaulting to the OpenAI
chat-completions shape because that is what services publish as their compatible endpoint — OpenAI,
Azure, Ollama, vLLM, LM Studio, OpenRouter, Groq, Together, Mistral, DeepSeek, xAI, Gemini's
compatibility base and Anthropic's own compatibility layer. Anthropic and gateway are native
providers, and both ship with the framework (@ai-sdk/anthropic and @ai-sdk/gateway beside ai); they
are still loaded through a computed specifier, so an image that prunes one starts and only the
account that names the missing one fails — the rule loadKind already follows. Base URL, key, headers
and the model name are the whole configuration, which is what stops a vendor from entering the code:
the two step engines now call one factory instead of building createOpenAI themselves. Reasoning
effort reaches the SDK as its own reasoning setting, which translates per provider rather than one
vendor's flag the rest ignore, and a parameters bag is merged last for the settings the typed fields
do not cover — so the escape hatch wins over the shortcut it overlaps.

### D-730 — blong-gogo: a model's Markdown becomes mrkdwn in the Slack port

> _2026-11-01 · core/blong-gogo · active · sha256:62396db3a920_

A model answers in Markdown and Slack reads a dialect of it, so the answer was arriving as literal
punctuation. The translation lives in the slack adapter (adapter/server/slack/markdown.ts) and is
applied by slack.message.sendRequestSend, not in blong-chat or blong-agent: every platform has its
own dialect, so the realm must keep handing a port plain Markdown and the port owns what its
platform can read. Conversion and splitting are two functions on purpose, because a caller that
chunks text it already converted must not convert it a second time, where bold would turn into
italic. A table becomes a fenced block, the only shape a grid survives in a text message, and an
image becomes a link, because a text message cannot carry one.

### D-742 — The generic find normalises the order clause it is sent

> _2026-11-03 · core/blong-gogo · active · sha256:c9b1ab6421a3_

The generic `find` in `core/blong-gogo/src/adapter/server/knex.ts` normalises the caller's order
clause before it reaches knex, and the `switch` fallthrough that throws `knex.generic` now warns
with the verb it did not recognise.

The normalisation is not cosmetic. A portal sends `orderBy: [{field, dir}]` (`useTableList`, the
Explorer) while knex reads `{column, order}`, and knex formats a term it cannot read as the
identifier `undefined`: the clause becomes an ordering by that name, and MySQL answers
`Unknown column 'undefined' in 'order clause'` on every column the reader sorts by. The shape had no
test because nothing sorts by default, so the defect appeared only when a reader clicked a header.
Both spellings are accepted rather than changing the client, because `{field, dir}` is what the
model system already documents and a browser is the harder thing to redeploy.

The warn is the part that matters for the next investigation. `knex.generic` is the one throw a
reader cannot attribute from the error: it names no verb, carries no SQL, and is a _declared_ error,
so the logging boundary treats it as expected and records nothing. That is why the marine family
tree was attributed to the reserved word `order` (T-599) when the report never said what was
actually wrong. A real driver failure carries its SQL; this throw carries a mystery, so it states
the verb and the method it could not serve.

Knex was never the suspect: it backticks every identifier the builder passes as an identifier, so a
sort on the reserved word reaches MySQL as an ordering by the backticked column.

### D-785 — Dates are normalised in the adapter, not left to the schema codec

> _2026-11-06 · core/blong-gogo · active · sha256:5ccca3dfe49a_

The knex adapter normalises a date value at the database boundary: it discovers the date, datetime
and timestamp columns from INFORMATION_SCHEMA next to the binary(16) map, and rewrites an ISO
instant into the literal MySQL stores, the calendar day for a date column and UTC without a zone for
a datetime. The TypeBox codecs would do this on a typed schema, but a handler that overrides its
validation with a permissive payload (the flat profile of an athlete, the derived recipientKind of a
conferral) hands the string straight to knex, and MySQL refuses 2015-01-01T00:00:00.000Z with
Incorrect datetime value. A raw knex write in a realm does not pass through the adapter either,
which is why realm/blong-sport normalises the same way in profile.ts.

### D-803 — An encrypted body on a route that does not decode MLE is refused

> _2026-11-10 · core/blong-gogo · active · sha256:af4b3f4da621_

The MLE hook runs on every gateway route and decodes params only where the route requires auth and
does not declare `mle: false`. It used to leave an encrypted body untouched everywhere else, and the
cast that followed turned it into the params object the schema wanted: the handler then reported
every required property as missing for a payload that carried all of them, which reads as a caller
bug and is a route decision. The hook now refuses such a body with `gateway.mleUndecoded` and a 400,
naming the method, the path, the cause and both fixes — send plain JSON, or require auth on the
route. The wording lives in `mleUndecoded` and the decision in `routeDecodesMle` and
`looksMleEncrypted`, all three exported so a test reads them without a gateway and a key pair. The
error is declared in `mle.ts` rather than the gateway's `errorMap` because this plugin never
receives the gateway's error factory, and its config is the gateway's own (`@@F-710`).

### D-816 — a local run names its own database

> _2026-11-11 · core/blong-gogo · active · sha256:84d3345061fc_

The choice is that a local run names its own database, and the framework load refuses anything else
before an adapter connects. Outside a release or an upgrade intent the srv.db connection must name a
loopback host and the database the dev intent derives from suite and user, and a block that names
anything else fails the load with the key, the value and the rc files the load read.

The reasoning the code will not show is about where a rule of this kind can live at all. The realm
cannot police it, because the rows were written through the shared srv.db port that no realm owns.
The dev CLI cannot be the only place either, because the accident came from a plain local start as
much as from the tap suite, and a rule that lives in one command is a rule the next command forgets.
What made the incident expensive was silence rather than the write itself: the run provisioned its
test accounts, the seed succeeded, and the only signal was a row that should not exist.

The alternative of documenting the rule in the rc template was rejected as the only measure. A
comment is not a check, and the file that caused the incident was a copy of a template with a block
filled in. The alternative of refusing every non-loopback connection without an exception was
rejected because a developer with a database in a container or a cluster would switch the guard off
entirely, which is worse than the accident. One opt-out key, allowRemote, written next to the reason
it is used, keeps the exception in the file somebody reads.

The cost accepted is a copy of the dev naming template inside the guard. A test asserts the copy
against the adapter's own template, so a change to one fails a test rather than a run, and the check
stays scoped to the srv block so that a realm's own adapter namespace and the remote database the
root rc reaches through db.sql are left alone.

### D-817 — a question can be a card in the message, not a dialog

> _2026-11-11 · core/blong-gogo · active · sha256:2308b3c8457f_

A question can be a card in the message rather than a dialog. Slack's `block` container holds
`input` blocks and an actions block, so a radio group or a checkbox list and a text box sit in the
conversation itself and are submitted together; that is `presentation: 'inlineForm'`. The
alternative, `form`, opens a modal and hides the question from the channel it was asked in, which is
the wrong trade for a plan's question and the reason the inline surfaces are the ones the
instructions recommend.

The submitted payload is the same object a modal sends: `state.values[<block_id>][<action_id>]`,
with `selected_option` for a radio, `selected_options` for checkboxes and `value` for a text input.
One reader in the port therefore answers both surfaces, which is why the block ids in the card are
the modal's (`choice`, `values`, `text`). The container is available in messages and home tabs,
holds at most ten children, and its title is required and capped at 150 characters.

The difference from a modal is enforcement. Slack validates an input block in a modal —
`optional: false` is a rule — and validates nothing in a message, so a Submit with every field empty
settles the question with only the sender. A caller that needs an answer has to read the answer and
ask again; a prompt is a question, not a form submission.

The work is three files: the presentation vocabulary in `core/blong/chat.ts`, the card in
`core/blong-gogo/src/adapter/server/slack/blocks.ts`, and the state reader in `slackInMessage.ts`,
which gained the typed text beside the selections. Both live proofs came from a real workspace: a
radio card answered `value: dev`, a text card answered its sentence, and a card submitted empty
answered with nothing but the sender.

### D-818 — a question defaults to the card in the message

> _2026-11-11 · core/blong-gogo · active · sha256:441c13d0f2a1_

A question's default presentation is the card in the message (`inlineForm`), not a dialog and not
the point-free inline form. A caller that says nothing gets the surface that keeps the question
where it was asked and accepts typing beside the options; naming `inline` or `form` is an override
for a question that wants buttons only, or a dialog of several answers.

Two cases are not the caller's to carry. A confirmation stays plain inline, because two buttons need
no card around them and a card would be decoration. And a card whose children would exceed the ten
blocks the platform allows is not posted broken and not refused: the port falls back to the dialog
when the question takes typing, and to the plain inline controls when it does not — so a question
that outgrows the card still asks, and a caller never has to compute the platform's limit.

The default lives in the port rather than in the caller because it is a rendering choice: the same
`chat.prompt.ask` should look right on Slack without every caller repeating `presentation`. The
trade-off is that a change of default changes every caller's surface at once, which is why the
fallback is a rule rather than an error and why the layers below the default stay reachable by name.

### D-819 — A long list is a dropdown, not a dialog

> _2026-11-11 · core/blong-gogo · active · sha256:6b69879d6f5a_

A list longer than ten options cannot be a radio group or a checkbox list anywhere in Slack — a
card, a dialog and a plain actions block all refuse the eleventh — so the over-ten case is not what
the child-block fallback was written for: that fallback stays for a card that genuinely cannot be
built, and it has not fired since the card holds at most three children. The long list is answered
where it was asked, with a static_select for a choice and a multi_static_select for a multiple
choice, which take a hundred options and report selected_option and selected_options exactly as the
radios do, so one reader in the port still turns every surface into the same answer. A dialog for a
long list would be a second surface for no gain, and the reason the card is the default is that the
question should not leave the conversation.

### D-821 — The port subscribes the message events it reads

> _2026-11-11 · core/blong-gogo · active · sha256:3c16e9c79f8e_

The scope alone changed nothing: the app's manifest showed bot_events as message.channels and
message.im, so a private channel's message was never posted to the hook, and a typed reply could not
answer a question asked in a plan channel. A scope is permission to read a conversation; an event
subscription is Slack deciding to tell you about it, and the two are separate settings. The port
already rewrites the manifest at ready to point both request URLs at its address, so it now
subscribes the three message events it reads in the same pass and treats a manifest missing one as
out of date — otherwise a deployment would sit on the old subscription until someone remembered.
Events are added, never replaced, so a realm that listens to something else keeps it.

### D-828 — An order term the table cannot resolve is dropped, not fatal

> _2026-11-12 · core/blong-gogo · active · sha256:010d0c005cd4_

The generic find used to turn a caller's order clause straight into the statement, so a term naming
something the table does not have failed the whole read. The ACL browse page hit it with
`targetName`: a browser model's display field, joined in from `core_resource` for reading and never
stored on the row, which MySQL rejects with `Unknown column 'targetName' in 'order clause'` — and
the page showed an error dialog instead of its fifteen rules.

The rule is now that an order term the read cannot resolve is dropped and logged, never fatal. Order
is presentation; no row is worth losing over it. A dotted name and a label alias are kept because
the read knows how to reach them, and everything else has to be a declared property of the object.
The browser cannot know a table's columns — it derives the default order from a model's name field,
which may be computed — so the side that holds the schema is the side that decides, and it decides
silently enough to keep the page usable and loudly enough (a warning naming the column) to find the
model that asked.

The opposite rule holds for filters: a `where` term on a missing column still fails, because
ignoring a filter shows rows the reader asked not to see, while ignoring an order only changes their
sequence.

### D-850 — An unknown-length stream reaches S3 through the SDK's uploader

> _2026-11-14 · core/blong-gogo · active · sha256:bf2dd910dc1d_

An object store signs a `PutObject` request's length before the first byte exists, so the SDK
refuses a stream of unknown length ("Invalid value undefined for header
x-amz-decoded-content-length") and the server answers `MissingContentLength` when the chunked form
is turned off. The blob realm encrypts while it reads, so it cannot know the ciphertext length up
front, and buffering a 200 MiB upload would undo the design.
`core/blong-gogo/src/adapter/server/s3.ts` therefore keeps `PutObjectCommand` for a body whose
length is known — a buffer, a local file, a `fetch` with a `content-length` — and hands an
unknown-length stream to `@aws-sdk/lib-storage`'s `Upload`, which parts and signs the request as it
goes. That is a framework change, not a realm one, because every realm that streams to a bucket
meets the same wall; the dependency (`@aws-sdk/lib-storage`) sits beside the client it wraps.

### D-858 — A bare positional is an intent; a target is spelled as a path

> _2026-11-14 · core/blong-gogo · active · sha256:08ee13081a04_

A target used to be whichever positional named something that existed on disk. That made the meaning
of an argument depend on the working directory: a realm whose blob store lives in `dev/blob`
(`@@D-845`) grows a folder called `dev`, and `blong dev` then resolved to _that folder_ — the loader
imported a directory and failed with `ERR_UNSUPPORTED_DIR_IMPORT` while the command read as the
`dev` intent (`@@T-687`). So the discriminator is the argument's shape, not the filesystem: a
positional carrying a separator (`./dev`, `dev/`, `/opt/deploy/suite`) may name a target, and a bare
word is always an intent. The `exists` check stays, but only to confirm a path that was already
spelled as one — a path that is not there is still reported by the loader rather than silently read
as an intent.

Two things follow. A person who means the folder writes `./dev`, which is how a shell has always
asked for one, and `blong realm dev` scaffolds a realm called `dev` even inside a folder that holds
one, because the guard that keeps `realm` from being a command reads the same rule. The rule lives
in `core/blong-gogo/src/cliTarget.ts` and both binaries call it, so `blong` and `blong-watch` cannot
drift; its test pins each shape, including the one that cost a debugging session — `dev` beside a
`dev/` directory.

### D-860 — A stream body is the route's request, not the process's

> _2026-11-15 · core/blong-gogo · active · sha256:f9fe6fdebd2e_

`rawBody` used to be a property of the process: the gateway registered a `'*'` content type parser
on its own instance, so every route of every suite began accepting bodies no parser understood — a
JSON route that received `image/png` got a stream where it expected an object. It was also
unreachable from a realm: a child realm's config keys are its own block, so a companion that serves
files could not switch it on and every host had to repeat the line (`@@D-841`).

So the flag moved to the route, and then the process-wide form was deleted rather than deprecated.
`blob.upload.write` declares `rawBody: true`, the gateway carries it into the fastify route config,
and the routes that ask for it are mounted inside an encapsulated context that owns the parser.
Fastify's parsers are encapsulated like hooks — a child instance's parser reaches that instance's
routes and no others — so the upload route takes the bytes while every other route of the same
process still answers `415` for a content type it cannot read. Two forms of one switch is one form
too many: a suite that set `gateway.rawBody` asked for every route to accept anything, which is a
thing no suite should be able to say by accident, and leaving it in place would have kept the wrong
default reachable.

The rule is pinned in `core/blong-gogo/src/rawBody.test.ts`: one route in a child context takes
`image/png`, and the route beside it on the parent still refuses it. That is fastify's promise
rather than ours, and the gateway's mounting depends on it, so it is asserted where it can break.

### D-896 — The vocabulary lives in a `lukaot` layer of its own

> _2026-11-18 · core/blong-gogo · active · sha256:e62d4f5b2f1a_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

A layer named for the

package, holding `lukaot/error.ts` and `lukaot/signal.ts`, is where a reader looks for the signals a
realm may emit — not a file called `error` that also declares logs. It costs a `WELL_KNOWN_LAYERS`
entry carrying the `error` layer's activation, a loader case, a kukum primitive and a
conventions-table row, which is the price of a name that does not lie. `error/` keeps loading as a
legacy source of error signals until each realm is converted.

### D-904 — A level call that dumps a payload is not a signal, and stays one

> _2026-11-18 · core/blong-gogo · active · sha256:467340085c5c_

The plan says the framework's 93 level calls become declared signals, and 40 of them cannot: they
pass a **payload**, not a sentence. The shapes are `this.log?.trace(request)`,
`this.log?.trace({headers, body, statusCode})`, `this.log?.warn?.(error)` with an Error object, and
`this.log?.info?.('${METHOD} ${url}')` built from parts. A declaration's message is a string with
`{placeholders}`, and rendering an object into one produces `[object Object]` — the reason these
calls take a structured first argument at all is that the reader wants the structure.

So the boundary is drawn by shape, not by count: a site whose argument is a sentence (a string
literal or `{message: '…', …fields}`) converts, and its extra fields become the signal's `params`; a
site that dumps a payload or an Error stays a level call, because converting it would silently
replace structured output with a string.

What changes for a converted site with extra fields is nesting: `{workspace, accounts, message}`
used to spread its fields at the top of the record, and they now travel under `params`. That is the
convergence working as intended — one place for a signal's values — but it is a visible change in
JSON output and should be stated rather than discovered.

The count, measured rather than assumed: of the 108 original sites, 31 are sentence-shaped and 40
are payload-shaped (the rest are mentions in prose and comments). 36 are converted as of this note.

### D-905 — The logging facade and the emitter move in one step

> _2026-11-19 · core/blong-gogo · active · sha256:dfb70ced759e_

`semanticContext.ts` is renamed `responseContext.ts` and every importer follows, but its imports —
and those of `checkpoint.ts`, `Registry.ts`, `AdapterBase.ts` and `Gateway.ts` — still come from
`@feasibleone/semantic-log` (`/attachable`, `/capability`). The re-point to `@feasibleone/lukaot`
rides with the emitter swap (T-715) instead.

The reason is that `AsyncLocalStorage` is per package: `core/semantic-log/src/context.ts` and
`core/lukaot/src/context.ts` each construct their own instance, and the facade (`/attachable`'s
`vocabulary`) delegates to whichever storage its own package owns. An identity bound through
lukaot's facade would therefore be invisible to every record the old emitter writes: the flow, the
leg and the trace would simply be absent from the output, with no error to notice — the failure mode
@@F-763 describes, where a converted site silently stopped carrying context.

`Gateway.ts`'s `TRACE_HEADER` and `withoutCapabilities` cannot move on their own either: both live
in `propagation.ts`, which imports `./context.ts`, so the root entry pulls `node:async_hooks` into
whatever graph imports it, and the bundle-safe subpath (`@feasibleone/lukaot/context`) re-exports
only `attachable.ts` and cannot reach them without a cycle.

So the unit of change is "the facade and the emitter", not "the file that reads them". T-713 keeps
the part that is independent — the name — and T-715 takes the rest.

### D-907 — AdapterBase.error keeps its line until errors declare themselves

> _2026-11-19 · core/blong-gogo · active · sha256:d3ce17663b8f_

`AdapterBase.error()` keeps its log line. The original task removed it on the grounds that "an error
has recorded itself when it was constructed", and that is true of a lukaot **error signal** —
`createErrorEmitter` writes the record and hands back the failure to throw (D-890) — but not of an
`ITypedError` from the framework's own error factory, which records nothing until something writes
it.

The de-logging waits for the error factory itself to become a declared vocabulary, where the
identifier that names the case is the same call that records it. Until then the method keeps what it
does — stamp `$meta.method`, answer `$meta.expect` at debug, otherwise write at error.

What it writes changed once the emitter was lukaot's, and the shape is worth stating because the
first version was wrong in a way only a record dump showed. It used to hand the error as the
_fields bag_ — `log.error?.(error)` — and `Error`'s `message` and `stack` are not enumerable, so the
record carried `msg: ""` and no stack at all: only the enumerable extras (`type`, `statusCode`,
`params`, `method`) by the time the fields were copied. Under pino that lost the same two things;
nothing had noticed because the line still appeared. It now writes
`{$meta: {mtid: 'error', method}, err: error, type, statusCode, params, validation}` with
`error.message` as the sentence, so the record has the message, the stack in lukaot's error slot,
`operation` on the header, and the values as fields.

What is still missing is the _identity_: an `ITypedError` carries `type` but no declared identifier,
so an operator cannot raise or silence one case. That is the same follow-up as the de-logging, not a
separate one.

### D-908 — A realm owns its vocabulary, not the layer that declares it

> _2026-11-19 · core/blong-gogo · active · sha256:7367db03eb57_

A realm declares its vocabulary once, in `lukaot/error.ts` and `lukaot/signal.ts`, and it is the
realm's rather than the folder's. The first version pushed the declaration onto the result of the
layer that declared it, which worked only while the declaring file lived in a layer that also had a
port — an `error/error.ts` beside the handlers it served. A `lukaot/` folder has no port and no
methods, so nothing was attached: `port.signal` was undefined in every handler, every
`port.signal?.x?.()` was a silent no-op, and the only thing that noticed was a test that read the
store afterwards.

The realm now owns one array and points every layer's result at it, so a declaration loaded after a
port was assembled is still in the array when the port attaches, and every handler in the realm
reads the same proxy. The alternative — declaring the vocabulary inside each layer that uses it —
would have made the same names appear once per layer and drift, which is the thing a declaration
exists to prevent.

A layer with no port no longer tries to attach at all; it contributes to the array and stops.

### D-909 — The framework log promotes the declared identifier onto the record the service reads

> _2026-11-19 · core/blong-gogo · active · sha256:69f23f25bde8_

The framework's log writes a signal's declared identifier as a _field_, because that is where
lukaot's printer reads it to print `signal: frameworkWatchFileChanged` beneath the line. The
service's sink counts a record by its top-level identity and drops any record that names none. Both
are right about their own half, and the two had never met: every record this framework wrote was
dropped before it left the process, so the service's templates, flows, diagrams, search and digest
were empty in every run and nothing failed.

The promotion is done in the adapter that joins the two, `LukaotLog`'s single write path, rather
than by loosening the sink. Teaching the sink to read an identity out of arbitrary fields would let
any record with a `signal` field masquerade as a declared signal, which is exactly the distinction
the service's ledger is built on. The adapter is the one place that knows both that the field came
from a declaration and that the record is on its way to the service.

### D-920 — The browser platform attaches the vocabulary, and a page reads it through its log

> _2026-11-19 · core/blong-gogo · active · sha256:13db821fab07_

The browser platform attaches the declared vocabulary like the server does, and a page's component
reaches one through its log. Two halves, each fixing a different kind of silence. The loader no
longer resolves the attacher to nothing for the browser, so a browser handler's `this.signal` is the
layer's proxy exactly as on the server; the skip existed because `signals.ts` reached lukaot's root,
which reached pino and `node:async_hooks`, and the root has been platform-free since the node half
moved behind `@feasibleone/lukaot/node` (`@@D-912`). `BrowserLog` gains `signalFor(name, level)`
over the vocabularies the packages in the process contributed, because a page has no port for the
realms it does not own and a component extending `Internal` reads its proxy from the log.

The realm's own names are contributed rather than only declared, since `contributedVocabularies()`
is what `signalFor` composes and what every port's attacher composes first (`@@D-918`); one file in
`core/blong-browser/lukaot/` therefore reaches both a handler and a component, and `browser.ts`
globs the folder so it is loaded at all.

What keeps this honest is `core/blong-browser/src/browserBundle.test.ts`: it builds the browser
variant and fails on a node builtin or a server-only module appearing in the graph, which is the
check that a page still cannot reach the server runtime. It passes with the attacher enabled, which
is the evidence the skip is no longer needed.

### D-923 — A capture's enabled is the configuration's call, read once at construction

> _2026-11-20 · core/blong-gogo · active · sha256:d710e9cb74d5_

A capture's `enabled` is the configuration's decision, and the declaration's is only the default it
starts from. Three states, read in that order: an `enabled` in the process's `log.capture.<id>`
block wins; a block that names the capture without saying either way means run, because naming it is
the ask; and with no block at all the declaration's own flag decides, so the framework can ship its
three captures off while a realm that needs one declares it on. This is the same order a log
signal's policy resolves in, and it exists because the opposite — the declaration as the last word —
made an operator's `enabled: true` unreachable (@@F-770).

The policy is read once, when the log is built. Not lazily, and not per call: the configuration the
loader hands over is the runtime's live proxy, whose factory-phase guard turns a leaf read during a
handler factory into a thrown error, and a capture has no way to know whether a factory is running
when a payload arrives (@@F-771). Copying the block puts capture rungs in the same class as `level`,
`format` and `redact` — settings fixed for the life of the process — so a change takes effect on the
next start. If capture rungs ever need to follow a config reload, the way to do it is a
version-checked snapshot, not a live read at the call site.

What is deliberately not decided here: the payload thunk still decides whether the shape is
rendered, and `sample` still thins calls after the policy says yes. `enabled` answers only "may this
capture run at all".

### D-924 — A capture is scoped by its adapter instance, matched on the port id

> _2026-11-20 · core/blong-gogo · active · sha256:4d8915542542_

A capture is scoped by a `when` block whose first identity is the **adapter instance**:
`instance: [srv.http]`, matched against the id the framework assembles the port with,
`<realm>.<layer>`. That id is the grain the capture requirement asks for — "a deployment turns
capture on for the one adapter it is debugging, and the other instances of the same adapter pay
nothing" — and it was missing: the shipped selector matched `method` and `phase` only, so two
instances of one adapter could not be told apart and the requirement's own example
(`when: {instance: [subjectHttp]}`) had nothing to match. The instance is already the record's
`context` and already reaches `captureFor(name)`, so nothing new is plumbed and the surface is still
built per port; `LukaotLog.#resolveCapture` simply receives the name it was called with.

The selector is where per-instance configuration lives, rather than a `capture` block inside each
adapter's own config: the loader judges unknown keys per module against an allow-list built from the
module's structure and its source config blocks, so a `capture` key in every adapter block is a
change to every adapter, while a selector on the one `log.capture` block needs nothing. Because
every field is a glob, the same mechanism covers the coarser grains the requirement listed —
`srv.*` is one realm's adapters, `*.http` is the http adapter wherever it runs — without inventing
separate `adapter` and `realm` keys whose values would have to be derived from the same id.

What the selector does not do is beat the declaration's own `enabled`: the three framework captures
ship off, so an instance-scoped policy must still say `enabled: true` (or name the capture, which is
the ask). That is deliberate — the selector narrows _where_, the flag decides _whether_ (`@@F-770`).

### D-925 — A capture's when block may key one rule per instance

> _2026-11-20 · core/blong-gogo · active · sha256:e7eff7f424c1_

`when` accepts a key per instance beside the flat fields. Each key is an instance id (a glob works)
and its value is that instance's whole rule: `true` captures everything it does, `false` captures
nothing, and an object narrows `method`/`phase` and may raise `level` or add a `mask`. Listing
instances is what makes the list the rule — an instance that matches none of the keys takes no
capture — because the alternative reading, "keys are overrides and the rest follow the policy",
makes `when: {srv.http: true}` capture everywhere, which is the opposite of what writing one key
means. `'*'` is how a configuration says "everything else".

The most specific key wins: a literal id before a glob, a longer glob before a shorter one, so
`srv.http` beats `srv.*` beats `*`. The rules are ordered once, when the policy is copied at
construction, so the resolver's first match is the answer and a call pays no comparison. A rule's
`level` and `mask` override the policy's for that instance and nothing else, which is what makes
"one adapter at `body`, the rest at `line`" a single block rather than two captures.

The flat `instance`/`method`/`phase` fields stay as the shorthand for the single-instance case and
are not consulted when keys are present, so a block never says two things at once. `sample` stays
policy-level: it thins every instance the same way, and a per-instance draw rate would make the
count of records depend on which adapter happened to be busiest.

### D-929 — A destination is named by configuration, not by a dependency

> _2026-11-20 · core/blong-gogo · active · sha256:7fdce96d2526_

The framework must not name `tools/blong-log`: a realm or a suite that wants its records in a viewer
may not exist in a deployment that installs the viewer, and `core/blong-gogo` cannot depend on a
tool. So the wiring is named by configuration instead. A `log.destination` block carries `module`
and `options`, the loader imports that module and calls its default export with the options, and
what comes back must be a lukaot `Writer` — the same object `setWriter` takes, so a test's own
module is as valid as the shipped one. `destination: '<module>'` is the shorthand with no options.

The name is resolved from the working directory the configuration was read from, not from the file
that imports it — otherwise a bare package name would never resolve, since the importing package is
precisely the one that does not depend on it. An absolute path, a `file:` URL and a relative path
are honoured so a test can name its own fixture.

Every failure — the module will not import, exports no factory, throws while starting, or answers no
writer — is reported through the log the seam sits beside and then skipped. A wrong viewer address
costs the records it would have received, never the process that was writing them; throwing at boot
would make a mistyped port a worse outcome than no viewer. A destination that does load is closed
with the process, `close()` then `flush()`, because the last batch would otherwise be lost in a
socket's queue.

### D-931 — The framework states the intent at the outermost entry

> _2026-11-20 · core/blong-gogo · active · sha256:e292a185cbf4_

`intent` answers who asked and for what, and the only place that knows both halves is the outermost
entry: the method the request was addressed to is what the work is for, and an authorised request
names its actor (`$meta.auth.actorId`). So `runInFlow` states it once — `{name: kind, actor}` — and
every record the request produces carries it without a realm inventing a spelling.

It is set in `runInFlow` rather than at a call site because that is the one function that knows the
entry is outermost: a nested leg would otherwise restate its own method as the reason the whole
request exists, and the record would name the hop instead of the purpose. A realm that has a better
answer calls `withIntent` inside the request, which overrides this for everything it covers — the
ambient scope keeps the nearest declaration.

Absent rather than half-filled: an unlabelled flow has no intent worth recording, and a request that
was never authorised has no actor, so neither is invented. `withIntent` reached the framework
through the attached vocabulary rather than an import, the way the rest of the emitter's scope does,
because this file is also loaded by the browser bootstrap (`@@D-905`).

### D-941 — Call recording is switched at runtime, not only at load

> _2026-11-20 · core/blong-gogo · active · sha256:1d617c063181_

Call recording has three grains, and each answers a different question. One flow decides through the
calls capability, published with the execution: a grant header turns it on for one request, and a
flow already running keeps the answer it entered with, which is why a switch never changes a call
half way through. The process decides through log.calls, and at start-up that is enough.

The third grain is the one this entry is about: the process has to be able to change its mind while
it runs. A value that can only change at start-up is a value an operator cannot use on the process
that is misbehaving - and here the value decides whether the flow ledger, and so every flow page and
every diagram, sees anything at all. So Log.calls is re-applied on a config reload, and the log
component is asked directly by the reload pipeline (applyConfigReload), because it is not a port and
nothing in the port pass would ever reach it. Registry exposes it as logComponent; the name is not
log because Internal already owns that member.

setCallRecording is the imperative half, and deliberately the only one: it patches callTrace.ts's
module configuration, so a source that is not configuration - an operator's endpoint now, a value a
deployment keeps in its database later - calls it once and nothing else in the package learns about
that source. The patch replaces off rather than merging it, because a list that merged could never
lose an entry.

The switch reports itself as frameworkCallRecordingChanged. A quiet flow ledger has to be legible as
a decision: the alternative is an operator looking for a defect in a deployment that was told to
stop recording, which is the same class of confusion the empty pages caused when the call channel
silently produced nothing at all.

### D-945 — A capture policy is switched by replacing the snapshot the resolver reads

> _2026-11-20 · core/blong-gogo · active · sha256:5d7e01e33136_

The call switch moved into a running process (D-941), and the capture policies were left behind:
they were snapshotted when the log component was constructed, and the note on the follow-up assumed
the capture view a port holds embeds that snapshot. It does not. A surface is built from the
declared captures and a resolve callback, and the callback asks the log for the policy on every
capture — so making the snapshot replaceable was the whole fix, and no port had to be rebuilt, which
is what the reload pipeline could not have done anyway: a log-only config change marks no port
affected.

setCapture replaces the snapshot and the resolver reads it; configChanged re-applies log.capture
beside log.calls, because a component that is not a port is asked once per reload and has to answer
for both. frameworkCaptureChanged reports the switch for the same reason
frameworkCallRecordingChanged does: a capture an operator turned on and sees nothing from must be
confirmed from the log, and one turned off must not read later as a broken adapter.

One thing stays as it was: a policy can only switch a capture some source declares, so a
configuration naming an identifier nobody declares records nothing. That is not a gap but the
declaration being the closed set.

### D-948 — A subscription is a realm method; a frame carries a cursor

> _2026-11-21 · core/blong-gogo · active · sha256:9098960236f8_

A subscription is a method of a realm, not a transport a realm opens. A route declares
`stream: true` (or `{heartbeatMs}`) beside `rawBody`/`bundle`, its handler answers an async
iterable, and the gateway writes one server-sent event per yielded value on the same route,
authorized by the same capability and traced as the same flow. The realm never imports `ws`, never
sees a socket and never checks a token. Implemented as `core/blong-gogo/src/gatewayStream.ts`
(frames, heartbeat, backpressure, abort, one `error` event) with the gateway's `_serveStream`
keeping the flow open for the stream's life and `$meta.abort` aborting when the reader leaves; the
realm's `viewer.entry.watch` wakes a reader with `{last, size}`.

The rule the design turns on: **a frame carries a cursor, never a record.** A response that arrives
as a sequence has no single body for the gateway to sign and encrypt, so a frame is protected by the
connection and the caller's authorization only — the per-response MLE envelope every other answer
gets does not apply. A wake fits under that ceiling (a ULID names nothing on its own) and the
records keep travelling over the ordinary encrypted `viewer.entry.find`, which is also why the wake
follows `realm/blong-agent/adapter/notify.ts`: a wake is a nudge, not a transport (`@@D-709`).

The page still polls. Its transport is the browser's codec stack (`adapter.http` extended as
`backend`, with `codec.mle`), whose `exec` resolves a whole body and whose MLE decrypts one response
object — so a browser cannot yet consume a stream, and giving it one is a separate change in the
most sensitive part of that stack. What landed is the server half plus a wake no page uses yet; the
client half, and how a page is told to use it, is still open.

### D-949 — A stream is a realm generator; sealing is the route's call

> _2026-11-21 · core/blong-gogo · active · sha256:4e2ae0addcd7_

The transport decisions the owner set, implemented in `core/blong-gogo/src/gatewayStream.ts`,
`Gateway.ts`, `mle.ts` and the two codecs, and in `core/blong-mle` (`streamCipher.ts`,
`streamFrame.ts`, `streamRead.ts`). The primitive is deliberately generic — values, envelopes and
frames, nothing about logs — because other routes will stream too.

A route streams when its handler answers an **async iterable** and the caller asked; the caller asks
with `$meta.stream`, which `codec.jsonrpc` turns into the `Accept` envelope (text for a person,
binary for a program), and an ordinary call is answered as JSON exactly as before. Sealing is the
route's decision and on by default, with `stream: {encrypt: false}` the opt-out and `stream: false`
a refusal; a caller cannot negotiate secrecy, since a readable envelope would be a downgrade. A
route with nothing secret to send opted out while the wake was the only stream; it now seals too,
because the sealed path is the one a browser exercises and an opt-out would leave it untested.

**One frame is not one value.** A writer may hold values and send them together, so a frame carries
`STREAM_FLAG_BATCH` and a JSON array when it does, and every consumer flattens. A handler that
yields an array still sends one value, because the flag — not the shape — says "batch". The readable
envelope keeps one value per event on purpose.

The cipher is the record model: HKDF(ECDH(server private encrypt key, client public encrypt key),
salt) with the salt in `x-blong-stream-salt`, AES-256-GCM per frame, nonce = 4 zero bytes + the
frame's sequence, `info` = `blong.stream.v1:<method>` from `streamInfoOf`. A fresh salt per stream
is what makes a zero nonce prefix safe. The key is agreed by the **MLE plugin's own crypto**
(`mle.streamKey`, reached through a request hook), not from the gateway's config, because that
config carries only the public JWK (D-441) — a stream that tried to agree from it had nothing to
agree with.

A frame is `[u32 length][u8 flags][payload]`, defined once in `streamFrame.ts` for both sides; a
sealed payload is `[u64 seq][ciphertext + tag]`, the sequence living there and nowhere else because
it is the nonce's tail. The length is the one field a peer controls, so `STREAM_MAX_FRAME_BYTES` (1
MiB) is enforced on both sides: a reader refuses an announced length above it on the prefix, before
accumulating anything, and a writer handed a larger frame ends the stream with one `error` frame.

The consumer half is `readStream`, which takes a response — a Fetch `ReadableStream` or a Node
stream, with either header shape — and yields values: both envelopes, the length cap, the batch flag
and the per-frame decryption. A reader that stops closes the response (`reader.cancel()`), so a page
that navigated away does not leave a producer running.

### D-950 — A stream frame carries a 1 MiB cap, enforced by writer and reader

> _2026-11-21 · core/blong-gogo · active · sha256:9e3a8500979f_

A frame is `[u32 length][u8 flags][payload]`, and the length is the one field a peer controls before
anything else has been read. A reader that trusted it would allocate whatever the peer wrote there
and then wait for that many bytes — a number the peer need never send — so the cap is enforced on
both ends instead of being a convention. `STREAM_MAX_FRAME_BYTES` (1 MiB) lives in
`core/blong-mle/src/streamFrame.ts` beside the codec, because it is a property of the format and not
of whoever reads it.

The reader checks the announced length on the four-byte prefix, before accumulating a single byte of
payload: a length above the cap ends the stream with `stream.frameTooLarge` naming the limit and the
method. The writer checks the frame it built and, for one above the cap, sends a single `error`
frame and ends — so a producer's mistake reaches the producer's route and its caller, rather than
becoming a reader that refuses a prefix and a page that silently stops updating.

One megabyte rather than "whatever fits": it is far above any value a route streams today (a log
wake, a progress line) and far below a heap that would hurt, so a legitimate producer never meets
the limit and a hostile one cannot choose how much memory the reader holds. A route that genuinely
needs bigger values sends more frames; the cap is per frame, not per stream.

### D-955 — The binary envelope carries a keepalive frame

> _2026-11-21 · core/blong-gogo · active · sha256:3a096d4528c9_

The binary envelope gets a keepalive frame: a frame with no payload and a new flag,
`STREAM_FLAG_KEEPALIVE`, which every reader skips (`valuesOfFrame` returns nothing for it).
`writeEventStream` writes one as soon as the stream opens and one on each idle tick where nothing
else was written, in place of the SSE comment the text envelope has always used.

Three things decided it. A reader of a quiet stream could not tell it from a dead one — the text
envelope has said "still here" every fifteen seconds since it existed, and the binary one said
nothing ever. Worse for a page, the response headers ride with the first byte of the body, so an
intermediary that holds a response until it has one kept a just-opened subscription invisible until
the first record arrived, which on a quiet process is never; that is what made the portal's log page
report its stream as closed while the server had opened it. And the reader that needs this most is
the binary one: a program with no person watching cannot fall back on noticing that the screen
stopped moving.

It is a flag rather than a length-zero frame because a zero-length frame is already a legitimate
value — the empty string — and the reader must not have to guess. It is never sealed, even on a
route that seals everything else: an empty frame carries nothing to protect, and sealing it would
spend a sequence number on nothing, making the reader pay for crypto to learn that nothing happened.
The sequence numbering therefore stays with the sealed frames alone, which is why a keepalive can be
written by an encoder that has no key.

The alternative was to leave the envelope alone and let the spec produce the record it waits for.
That would have fixed the test and left the product unable to answer the question a log tail exists
to answer — is this still live? — so it was rejected.

### D-956 — An empty answer is null, in both envelopes

> _2026-11-22 · core/blong-gogo · active · sha256:954b90382e16_

A route that answers nothing answers `null`. A JSON-RPC response carries exactly one of `result` and
`error`, so `result: undefined` is not an empty answer but a missing one: `JSON.stringify` drops the
key and the client's codec refuses the body as `jsonrpcEmpty`, and the sealed envelope is worse
because the serializer does not drop anything — an empty schema, which is what a permissive `result`
compiles to, renders the four characters `undefined` into the payload, which is not JSON, so a
browser reports a parse error instead of the answer it received.

Both envelopes read one value, so both are fixed in one place: `gatewayAnswer.jsonRpcAnswer` builds
the body with `result` coerced by `?? null`, and the MLE hook applies the same rule for a route that
answers nothing on its own. `null` rather than a typed error because an empty answer is an answer —
a handler that forgot to return something is a contract the route declared in its schema, and
refusing it at the envelope would turn every such route into a 500.

The `??` is deliberate rather than `=== undefined`: a falsy result (`0`, `false`, the empty string)
is a value a caller asked for and must survive, which is the half a later "simplification" would
break.

### D-957 — A refused request is a typed 400 that names its fields

> _2026-11-22 · core/blong-gogo · active · sha256:989197aa2546_

A request whose body, query or params does not match the schema its route declares is answered as a
typed 400, `gateway.validationFailed`, carrying `validation` as the list of `{field, message}` pairs
the browser's Editor paints beside its inputs. The type is what a run that probes a refusal on
purpose declares in `expect`, so the refusal is recorded at debug level instead of as an unhandled
error.

It used to be a plain `Error` from the TypeBox check, which reached four places as a defect: the
client was told "internal server error" for a payload it could have fixed, the process wrote an
unhandled-error record with a stack, an observer of the deployment counted a failing call that had
failed for the caller's own reason, and an expected-errors declaration had no type to name.

Two shapes decided it. The status is 400 rather than 500 because nothing about the process failed —
a caller's mistake is not the framework's. And the fields travel in `validation` rather than only in
the message because the sentence is for a person reading a log while the list is what a form can
use; the message still spells them out, so a grep and a reader both find the field that was wrong.

### D-958 — A repeated signal inside a grace window is the same Ctrl+C

> _2026-11-22 · core/blong-gogo · active · sha256:e2c37c61673e_

The shutdown handler used to treat every signal after the first as an operator demanding a forced
exit, so one Ctrl+C printed "shutting down on SIGINT" immediately followed by "second SIGINT
received, forcing exit" and cut the cleanup short. A terminal signals the whole foreground group,
and a package manager forwards what it received to the process it started, which is in that same
group: one keystroke is delivered twice, milliseconds apart. Measured with two probe processes: a
parent that forwards SIGINT gives its child two deliveries from a single group signal.

The fix is a grace window (`repeatGraceMs`, 1000ms by default) rather than any inspection of the pid
or the process group, because the two deliveries are indistinguishable in what they carry. A
deliberate second press comes after the operator has waited, and the bounded `timeoutMs` still
covers a shutdown that hangs, so nothing is lost by ignoring a repeat inside the window. The cost of
finding this is recorded as F-812.

### D-959 — Runtime warnings are reported as records, not instead of stderr

> _2026-11-22 · core/blong-gogo · active · sha256:96295bb97bb3_

Node raises deprecations, listener leaks and a log destination that refused a batch as `warning`
events, and those reached the terminal only: a served process's records never carried them. The
destination failure is the one that matters most, because its own record would travel in the very
batch that was refused (F-811).

Node prints the warning to stderr and calls the listener as well, so the record is an addition
rather than a replacement, and the diagnosis survives a broken destination. The guard against the
reporter hearing itself spans the whole event-loop turn, because `process.emitWarning` delivers on
`process.nextTick`: a sink that warns while its record is written is heard after that write
returned, so a flag cleared in `finally` guards nothing and the turn writes another record into the
same sink, a spin that never yields to I/O. `setImmediate` is the release point, and its handle is
unref'd. The consequence is that a second, unrelated warning arriving in the same turn is dropped; a
broken destination is separately bounded by the writer reporting each failure kind once, so one
warning cannot become a stream. Installed once per process, since a suite loads two platforms that
share one, and reachable only through `platform.logComponent`: `load()` answers the registry rather
than the api it built, which is why that accessor is now declared on IRegistry (F-813).

### D-961 — The schema generator reports what it writes, not what it scans

> _2026-11-22 · core/blong-gogo · active · sha256:2836bbad862e_

The generator has three jobs and only the last one is worth a line. A scan records which files an
orchestrator folder already holds; a `schema()` pass pairs a loaded API method with a folder whose
`<subject><object>` prefix matches and whose file is absent; the write fills an empty handler file
with the signature the API declares. The scan runs for every handler group of every realm, twice for
some folders in one load, and again on every reload, so announcing it announced folders that would
never generate anything and buried the line that mattered (F-814).

The rule now is that a report follows the effect: the scan writes nothing and reports nothing, and
`frameworkSchemaFileRewritten` is emitted at the one moment a stub is written. Three defects were
fixed along the way, each of which made the old behaviour surprising rather than merely noisy. The
folder map was keyed by the prefix, so two folders producing one prefix (a realm and a group with
the same name) shared an `existing` set and the first folder's directory — a stub could be written
into the wrong group or not at all; it is keyed by the folder now. A generated name is recorded as
taken, so a second API-bearing layer or a reload cannot write the stub over what the developer has
since put in the file. And a filled placeholder is forgotten, which the old code did not do: it kept
every claimed file in the set and rewrote the same stub on the next pass, over the developer's code.

What is still open is architectural and is recorded as a todo: the pass is a hostage of load order,
since a scan may run after the definition it should serve; generation writes into the source tree in
every intent, including the ones that only serve or write manifests; and `blong-kukum` now scaffolds
the same handlers on demand, which is the shape this feature should probably take.

### D-962 — A generated stub is typed from the definition and lint-clean

> _2026-11-22 · core/blong-gogo · active · sha256:1cebe0a2002c_

A generated stub is code the developer keeps, so it has to be code the repository accepts. The first
version was neither type-clean nor lint-clean, and neither failure was visible from the generator:
it returned `{}` against a declared reply type, which is a type error at the one place the stub is
compiled, and an object schema with no members came out as `{}`, which the linter refuses because it
means "anything non-nullish". Both are now part of the template — the body throws, which satisfies
the return type and says at the first call that nothing is implemented, `Record<string, unknown>`
stands in for a memberless object, and one `eslint-disable` at the top acknowledges the two
arguments a stub has not used yet.

The types had the same problem in a quieter form: the extraction read only the Swagger 2 shapes
(`parameters[in: body]` and `responses[200].schema`), so a definition written in OpenAPI 3 — where
the body is `requestBody.content['application/json'].schema` and the reply hangs off the same
`content` — produced a stub with no parameters at all. Both shapes are read now, including the query
and path parameters whose `type` moved into `schema` in the newer style.

The rule this settles: the generator's output is held to the same gates as hand-written code, in the
package it lands in. Anything less turns a convenience into a lint failure the next person has to
fix.

### D-963 — Stub generation runs under the dev intent only

> _2026-11-22 · core/blong-gogo · active · sha256:f397ec378a9a_

Generation writes into the source tree — it creates handler files and fills empty ones — so it is a
development behaviour and nothing else. The synthetic config in the loader therefore sets
`apiSchema: {generate: false}` in its default block and `{generate: true}` in the `dev` block, and
the component's own default is `false`, so a suite, a realm or an instance that says nothing
generates nothing. The intents that must not do it are the ones where the surprise is worst: a
released process, a `cli` command whose output has to stay parseable, and a `k8s` run that writes
manifests for code it did not author.

A realm can still ask for the opposite in its own block, which is the escape hatch for a team that
wants stubs written while running under another intent. What is deliberately not offered is a
per-file switch: the rule is one sentence, and a reader of a run can tell from the intent alone
whether the source tree is in play.

This is the counterpart of the reporting rule in the neighbouring decision: because the behaviour is
narrow, the lines it writes are worth reading, and they are the only lines it writes.

### D-964 — A folder takes the operations whose object names it

> _2026-11-22 · core/blong-gogo · active · sha256:08f0589e2e76_

Where a stub goes is decided by two things, and the namespace is not one of them. The folder's realm
comes from the path of the layer that declared the definition — `<realm>/server/api/api.ts` belongs
to `<realm>` — and the object comes from the operation's own id, which is what names the group
folder. So `x-blong-method: ContractAdd` declared by the `orders` realm is written to
`orders/orchestrator/contract/` as `ordersContractAdd`: the subject is the namespace the definition
is dispatched under, which is `orders`, and the folder is chosen by the object.

The namespace stays the realm's name by convention, and the demo keeps that: one realm is one
namespace, however many published documents it serves. What changed is that the pairing no longer
depends on that coincidence. The rule it replaced compared the loaded method's key — namespace glued
to operation id — against realm folder glued to group folder, which only agreed while the namespace
happened to equal the realm, and which read the group's name out of a string built for a different
purpose.

The same pass had a second scope problem, found by running two realms at once: the "no orchestrator
folder" report walked every operation the process had loaded, so one realm's documents were reported
as unplaced by another realm's pass — warnings nobody could act on, for handlers that existed on
disk. The report is now scoped to the operations the current document set loaded, which is the only
set that pass could have placed.

### D-965 — A stub is rewritten while its marker is in it

> _2026-11-22 · core/blong-gogo · active · sha256:7ecf11399740_

A stub is a file the generator may rewrite, and the question is how the file says so. The answer is
the marker line `import unchanged from '@feasibleone/blong'`, which `blong-kukum` writes too: while
it is in the file nothing in the file says anything the definition does not, so the next pass writes
it again from the definition whatever changed. The rule is one read per candidate file — empty,
marked, or not ours — rather than a memory of what was written earlier in the process, which is what
made the first version skip a rewrite after the document had changed.

The marker is an unused import on purpose, because that makes the hand-off automatic: an editor that
removes dead imports on save drops it the first time somebody edits the file, so a file stops being
generated at the moment a person starts working in it, with nothing to remember. The absence is not
damage and not drift — it is ownership — so both verbs of the demo's comparison apply the same rule:
a file without the marker is neither reported as stale nor overwritten, and a file that still has it
is expected to match the document byte for byte.

What this replaced is worth recording: the generator used to write only into files that did not
exist or were empty, so a stub could never follow its document and every change to a published
definition needed the stub deleting by hand — the opposite of the interactive loop the feature is
for.

### D-969 — The kind is named `copilot`

> _2026-11-23 · core/blong-gogo · active · sha256:83a292b64f8a_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

`kind` names who owns the loop, not who publishes the model (`@@D-708`). The harness owns the loop,
so this is one kind regardless of the model behind it: DeepSeek today, anything else by changing an
account's `baseUrl` and `modelName`.

### D-970 — The package is `@microsoft/copilot-sdk`, not `@github/copilot-sdk`

> _2026-11-23 · core/blong-gogo · active · sha256:22a1dbd34cf5_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

The SDK repository is moving to Microsoft and the npm package is already `@microsoft/copilot-sdk`
(2.0.x, Node 22.12 or later). Older snippets, including most of `copilot.md`, still say
`@github/copilot-sdk`. The dynamic specifier in `loadKind` keeps the import untyped either way.

### D-971 — A session attaches over plain TCP to a running runtime, never in-process

> _2026-11-23 · core/blong-gogo · active · sha256:625420b6aaaa_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

`RuntimeConnection.forTcp(host, port, {connectionToken})` against `copilot-runtime --server`. The
runtime has to outlive the blong process: a ticket survives a pod restart only if the harness, its
session store and its workspace do. In-process hosting also charges the realm's memory for a runtime
that the servers were bought to carry.

### D-973 — BYOK is the only authentication mode the kind implements

> _2026-11-23 · core/blong-gogo · active · sha256:60aaa756f6c3_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

`github.capi.enabled: false`, `inference.defaultProvider: 'byok'` and one provider built from the
fields an account already has: `provider` (type, `openai` by default), `baseUrl`, `apiKey` or
`apiKeyEnv`. DeepSeek is `type: 'openai'`, `baseUrl: 'https://api.deepseek.com/v1'`,
`wireApi: 'completions'`. A GitHub token is not a supported path: a deployment that has one does not
need this plan.

### D-975 — The runtime's `ask_user` and the realm's `askHuman` are one path

> _2026-11-23 · core/blong-gogo · active · sha256:8ce81a12e8d2_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

A custom `askHuman` tool keeps the realm's vocabulary, and `interaction.onUserInputRequest` covers
the built-in `ask_user` the CLI may reach for anyway. Both call the same bridge, so either name
parks the session instead of failing a tool call.

### D-977 — `engine.session.close` disconnects and never deletes

> _2026-11-23 · core/blong-gogo · active · sha256:50bfc4fa8e7d_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

The runtime keeps a session on disk for the resume that a suspended ticket needs. Deleting a
finished session is housekeeping with its own policy (retention, PVC pressure) and is recorded as a
todo rather than guessed here.

### D-979 — A copilot account is a coding-agent client, not an empty-mode host

> _2026-11-23 · core/blong-gogo · active · sha256:16fd43e5aaee_

The client is created with `mode: 'coding-agent'`, which is the CLI's own set of tools and
behaviour, rather than `'empty'`, which is for a shared multi-tenant service where every feature is
opted into. One account points at one runtime and a runtime serves the tickets of one deployment, so
a ticket worker is a coding agent rather than a host for strangers. The choice also decides the
default tools, the memory and the compaction the harness applies without being asked.

### D-986 — A stream frame carries records, and the cursor is what a route opts into

> _2026-11-24 · core/blong-gogo · active · sha256:c0060fb7fc09_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

`@@D-949` left the choice to the route and blong-view chose the cursor. A session view inverts that:
the records are small, frequent and useless one call later, and a call per packet pays an MLE
envelope each time. Frames therefore carry values by default, and a route declares `details: false`
when its reader can afford the second call. The framing does not change — a batch is already
flagged, capped at 1 MiB and sealed — so this is a convention plus one optional parameter, not a
second transport.

### D-988 — Kafka is the source wherever a broker exists; memory is a test instrument, chosen explicitly

> _2026-11-24 · core/blong-gogo · active · sha256:93a07ba988e1_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

Dev, CI and a deployment each run their own cluster and each exposes Kafka on `localhost:9092`, so
one connection default serves all three and no topic can collide across environments. A developer
therefore works against Kafka under the same topic name a deployment uses — which is also what keeps
the page honest, since history survives a hot reload because the broker holds it. The memory source
is not a fallback: it is what the Playwright spec drives, because a screenshot must not wait on a
broker, and what a machine without one names on purpose. A broker that does not answer is an error
the route reports (`sourceUnavailable`), and a group that needs Kafka skips, the way
`testAgentCopilot` skips an unreachable runtime. Never a silent substitution: a green suite that
never touched Kafka is exactly what that would hide.

### D-989 — A reader assigns its partition directly and never joins a group

> _2026-11-24 · core/blong-gogo · active · sha256:7115c9f6e68b_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

A group join costs the broker's initial rebalance delay (3 s by default, and `readTopicMessages`
already documents that stall) on a click. `consumer.assign([{topic, partition, offset}])` skips
coordination entirely; the ephemeral consumer is created per viewer, never commits, and is
disconnected when the reader leaves.

### D-990 — A topic is namespaced by the realm that owns it, and the adapter refuses a topic outside it

> _2026-11-24 · core/blong-gogo · active · sha256:72bbb6e4e2f3_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

More realms will publish feeds — the commander's events, a chat transcript, a K8S watch — onto the
same broker, and one dev cluster runs several at once. Every topic therefore carries
`blong.<namespace>.<feed>` (`blong.agent.telemetry`), and the adapter derives the prefix from its
own namespace and refuses a name outside it, so a new realm cannot pick a name another already
holds. A test run appends `.test.<runId>`. Nothing subscribes to a wildcard: a consumer names its
topic, so one realm's projector cannot read another's events by accident.

### D-994 — An engine hands telemetry to its realm through a batched dispatch, like `toolDispatch`

> _2026-11-24 · core/blong-gogo · active · sha256:f4e01116e929_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

The engine kinds live in the framework and must not depend on Kafka, a realm adapter or a pub/sub
client. The session request already carries `toolDispatch` (method, ids, meta) for the same reason;
telemetry adds `eventDispatch` and the framework buffers events for a short window (50–100 ms or 64
events) and dispatches a batch, so a token stream costs one dispatch per batch rather than one per
delta.

### D-996 — A session's partition comes from the delivery report, never from a hash

> _2026-11-24 · core/blong-gogo · active · sha256:efc487d383e2_

node-rdkafka's default partitioner is `consistent_random` (CRC32 of the key) and the adapter
configures none, so Murmur2 — which the plan assumed — is the wrong family, and reproducing
librdkafka's internal by hand would couple a reader to something the broker never promised. A wrong
hash is not a small error: it points a reader at a partition holding another session's events. The
partition is therefore a fact only a delivery report carries: `agent.session.kafkaPartition` is
written from the first produced batch, and `topic.offsets` reports watermarks without claiming any
mapping. A session with no recorded partition is streamed by reading every partition's tail and
filtering by key, which is correct under any partitioner and paid only on that fallback — bounded by
the tail size times the partition count, once per open, and gone as rows carry the column.

### D-997 — The topic guard answers a plain error naming the prefix, not an error map

> _2026-11-24 · core/blong-gogo · active · sha256:4bfdd4ec6539_

`claimTopic`/`topicNamespace` throw a plain `Error` that names the prefix it refused. The adapter
has never had an error map and already throws plain errors for `Missing topic param` and
`Unknown kafka operation`, so an error vocabulary for one guard would be the odd one out; what an
operator needs is the prefix, and the message carries it. The same reasoning makes the refusal the
only shape checked: `topic.list` names no topic and stays open, because an explorer that lists a
broker is reading, not claiming. The two instances that read topics belonging to no realm — the
commander's `kafka-dev` explorer and `test/blong-int-adapter`'s `broker` — set
`allowForeignTopic: true`, which is the documented escape and not a special case in the guard.

### D-998 — The report producer is kept per adapter, unbatched and polled every millisecond

> _2026-11-24 · core/blong-gogo · active · sha256:36179b7a3af5_

`message.send` produces through one producer per adapter instance, made on the first send and closed
in `stop()`, with `dr_cb: true`, `linger.ms: 0` and `setPollInterval(1)`. Each of the three is what
the measurement found rather than what seemed tidy: without `dr_cb` librdkafka never reports, so the
send times out; without polling the report is an event nobody reads, which is the same timeout; and
the default 5 ms linger was six of the 6.7 ms a waited send took, which is 87 messages a second
against 384 with it at zero. A producer is a broker connection, so making one per message pays a
round trip the message is not worth — the adapter keeps one, and a caller that already has one
passes it in and keeps the lifecycle. The cost of `linger.ms: 0` is one request per message instead
of a batched one; a batch publish that wants coalescing should say so in its own producer config
rather than make every awaited send wait.

### D-999 — A Kafka instance's topic namespace is separable from the name it answers under

> _2026-11-24 · core/blong-gogo · active · sha256:84b193720438_

The Kafka adapter grew `topicNamespace`: the namespace a topic carries when it is not the one the
instance answers calls under. A realm's instance is reached as `kafka.topic.watch` — the port serves
the name its file has — while the feed it publishes belongs to the realm, and the guard compares
against the topic namespace. Without the split the instance would either answer under `agent` (and
then swallow every `agent.*` call the realm makes, since `handles()` matches by prefix) or publish
into `blong.kafka.*`, which names the wrong owner. `topicPrefix` stays what it was: the first
segment, `blong` unless a deployment says otherwise.

### D-1000 — An admin Kafka instance joins no group, so a realm attaches it without a broker

> _2026-11-24 · core/blong-gogo · active · sha256:b53be7de3648_

An admin Kafka instance now holds no consumer group and no read stream: every operation makes its
own client and closes it, and `topic.list` was the last thing that needed the shared one. The reason
is a realm: it attaches this adapter for every intent, so an instance that joined a group at start
would fail the whole realm on a machine with no broker — and a process that only publishes never
reads a topic, so the group was a connection nobody used. The reported `{reachable}` and
`sourceUnavailable` shapes are how a missing broker is still visible; it is never inferred from a
slow start.

### D-1001 — Kafka topics are declared per realm and provisioned by the adapter

> _2026-11-27 · core/blong-gogo · active · sha256:548b4cbc44ae_

A realm declares the Kafka topics it reads or writes in `meta/kafka/*.yaml`, which the loader
registers as a `<realm>.kafka.asset` handler group. `topics` is a map keyed by the topic's logical
name, and the settings beside a key are the shape the broker is asked for (`partitions`,
`replicationFactor`, and the topic's configs in Kafka's own names — `retention.ms`,
`cleanup.policy`, … — which `topicConfigOf` checks against the names and kinds a broker takes,
`@@D-1034`), whether it is `required`, and optionally the rows a demo feed needs (`seed`) and the
broker's own name for the topic (`physical`, which switches the tenant prefix off for that one
topic). The map is what makes an override a merge: a second file that names one topic writes that
key and the fields it changes, and the adapter merges the declarations field by field in file-name
order, so a field a declaration leaves out does not reset the one before it. The adapter reads those
declarations in `start()` and does what its `topics` block says: `create` makes a missing topic
through the already-idempotent `topicCreate`, and `failOnMissing` (default true) refuses the start
when a declared `required` topic is not observed present afterwards, counting an unreachable broker
as absent. The step belongs in `start()` and not in `ready()` because a stream instance subscribes
before it is ready, and a consumer subscribed to a topic the broker does not have is never assigned
a partition — provisioning after `ready` would come too late to be the reason the read works.

The policy blocks live in the base adapter, which is the only place they need to be written: `dev`
provisions best-effort (a laptop with no broker still starts) and names the developer's tenant,
`integration` is the same without the tenant, `upgrade` provisions for the deployment and keeps the
refusal on, and `release` names nothing, so a released process reads what the migration Job made and
a `k8s` planning run never needs a broker. An instance declares its own block only where it
genuinely differs — the integration realm wants the refusal in every intent, and the commander's
explorer wants no tenant at all. A declaration the instance's namespace guard refuses is skipped and
reported rather than failed, because one process can carry several instances and only the owner
provisions; the price is that a typo in a realm's own topic name is a warning rather than a refusal,
which is the gap a later pass should close by matching the declaration's own realm name.

A seed is guarded by its message, not by the topic: the adapter reads each partition from its first
offset and produces the declared rows only when none of them is already there, which is what a
broker with a volume needs — another suite's records are not this declaration's row, and a restart
must not append a second copy (`F-121@test/blong-int-adapter`). A read that does not deliver inside
its budget is reported as unchecked and left alone rather than seeded again. Reshaping an existing
topic is still not done: a broker cannot lower a partition count, so a topic whose shape differs is
reported (`matches: false`) and the caller deletes it deliberately.

### D-1003 — A Kafka topic has a logical name and a physical one, and the tenant is the prefix

> _2026-11-27 · core/blong-gogo · active · sha256:1566bbabea43_

A Kafka topic has a logical name and a physical one. The logical name is the realm's: what its
`meta/kafka/*.yaml` declares, what its handlers pass to `kafka.topic.*` and `kafka.message.send`,
and what the namespace guard checks. The physical name is what the broker holds, and it is the
logical name with the instance's `tenant` in front, exactly as the database adapter derives a
database name in `dev`. The base adapter's `dev` block sets `tenant: '${user}'`, so two checkouts on
one machine share one broker without reading each other's records; every other intent leaves the
tenant unset and the two names are the same. The tenant is lower-cased and stripped to the
characters a topic name allows, so a user name or a tenant name always yields a legal segment.

`physical:<name>` names a topic on the broker that carries no tenant at all — a cluster's shared
feed. Kafka's own rules for a topic name exclude `:`, so the marker cannot be mistaken for a real
name and needs no escaping. Reading is idempotent in both directions: `logicalTopicOf` strips the
marker and a leading `<tenant>.`, `physicalTopicOf` adds the tenant only to a logical name, and
`brokerTopicOf` chains them for a name that may already be physical. That is what lets a caller hand
back a name it was shown — the explorer lists topics and opens one by that name — and get the topic
it came from rather than one under a doubled prefix.

The mapping is applied at every door to the broker: `exec` resolves each operation to the two names
and calls the low-level functions with the physical one; the stream instance maps `consume.topics`
before it subscribes and maps the topic a codec encoded before the producer sees it; the decode
wrapper and the records `topic.find` and `topic.watch` answer speak the logical name again.
`topic.list` is deliberately the one operation that answers with the broker's names, because it
enumerates what the broker holds. An instance that reads the broker rather than a realm's feed
overrides the tenant to `''` in `dev` — the commander's explorer does — since it addresses topics
that already carry somebody's prefix.

A consumer group is mapped the same way, because the topic prefix alone does not isolate two
tenants: a group is what splits a subscription between its members, so a shared group id would let
each tenant take half of the other's partitions and commit offsets for one group. The configured
`consume.groupId` becomes `<tenant>.<groupId>`, `physical:<groupId>` keeps a group at the broker's
own name for one an operator watches across environments, and `stop()` reports the same physical
name it joined. The ids the adapter makes for itself — `freshGroup` and the explorer's per-click
reader — are unique by construction and stay unprefixed.

### D-1034 — A topic's settings are Kafka's own config names, checked before they reach the broker

> _2026-11-27 · core/blong-gogo · active · sha256:541d489bf25f_

A declaration writes a topic's settings in Kafka's own config names — `retention.ms`,
`retention.bytes`, `cleanup.policy`, `segment.bytes`, `min.insync.replicas` and the rest of the
topic-level set — and they are handed to the broker unchanged, because a declaration is the topic's
config rather than a translation of it. The adapter's own fields are five: `partitions` and
`replicationFactor` are the create's arguments, and `physical`, `required` and `seed` are lifted out
before the config reaches the broker, so a field the adapter understands can never arrive as a topic
config the broker rejects.

`topicConfigOf` refuses a name outside its table rather than passing it on: a broker accepts a
create with a misspelt setting and then ignores it, so a misspelt retention setting would only show
as a topic that keeps more than its declaration said. A value is checked against the kind its name
declares (`int`, `long`, `double`, `boolean`, `string`, `list`) — the same check the broker would
make, only earlier and with the file and the topic in the message — and a list is written in the
comma-separated form the admin API takes. The table is Kafka 3.x's topic-level set; a config a newer
broker adds is a line in it, not a reason to stop validating. The same validator checks the `config`
of `{ns}.topic.create`, so a call and a declaration speak one vocabulary.

### D-1035 — Kafka producers and consumers are declared per adapter instance and a topic picks one by pattern

> _2026-11-27 · core/blong-gogo · active · sha256:a3bbfba3b4c2_

The adapter accepts two client maps, `producer` and `consumer`, each keyed by an alias and holding
one client's settings: a producer's `config`, `eager` and a reserved `transactionalId`, and a
consumer's `topics` patterns, `groupId`, `assign` and `config`. The words are Kafka's own, chosen
over `writer`/`reader` because nothing else in Blong uses them, so a search finds exactly the client
code. Every client uses the instance's one `connection`: a second broker, or a different credential,
is a second adapter instance rather than a field of a client, which keeps the connection where the
deployment already sets it and keeps secrets out of a spec a realm might ship.

A logical topic resolves to a producer and to a consumer by the `topics` patterns a spec writes, and
to the spec named `default` when none matches. There is deliberately no namespace convention and no
pointer in the topic declaration: a declaration says what a topic is (`@@D-1001`), a pattern says
which client carries it, and a convention inferred from the name would make a topic's owner a matter
of spelling. Patterns are matched against the logical name, so the tenant prefix and the `physical:`
marker play no part in the choice (`@@D-1003`).

That registry is what hides the clients from the rest of the application: a caller still names a
topic, and `producerOf(topic)` and `consumerOf(topic)` answer a client, made on first use and kept
until `stop()`. A producer spec may set `eager: true`, which opens its client during `start()` so a
deployment whose writes matter fails its migration step rather than its first message; everything
else stays lazy, which is what lets an admin instance start with no broker (`@@D-1000`). `stop()`
flushes a producer before disconnecting it, which the shared producer the adapter used to keep never
did.

A viewer keeps a consumer of its own per page, because a page can be open for several people at once
and each of them has to read the old messages and then stream the new ones. That consumer assigns
its partitions and joins no group (`@@D-989`); the spec supplies its settings, `assign: true` says a
reader coordinates with nobody, a slow reader is dropped and a little buffering is allowed — this is
an administrative view with a handful of clients, not a fleet. A `subscribe`d consumer — the stream
a realm reads, a worker feed — is one member per group in the process, and more members is a later
capability (`@@T-844`). Transactions are reserved rather than written (`@@T-843`).

Streaming stays a capability: `mode: 'stream'` keeps its codec and its request/response bridge,
reading through the `default` consumer spec and writing through the producer the encoded topic
resolves to. A client's `config` is checked against a kind-specific table — the producer settings
for a producer, the consumer settings for a consumer — because librdkafka ignores a key it does not
know, so a misspelt `acks` would silently leave the default. `group.id` is refused in a consumer's
`config`: `groupId` owns that name, and it is the one value that carries the tenant. Resolution is
made visible rather than left to inference: `start()` records the physical topic each declared topic
resolved to, and `client.list` and `topic.resolve` answer the same question for a running process.

A single instance carries as many consumers as its config declares: a subscription is one spec — one
group, one topic set, one client config — opened once per process, and several of them live side by
side. Answer matching is one use of a subscription rather than what a consumer is: a `stream`
instance designates exactly one subscription as the one its port loop reads, which is why a second
message format is a second instance, while every other consumer in that same process delivers its
records to the reader that asked for them with no trace and no matching. A reader that must see
every record — a page, the explorer — opens an assigned consumer with the spec's settings and joins
no group, because a group splits partitions between its members.

### D-1036 — A Kafka background feed is a port loop over its own consumer, with a completion hook

> _2026-11-27 · core/blong-gogo · active · sha256:8ceed3b2b082_

A background feed is a `feed.<alias>` block in the adapter's config that repeats the consumer fields
it needs — `topics` patterns, `groupId`, `config` — instead of pointing at a `consumer` entry,
because a feed is not a reader other things share: it is a subscription put to work, and its policy
(concurrency, commit, attempts, `deadLetter`) belongs beside the fields it applies to. The
`consumer` map therefore stays what the read operations use (`topic.watch`, `topic.find`,
`topic.offsets`), and both maps are resolved and tenant-mapped the same way (`@@D-1003`). The
adapter opens one loop per feed at `start()`. A record is decoded by the instance's codec, which
fills `$meta.method` and `$meta.mtid`, and the loop dispatches it through the process dispatcher —
the record _is_ a call, on the same path a stream instance uses for an answer, minus the caller
(`@@D-1035`).

Two framework seams make that reuse possible rather than a private dispatcher.
`connect(stream, context, {outbound: false})` installs a loop without taking `_portLoop`, because a
port has exactly one outbound transport and a feed has no caller to serve;
`loop(..., {afterDispatch})` calls the adapter after every inbound packet with the frame, the packet
and the outcome, which is where a feed commits, advances its window and decides about a failure —
the loop itself stays free of offsets and of policy. The write side was rejected as that signal: it
is called only when a dispatch answers, and `discard` — how a background handler says "no answer" —
writes nothing. A feed's writable therefore routes answers through the producer map, exactly as the
stream's does.

A feed never lets a commit pass a record it has not processed. `concurrency: 1` (the default) keeps
one record in flight, which orders commits for free; `concurrency: n` allows n and commits
the **contiguous prefix** per partition — the highest offset below which nothing is outstanding — so
a crash at worst re-delivers an already-processed range and never loses an unprocessed record.
`enable.auto.commit` and `enable.auto.offset.store` are forced off, because storing on delivery is
precisely the skip this rules out. Commit style is per feed: the default batches and flushes by
count or time (`{every: 100, ms: 1000}`), and `stop()` flushes synchronously so a graceful stop
loses nothing.

An attempt that throws is not committed. After `attempts` (default 3) the record is produced to the
feed's `deadLetter` topic — a logical topic like any other, declared in `meta/kafka` so it is
provisioned — carrying its original bytes with the error and the attempt count in headers, and only
then committed. A feed that names no `deadLetter` retries without end and reports it; there is
deliberately no default topic, because a name nobody declared is a topic nobody provisions.

Each loop owns its stream and its consumer, so a failure tears down one feed rather than the port —
which is why one stream per consumer is acceptable — and `disconnected` becomes a per-client record
instead of the port's event, with `stop()` closing every loop's stream and consumer. A `stream`
instance and its feeds coexist: `_portLoop` stays the matching stream and the feeds are inbound
loops beside it. Transactions remain reserved (`@@T-843`).

### D-1037 — A Kafka feed decodes its own records, and a stop is bounded

> _2026-11-27 · core/blong-gogo · active · sha256:c509d324a6f5_

The implementation settled five things the design left open, and they are recorded here rather than
in the code because each is a judgement a reader would otherwise re-make.

A feed decodes its own records instead of the port carrying a second codec. An `admin` instance
cannot set `decode` on itself — the loop's function branch runs the same function over the answers
`exec` returns, so a codec there would parse an exec result as a record — so `connect` grew a third
option, `decode`, and `loop` uses it instead of `decodeReceive`. A feed therefore works on an
instance that serves no stream, which is what let the integration test run a feed beside an admin
port (`@@D-1036`). The same argument applies to the other direction: an `admin` instance cannot set
`encode` either, so a record that _answers_ was silently dropped — the loop handed the feed the
packet `[value, $meta]` and nothing named a topic. The feed therefore also carries `encode`, and a
chunk that is not already an encoded message is encoded with the instance's codec before it is
produced, which is what makes an answer from a background handler reach the producer its topic
resolves to (`@@D-1035`).

`matchSpec` has two readings of a map with one spec and no pattern. A client that is _needed_ falls
back to the only candidate there is, which is what makes `producer: {only: {}}` usable;
`topic.resolve` asks what carries a topic, so it passes `{single: false}` and answers nothing when
no pattern and no `default` claims it. Answers from the two must not disagree, so the strict reading
is the one the operation uses and the loose one only the writer path.

A failed record waits before it is tried again. `settle` re-queued it synchronously at first, and a
record that kept failing re-entered the loop as fast as a microtask resolved: a hot loop that
starves the very timers a commit and a shutdown need, which is how a unit test that should take
milliseconds hung instead. The pause is a constant (100 ms), not a field, because a spec that sets
its own retry delay would be tuning a hot loop rather than a failure.

A stop is bounded twice. The commit a feed flushes at `stop()` gets one second — the offsets it does
not carry are re-delivered, never lost — and the consumer's close gets five. Measured, an unbounded
stop spent ~4 s committing to a consumer mid-rebalance, which put the kafka integration file over
tap's own limit and failed the run at the alarm rather than at an assertion. A graceful stop must
not be able to hang the process, and at-least-once is the contract a feed publishes anyway.

The modules live in `src/adapter/impl/kafka/`, not beside the adapter as
`src/adapter/server/kafka/`: the loader reads every folder in `adapter/server/` as a handler group
of the same-named adapter, and reported each module it found there as generic source in a handler
group (`@@F-121`-style noise, once per file). `folderShape.test.ts` states the rule the move
follows.

### D-1043 — A Kafka watch is closed by the adapter that opened it

> _2026-11-28 · core/blong-gogo · active · sha256:6cbbd3341110_

A watch is an async iterable a reader may abandon without an abort — a page closed, a generator
dropped — and the pump inside it cannot observe that: it is parked at an `await`, and nothing
resumes it, so its `finally` never closes the consumer. The consumer is therefore the adapter's to
close, and `stop()` closes every watch it handed out through a closer registered when the watch
starts. The alternative — a reader-owned close, which is where this began — leaves a librdkafka
client that holds the process open and no JavaScript-level accounting shows it (`F-866`). The close
stays deferred to the next turn, because a disconnect issued while the consumer is still polling
crashes librdkafka.

### D-1046 — Bound the streaming consumer loop at a 100 ms poll and no post-poll sleep

> _2026-11-29 · core/blong-gogo · active · sha256:0a57a3448207_

The watch and the feed start node-rdkafka's background consume loop, and tearing a consumer down
joins that loop's thread, which only stops between polls. node-rdkafka's defaults — a 1000 ms poll
timeout and a 500 ms sleep after an empty poll — therefore block the event loop for about 1.5 s on
every watch close and stall every other client in the process (`F-834`). Rather than change the
client library, the adapter sets its own loop bounds through `setDefaultConsumeTimeout` and
`setDefaultConsumeLoopTimeoutDelay`: 100 ms and 0. Measured on the standalone reproduction, the
disconnect falls from about 1500 ms to about 102 ms; 100 ms and 50 ms gives 152 ms and 50 ms alone
gives 51 ms, so the bound is the poll timeout plus the sleep. The cost is ten idle wake-ups a second
per consumer, which is nothing beside the fetch traffic, and zero delay is safe because the loop
still waits inside the poll itself — the sleep only exists to damp a broker that answers instantly.
`boundConsumeLoop` in the kafka implementation applies both to the watch and the feed, and the
client interface keeps the delay setter optional so a fake client without a loop still satisfies it.

This bound stays necessary while node-rdkafka has no fix for the join itself. Upstream #1157 takes
the `rd_kafka_queue_yield` route, but in `KafkaConsumer::Disconnect()`, which runs after
`NodeDisconnect` has already joined the loop: applied locally it left the streaming-loop disconnect
at 1502 ms with the default timeout and 3502 ms with a 3000 ms one, unchanged, while its own e2e
test passes because a one-shot `consume(1)` has no loop to join. The same yield inside
`KafkaConsumerConsumeLoop::Close()`, before `uv_thread_join`, is what would let this decision be
reverted.

### D-1048 — Ports that install the loop on a connection declare connectDeferred()

> _2026-11-29 · core/blong-gogo · active · sha256:ec4f502c42ec_

The `connect()` guard must not fire for a transport whose loop arrives with a connection, but
skipping a check by port type would hide a real mistake in another port of that type. `AdapterBase`
therefore exposes `connectDeferred()`, which marks the port as having accounted for its loop;
`adapter.tcp` calls it first in `start` because a listener has no outbound transport until a peer
arrives, and any future port that installs its loop later declares itself the same way. The
`request` and `publish` paths now raise `adapter.notConnected` themselves instead of letting p-queue
surface a `TypeError` that names no cause.

### D-1060 — A missing reasoning_content has no config fix, only a provider-wire proxy

> _2026-12-02 · core/blong-gogo · active · sha256:1fddf82b5cb3_

The error is a property of the wire, not of our prompt or our transcript: the account's provider is
DeepSeek spoken through the Copilot runtime's BYOK block, and thinking is on by default for
deepseek-flash, so the runtime must echo every earlier turn's reasoning_content on a request that
carries tools. There is no config-only way out. NamedProviderConfig exposes name, type, wireApi,
transport, baseUrl, apiKey, apiKeyCommand, bearerToken, azure and headers — no thinking toggle, no
way to add a body field. SessionInferenceOptions.reasoningEffort exists, but it is a value the
runtime maps to its own effort for a model whose capabilities claim to support it, and none of the
values a provider accepts (minimal, low, medium, high, xhigh, max, ultra) is the disable that
DeepSeek wants: the toggle there is a separate request field.

So the two honest options are a proxy and a runtime change we do not own. The proxy is the one the
DeepSeek extension in this editor uses, and its shape is worth copying: it keeps the reasoning
beside the assistant message in the transcript (a stateful_marker data part there) and re-attaches
it on the next request, which is why that extension never sees the 400. For us the equivalent is a
small HTTP server on the provider wire, named as the account's baseUrl, that either fills
reasoning_content where it is missing (an empty string satisfies the API — presence is what the 400
is about) or captures the stream and replays it per tool_call id, and that can also send the
thinking toggle for a deployment that would rather not think. The cost is not the code; it is
reachability, because the baseUrl travels to the machine that runs the runtime (nuc, minisforum),
not the one that runs the realm, so the proxy has to be an address that host can see, with the
authentication that implies.

Until then the kind records the runtime's own session.error, so the next occurrence arrives with a
provider call id rather than as a sentence in a page (`@@T-854`).

### D-1061 — The session discovers the workspace's skills, and says which it resolved

> _2026-12-02 · core/blong-gogo · active · sha256:814a22b0bc8a_

The session config asks for the workspace's own configuration instead of assuming the runtime reads
it. It does not: `enableConfigDiscovery` defaults to false, so a coding-agent session started in the
blong workspace had no `.github/skills` in its catalog and no `.github/agents` either. Discovery is
now on and the skills root is named as well (`.github/skills`, resolved against the session's
working directory, which is the ticket's checkout), so the forty skills the repository ships are
resolved with `source: project`. Measured on a probe session the same day: 40 skills, listed by
name, and the model answered with them.

Instructions were never the problem: `.github/copilot-instructions.md` is loaded by default
(`skipCustomInstructions` defaults to false) and the probe session quoted its first line without
opening the file. It is worth knowing which half needed the switch, because a claim that the agent
"sees the repo" was unverifiable before and is now cheap to check.

What makes it checkable is the other half of the change: the kind subscribes to
`session.skills_loaded` and keeps `{count, skills: [{name, source}]}` as a `skills` event in the
run's trace. A session that answered without a skill is either one the runtime never offered or one
it chose not to open, and a transcript cannot tell those apart — this can, without a broker, a debug
endpoint or a runtime log. The same reading applies to the `session.error` capture beside it
(`@@T-854`).

### D-1068 — GitHub issues are added to the existing github driver

> _2026-12-03 · core/blong-gogo · active · sha256:2b63752cb189_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`adapter/server/github.ts` already owns Octokit, the token, the `baseUrl` for Enterprise and the
error map; a realm-local HTTP adapter would grow a second copy of all four. The driver gains
object-aware dispatch so `github.issue.*` and `github.issueComment.*` sit beside `github.release.*`.

### D-1109 — The mirror writes the issue's status, not a `status:` label

> _2026-12-05 · core/blong-gogo · active · sha256:3c7ec04000c2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

The GitHub adapter learns one parameter — `status` on issue add and edit — and the push sends the
mapped name when it differs from the baseline, exactly as it sends `state` today. The pull reads
`status.name`, and `status:` labels are still read for an issue written by an older version, never
written again. Labels are a workaround for a field that now exists; the probe in `Assumptions` shows
the field is writable by name through the same PATCH the mirror already makes, so no second driver
or GraphQL mutation is needed.

### D-1110 — A peak window is the account's setting

> _2026-12-05 · core/blong-gogo · active · sha256:5c2cd78dee40_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`IAgentEngineAccount` gains `peakHours` — a window list, an optional day list and an optional time
zone — naming the hours a provider charges more, as DeepSeek's `01:00–04:00` and `06:00–10:00` UTC
on weekdays do. Empty means "any hour is fine", which is what every account but DeepSeek wants. A
realm-level switch would price one account by another's calendar, and the prices belong to the
account because the key does.

### D-1122 — The schedule base is a clock with no namespace and no jobs of its own

> _2026-12-08 · core/blong-gogo · active · sha256:2e11f9ff840f_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

Everything a clock must not own comes from configuration or from a store: the job list, the claim,
the outcome. That is what lets one port serve a database, a test double and a config-only process
without a second code path, and why the ticket realm's port — which names a namespace and dispatches
one hard-coded method — is a different thing and stays until it is migrated.

### D-1124 — Every piece of state is a configured method name, and an absent one means in memory

> _2026-12-08 · core/blong-gogo · active · sha256:14f622211558_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

The port never imports an adapter or names a realm. Four names in `state` cover the whole store;
`find` absent means the jobs come from `job`, `claim` absent means the local in-flight guard is the
only one. A missing member is a documented mode, not a misconfiguration, so a port with no `state`
block is legal and testable.

### D-1126 — Cron is five numeric fields in the job's zone, DOM and DOW following Vixie's OR rule

> _2026-12-08 · core/blong-gogo · active · sha256:ad89af634b4b_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

`scheduleCatchUp` and `scheduleNextRunAt` are only meaningful against a dialect that is unambiguous
about what "the next occurrence" is. The OR rule is what `crontab(5)` does and what an operator will
assume; deviating would move a job that names both fields to a different day than the cron they
copied. Month and weekday names are refused with a clear error rather than silently unsupported,
because a name that parses as `NaN` would schedule nothing.

### D-1128 — Missed occurrences are counted in cron steps, not against a process start time

> _2026-12-08 · core/blong-gogo · active · sha256:16cfee323f6b_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

A restart must not fire every job whose interval elapsed while the process was down, and a job due
one second ago is not a miss. Counting steps between the stored `scheduleNextRunAt` and now tells
the two apart without recording when the process started, so a port that is restarted every minute
behaves like one that is never restarted.

### D-1129 — One self-arming timer per port, at the earliest due job or the refresh interval

> _2026-12-08 · core/blong-gogo · active · sha256:b00784c373f9_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

A timer per job is a timer per row per restart, and a fixed tick wastes a wake-up per interval on a
deployment whose jobs are hourly. `setTimeout` at `min(next due − now, refreshMs)`, `unref`,
re-armed after each pass, gives one handle, no drift beyond one pass, and a refresh that happens
even when no job is due.

### D-1148 — The stamp helper lives beside the other knex helpers

> _2026-12-10 · core/blong-gogo · active · sha256:396c24c99794_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`core/blong-gogo/src/adapter/schema/knex/audit.ts`, next to `binary.ts` and `datetime.ts`: the
adapter discovers the audit columns once in `ready()` (a third map beside `binaryColumns` and
`dateColumns`), and `auditStamp(map, table, mode, $meta, now)` decides what to write. `core/blong`
keeps only `MIGRATION_ACTOR_ID`, because the access seed must insert the row with that exact id and
a realm cannot import the runtime. A custom db handler reaches the same function through the context
(`this.config.context.auditStamp(...)`), so there is one implementation and still no runtime import
in a realm.

### D-1149 — The audit columns are nullable, and the write path is what fills them

> _2026-12-10 · core/blong-gogo · active · sha256:732a3927a426_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

The gateway derives a handler's required properties from the schema's `NotNull` columns, so a
`dateTimeNotNull()` audit column would make `add`/`edit` demand it from the caller — the exact trap
`realm/blong-sport` already documents for `createdAt`. Nullable columns plus an adapter that always
writes them gives the invariant where it belongs (one writer) without leaking it into the public
API. It also means an existing row backfilled by hand is a valid row.

### D-1150 — Timestamps come from the database clock, never the process clock

> _2026-12-10 · core/blong-gogo · active · sha256:bf2c65bb7dae_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`createdAt`/`updatedAt` are bound as `qb.fn.now()` (`CURRENT_TIMESTAMP`), not a `Date` read in Node.
A seed, a pod whose clock drifted and a long-running process then share one clock, so two writes in
the same second cannot be ordered wrongly. `prepareDateParams` returns a value that is neither a
`Date` nor a string untouched, so a knex `Raw` travels through `prepareParams` as it is.

### D-1154 — Seeds carry the actor in `$meta`, never in the payload

> _2026-12-10 · core/blong-gogo · active · sha256:1644d8d49cd7_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`processSeedAssets` dispatches each YAML/JSON asset with
`{method, auth: {actorId:   MIGRATION_ACTOR_ID}}`. Provenance is who called, not a column a seed
could forget to send; one write path then stamps a seed and an interactive edit identically, and the
payload stays the data the seed declares.

### D-1155 — A `merge` writes the created pair on insert and the updated pair on conflict

> _2026-12-10 · core/blong-gogo · active · sha256:9fcaa0565425_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`insert(rows).onConflict(key).merge(...)` applies the argument of `merge()` only to the update
branch, so the statement carries `createdAt`/`createdBy` in the rows and
`.merge({updatedAt, updatedBy})`. Without that split a re-run would rewrite `createdAt` to "now" on
every seed, which destroys exactly the fact the plan exists to record.

### D-1160 — A run's channel is asked for on a socket, not written to a file

> _2026-12-10 · core/blong-gogo · active · sha256:1ac4223da6a7_

The copilot runtime host is a machine this process only reaches over TCP, and it works in a checkout
of this repository. Probing `copilot@nuc` through a login shell (`bash -lc`) on 2026-12-10 found
node v24.22.3 from nvm and `blong-dev` in `~/.local/bin`, next to `python3`, `jq` and `git`; a plain
non-login `ssh` sees none of the nvm paths, which is what made an earlier reading of the same host
claim there was no node. The CLI is the primary consumer of the channel variables, so it is the
right process to also serve them.

The SDK gives a session no environment (`SessionOptionsBase` has no `env`), but
`MCPStdioServerConfig` carries `env` and `workingDirectory` and the runtime spawns it, so the
channel travels as a server: `copilotSessionConfig` adds `mcpServers.channel` set to
`blong-dev mcp channel` with `BLONG_CHANNEL_*` in its environment and the run's workspace as its
directory. That command is implemented with `@modelcontextprotocol/sdk` — the same SDK the framework
`/mcp` plugin uses, lazily imported — so the model is offered one `channel_context` tool rather than
a protocol of our own. An account whose runtime does not carry the CLI on its `PATH` names the
command through `contextServer`, for instance `bash -lc 'exec blong-dev mcp channel'` when node
comes from nvm.

The framework `/mcp` gateway plugin is not the server used here, and the reason is identity: its
tools dispatch gateway methods over HTTP, and a request from the runtime host carries nothing that
says which session asked. The account's workspace is one directory for every ticket, so the
request's origin does not say either, and a per-session URL would need the gateway's LAN address
configured on the host as well. The spawned process gets the answer for free, because the runtime
starts it with that session's environment.

The same process binds a Unix socket `.blong_channel.sock` in its workspace and answers one line of
JSON per connection, which is what `blong-dev` asks and what makes it the one place the channel is
declared. A socket rather than a file, because an answer asked for cannot outlive the session that
gave it, while a file in a workspace shared by every ticket would be read by the next run as
current. `blong-dev` resolves the channel from `BLONG_CHANNEL_*` first and then from the socket,
walking up from its own directory, so `plan init` takes the channel with no flag in either engine
mode.

Proven by `tools/blong-dev/src/commands/mcp.test.ts`, which spawns the command as the runtime would
and speaks to it with the SDK client, asserting both the tool and the socket, and by
`planSlack.test.ts` for the discovery walk and the precedence. Still unproven against a live
runtime: whether the SDK starts the server before the model's first tool call, and whether that
child inherits the nvm `PATH` rather than a bare one.

### D-1165 — MySQL 8 key retrieval is a connection default, not a deployment setting

> _2026-12-11 · core/blong-gogo · active · sha256:a0815acc9f3a_

Builds #759 to #761 went red on every MySQL connection with `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED`: the
integration manifests create their accounts with `IDENTIFIED BY`, which on MySQL 8 gives them the
default `caching_sha2_password` plugin, and that plugin asks the client to fetch the server's RSA
public key on the first login after a restart — which is every CI container, every k3d e2e and every
fresh deployment. mysql2 3.24 retrieved that key when `allowPublicKeyRetrieval` was unset; 3.26
refuses with a message that names the option, `ssl` and `serverPublicKey`. The dependency update
moved the range from `^3.24.4` to `^3.26.4`, which is the whole regression: `blong-int-sql` fails,
the mysql test of `blong-int-adapter` fails, and the e2e pods of `access`, `core`, `login`, `marine`
and `viewer` crash-loop while the migrate Job times out.

It looked like a flake because a long-lived dev MySQL has the password cached after the first login,
so the same code passes locally until the server restarts. Proved by clearing the cache
(`FLUSH PRIVILEGES`) and connecting twice with mysql2 3.26.6: without the option the connection
throws `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED`, with it the connection opens.

The knex adapter now sets `allowPublicKeyRetrieval: true` on a connection that names neither `ssl`
nor `serverPublicKey` (`adapter/schema/knex/auth.ts`), for the pool and for the bootstrap connection
`ensureDatabase` opens; the bootstrap used to rebuild its config from four fields, which is how the
option would have been dropped there anyway. The option is a decision, not a detail: retrieval over
a plain connection lets anyone on the path substitute a key and recover the password. It is taken
because these databases are reached over a private network where the old behaviour already did this,
and because the alternative is every MySQL 8 deployment failing its first connection;
`allowPublicKeyRetrieval: false` keeps mysql2's refusal, and TLS or a pinned `serverPublicKey` make
the option moot. `blong-dev` sets the same default on its own sql, db and user connections, since a
fresh dev database would hit the same wall.

Verified by clearing the auth cache and running `test/blong-int-sql` (5 pass) and
`blong-int-adapter` mysql tests (40 pass) against it, plus `auth.test.ts` and the `ensureDatabase`
pass-through test.

### D-1167 — Violations are warned, then fail once, in every intent

> _2026-12-11 · core/blong-gogo · active · sha256:341f4ca269a3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Every problem is logged at warn level as it is found, and the process fails once — after the
discovery summary has been emitted — with an aggregate error that lists every problem beside its
file. One run therefore shows the whole set rather than only the first, and an operator of a
deployed process has the same summary and the same complete list before it exits, which is why the
ordering is the same under `release` as under `dev`. A problem is `error` when the definition cannot
work (a handler at a layer root, an unclassifiable module, a `model()` with no `subject`) and `wip`
when a half-added entity is coherent across files (a public model with no validation table, a
`nameField` outside its schema). A `wip` problem is tolerated — the process survives — under the
`dev` intent only; under `integration`, `playwright`, `cli` and `release` it fails with the errors.
On a reload the same gate logs the aggregate and refuses the reload rather than throwing out of the
watcher, because a process that is already serving must not die for a file it has not adopted.

### D-1168 — Inactive layers are skipped before they are imported

> _2026-12-11 · core/blong-gogo · active · sha256:ef6324f198f1_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

`T-366` is implemented rather than reported: `discoverLayerFolders` decides whether a folder is
active before it pushes it into the child list, and an inactive folder is never imported. A folder
is active when the realm's config already carries a block for it (a suite config, a
`--<realm>.<layer>` flag, or an explicit child) or when its activation names an active intent. A
well-known folder's activation is the `WELL_KNOWN_LAYERS` table, whose keys are intents by
construction. A `layer.<platform>.ts` export is gated only when every key is a known intent:
`test/blong-int-adapter/http/sim/layer.server.ts` exports `{'adapter.http': true}`, which is a
config block rather than an activation, so a folder that names any non-intent key loads as it does
today. A `.dev` group keeps its existing rule. The consequence is intended: a group's import-time
registration and its `config.ts` defaults move with it, so a skipped layer contributes no config key
either. Every skipped folder is recorded as `skipped: no active intent`; `unexpected` now means only
an explicit child that loaded a folder no active intent names.

### D-1169 — Two severities, one gate

> _2026-12-11 · core/blong-gogo · active · sha256:70bdbe2a2a07_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

`error` is a definition that cannot work; `wip` is a definition that is coherent but incomplete
across files and is expected while an entity is written. Both are problems, both are logged, both
reach the summary and the audit, and both fail the process everywhere except that a `wip` problem
survives under `dev`. The mapping lives in one table beside the checks, so a new check cannot invent
a third answer.

### D-1170 — One summary per process, emitted from Registry.start

> _2026-12-11 · core/blong-gogo · active · sha256:853f41bfcf4f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

`Registry.start` is the first point that knows the whole graph: modules are loaded, ports are about
to be created, and the ones whose `config === false` are known. The per-layer `layer.add` debug
lines stay for tracing a single layer; the summary carries the lists and counts as structured
params, where the log server can answer "which layers were skipped?" without a transcript. The
summary is emitted before the gate, so the record an operator reads is already in the log when the
aggregate error is thrown.

### D-1176 — A realm's table numbers are compared only within that realm

> _2026-12-12 · core/blong-gogo · active · sha256:943c39a788f6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

The realm rank is the position of the realm's first config contribution in the adapter's attach
order, which the loader makes the suite's children order (framework realms first). A number is
therefore an instruction to the realm's own author, not a reservation in a global sequence.

### D-1177 — Table provenance is recorded at attach time, not parsed from the table key

> _2026-12-12 · core/blong-gogo · active · sha256:b2e760c1dd6a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

A table key's subject is a naming convention, and a suite may name a realm's child anything
(`testRealm`, `viewer`); the group id `<realm>.<group>` is the loader's own fact. The registry keeps
the per-group `config` it already merges, in a map beside the config rather than inside it, because
the config is validated, serialised into the `start` event and surfaced by `describe()`.

### D-1178 — Framework realms keep loading before the suite's children

> _2026-12-12 · core/blong-gogo · active · sha256:a9fd2443f791_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

`load.ts` orders `items`, then the framework realms, then the suite's own children (`@@D-580`). The
rank therefore reads as "foundation first, then the solution's children in the order they are
written"; changing that is a loader decision this plan does not reopen.

### D-1179 — A table declared outside a realm follows every realm, in declaration order

> _2026-12-12 · core/blong-gogo · active · sha256:563cd33abc14_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

An adapter activation or an rc override has no realm to rank. Keeping today's stable sort by `order`
for those keys is the least surprising behaviour and changes no existing declaration; the plan
records it rather than inventing a rank for configuration.

### D-1180 — A cross-realm foreign key into a later realm warns and still syncs

> _2026-12-12 · core/blong-gogo · active · sha256:850a40b42c6e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

The sync is idempotent and the tables may already exist, so a hard failure would block an upgrade
that would otherwise converge. The warning names the table, both realms and the fix ("list
`<target>` before `<realm>`"), which is the point at which a suite author can act.

### D-1203 — The process tags are emitted only outside Kubernetes

> _2026-12-12 · core/blong-gogo · active · sha256:eda00226785a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/503).

Inside a cluster the scraper already knows the namespace, the pod and the node, and a target that
repeats them costs bytes per series for a fact the query can join on. So the framework omits them
when it detects it is running in a pod (`KUBERNETES_SERVICE_HOST`, falling back to
`BLONG_NAMESPACE`), and includes the explicitly configured set (`suite`, `deployment`, `node`,
`hostname` as `n`, `environment`) when it is not. The detection is one function, testable with an
environment object rather than with a cluster.

### D-1205 — The private API server is where metrics are served, not the gateway

> _2026-12-12 · core/blong-gogo · active · sha256:3ac4c68da4d9_

Planned in [the plan](https://github.com/feasibleone/blong/issues/503).

The gateway is the public surface and every route on it is a route a customer can call. `RpcServer`
is the process's private fastify instance, already bound to port 8091 and already published by the
kustomize Service as `rpc`, so a Prometheus target reaches it the same way a peer process does. The
gateway keeps registering its own request metrics; it serves no metrics route.

### D-1207 — Node process metrics are read on demand, not pushed by a timer

> _2026-12-12 · core/blong-gogo · active · sha256:5b6cf02c9578_

Memory, CPU and event-loop lag are facts the runtime already holds; sampling them on a timer of
their own costs a wake-up per interval in every process for numbers nobody may ask for. They are
registered as gauges with a reader, so the only costs are the reads that somebody asked for — a
scrape, or the capture the history rings are derived from — and a process with no ring configured
pays for a scrape and nothing else. A capture reading them is deliberate: it is one read per 10 s of
values the registry was already walking, not a second clock.

### D-1210 — The runtime's own question tool is never offered to a session

> _2026-12-12 · core/blong-gogo · active · sha256:e01eafde4738_

A copilot harness offers its own `ask_user`, which waits for somebody at a terminal. In a session
nobody is watching it answers "The person has not answered yet" — and a model that asked there
repeats its question as prose, which reaches the channel as a plain message while the choices stay
in the transcript. The deployed plan channel showed exactly that: a question with options in the
transcript, a flat sentence in Slack, and an owner typing an answer back.

The realm's `askHuman` is the tool that reaches the realm, renders the controls the platform can
carry and parks the session for the answer. So the session excludes the one that cannot:
`excludedTools` always carries `COPILOT_SELF_ANSWERED_TOOLS` (`ask_user`), and the shell tools are
appended when the deployment forbids commands. `excludedTools` used to be set only in the forbidding
case, which is why the question tool was never reached by that reasoning before.

The rule worth keeping: a runtime's tool and the realm's tool with the same purpose are not
interchangeable, and the one that cannot reach a person has to be removed rather than left to the
model's judgement.

### D-1234 — A lost reasoning field is recovered by a continuation, and a refused one ends the run

> _2026-12-13 · core/blong-gogo · active · sha256:840af6288183_

DeepSeek's thinking mode refuses a tool-loop request — one whose last message is a tool result —
unless the assistant message carrying those tool calls replays `reasoning_content`. Measured against
the provider on 2026-12-13: absent and `null` both answer 400, an empty string answers 200, and an
older assistant turn without the field is tolerated once a later user message starts the request;
only the current turn is enforced. The runtime normally carries the field — traced through a proxy
for live runs, retries after an injected 429, a completed background compaction and empty custom
tool results — but a restored or rewritten turn can lose it. Which runtime path does that was not
captured, and the provider's enforcement itself was not repeatable from the runtime's own body, so
the failure is intermittent by nature.

No SDK hook can fix it: `onPostToolUse` may rewrite the tool result and add context, but nothing in
the SDK can edit the outbound chat-completions body, and `SessionInferenceOptions.reasoningEffort`
does not reach the wire at all — `none` was dropped rather than sent, so thinking cannot be disabled
that way. The provider request is the only control point, and a proxy there costs a reachable
address on the runtime host's locked-down network, which denies every LAN range.

What the realm does is recover the turn with a continuation: a system-sourced notice says the
previous model call failed and asks the model to go on with the tool results already in the
conversation. The refused turn stays in the transcript, so nothing the model did is lost and no tool
runs twice; the provider tolerates the older assistant message once a user message starts the new
turn, which the matrix proved. The runtime's `history.rewind` was the other candidate and is
deliberately not used: it discards the turn and, because the workspace is left as it is, a retry
repeats whatever tools already ran, including non-idempotent ones. A continuation that is refused
too ends the run, so a person can continue with a prompt of their own. Done once per run, and a
parked session is never continued. Verified end-to-end against runtime 1.0.124 by injecting the
provider's 400 once into the wire: the continuation finished the five tool calls the refused turn
had not.

### D-1253 — conversations.info refuses a JSON body, so it is sent as a form

> _2026-12-13 · core/blong-gogo · active · sha256:a4921b5c0a8d_

`slack.channel.info` failed in the deployment with `ok: false, error: 'invalid_arguments'`, which
reads like a bad channel id. The channel ids in `chat_channel` are all real `C0…` ids, so the id was
not the problem: the body was. `conversations.info` is one of the Slack Web API methods that accepts
only `application/x-www-form-urlencoded`, and the adapter sent `json:` like every other call in the
group. Measured against the live API with the deployment's own bot token: form answered
`ok: true, channel: plan-deploy-watch`; the same call as JSON answered
`ok: false, error: 'invalid_arguments'`. The earlier `missing_scope` was the same call being refused
before its arguments were read, so granting `channels:read` moved the failure one step further
rather than fixing it.

The encoding is per method and not per family, which is what makes the mistake easy to repeat:
`conversations.list` and `conversations.setTopic` both answered `ok: true` to a JSON body in the
same probe, and the channels this deployment created (`conversations.create`) and the topics
`plan init` set are proof that those methods read JSON. Only `conversations.info` was changed, and
its request is now built by an exported pure helper (`slackChannelInfoRequest`) so a test can read
the body: `slackChannelRequest.test.ts` asserts a form, no `json`, and no JSON content type.

The fix reaches the cluster only with a redeploy. After that a conversation's name is filled in the
next time a message arrives in it, because `chat.in.message.receive` is what asks for the name and
remembers it on the channel row (`@@D-1196`); there is no backfill pass, so a channel nobody writes
in stays named `#<conversationId>`.

### D-1264 — The Copilot runtime's JSONL is the export source; where it runs decides how it is read

> _2026-12-14 · core/blong-gogo · active · sha256:cc025b512e47_

Planned in [the plan](https://github.com/feasibleone/blong/issues/516).

In a deployment the runtime host owns `COPILOT_HOME` while the realm runs elsewhere, so the only
server-reachable route is the runtime connection. `core/blong-gogo` gets a read-only engine method
(`copilotSessionEvents(account, engineSessionId)` exposed as `engine.session.events`): reuse the
process's open session when present, otherwise `client.resumeSession(id, config)` and
`session.getEvents()` without sending a prompt, then disconnect only the session it opened. The SDK
documents resuming only to observe as not changing `lastClientName`. The CLI runs on the host that
holds the state directory and reads `events.jsonl`/`workspace.yaml` directly; a remote caller uses
the existing `blong-dev call agent.session.export`, because a single gateway call is
`blong-dev call` rather than a new CLI wrapper.

### D-1275 — Node event-loop lag reads perf_hooks monitorEventLoopDelay at one second

> _2026-12-16 · core/blong-gogo · active · sha256:06a3c208024a_

Node 24 exposes `perf_hooks.monitorEventLoopDelay`, not `monitorEventLoopLag`; `processMetrics.ts`
uses `monitorEventLoopDelay({resolution: 1000})`, enables it once, and reads its mean converted to
seconds. The monitor's internal handle does not hold the process alive (the component also calls
`unref` if the handle provides it) and is disabled with the component. This keeps D-1207's
reader-on-demand shape: a capture or scrape reads the value, and no ring means no extra timer.

### D-1288 — Dockerfile layer normalization for version-only bumps is a future todo

> _2026-12-17 · core/blong-gogo · active · sha256:3ef36bfe59b3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

Version bumps change every `package.json`, so the Docker manifest, install and source layers are
invalidated on every release-please PR and the image build cannot reuse layers across a version-only
diff. The issue and the candidate fixes (normalize manifest versions before the install/build layers
and restore real versions before the final image stage, or transform the context/cache key) are
recorded as todo `@@T-1168` rather than implemented here. This plan avoids the stale-version trap by
building the image from the release-please PR tree and promoting that digest; revisit the todo when
the release-PR image build is the remaining cost.

### D-1293 — Gateway rate limiting stays an edge and API-gateway contract

> _2026-12-17 · core/blong-gogo · active · sha256:815481238cf3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

The flagged auth and MLE hooks run before route handlers; `@fastify/rate-limit` cannot guard a hook
and registering it there would change auth/decrypt ordering for every route. Deployed rate limiting
belongs to the API gateway's `gateway.meter.check` and ingress boundary. We suppress the hook
findings and record the deferred in-process limiter as a memory todo. The REST FS example server's
route handlers are out of this plan and handled separately.

### D-1312 — Documentation is addressed per namespace under `/documentation/<namespace>`

> _2026-12-17 · core/blong-gogo · active · sha256:6b96d8181380_

Planned in [the plan](https://github.com/feasibleone/blong/issues/542).

A gateway already knows the namespaces of the routes it serves. Registering the same Swagger UI
under one alias per namespace lets the kustomize ingress route each alias to the namespace's Service
on port 8080, beside `/rpc/<namespace>`, so no proxy, extra host, or deployment-name plumbing is
needed. `/documentation` stays as the compatibility path and the local default.

### D-1345 — One private procedure per opted-in model handles `get`, `add` and `edit` via an operation parameter

> _2026-12-18 · core/blong-gogo · active · sha256:ab445d970449_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

The generated name is `_<subject>_<object>MultiCrud` (e.g. `_sport_athleteMultiCrud`) and its
tracked file sits beside the model as `meta/model/_sport_athleteMultiCrud.sql`. The leading `_`
follows the existing private-procedure convention and keeps `schemaProcedureBind` from exposing it
as a synthetic API handler. Per-operation procedures were rejected because they multiply tracked
files and procedure names for the same table/column/resultset layout and make drift comparison
harder.

### D-1346 — The procedure receives normalized JSON and enforces host key and FK scope in SQL

> _2026-12-18 · core/blong-gogo · active · sha256:60ace2b86777_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

The adapter keeps server-owned key generation (`@@D-1339`): it generates missing ULID/UUID keys from
the column default markers, stamps the host FK, filters rows to table columns and encodes
binary/date values before the `CALL`. The procedure extracts the main row and each detail's
`added`/`edited`/`deleted` rows with `JSON_TABLE`, stamps the host FK from the main key on writes,
and scopes edits/deletes with `WHERE fk = mainKey AND pk = rowPk`. Presence columns let partial main
edits update only supplied fields; inserts apply schema defaults/nulls through `JSON_TABLE`
defaults. Keys remain in the adapter because MySQL has no native ULID generator and existing generic
CRUD already owns this behavior.

### D-1347 — Resultset pairs name the next resultset in odd metadata and reserve `__error` for failures

> _2026-12-18 · core/blong-gogo · active · sha256:d315dc13e989_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

Each involved table (main first, then declared details in order) emits an odd single-row metadata
resultset naming the next even data resultset with the aggregate key (`athlete`, `participation`, …)
plus a details JSON value, followed by the data resultset with that table's columns; empty tables
still emit the pair. The predefined error name is the exported constant `__error`: the odd metadata
names it and the even resultset carries `{errorName, errorMessage, errorDetails}`. A
`DECLARE EXIT HANDLER FOR SQLEXCEPTION` rolls back and emits the error pair; the adapter checks for
the error pair first, discards partial pairs and throws the mapped error.

### D-1349 — A knex procedure chain records query builders like a transaction callback and compiles one body

> _2026-12-18 · core/blong-gogo · active · sha256:7cc09e2b0d81_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

The builder is exposed from the knex schema extension and wrapped knex, takes a callback that
receives a recording query builder, compiles each knex query through `toSQL()` instead of executing
it, and emits deterministic `CREATE PROCEDURE` SQL. It supports `IN` parameters, declared
`JSON_TABLE` sources, named resultsets and the standard transaction/error wrapper, so both the model
generator and custom chains use one implementation. Ad-hoc execution creates a random-named
procedure, calls it and drops it in a `finally`; because DDL implicitly commits in MySQL, ad-hoc
creation is not composed inside a caller transaction.

### D-1352 — Generic `get`/`add`/`edit` for an opted-in model routes through its generated procedure

> _2026-12-18 · core/blong-gogo · active · sha256:1761ed66a89e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

In the knex adapter's generic `exec`, an opted-in model with an available procedure prepares the
normalized payload, issues `CALL` on the top-level query builder (never inside an outer transaction,
because the procedure owns its transaction), parses the resultset pairs and returns the aggregate.
Models without the flag keep the existing generic path, including legacy sibling-array/transaction
handling; `find`, `report`, `remove`, `scan`, `dropdown.list`, merge and bulk operations stay
unchanged.

### D-1357 — Static serving redirects the root path to /s/

> _2026-12-19 · core/blong-gogo · active · sha256:09adb3458a16_

The in-process static plugin registered the bundle under `/s` but left `/` to the gateway, which
answered the bare host as an unauthenticated JSON-RPC call and showed a visitor a 401 instead of the
login page. The deployed asset server already redirects a suite's root, so the plugin now registers
`GET /` with `auth: false` and answers a 308 to `/s/` when the bundle root exists. The auth flag is
what lets the redirect run before the gateway's bearer hook; a missing bundle root still only warns
and serves nothing. Verified against the deployed operator on 2026-12-19: the root returns 308 with
`location: /s/` and a browser lands on the login page.

### D-1361 — The release intent enables the metrics rings

> _2026-12-19 · core/blong-gogo · active · sha256:b7e32525444b_

The private API server serves `/metrics/history`, but the release intent carried no `metrics.ring`
config, so every deployed process answered with `rings: []` and the operator metrics page had
nothing to chart. The release block now matches dev: capture every ten seconds, a minute ring of 60
slots flushing every six captures, and an hour ring of 24 slots flushing every 360 captures. The
operator entry also names the same rings so its own history works even on a framework image that
predates this default.

### D-1390 — The browser server half is a framework realm

> _2026-12-19 · core/blong-gogo · active · sha256:76799d050073_

The browser server half joins the framework realms auto-loaded beside a suite. A suite that depends
on @feasibleone/blong-browser now carries the browser companion, so browser.config.get exists in
every serving process and a portal boot no longer asks a missing route for its configuration.
Declaring browser in framework realm config remains the opt-out.

### D-1391 — An unmatched gateway route answers 404

> _2026-12-19 · core/blong-gogo · active · sha256:87f158e1af06_

The JWT preValidation hook and the MLE preValidation hook now return early when request.is404 is
true. An unmatched path is Fastify's 404, not a route with the default auth, so a missing method
answers 404 instead of a misleading 401 missing authorization header or 400 mleUndecoded.

### D-1393 — Ajv knows the uid format as a no-op

> _2026-12-19 · core/blong-gogo · active · sha256:e85b42d91834_

The response serializer's Ajv accepts the `uid` format as a no-op. `type.uidNotNull` and
`type.uidNull` put `format: 'uid'` on table fields, which multi-crud aggregate result schemas carry
under `anyOf` branches (`null` or string). Fastify serializes such a response through
`fast-json-stringify`, whose own Ajv validates `anyOf`/`oneOf` branches separately from Fastify's
validator Ajv; without the declaration it logs `unknown format "uid"` when the serializer first
compiles that response. The gateway therefore sets `serializerOpts: {ajv: {formats: {uid: true}}}`
on its Fastify instance. TypeBox validates the string itself, so the format is deliberately a no-op
and the response schema is unchanged.

### D-1394 — Procedure-backed models stamp audit columns from the payload actor

> _2026-12-19 · core/blong-gogo · active · sha256:292c9f71d50c_

The generated multi-crud procedure path bypassed the generic write stamping, so its tables would
carry null audit columns. The generator now writes CURRENT_TIMESTAMP and the actor from a top-level
audit payload, strips caller-supplied audit columns before normalization, and protects the created
pair on edit. The procedure payload carries the actor as a base64 16-byte key because the SQL can
only decode binary values with FROM_BASE64.

### D-1395 — An unreadable actor value leaves the audit actor column null

> _2026-12-19 · core/blong-gogo · active · sha256:f3244f3d2a1f_

The mock access realm and some internal callers use actor ids that are not 16-byte resource ids. The
stamp helper and the multi-crud payload treat such an actor as having no resource row, following the
ticket realm actorBuf precedent, so the actor column stays null instead of failing the write or
storing an unparseable key.

### D-1406 — Audit columns come from qb.audit with a dialect-qualified table name

> _2026-12-20 · core/blong-gogo · active · sha256:f4934601dbc4_

The wrapped knex query builder exposes qb.audit($meta, mode?, subject?, object?): the subject,
object and mode derive from $meta.method, the adapter derives the fully qualified table name from
the separate subject and object (subject_object on MySQL, subject.object on MSSQL), and the stamp
uses the builder's fn.now and the discovered audit columns. Handlers pass a separate subject and
object only for exception tables; the lib.auditStamp and context.auditStamp injection is removed.

### D-1413 — The dialect boundary owns SQL syntax, the builder owns the chain

> _2026-12-20 · core/blong-gogo · active · sha256:a49340d131d1_

Planned in [the plan](https://github.com/feasibleone/blong/issues/570).

The builder records knex builders, resolves parameters and wraps the transaction/error envelope; the
dialect backend provides literal escaping, identifier quoting, JSON row sourcing, procedure DDL and
resultset/error emission. That keeps the generator and payload contracts portable.

### D-1415 — Procedure errors are typed and structured

> _2026-12-20 · core/blong-gogo · active · sha256:43b91a1ebb30_

Planned in [the plan](https://github.com/feasibleone/blong/issues/570).

The reserved `__error` pair is the transport; the adapter should map it to a domain/typed error that
carries the operation, table, SQL state and error number instead of one generic message.

### D-1416 — Audit detection comes from the audit contract, not the column name suffix

> _2026-12-20 · core/blong-gogo · active · sha256:8d75d1b593b4_

Planned in [the plan](https://github.com/feasibleone/blong/issues/570).

The suffix rule is convenient but can misclassify a user column. Reuse the adapter's discovered
audit columns where possible and keep the fallback explicit.

### D-1417 — The next dialect is a backend, not a fork of the generator

> _2026-12-20 · core/blong-gogo · active · sha256:d08bb3f908c2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/570).

A second dialect proves the boundary. It may be a compile-level spike first (no live server) before
a full runtime implementation.

### D-1419 — Unknown-key checking is computed directly from the block and composed schema

> _2026-12-20 · core/blong-gogo · active · sha256:151fbf24a782_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573).

Relying on `params.additionalProperties` and keyword discrimination ties validation to a typebox
implementation detail that changed in 1.4.10. `validateConfigBlock` will enumerate the block's own
keys against the allowed property names (including the composed child, port, parent, source and
framework keys) and produce the same `unknown key '…'` issues itself. Type errors still come from
`Value.Errors`, with errors that are consequences of `additionalProperties: false` (`boolean` /
`schema is false`, nested sealed objects) ignored so they cannot leak into the issue list.
Unknown-key enforcement remains top-level only and `required` remains deferred per `T-340`.

### D-1420 — A trailing `?` on a config key marks an optional, conditionally-resolved component key

> _2026-12-20 · core/blong-gogo · active · sha256:76ccc8547dd7_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573).

`agent?:` means "apply this block to `agent` when `agent` is present and active in this load;
otherwise ignore the key". Presence is structural (the realm is named in the suite's children,
including framework realms, or the layer member exists in the module's layer folders); active means
the loader will load the component for the active intents and its config is not `false`. Resolved
optional blocks are merged under an explicit `name` block, with the explicit block winning field by
field, then delivered as `name`; absent/inactive optional keys are dropped before validation. This
is what lets one workspace-root `.blong_devrc` configure the same realm for every package that
happens to load it.

### D-1421 — An optional key and its non-optional twin may not share one configuration source

> _2026-12-20 · core/blong-gogo · active · sha256:a2e54104609b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573).

A source that holds both `name` and `name?` at the same level — `agent:` beside `agent?:` in one rc
file or one source config block — is contradictory: it asks for a component to be both unconditional
and conditional. It is rejected as a validation issue naming both keys, not resolved by precedence.
Merging loses which source a key came from, so the pair is detected per source before the merge (in
`blong-config` and at the source-config/loader-parameter boundary), recursively over each object
level; a pair contributed by two _different_ sources still merges with the explicit key winning
field by field.

### D-1422 — The platform root judges rc keys, while `cli` still judges no command flags

> _2026-12-20 · core/blong-gogo · active · sha256:969c12d9cd6b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573).

The blanket `onlyUnknownKeys` filter built from `argv` is the silent-validation bug: it hides every
unknown key that comes from `.blong_devrc` or a source config block. The root will judge every key
against its allow-list plus optional `?` keys, so an unmarked key for an absent realm fails. The
`cli` intent keeps the empty exception because its positional/flag arguments are the command's
interface rather than configuration (`D-555`). The existing `onlyUnknownKeys` option remains
available for the narrow cases it still serves, but the platform root stops using the argv set.

### D-1423 — The `?` convention extends to adapters and orchestrators as layer members

> _2026-12-20 · core/blong-gogo · active · sha256:d9bee80f7b10_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573).

The same workspace-root file configures a realm's adapter (`workspace?:`) or orchestrator
(`agentDispatch?:`) that may be absent or inactive in another package that carries the realm.
Layer-member discovery supplies the member names to the module allow-list and the optional-key
resolver; an active member's block is delivered to the port and validated by its declared schema in
`AdapterBase.init`, while an absent/inactive member's optional key is ignored. A member name without
`?` that does not exist remains an unknown key.

### D-1424 — Validation must fail loudly when its own assumptions change

> _2026-12-20 · core/blong-gogo · active · sha256:f033aad4532f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573).

The validator will not silently map an unrecognised typebox error keyword to a generic message
without a test covering the new shape; the unit tests pin the exact 1.4.x error stream and the
loader tests assert an invalid block throws from `load`, not merely that the helper returns an
array. A regression that makes validation a no-op therefore fails a test.

### D-1425 — Same-major minor and patch upgrades only, with major bumps deferred

> _2026-12-20 · core/blong-gogo · active · sha256:862811b7bc4a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/574).

The user asked for newer minor and patch versions. The seven packages whose only newer release is a
major (`@apidevtools/swagger-parser`, `@kubernetes/client-node`, `chokidar`, `got`, `openapi-types`,
`typescript`, `uuid`) need separate API migrations and stay untouched. All 15 patch-only packages
are included alongside the 21 non-typebox newer-minor packages.

### D-1426 — TypeBox stays on 1.1.8; its 1.4 migration is owned by the separate plan in #573

> _2026-12-20 · core/blong-gogo · active · sha256:d9cb10c14a4c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/574).

TypeBox 1.3.0 removed `Type.Promise` and `Type.Awaited`; 1.4.10 still does not export them.
`blong-gogo` calls `Type.Promise` in `schemaMysql.ts`, `core/blong` and `core/blong-mock` call
`Type.Awaited`, and the `~.schema.ts` generator plus four committed schema files emit
`Type.Promise`. `@@F-424` records the deployed crash this caused. The migration is already owned by
the separate plan in #573, so this plan leaves the typebox range, resolution and source untouched
and the lockfile audit proves plain `rush update` did not drift it.

### D-1428 — The heft toolchain moves as a peer-matched triplet

> _2026-12-20 · core/blong-gogo · active · sha256:2e76a62bfd39_

Planned in [the plan](https://github.com/feasibleone/blong/issues/574).

`@rushstack/heft-lint-plugin` 1.4.5 and `@rushstack/heft-typescript-plugin` 1.3.30 both declare an
exact peer on `@rushstack/heft` 1.4.2. Upgrading heft alone would leave both plugins with an
unsatisfied exact peer; the TypeScript plugin's patch move is part of the heft upgrade.

### D-1430 — Upgrade in risk-ordered batches with one manifest edit per dependency family

> _2026-12-20 · core/blong-gogo · active · sha256:77354c881321_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

Each batch changes one dependency family, its sibling declarations and the lockfile, then runs the
affected checks. A failure after a batch points at that batch rather than at ten upgrades at once,
and the lockfile diff stays reviewable.

### D-1431 — Keep the Node runtime target at 24 and exclude TypeScript 7 and `@types/node` 26

> _2026-12-20 · core/blong-gogo · active · sha256:5cf03989c83d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

The repository runs Node 24.22.3 locally and in every workflow. TypeScript is excluded by the
request. `@types/node` 26 describes Node 26 APIs and would let TypeScript accept calls that do not
exist on Node 24, so both keep the 6.x / 24.x ranges that `upgrade-minor` (#574) leaves. All ten
target majors support Node 24: `got`, `ky` and `p-queue` require Node 22+, `swagger-parser`
requires 22.19+, `uuid` requires 20+, `@kubernetes/client-node` 2 supports Node 22/24/26, and
`@fastify/deepmerge` 4 drops 20 and 22 so Node 24 is its supported baseline.

### D-1432 — Land after `upgrade-minor` (#574) and preserve its lockfile invariants

> _2026-12-20 · core/blong-gogo · active · sha256:f37b50974f9c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

Both plans edit `core/blong-gogo/package.json` and `common/config/rush/pnpm-lock.yaml`; #574 lands
first and owns the minor/patch ranges, TypeBox staying at 1.1.8 and the workspace Playwright/tap
overrides. This plan rebases its ten range changes onto that state, refreshes with plain
`rush update` (never `--full`, which re-resolves unrelated ranges and broke the deployed suite,
`@@F-424`), and treats any drift in typebox or unrelated importers as a revert-and-rerun
(`@@F-827`). Verification waits for #574's manifest/lockfile state rather than racing it.

### D-1433 — Move shared major declarations with blong-gogo so `rush check` keeps one version

> _2026-12-20 · core/blong-gogo · active · sha256:a022f6f48777_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

`rush check` currently reports no mismatched dependencies, and the repository's earlier upgrades
(`tinyglobby`, `pino`) moved every declaration together. Leaving a sibling package on the old major
makes `rush check` fail and installs two copies in the lockfile. If review prefers strict
`blong-gogo` scope, the alternative is listing the old ranges in `allowedAlternativeVersions` in
`common/config/rush/common-versions.json`; the plan assumes the aligned path.

### D-1434 — Adopt the safer dotfile default in `@fastify/static` 11

> _2026-12-20 · core/blong-gogo · active · sha256:406138120d8b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

`/s` serves a built browser bundle, which contains no dotfiles. Serving `.env` or `.git/config` from
the static root by accident was the old default; keeping it with `dotfiles: 'allow'` would preserve
a leak. The new `ignore` default is pinned with a test instead.

### D-1435 — Verify with the browser bundle and a live cluster, not only type-checking

> _2026-12-20 · core/blong-gogo · active · sha256:2404b7759edf_

Planned in [the plan](https://github.com/feasibleone/blong/issues/575).

TypeScript cannot prove that `ky` 2 works in a browser bundle, that `uuid` 14 finds global `crypto`,
or that `@kubernetes/client-node` 2 talks to the API server over `undici`. The final gate therefore
builds the real browser graph, runs the browser check, and runs the k8s integration adapter against
the local cluster.

### D-1436 — Browser tap suites keep the watcher on the server transport

> _2026-12-20 · core/blong-gogo · active · sha256:70961dd80dbe_

The browser platform must not construct watch, because that drags Watch and typebox-codegen into
every portal bundle. Browser tap suites still load through the server transport and drive their test
groups through watch.start and watch.test, so load.ts keeps the watch item when platformApi.platform
is server and drops it for the browser platform, while Registry.test tolerates an absent watcher. A
browser load falls back to LayerLoader for schema-free module loading.

### D-1447 — Vocabulary files receive lukaot helpers from the loader; blong/node removed

> _2026-12-20 · core/blong-gogo · active · sha256:57d1c2741801_

A `lukaot/` vocabulary file is a layer primitive like a handler: it must not import lukaot directly.
Its default export is `lukaot(({declare}) => declare({...}))` — a `lukaot` primitive marked with the
`lukaot` kind (`Kinds` has no separate generic `vocabulary` kind). `blong-gogo` wires the helpers:
`load.ts` owns `LUKAOT_HELPERS` (lukaot's `declare` and `contribute`) and passes them through
`LayerLoader` and `Watch`; the loader recognises the factory by `kind(item) === 'lukaot'`, calls it
with `ILukaotHelpers`, and routes the declaration (also kind `lukaot`) to the layer's `lukaot` slot.
`@feasibleone/blong` exports the `ILukaotHelpers` / `LukaotFactory` type surface and the `lukaot`
primitive, and has no runtime dependency on lukaot (lukaot is a devDependency of `blong`).

The log viewer's writer wiring follows the same rule: `realm/blong-viewer/adapter/log.ts` no longer
imports `createUdpWriter`/`setWriter`/`getWriter`. It calls `api.log.addDestination(...)`, backed by
`LukaotLog.addDestination` and `installDestination`, which builds and fans out the sink from the
`log.destination` configuration shape. `@feasibleone/blong/node` is removed. `tools/blong-log` is
carried in suite artifacts and cannot import lukaot (a platform package excluded from the artifact
walk); it keeps its own copy of the batch wire format in `src/wire.ts` and `pipeline.test.ts` proves
it against lukaot's writer, with lukaot as a devDependency for that test only. `Registry.createPort`
hands the running `ILog` to adapter factories as `api.log`.

Rejected: keeping lukaot re-exports on `@feasibleone/blong`, having vocabulary files import lukaot
directly, naming the primitive kind `vocabulary` beside `lukaot`, making the viewer depend on
lukaot's writer functions, and linking lukaot into suite artifacts just for the log viewer.

### D-1450 — Strip Type.Promise from generated schemas for TypeBox 1.4

> _2026-12-21 · core/blong-gogo · active · sha256:d6631b1e363e_

`@sinclair/typebox-codegen` still emits `Type.Promise(...)` for an async handler's return type, but
TypeBox 1.4 removed the Promise type and `Type.Awaited` (`@@D-1418`). The loader strips the
`Type.Promise(...)` wrapper from generated `~.schema.ts` output and keeps the inner awaited type,
and the three committed generated schemas were updated the same way. This keeps generated files
type-checking under 1.4 without forking the codegen package; the cost is that the static return type
of a generated handler schema is the awaited value rather than a Promise, which two test casts in
`test/framework` now make explicit.

### D-1454 — The MLE automatic refresh decrypts its error envelope and preserves the server error type

> _2026-12-21 · core/blong-gogo · active · sha256:f1d1c61955a2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/584).

`login.token.refresh` is an `auth: 'login'` route, so the gateway seals both `result` and `error`.
`codec/adapter/mle/ready.ts` currently calls `decrypt(body, 'result')` only. Decrypt `body.error`
before reading its `type`, `message` and `statusCode`; keep `login.refreshTokenExpired` as the
thrown type and use `rpc.refreshFailed` only when the server supplied no type. Tokens are still
cleared on refusal and the error keeps `auth: true`.

### D-1469 — `unknown` in a handler `Handler` type is a schema hole, not a type

> _2026-12-21 · core/blong-gogo · active · sha256:da3dcd95e870_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

The generator should resolve named local and imported types from a handler's `type Handler`,
including aliases and interfaces in the same file, and should fail with a named error when a
referenced type cannot be resolved. Handler declarations use concrete field types or a shared
JSON/message type; a genuinely opaque payload is expressed as an open object/record and recorded as
an exception rather than left as a bare `unknown`.

### D-1470 — Generated `~.schema.ts` is regenerated and checked, never hand-edited

> _2026-12-21 · core/blong-gogo · active · sha256:9722d92a43c2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

The generator owns the whole file, including the ambient `ISchema` block (no hand-added
`{[key: string]: unknown}` intersections). Committed generated files in the repository are refreshed
from their handlers, and a check compares them with what the generator produces.

### D-1472 — Integration tests are the default for call paths, protocol boundaries, adapters and persistence

> _2026-12-21 · core/blong-gogo · active · sha256:cf6fe9e06823_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

The existing merged data shows the leverage: adapter modules that unit tests only import rise from
5-35% to 60-85% once integration tests run. Behaviour at a real boundary also catches configuration
and wiring mistakes that mocks hide.

### D-1474 — Merge existing coverage before writing new tests

> _2026-12-21 · core/blong-gogo · active · sha256:041adc6e256d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

The cheapest coverage gain is already on disk in packages omitted from `run-coverage.sh`. A guard is
also needed because the current script names paths that do not exist and silently warns and
continues.

### D-1482 — The pretty query compiler is compile-only and only renders procedure text

> _2026-12-21 · core/blong-gogo · active · sha256:f620ca56664e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/590).

Adapt the blueprint's subclass into `PrettyQueryCompiler` (extending knex's MySQL
`QueryCompiler_MySQL`) and a `PrettyMySQLClient` (extending `Client_MySQL2`) whose `queryCompiler()`
returns it. Instantiate that client only in the compile-only knex instance used by
`ProcedureBuilder`; it has no connection and never loads a driver or pool. Runtime knex clients stay
on `KnexLib({client: 'mysql2'})` in `adapter/server/knex.ts` and `adapter/schema/knex/json.ts`, and
no runtime query is ever formatted. Formatting is a review/artifact concern, not a query-execution
feature, and keyword rewriting over arbitrary runtime SQL would risk literals and add cost for no
benefit.

### D-1483 — One literal-safe formatter serves compiled and raw procedure statements

> _2026-12-21 · core/blong-gogo · active · sha256:a0c7684bb6ee_

Planned in [the plan](https://github.com/feasibleone/blong/issues/590).

`multiCrud.ts` emits most MySQL syntax as raw strings (`JSON_TABLE`, `SIGNAL`, `IF … THEN … END IF`,
`CALL`, resultset `SELECT`s), and knex `Raw.toSQL()` bypasses `queryCompiler`. A shared scanner in
`sqlFormat.ts` therefore splits SQL into code, string, identifier and comment spans and transforms
only code spans; both the pretty compiler's `toSQL()` and the raw-statement path in
`ProcedureBuilder.compile()` call `formatSqlFragment`. The blueprint's `replaceOutsideLiterals`
regex approach is replaced with a stateful scanner that understands MySQL strings (doubled quote and
backslash escapes), backtick identifiers, `N'...'`/`X'...'`/`B'...'`/`_charset'...'` literals and
`--`, `#`, `/* ... */` comments. No external formatter dependency is added.

### D-1484 — Format at existing whitespace boundaries so `normalizeSQL` stays unchanged

> _2026-12-21 · core/blong-gogo · active · sha256:e6692a540b44_

Planned in [the plan](https://github.com/feasibleone/blong/issues/590).

The formatter only replaces existing whitespace runs with newlines/indentation and uppercases the
generated-SQL keyword set outside literals; it never inserts a whitespace separator where none
existed and never removes one. Consequently `normalizeSQL(extractProcedureBody(pretty))` equals
`normalizeSQL(extractProcedureBody(plain))`, which is the comparison `schemaProcedureSyncImpl()`
uses, so upgrading an existing database to the pretty procedure does not drop and re-create every
procedure; a second sync skips. `formatSqlFragment` is pure and idempotent, and every recorded
statement from `recordingKnex`/`metadataSql` goes through one pass in `compile()` after
`inlineBindings`.

### D-1485 — Adapt the blueprint's T-SQL style to Blong's MySQL procedure shape

> _2026-12-21 · core/blong-gogo · active · sha256:c4460111fbc4_

Planned in [the plan](https://github.com/feasibleone/blong/issues/590).

Keep the blueprint's visual grammar — uppercase keywords, flush-left major clauses, indented
subordinate clauses and lists, 4-space indentation — but apply it to MySQL syntax:
`CREATE PROCEDURE … BEGIN … END`, `IF`/`ELSEIF`/`ELSE`/`END IF`, `DECLARE EXIT HANDLER`,
`START TRANSACTION`/`COMMIT`, `SIGNAL`, `JSON_TABLE … COLUMNS`, backtick identifiers. The parameter
list and `CREATE PROCEDURE` header stay on one line; the handler, transaction and operation body are
indented under `BEGIN`. Because knex 3's MySQL compiler has no `from()` hook (the FROM clause lives
in `columns()`), the subclass formats the compiled statement in `toSQL()` with the shared formatter
instead of re-implementing clause compilation with regexes.

### D-1489 — blong-gogo uses the @feasibleone/node-rdkafka fork with bundled Linux prebuilds

> _2026-12-22 · core/blong-gogo · active · sha256:15165894615a_

blong-gogo depends on the `@feasibleone/node-rdkafka` fork (version 3.8.0) instead of
`node-rdkafka`. The fork merges upstream PRs 1141, 1153, 1155, 1157, 1158, 1159, 1160 and 1162 (the
fix that frees pending messages before destroying a consumer client). It bundles prebuilt Linux x64
modules under `prebuilds/linux-x64/abi137/` (Node 24) and `abi147/` (Node 26), each holding
`Release/node-librdkafka.node` and `deps/librdkafka.so.1` plus `deps/librdkafka++.so.1` so the
existing `$ORIGIN/../deps` linker path resolves. The modules are compiled in a Debian bookworm
(glibc 2.36) builder with the librdkafka development libraries, so they run on newer hosts and in
the `node:24.22.2-slim` release image; the release image already installs every runtime library they
need. `lib/install.js` skips node-gyp when a matching prebuild exists and builds from source
otherwise, and `NODE_RDKAFKA_BUILD=1` forces a source build for development.

### D-1498 — TypeBox 1.4.10 had already landed before this plan executed

> _2026-12-23 · core/blong-gogo · active · sha256:5bd94e546b04_

When #574 began executing, #573's TypeBox migration had already landed on main: every workspace
package declares `typebox` `^1.4.10` and the lockfile resolves `typebox@1.4.10`. This plan therefore
leaves TypeBox untouched and the lockfile audit proves the 1.4.10 resolution did not drift; no
source or manifest change for TypeBox belongs in #574.

### D-1501 — release layers are named by the plan, not loaded implicitly

> _2026-12-23 · core/blong-gogo · active · sha256:9b3fd1e0164e_

The 1.74.0 loader skips a discovered layer folder unless the realm's config carries a block for it
or the folder's activation names an active intent, and a released process runs the release intent
plus the plan's --realm.layer selectors only. The regression was fixed in three places rather than
by reverting that filter. The planner now also names the layers the discovery ledger reports as
loaded for a deployment (lukaot, error, and adapters whose port is a single file at the layer root
such as srv.adapter). The browser realm's explicit false for adapter, orchestrator and lukaot now
outranks the activation table, so its browser-only adapters stay off the server. The gateway realm's
config block survives the k8s/cli/upgrade intent's gateway false, because that switch now applies to
the framework component alone. Making the loader always load error and lukaot was rejected: the
flags say which realms a process serves, and a layer loading without a flag makes a deployment
depend on what another process happened to load.

### D-1508 — An empty layer folder is not a loaded layer

> _2026-12-24 · core/blong-gogo · active · sha256:fc4a578e1cb5_

Discovery counted a folder that exists as a loaded layer, and git cannot store an empty directory,
so a folder that held files earlier and is now empty existed in one checkout only. With the plan
reading the discovery ledger the folder became a `<realm>.<layer>` selector, so the tree written
from the plan named a layer that loads nothing and CI, which has no such folder, regenerated a
different tree (`@@F-1049`). A layer folder with nothing in it is skipped and recorded as
`skipped: empty folder`, keeping its declared intents so the ledger still says what the folder would
have been. The check runs on the folder's entries rather than on the module it would import: a
folder can be empty of everything, and judging the layer by what it loads would need the load the
skip exists to avoid.

### D-1510 — Generated and table-derived schemas stay JSON-Schema serializable

> _2026-12-25 · core/blong-gogo · active · sha256:27dd294f0172_

schemaGen maps Type.Undefined() union branches to Type.Null() because the gateway serializes an
absent result as null and Fastify rejects JSON Schema type undefined. Table-derived schemas pass
through jsonSafeSchema so Type.BigInt branches become a string pattern branch; both choices keep
concrete schemas without reverting to Type.Unknown().

### D-1513 — Keep direct @types/node on 24.x and accept the transitive 26 from client-node 2

> _2026-12-25 · core/blong-gogo · active · sha256:2db6f7b13c57_

Every workspace manifest stays on @types/node ^24.19.5 per D-1431. @kubernetes/client-node 2.0.3
declares @types/node ^26 as its own dependency, so the lockfile gains @types/node@26.6.12 and pnpm's
peer resolution also adds duplicate snapshots for tap/jest/heft tooling. Keeping the direct range
on 24.x while allowing the transitive package preserves client-node's contract without moving the
runtime target.

### D-1515 — Refresh child realm config from the root runtime on version change

> _2026-12-26 · core/blong-gogo · active · sha256:ad5e418566dd_

Planned in [the plan](https://github.com/feasibleone/blong/issues/623).

Wrap the child realm's merged config in `loadRealm` with `ConfigRuntime.liveLayerConfig`, whose
refresh merges the realm's static sources with the live block returned by the threaded `blockOf`
getter over `configRuntime.rawSnapshot`. Doing it at the realm boundary serves handler slices, port
configs and validation from one live view; re-running the realm on reload would rebuild ports and
lose their state, and patching `layerProxy` alone would leave every other realm-config reader stale.
Nested realms compose because `api.configRuntime` and `blockOf` are already threaded (`@@D-548`);
the root realm keeps its runtime proxy.

### D-1516 — Recompute handler-group config.ts defaults from the live namespace override

> _2026-12-26 · core/blong-gogo · active · sha256:8e9d58b03b51_

`LayerLoader._loadHandlers` currently bakes `merge(folderConfig, mutableConfig.namespace?.[folder])`
into the realm config once. Register the folder default against the realm config through a WeakMap
registrar (no extra config key, so diffs and validation stay clean) and recompute the slice on each
refresh from `folderConfig` and the live `namespace.<group>` override; for a root realm register the
defaults on `ConfigRuntime` and reapply them to the reload candidate before diff and validation.
Without that step a reload drops `config.ts` defaults or keeps a stale namespace override, which is
exactly the path `configReload.config.reload.marker` takes.

### D-1517 — Refresh from configRuntime.rawSnapshot, not the armed runtime proxy

> _2026-12-26 · core/blong-gogo · active · sha256:6993fedb7540_

Planned in [the plan](https://github.com/feasibleone/blong/issues/623).

A refresh can run while `configRuntime.enterConfig()` arms the runtime proxy's factory-phase guard
during layer assembly. Reading leaves through that proxy would trip the anti-pattern error
(`@@F-771`); `blockOf(configRuntime.rawSnapshot)` reads the installed plain snapshot, which the
runtime replaces before it bumps `version`, so the refresh is plain data. The child live view keeps
the unarmed guard `liveLayerConfig` already has, so destructuring a node at factory time stays
allowed as decided for the root (`@@D-301`).

### D-1518 — Pass the attached ConfigRuntime into Watch's reloaded layerProxy calls

> _2026-12-26 · core/blong-gogo · active · sha256:3a74f9807c12_

Planned in [the plan](https://github.com/feasibleone/blong/issues/623).

`Watch._reloadUnit` calls `layerProxy` without the runtime it already holds in `#configRuntime`, so
a handler group re-assembled from a changed file gets a `liveLayerConfig` with version `0` and loses
the live hook. Pass `this.#configRuntime ?? undefined` at the three call sites; this is what keeps
the guarantee across the handler-reload path as well as the config-reload path.

### D-1529 — Pin `axios` to 1.23.0 rather than replace `node-vault`

> _2026-12-26 · core/blong-gogo · active · sha256:1126f50a463b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/625).

`node-vault` is consumed only by `core/blong-gogo/src/adapter/server/vault.ts`, so replacing it with
`got` would remove the production path; however axios also reaches the lockfile through `wait-on`
(Storybook test runner) and `@allurereport/*` (Allure), so the alerts would remain until those tools
are replaced too. All parents accept 1.23.0 (`^1.20.0`, `^1.6.1`, `^1.18.1`), so one override clears
every copy; replacing `node-vault` is separate cleanup.

### D-1533 — Probes are served only by `RpcServer` on the `rpc` port

> _2026-12-26 · core/blong-gogo · active · sha256:da4c43572e25_

Planned in [the plan](https://github.com/feasibleone/blong/issues/627).

Every serving process owns the private API server, while the gateway can be switched off or absent;
`/metrics` and the generated Deployment probes already address port 8091. Serving probes there keeps
one surface, outside JWT verification and gateway hooks.

### D-1534 — Liveness checks only that the event loop answers; readiness carries the thresholds

> _2026-12-26 · core/blong-gogo · active · sha256:faaee6246ca7_

Planned in [the plan](https://github.com/feasibleone/blong/issues/627).

A failed liveness probe restarts the process, so overload or a slow dependency must not fail it; it
fails readiness instead, which removes the pod from Service endpoints without a restart loop. The
kubelet's HTTP probe timeout catches a blocked event loop.

### D-1535 — The probe paths are `/healthz` and `/readyz`, matching the asset server

> _2026-12-26 · core/blong-gogo · active · sha256:13aec5af07f5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/627).

`core/blong-asset` already answers `/healthz` (process alive) and `/readyz` (bundle present), and
its generated Deployment already probes those paths. Reusing the names keeps one probe vocabulary
across the Blong process and the asset server.

### D-1536 — Readiness thresholds are a metric-name-keyed map that replaces the default when set

> _2026-12-26 · core/blong-gogo · active · sha256:1c7dd6aad295_

Planned in [the plan](https://github.com/feasibleone/blong/issues/627).

`rpcServer.probe.readiness.metrics` maps a metric name to `{max?, min?}`, a map rather than a list
so an override names one metric and config merging works by key. When the key is absent the default
is `{request_in_flight: {max: 100}}`; when it is present it is used exactly as written, so `{}`
turns metric checks off. The default is applied in code after config merge rather than placed in the
merged defaults, because `ut-function.merge` would otherwise keep the default entry beside any
operator-supplied map.

### D-1538 — Readiness skips metric checks when metrics are disabled

> _2026-12-26 · core/blong-gogo · active · sha256:d3274efe00d2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/627).

Turning metrics off is an operator choice and must not leave every pod permanently not ready. With
no registry there is nothing to read, so `/readyz` reports the checks as skipped and answers 200;
liveness is unaffected either way.

### D-1539 — Readiness is gated on the platform lifecycle

> _2026-12-26 · core/blong-gogo · active · sha256:c721781b3094_

Planned in [the plan](https://github.com/feasibleone/blong/issues/627).

`Registry.start()` starts `RpcServer` before `Gateway`, so `/readyz` can answer before the process
serves its public surface. The server starts not-ready and `/readyz` answers 503 with
`{status: 'starting'}` until `Registry` marks it ready after every component, gateway and watcher
have started, and marks it not-ready again at the start of `stop()`. The gate is an optional
`setReady(ready: boolean)` on `IRpcServer` so existing fakes and mocks need no change.

### D-1540 — Probe requests are excluded from request metrics

> _2026-12-26 · core/blong-gogo · active · sha256:1bb00ccbc84f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/627).

Readiness reads `request_in_flight`; if the probe's own request were counted, a value at the
threshold would include itself and flap the answer. Probe traffic is not business traffic, the same
reason the gateway keeps its own plumbing paths out of request flows.

### D-1548 — Reasoning-lost failures capture the runtime turn, not only the provider error

> _2026-12-26 · core/blong-gogo · active · sha256:7132997a0f6c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

The ten `reasoning_content` 400s in session `267aa9f9` (plan
`upgrade-blong-gogo-s-major-dependencies`) all occur immediately after a `system.notification` of
kind `shell_completed` and a runtime-synthesised `assistant.message` carrying a `read_bash` tool
call with no `model` and no `reasoningText`; the matching model messages all carry those fields. The
provider's rule refuses a tool turn whose assistant message does not replay `reasoning_content`, and
the realm cannot edit the outbound body (`@@D-1234`, `@@T-854`). On `REASONING_LOST` the copilot
kind therefore captures the runtime event tail (via `getEvents()` where available, and tracked
assistant-message metadata otherwise) and emits a `diagnostic` event and a feed note naming the
synthetic turn, the shell notification, the provider request and whether the continuation recovered
the run. A test replays that shape so the next occurrence is evidence, not a guess.

### D-1563 — Failed engine errors carry their diagnostic events for the session trace

> _2026-12-27 · core/blong-gogo · active · sha256:ca0ba2ae6d62_

A native engine throws before returning its result events, so diagnostics reported before the
refusal would never reach agent_event. Both copilotSession and simSession attach the events gathered
before a failure to the thrown error, and agentSessionRun logs them before writing its own failed
event, keeping the diagnostic beside the failure in the trace.

## Superseded

### D-179 — Creator access to a guarded record - decided (b), adapt the specs

> _2026-09-16 · core/blong-gogo · superseded · sha256:06c03e9af193_

ANSWERED by the user (option b): adapt the specs, keep the enforcement unchanged. Done: the
organization spec now skips create (skipCreate) and edits the seeded organization the signed-in
admin is scoped to; the unit create spec passes unchanged (a unit created without an organization is
unscoped and therefore visible); the portal person-browse spec filters before waiting for the table.
Creator auto-grant (option a) was NOT chosen, so a newly created organization remains invisible to
its creator until a grant names it - the UI New form for party.organization therefore cannot
complete, which is documented in the spec header. Revisit (a) if organization creation must work
through the UI.

Superseded by `D-181`.

Superseded: the user chose the wildcard grant instead of adapting the specs, so the organization
create test and its baselines are restored (party Playwright 16 passed, 0 skipped).

### D-240 — A hop's leg id is dotted even when the wire method is slash-routed

> _2026-09-21 · core/blong-gogo · superseded · sha256:c93099cc48bf_

The dispatch hop declares its leg with legName(forwarded) - the wire method with its separator as a
dot - while the forwarded $meta.method keeps the slash. Slash routing is a transport convention the
receiver strips (methodPath), and the leg grammar flattens a '/' to '-': declaring the slash form
produced gateway.db-gateway.application.register, whose second segment names no participant and
whose target the arrow had to guess at. The dotted id reads as every other leg does,
`<caller>.<target>.<method>`, and the ledger reads the target off it.

Superseded: the hop declares the wire method itself, slash and all (a decision retired with the
semantic-log package), rather than a dotted form of it.

Superseded by `D-249`.

The slash is lawful in a leg id now that the id is the method; the caller is no longer part of it,
so there is nothing to flatten away.

### D-276 — Startup silence: visibility change or loader design change

> _2026-09-26 · core/blong-gogo · superseded · sha256:e3a95c1deefb_

The startup silence (about 9-10 s before the first log line, and the same load ahead of tap's
output) is pre-existing and has no small fix. Two directions were offered and neither is safe to
take without the user's call:

Making it visible — logging during the component and handler import phase — is a change to the load
pipeline, small but touching the path every start goes through.

Making it faster means loading less eagerly (lazy or parallel handler imports), which is a design
change in the loader with real risk, and the profile says the cost is filesystem latency on a large
number of sequential module operations, so nothing short of that will move it.

The measurements, and the fact that both delays match the stashed baseline, are in the friction
entry about this in the same memory file. Nothing further is being changed until that decision is
made.

The user chose: reclaim automatically and keep the existing directory, a 1s default margin
configurable through the log config, and timing on every operation that reports progress.

### D-440 — linkGatewayKeys is a value bridge between two config paths, not a key source

> _2026-10-07 · core/blong-gogo · superseded · sha256:ab83514eecac_

The gateway resolves the pair its configuration names and the rpc client reads its own from
remote.client, so nothing connected the two and the client resolved no keys at all in a released
process. The bridge is made of accessors because the gateway resolves at plugin registration and the
client reads lazily on the first call, and a configured pair now wins: the accessor is only defined
where the path is empty, and mle.ts writes the resolved material back to the path it read, so one
reader never holds a recipe while the other holds keys. The channel itself moved with D-441: the
pair travels as an rc document under the pod home rather than as two variables, which is why the
deployment does not have to know any framework variable name.

Superseded by `D-441`.

The channel decision was taken: the pair is an rc document a deployment mounts, so the bridge is
left to the generated-pair case only.

### D-535 — A gateway's local resolution is gateway.skipSocket, not remote.canSkipSocket

> _2026-10-12 · core/blong-gogo · superseded · sha256:e90d094c98e3_

The resolver asked one setting, canSkipSocket, whether a call may be answered in the process rather
than through the transport, and a process that serves a gateway inherited whatever an adapter or an
integration run was configured with. Those are two different questions. remote.canSkipSocket answers
for a process with no gateway to go through — a browser, a CLI run, a worker — while a gateway that
fronts calls is the process that has to say it for itself. The setting is authored as
gateway.skipSocket, beside the gateway port, and the loader resolves it into
remote.gatewaySkipSocket, which is the slice the resolver reads: the same three shapes (a boolean or
a regular-expression source), over the same bridge the key pair already uses (resolveGatewayPair
writes remote.client the same way, into the raw config the components read). A module-level value
set by the loader was tried first, was rejected in review, and was wrong in fact as well: it never
reached the resolver, so the earlier cluster pass proved nothing about skipSocket. A serving process
that says nothing goes through the transport — the transport is where a request's capabilities are
added (the forwarded headers, the identity the codec resolves, the trace, the progress channel), so
a local answer drops them without failing, and a regression introduced by circumventing the remote
call would otherwise pass every development run and appear only after a release. A run that names
integration or playwright is the stated exception: it is testing a process in one place, where the
sim and mock namespaces answer through dispatch and a dial reaches nothing, which is why integration
already asks for the local answer — the kustomize suite hung at ready ports 1 of 4 without it. The
session check keeps its own rule, and it is not the mixing this split removes: GatewayCodec asks for
the caller's session from inside its verification and calls the transport sender directly, before
any resolution, so RpcClient.sender still answers identity.checkInternal in-process through
Remote.localMethod.

Superseded by `D-537`.

Superseded: the gateway.skipSocket setting and the derived remote.gatewaySkipSocket are gone. The
two questions live with the code that answers them — the codec's skipGateway for routing,
canSkipSocket for the local answer — and the session step now goes through the resolver, which is
what made the extra setting and its bridge unnecessary.

### D-1405 — Inject auditStamp through lib instead of per-handler context casts

> _2026-12-20 · core/blong-gogo · superseded · sha256:41686791501c_

Custom realm writes read the adapter's audit stamp through lib.auditStamp, injected by
Registry._createHandlers from the port's config.context.auditStamp and answering an empty stamp when
no adapter binds one. Handlers no longer cast this.config.context themselves; the ticket-local
library and sport's context threading were removed. Embedding auto-stamping in wrapped knex builders
was rejected for now because custom writes include merges and hand-built filters and the builder
carries no meta.

Superseded by `D-1406`.

### D-1439 — Runtime `lib` injection carries the helpers realms used to import

> _2026-12-20 · core/blong-gogo · superseded · sha256:d5ada52002e4_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

`ulid`, `crockfordEncode`/`crockfordDecode`, `sqlDateTime`, `cipherPair`, and the three model
helpers (`validation`, `withDefaults`, `modelWarnings`) are injected through `lib`. The model
helpers move out of `blong-mock` into `core/blong` and `blong-mock` re-exports them for its own mock
generation; realm and framework code reads them through the handler/component proxy. The `ILib` type
carries the added names. Rejected: adding those helpers to a second framework package or keeping
`blong-lib`/`blong-mock` as realm dependencies.

Superseded by `D-1446`.

Model helpers moved on to @feasibleone/blong-fn/model; lib injection remains as D-1446 says.

## Retired

- D-954 — retired 2026-11-21 — duplicate of D-951 — the same decision was recorded twice when the
  session was interrupted
