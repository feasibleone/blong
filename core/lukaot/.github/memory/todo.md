# Todo — core/lukaot

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern `core/lukaot`;
anything cross-cutting belongs in the repository-root memory.

## Open

## Done

### T-697 — Scaffold the lukaot package and register it with Rush

> _2026-11-18 · core/lukaot · done · sha256:cd61fe705e24_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

Create `core/lukaot` from `core/semantic-log`'s conventions: `package.json` exporting `.`,
`./context`, `./service` and `./inspect` (no `./emitter` split: the service stays behind its own
subpath because it reaches `fastify`, the context subpath exists because a browser bundles it),
`tsconfig.json` with `allowImportingTsExtensions`, `module: preserve`, `moduleResolution: bundler`
and `noEmit`, `eslint.config.mjs`, `.npmignore`, and the `ci-test`/`ci-lint` scripts the other
`core` packages use. Append the project to the **end** of `rush.json`'s `projects` array — the
array's order derives Playwright ports, so nothing may be reordered.

- verify: `node common/scripts/install-run-rush.js update` succeeds and
  `cd core/lukaot && blong-dev test` passes a placeholder test.

core/lukaot scaffolded: package.json with the four sub-paths, tsconfig, eslint, .npmignore, a
placeholder entry point and a scaffold test; project appended to rush.json and rush update run

### T-698 — Declare the signal vocabulary and infer each method's parameters

> _2026-11-18 · core/lukaot · done · sha256:e6c84b470820_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

`declare({log, error})` in `src/declare.ts`: string shorthand is an error with only a message, an
object is either kind by the keys it carries, an unknown key is rejected at declaration with the key
named, and an identifier carrying a dot or any other character that is not part of a camelCase token
is refused too, because the identity has to be one searchable word. The return type maps each
declared identifier to its method and types the parameters from the `{placeholder}` names of
`message`; the `?name?` spelling a realm writes today is accepted and normalised into the same
parameter set, because `realm/blong-agent` declares 14 of them and the framework has never
interpolated that form. `statusCode`, `print`, `silent`, `level` and `sample` are per-entry
defaults.

- verify: a type test asserts a call with a missing placeholder fails `tsc`, and a unit test asserts
  an undeclared key is refused with its name in the message, as is `'agent.ticket'`.

src/declare.ts: identifier grammar, ?name? normalisation, per-kind defaults, duplicate and
unknown-kind refusal; SignalParams/SignalVocabulary types with a @ts-expect-error
missing-placeholder check; 22 assertions green

### T-699 — Build the signal registry with wildcard policy overrides

> _2026-11-18 · core/lukaot · done · sha256:ae539a262d59_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

`src/registry.ts`: one entry per declared method holding the declaration, the effective policy and
the counters (reached, emitted, sampled out, suppressed); `patch()` merges overrides at runtime; a
namespace key (`agent`) matches every identifier that begins with it, an exact key wins over its
namespace, and the identifier itself is the one the counters and the report use. The effective
policy is computed on read so hot reload needs no re-declaration.

- verify: a unit test patches a level while a call sequence is running and sees the new level on the
  next call.

src/registry.ts: per-identifier entries, counters, versioned patch, namespace+exact composition
resolved on read; 17 assertions green

### T-700 — Capture the call site at property access and record the dependency edge

> _2026-11-18 · core/lukaot · done · sha256:2cfdcc04bb5d_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

`src/proxy.ts`: the vocabulary object is a `Proxy` whose `get` returns a callable for an enabled
entry and `undefined` for a disabled one. The trap captures the first stack frame outside lukaot and
the runtime (`src/`, `core/blong-gogo/src/`), keeping `{file, line,     function}` with
`captureStack` false meaning file and line only, and records the file-to-method edge once per
(proxy, method). Memoise per proxy so repeated access is free.

- verify: a unit test asserts two calls from one line report one site and the dependency map lists
  that file against that method; a timing test asserts a disabled method costs no capture.

src/proxy.ts: get-trap capture of the first frame outside the package, per-identifier memo,
dependency edges, disabled/threshold/sampled members resolving to undefined, error signals never
absent; 24 assertions green

### T-701 — Emit a record from a log signal with its parameters and identity

> _2026-11-18 · core/lukaot · done · sha256:bdacf1777c71_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

`src/emit.ts`: build the record from the declaration, the call's params, the captured site and the
ambient identity; interpolate `{placeholder}` with the declared message, marking a value that did
not arrive as `?name?`. Level is the effective policy's, sampling is decided once per call, and the
shape counters are updated whether or not the record is retained.

- verify: a unit test asserts identity, level, params and site on a record, and that a sampled out
  call increments `sampledOut` without reaching the writer.

src/emit.ts: record with identifier as identity, effective level, interpolated message (?name? for a
value that did not arrive), params, site, ambient identity and time; emitted counter; 17 assertions
green

### T-702 — Emit a typed error signal that records once and honours `silent`

> _2026-11-18 · core/lukaot · done · sha256:cc9609e1aace_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

`src/error.ts`: constructing an error signal returns the `ITypedError`-shaped object the gateway,
the expected-error matcher and the completion handler already understand — `type`, `message`,
`print`, `params`, `statusCode`, `validation`, `silent` — and records it at the declaration's level
in the same call. `silent` suppresses the record by default and stays overridable by policy. A
`cause` is carried through and rendered compactly.

- verify: a unit test asserts one call produces one error value and one record, and that a `silent`
  signal produces the value and no record.

src/error.ts: constructing returns the framework-shaped failure (type from the identifier,
message/print rendered, params, statusCode, silent, cause) and writes the record in the same call;
silent records only when policy names it; isSignalError helper; 18 assertions green

### T-703 — Allow a vocabulary to be declared imperatively at assembly time

> _2026-11-18 · core/lukaot · done · sha256:7b62dbd3186f_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

`declare()` is callable from code, not only from a layer file: a `library()` computing its keys and
a handler group declaring inline both register into the same per-realm registry under the same
names, so a method declared in code is indistinguishable from one declared in `lukaot/signal.ts`. A
duplicate name is refused with both declaration sites named. There is no counterpart for emission —
nothing in lukaot builds a signal out of a message.

- verify: a unit test declares from a `library()` and asserts the method reaches the realm's proxy
  and the same policy; a second declaration of one name fails naming both sites.

src/declare.ts: compose() merges vocabularies declared in a layer file and in code into one map,
refuses a duplicate naming both declaration sites (the capture moved to src/site.ts so a declaration
records its own origin); 7 assertions green

### T-704 — Keep a compatibility logger for the packages that still call levels

> _2026-11-18 · core/lukaot · done · sha256:6817d81f32dc_

`src/compat.ts` gives a package that still calls a level an identity without a level API: a
(namespace, level, message) tuple becomes a signal named `legacy` plus the namespace plus the
message's first four words, declared imperatively, marked `legacy: true`, and registered into the
realm's own registry — so policy, counters and retention reach it exactly as they reach a declared
method. The level binding keeps the framework's downwards contract (asking for `info` yields `info`
through `fatal` and leaves `trace`/`debug` undefined, so an optional call at them is a no-op), two
messages that reduce to one identifier are kept apart by a short hash, and `legacy()` lists every
one with the package and its call count — the work order for the deferred sweeps, which shrinks to
empty.

Done: 121 assertions across the package green, `ci-lint` clean (the identifier `unswept` had to be
added to the dictionary).

### T-705 — Port identity, capability, progress points and the call channel into lukaot

> _2026-11-18 · core/lukaot · done · sha256:3dee3ab1c95b_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

Move `context.ts`, `propagation.ts`, `capability.ts`, `decide.ts`, `refs.ts`, `level.ts`,
`cache.ts`, `retention.ts` and `logger.ts` from `semantic-log`, renaming `mintRecordRef` to the
`lukaot://` scheme and dropping the hash fingerprint (`fingerprint.ts`) in favour of the signal
identity. The renderer and the writers are re-hosted on pino in the transport task, so no text
formatting stays here. Keep the `attach…` facade: a browser bundle must still reach identity without
importing `node:async_hooks`.

- verify: the ported unit tests pass in `core/lukaot`, including the degraded-facade test.

Port from semantic-log: context, propagation, capability, decide, refs, level, cache, retention,
logger plus the modules they reach (buffer, record, ulid, normalise, stack, redact, render, writer,
version, fingerprint), with the bundle-safe facade moved to the package root as ./context and
renamed attachVocabulary/detachVocabulary/vocabulary. 938 assertions pass, including the
degraded-facade test. Two deviations: the reference scheme stays semlog until T-716 moves it with
the editor and the CLI, and render/writer/fingerprint are carried so the port compiles where T-706
will re-host output on pino and retire them

### T-706 — Write through pino, and keep the coloured human line beside it

> _2026-11-18 · core/lukaot · done · sha256:fafb0b07776d_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

`src/transport.ts`: an emitted record becomes one pino call at its effective level, so the JSON
format, the transports and pino's own serialisers are pino's business; the coloured human line
`semantic-log` prints today is kept as its formatter, with field order and styling unchanged.
`pino-cacache` moves in beside it as the retention transport, and the store keeps one entry
per **signal** plus a per-emit entry where folding would hide a withheld payload or an error.
`inspect` resolves one `lukaot://` reference in compact, detailed or machine-readable form.

- verify: `cd core/lukaot && blong-dev test` asserts the human line against a golden string, the
  JSON mode against a parsed record, and that `inspect` resolves a reference after the writing
  process exits.

src/transport.ts: one pino instance per process, JSON mode as one structured pino call at the
record's effective level (identifier, level, params, site, identity, time) and human mode writing
the rendered coloured line to pino's destination; retention happens as the record is written
(store.put) and errors are swallowed so a telemetry write cannot fail a dispatch. 945 assertions
green. The inspect half is carried by T-716: resolving a reference is the CLI surface that owns the
scheme, and the scheme moves with the editor and the dev CLI there

### T-707 — Port the ingest, the flow ledger and the diagram to lukaot records

> _2026-11-18 · core/lukaot · done · sha256:c770c5639ac5_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

Move `service/ingest.ts`, `service/flowLedger.ts`, `service/diagram.ts`, `service/digest.ts`,
`service/search.ts`, `service/persistence.ts` and `service/transport.ts`, keying the registry by
signal name instead of fingerprint. Drop `centroid.ts`, `embedding.ts`, `detectors.ts`,
`incidents.ts` and `cluster.ts` with their tests. Keep the diagram's notes, regions and candidate
branches (`R26`, `R27`) intact — they are drawn from records and are the reason the ledger is worth
keeping.

- verify: the ported diagram and flow-ledger tests pass, and a test asserts a record with an unknown
  signal is ingested as an ad-hoc identity rather than rejected.

Ported ingest, flowLedger, diagram, digest, search, persistence, transport, lineage, facets and
exemplars into core/lukaot/src/service, keyed by identifier; the five embedding-coupled modules are
gone. 1364 assertions pass, ci-lint clean. See D-901 for the four choices the code does not explain.

### T-708 — Serve templates, flows, search and digest from the lukaot service

> _2026-11-18 · core/lukaot · done · sha256:6851ec8df813_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

`src/service/app.ts` exposes `/templates`, `/templates/:ref`, `/flows`, `/flows/:id`, `/search` and
`/digest`; `/incidents` is gone. Search ranks declared signals and retained records by name, message
and parameter text — exact and substring — since the embedding provider is dropped; the deploy diff
compares signal names between two ranges.

- verify: a service test asserts each route and that `/incidents` answers 404.

Routes /health, /events, /templates(/:ref, /retire), /records/:id, /flows(/:reference/diagram),
/search, /diff and /digest, plus startService; no /incidents and no anomaly or incident digest kind.
1416 assertions, ci-lint clean.

### T-719 — Publish the work order for the deferred sweeps

> _2026-11-18 · core/lukaot · done · sha256:2dbd4e62a62f_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

The work order is written and its number is now a measurement: `blong-dev legacy` counts the level
calls left, grouped by package, and `blong-dev legacy sites` prints the file and line behind each.
On 2026-11-19 it reported 37 calls in 8 packages — `realm/blong-kustomize` 13, `core/blong-mock` 10,
`realm/blong-chat` 5, `core/blong-browser` 3, `core/blong-chain` 2, `realm/blong-core` 2,
`core/blong-gogo` 1, `core/blong-server` 1 — down from the 46 the plan counted, the difference being
what this plan itself converted.

The follow-up sweep is `T-733` in the cross-cutting todo, one instruction per package with the sites
named, so a sweeper needs no archaeology. It also states what the sweep must not do: fastify's own
`request.log`, `fastify.log` and `app.log` and the pino-shaped `log.logger(level, …)` are not a
caller's lines, and the tool excludes them with its help saying why.

The census is over the source rather than over a run (D-910): a runtime list would only name calls
that executed, and the framework does not route level calls through the compatibility logger yet, so
it would have read empty while 37 calls remained.

- verify: `blong-dev legacy` lists each package with a count and `blong-dev legacy check` exits
  non-zero while anything remains; `blong-dev memory list --kind todo --area cross-cutting` finds
  T-733; the dev CLI suite passes, 1882 assertions.

blong-dev legacy lists 37 calls in 8 packages; the sweep is T-733 cross-cutting; dev CLI suite 1882
pass.

### T-720 — Demonstrate the vocabulary over real HTTP with generated diagrams

> _2026-11-18 · core/lukaot · done · sha256:5ccb51e8e6a9_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

Move `core/semantic-log/flow/` to `core/lukaot/flow/`: payer, payee, hub, two FXP legs and the
proxy, each declaring its own vocabulary. A run writes the observed-flow artifacts and a test
compares them to the committed files, so a topology change shows as a diff.

- verify: `cd core/lukaot && blong-dev test` regenerates and compares the artifacts, and
  `blong-dev lint --files core/lukaot/flow/*.ts` is clean.

The fixtures live in `core/lukaot/flow/` and every participant declares its own names: the payer
eight, the payee five, the switch thirteen, the originating switch nine, the provider two, the
corridor's proxy three, plus the runtime's own `participantLegMisdeclared`. `createParticipant`
builds a registry from `compose(runtime, participant)` and a view over that participant's logger, so
a call site is `signal?.payerQuoteAccepted?.({rate})` and a record's identity is the declaration —
which is what the artifact's labels are.

`test/flow/observedFlows.test.ts` runs both topologies against an in-process service, renders
`core/lukaot/docs/observed-flows.md` and compares its blocks with those embedded in
`docs/blong/docs/patterns/lukaot-flows.md`; `LUKAOT_UPDATE_DIAGRAMS=1` regenerates both. Read the
result and it is a real sequence diagram: seven calls and six arrows for `transfer.single`, thirteen
for `transfer.inter`, each row naming the file and line that declares the leg.

Two defects the port found, both fixed here: the package's own logger never promoted a record's
identifier from its fields, so nothing this package wrote could reach a service at all (`@@D-909`
now holds for `src/logger.ts` too, not only the framework's log); and the artifact's unobserved
block wrote the short kind name into its markers, which made a page that had once been empty
impossible to regenerate.

The old behavioural suites (`happy`, `faults`, `guards`, `coverage`, `participant`, 2500 lines) are
not ported: they assert on the library's own messages and on a fault matrix this task does not
cover, and lukaot's 1630 tests already hold that ground. What is lost with them is fault coverage
for F1, F2, F4 and F5 at the fixture's level — `faults`/`guards` are the only place the stall, the
retry, the decline and the misdeclared leg were exercised end to end.

### T-721 — Record the parity matrix of the semantic-log capabilities with a test

> _2026-11-18 · core/lukaot · done · sha256:2a21b8fb385d_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

`test/parity.test.ts` records what the three libraries lukaot replaces could do — the semantic-log
rationale's R1–R27, three pino capabilities the framework relied on, and two typed-error behaviours
— each marked kept, kept-extended, replaced or dropped, with the consequence a reader sees and the
assertions that hold it up. 32 rows, 105 assertions.

Every `dropped` row states what a reader loses, because a matrix that only lists wins is marketing:
no embedding provider, so "what is like this" is no longer answerable; no detectors, so nothing is
flagged as anomalous; no incident surface, so grouping related failures is a reader's work again.
Every row that is _not_ dropped names at least one test.

The second test is the reason the file earns its place: it reads each cited test file and fails when
the title it names is gone. Proved by renaming
`a silent signal constructs the value and writes nothing` in `src/error.test.ts` — the matrix failed
with `E2 cites "…" in src/error.test.ts, which is still there` and passed again when the title was
restored. So a capability cannot quietly lose its assertion to a rename, a deletion or a rewrite.

The old pages are still in the tree on purpose (`@@T-723` will replace them): every row cites the
requirement id they use, so the two can be read side by side while the new docs are written.

Gates: `lukaot` 1575 assertions (1470 + the matrix's 105), lint clean.

32 rows / 105 assertions; a renamed cited test fails the matrix, proved by experiment.

### T-730 — Implement capture: declared shapes, masked before retention

> _2026-11-19 · core/lukaot · done · sha256:d27ddab1c1c8_

Planned in [#277](https://github.com/feasibleone/blong/issues/277); decisions in @@D-906 @@D-904.

Implement `capture` as the third declaration kind, then convert the 11 payload-shaped sites.

DONE (2026-11-19). The feature is wired end to end and every payload dump is gone: `grep` over
`core/blong-gogo/src` for a level call with a payload finds none.

What exists. `core/lukaot/src/capture.ts` is the rendering half: three mask modes (`hide`,
`partial`, `hash`) over dotted paths, `deep` key-name rules and byte ranges; three shapes with their
ladders (`http.exchange` `line`→`headers`→`body`→`full`, `tcp.frame` `line`→`hex`→`full`, `json`
`line`→`keys`→`body`); `mergeMask` composing a shape's floor with a scope's rules additively. 31
assertions. `core/lukaot/src/captureWriter.ts` is the callable half: one member per shape _family_
and three short-circuits, so a refused selection never runs the payload thunk. 18 assertions.

The declaration is `IVocabularyDeclaration.capture` —
`{shape, level?, message?, enabled?, sample?, mask?}` — with a `message` that is optional and never
interpolated with the payload, and a `level` that is a rung rather than a severity. The seam reaches
the framework as `ILog.captureFor`, `Internal.capture`, `IApi.captureFor` (answered by `Registry`
from the log it holds) and `AdapterBase.capture` for a port's own body; `frameworkSignals.ts`
declares the three the framework ships. Configuration is
`log.capture.<id>: {level, enabled, sample, mask, when: {method, phase}}` with `*`/`**` globs over
`$meta.method`, and it gates rather than filters: a method the policy does not name builds nothing.

The eleven sites: `adapter/browser/http.ts` (request and response, the verb hoisted into the
selector), `adapter/server/webhook.ts` (the same pair, with the request's duration measured),
`loop.ts` (five — the two converted packets and the `encode` input as `json`, the encoded frame and
the received bytes as `tcp`), `adapter/server/k8s.ts` (the event object) and
`codec/adapter/mle/ready.ts` (the MLE body).

Two things the work settled. A withheld value keeps the caller's _key_ spelling, so a rule is
written in the spelling the source uses and matches whatever the caller passed — and `ignoreCase` is
what makes that safe for a header. And the body must travel _only_ as the payload: writing it into
`fields` as well made the emitter's retention sweep mint two references to one value, so the bulk
was kept twice for a duplicate nobody reads. Both shapes now put it in the payload alone.

Retention comes free from the emitter: a payload past the inline threshold (1024) is written to the
store and the human line shows `lukaot://p/<id>` where the value was, with `refs.payloads` in the
JSON record naming the id. Verified by two assertions with a store double.

Gates: `blong-gogo` 1216 assertions, `lukaot` 1470, lint clean in both, `core/blong` clean.

Left for a later pass, neither blocking: a realm-registered custom shape (`iso8583.frame`) is
accepted by the surface and nothing has declared one yet; and a capture that withheld nothing at the
`line` rung folds into the store's shape entry like any other record, which is the intended denoise
rather than a gap.

Wired end to end; 11 sites converted; retention via the emitter payload reference; suites 1216
and 1470.

### T-732 — The kukum e2e browser leg reaches lukaot ambient storage

> _2026-11-19 · core/lukaot · done · sha256:789f8fcb6dd1_

`core/blong-kukum`'s `e2e.test.ts` fails its Playwright leg: the browser page logs
`node:async_hooks` externalised for the browser, `AsyncLocalStorage` unreachable in client code with
`core/lukaot/src/context.ts` named in the stack, and the suite then exits non-zero, which the test
reports as `the Playwright suite exits 0`.

What was done about it in T-718: `src/context.ts` used to build its `AsyncLocalStorage` at module
scope, so importing the lukaot root in _any_ bundle that Vite externalises `node:async_hooks` for
failed at evaluation. It is now built on first use, so a page that imports the root for a pure
helper — `TRACE_HEADER` or `withoutCapabilities` through `Gateway.ts` — no longer touches it, and
the whole lukaot suite (1575) and the framework suite (1230) still pass.

What is still owed: find what the generated app's page actually evaluates. The candidates are
`Gateway.ts` (loaded lazily on the browser platform from `load.ts:1009`, and the only importer of
the lukaot root left on that path) and a page that calls a scoping helper (`currentContext`,
`withIntent`, `withFlow`) rather than the attached facade — with the storage lazy, the second is now
the only way to throw. Reproduce with
`cd core/blong-kukum && blong-dev test e2e.test.ts --timeout 600`, which takes about four minutes,
and read `.ci-report/tap.raw.tap` for the `[browser] error` lines. A first check is whether the
failure predates the lukaot port at all: `git stash` is not how to find out — run the same command
on a separate checkout of the commit before `T-705`.

Fixed at the cause, which turned out to be two. The ambient store was built from a class a page's
bundler rewrites into a throwing stub — and the page does reach a scope, because `Gateway` calls
`withoutCapabilities` while it sets up, so "built on first use" was not far enough: `context.ts` now
reads `AsyncLocalStorage` through `process.getBuiltinModule`, and keeps a flat one-frame store where
there is no `process`, which still nests correctly in a page and does not survive an `await` there.

Fixing that surfaced the rest of the same seam: `node:crypto`, `node:fs`, `node:os` and `node:path`
arrived through the logger, its fingerprint and the store, all reachable from the root because the
root re-exported them. A static import into a builtin cannot be guarded at the call site — the
bundler's stub throws when the module graph is linked — so the root is now platform-free and
`@feasibleone/lukaot/node` re-exports it whole beside those three modules; only `LukaotLog.ts` and
one test imported them, and `src/package.test.ts` pins both halves (`@@D-912`). `core/blong-kukum`'s
`e2e.test.ts` is 18/18, the browser leg included, and the probe that proves it is
`esbuild --bundle --platform=browser` over the root, which now reports no `node:` edge at all.

### T-735 — Port the flow fault matrix

> _2026-11-19 · core/lukaot · done · sha256:e52f3d5226e1_

The fixtures carry four faults and nothing exercises them at the fixture level any more. `flows.ts`
takes `blockTransfers` (F1), `retries` (F2), `stallTransfers` (F4) and `declineRate` (F5), and the
old `faults.test.ts` and `guards.test.ts` are where they were driven; neither was ported with T-720,
whose ask was the observed-flow artifact.

What each should assert, in the shape lukaot's own tests now use: F1 — the payee's
`payeeTransferRefused` is the _originating_ record of the failure and the payer sees a 502 with the
payee's reason rather than a timeout; F2 — `retries: 2` produces three executions of the same kind
with one settled result, and one execution's records are never attributed to another; F4 — the
payee's `payeeTransferStalled` precedes the hub's `hubSettlementFailed`, so the origin is the far
end; F5 — the provider's `fxpRateDeclined` sits inside the `rate-within-limit` `alt` arm and the
payer's `payerQuoteRefused` follows it.

The last one worth keeping is the proxy installed with no corridor: it must answer 503 with
`proxyNoRouteToTarget` rather than throwing, which is the only path where a participant holds
instead of forwarding.

`core/lukaot/test/flow/faults.test.ts` drives the four faults and the corridor-less proxy, and every
assertion reads the records the participants wrote during the run: F1 the payee's
`payeeTransferRefused` is the origin and the switch reports the refusal it was handed rather than
one of its own; F2 three attempts are three executions, each with one flow id and one kind, and no
record is attributed to another execution; F4 the payee's `payeeTransferStalled` precedes
`hubSettlementFailed`, so the far end is the origin; F5 `fxpRateDeclined` is written **inside** the
`rateWithinLimit` decision on its `decline` arm — asserted through the record's region, which is
what puts it in the diagram's `alt` block — and the payer's quote refusal follows it; and the proxy
installed with no corridor answers 503 with `proxyNoRouteToTarget` rather than throwing.

The seam that made it possible is `startFlow({onRecord})`, which hands every record to the caller
with the participant that wrote it. Neither shipped consumer can serve these assertions: the store
folds a record into its shape unless it withheld something or carries an error, and the service
counts per identifier rather than per participant.

Getting there cost one false start: the standalone proxy participant was created with no vocabulary,
so `proxyNoRouteToTarget` was a no-op and the run answered 503 while recording nothing — the
degradation working exactly as designed, and a reminder that a fixture's participant needs its
declarations as much as a realm's port does.

### T-1061 — Add the metric kinds, the registry and the window readings to lukaot

> _2026-12-12 · core/lukaot · done · sha256:a1da69d0b65c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/503).

New `core/lukaot/src/metrics.ts`, exported from `index.ts` (and therefore from `node.ts`, which
re-exports the root). It declares `MetricKind` (`counter`, `gauge`, `latency`), `IMetricTags` (a
flat `Record<string, string | number>`), and the instances `ICounter` (`inc(value?)`), `IGauge`
(`set/inc/dec`), `ILatency` (`observe(milliseconds)`), each carrying a `read()` that answers the
accumulated value, the window `count/min/max/sum` and the value the delta compares.
`createRegistry({prefix, maxSeries, now})` answers `counter(name)`, `gauge(name)`, `latency(name)` —
idempotent by name, so a second registration returns the same instance — `series()` for the ordered
snapshot and `resetWindow()` which the exposition calls. Keep it free of `node:` imports; the file
must stay importable in a page (@@D-912).

- verify: `cd core/lukaot && blong-dev test` covers a new `src/metrics.test.ts` that registers each
  kind, asserts the accumulated and window readings, asserts the second registration is the same
  instance, and asserts the series come back sorted.

Added core/lukaot/src/metrics.ts with metric kinds, idempotent registry, readings and resetWindow;
src/metrics.test.ts covers all kinds and ordering.

### T-1062 — Derive the history rings from the capture sampler and expose them with an injected clock

> _2026-12-12 · core/lukaot · done · sha256:f90e91acb65b_

In the same module, a `Capture` is one `{at, seq, series: [{key, name, labels, value}]}` taken over
every registered series. The registry owns **one** timer at `capture.intervalMs` (10 s by default),
`unref()`ed, started when the registry is created with a ring configured and stopped with the
registry. A `Ring {every, points}` consumes the last `points × every` captures: a slot closes when
`every` captures have landed, and its derived point is computed from exactly those captures —
`{at, samples, count, min, max, sum, avg, rate}`, with `samples` recorded so a slot that received
fewer captures than `every` says so instead of being extrapolated. `every` is an integer, which is
the whole mechanism behind "intervals are multiples of the capture frequency"; a fractional or
non-integer value is refused at construction. `history()` answers one entry per series, each with
its label set and a map of ring name to points, beside the capture interval and one descriptor per
ring (`name`, `every`, `points`, `intervalMs`); rings are kept for the `*` series unless
`ringPerMethod` is set. The clock, the scheduler and the capture function are constructor options,
so a test advances a minute of captures without waiting for it.

- verify: `cd core/lukaot && blong-dev test` — a test with an injected clock asserts a counter
  ring's `rate`, a latency ring's `avg` and `count`, a gauge ring's `avg`, that a slot records
  `samples < every` when captures were missed and stays absent of invented values, that a
  non-integer `every` is refused, and that no timer is created when no ring is configured.

Added capture timer with injected clock/scheduler, rings with integer every/points, history
descriptors and best-effort samples; tests cover rate/avg/count, short slots and refused fractional
every.

### T-1063 — Render the Prometheus text format, full and incremental

> _2026-12-12 · core/lukaot · done · sha256:54b9607a5e99_

Planned in [the plan](https://github.com/feasibleone/blong/issues/503).

`render(registry, {tags, delta})` answers the text format: `# HELP`/`# TYPE` per family, one line
per series with escaped label values, one-letter label names, `_sum`/`_count` for a latency, and the
process tags appended to every series when the caller supplies them. Ordered by family then label
values, so the golden test is stable. With `delta: true` the renderer keeps a per-registry cursor
(`Map<seriesKey, {seq, value}>`) and emits only series whose value changed or that are new, with
their metadata; the cursor advances on read and the registry exposes the sequence so the route can
put it in a header. Counters never go backwards, so "changed" is a value comparison, not a
timestamp. It is a single-consumer mode because there is one scraper.

- verify: `cd core/lukaot && blong-dev test` — a golden string for a three-series snapshot, a second
  call with `{delta: true}` that repeats only the series that moved, and a test that a label value
  containing a quote or a newline is escaped.

Added Prometheus render with full and delta modes, metadata, escaping, process tags and sequence
header support; golden and delta tests added.

### T-1064 — Cap the series count and collapse the overflow into `m="other"`

> _2026-12-12 · core/lukaot · done · sha256:96d7f8653e40_

Planned in [the plan](https://github.com/feasibleone/blong/issues/503).

With `maxSeries` set, a registration beyond the cap does not fail the call site: the metric records
under `m="other"` and the registry reports `dropped` in its snapshot, so an operator sees that the
cap was hit rather than a silent hole. `maxSeries: 0` means no cap. This is the guard for the one
unbounded label the design takes (a proxy forwarding arbitrary method names).

- verify: `cd core/lukaot && blong-dev test` — a test that registers past the cap and asserts the
  metric kept counting under `other` and that `dropped` is greater than zero.

Added maxSeries cap collapsing overflow into m=other and registry dropped counter; test asserts
overflow counting and unbounded mode.

### T-1065 — Verify the lukaot metric modules pass tap and lint

> _2026-12-12 · core/lukaot · done · sha256:c96b92180722_

Planned in [the plan](https://github.com/feasibleone/blong/issues/503).

Run the package's own gates; this is the group's definition of done, not a separate change.

- verify: `cd core/lukaot && blong-dev test && blong-dev lint`

core/lukaot blong-dev test (1740 pass) and blong-dev lint on changed files are green.

### T-1197 — Make lukaot emit and transport regexes linear

> _2026-12-17 · core/lukaot · done · sha256:bdacee470980_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix `js/polynomial-redos` in `core/lukaot/src/emit.ts` (`PLACEHOLDER`, line 86) and
`core/lukaot/src/service/transport.ts` (line 177, trailing slash on base URL). Build the placeholder
replacement as a single linear scan and use an `endsWith` loop for the URL. Add long repeated `{{`
and `/` cases to `emit.test.ts` and `service/transport.test.ts`.

- verify: `cd core/lukaot && blong-dev test`

Replaced lukaot placeholder and URL slash regexes with linear loops; lukaot tests pass.

### T-1207 — Annotate the lukaot onReady snapshot hook as not a route handler

> _2026-12-17 · core/lukaot · done · sha256:ffcfef6b7d94_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix the `js/missing-rate-limiting` finding at `core/lukaot/src/service/app.ts` lines 109-141 with an
inline `// codeql[js/missing-rate-limiting] -- onReady startup restore, not an HTTP route` comment
on the `onReady` hook. No request-path behavior changes; keep the snapshot restore and quarantine
logic intact.

- verify: `cd core/lukaot && blong-dev test` and local CodeQL reports no `js/missing-rate-limiting`
  alert at `service/app.ts`

Annotated lukaot onReady hook with codeql suppression; lukaot tests pass.

### T-1624 — Expose metric family lookup and aggregate read on IMetricsRegistry

> _2026-12-26 · core/lukaot · done · sha256:69354919eaa7_

Planned in [the plan](https://github.com/feasibleone/blong/issues/627).

In `core/lukaot/src/metrics.ts`, declare `metricKind(name: string): MetricKind | undefined` and
`read(kind: MetricKind, name: string, tags?: IMetricTags): IMetricReading` on `IMetricsRegistry`.
`MetricRegistry.read` already implements the aggregate (no tags sums every series of the family);
add `MetricRegistry.metricKind` reading the private family map. Do not change the existing `read`
semantics. Add tests in `src/metrics.test.ts` for an aggregate across labelled series, a single
tagged read, the kind of each family, and `undefined` for an unregistered name.

- verify: `cd core/lukaot && blong-dev test`

metricKind and read declared on IMetricsRegistry; MetricRegistry.metricKind reads the family map;
tests cover aggregate, tagged read, kinds and unknown name
