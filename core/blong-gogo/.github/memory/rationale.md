# Rationale — core/blong-gogo

The problem a plan starts from and the design intent behind it, kept after the plan is released.
Entries here concern `core/blong-gogo`; anything cross-cutting belongs in the repository-root
memory.

## Planned

### R-002 — Upgrade blong-gogo's minor dependencies — implementation plan

> _2026-12-20 · core/blong-gogo · planned · sha256:464143f83907_

**The problem.** `core/blong-gogo/package.json` declares ranges whose newer minor and patch releases
are available, while `common/config/rush/pnpm-lock.yaml` still resolves several of them to older
versions (for example `@fastify/cors` 11.3.1 vs 11.4.3, `ai` 7.0.159 vs 7.1.15, `vite` 8.3.5
vs 8.4.4). Dev tooling is also held on old versions by workspace pins: `pnpm-config.json` forces
`playwright`/`playwright-core` to 1.63.0 and `tap` to 21.8.0 through `globalOverrides`, and the heft
plugins require an exact matching `@rushstack/heft` peer. A blind upgrade is not safe either:
`rush update --full` previously re-resolved typebox to 1.3.36 and broke the deployed suite
(`@@F-424`), and lockfile refreshes can change resolution for packages nobody edited (`@@F-827`).

**What we are building.** A manifest-only range update for 36 packages: the 21 non-typebox
dependencies with a newer minor plus the 15 patch-only packages (including the heft TypeScript
plugin as a peer-matched patch), matching workspace override updates for Playwright and tap, and a
plain `rush update` whose lockfile diff is audited against the target list. TypeBox stays on 1.1.8
and its 1.4 migration remains with #573; the seven major-only upgrades are untouched.

Planned in [#574](https://github.com/feasibleone/blong/issues/574).

### R-006 — Raise blong-gogo coverage with integration tests

> _2026-12-21 · core/blong-gogo · planned · sha256:a5be6a752d64_

**The problem.** blong-gogo is exercised by `test/framework`, `test/blong-int-adapter`,
`test/blong-int-sql`, the sim packages, the realm suites and Playwright runs. The merged report
currently contains stale paths and ignores several packages that already produce coverage, so the
number a reviewer sees understates the test surface. The gaps that remain are concentrated in the
public gateway/codec path, the SQL adapter, the engine/workspace adapters, webhook/chat adapters,
and scheduling/reload.

**What we are building.** One attributable coverage pipeline for every package that boots
blong-gogo, plus integration suites for the five highest-risk areas. Tests use the real server, real
HTTP/gateway boundaries, real filesystem and (where a backend is needed) the existing local
integration backends; external providers without a CI backend get local fake HTTP servers.

Planned in [#588](https://github.com/feasibleone/blong/issues/588).

### R-007 — Config validation — upgrade typebox, optional `?` keys and no silent passes

> _2026-12-20 · core/blong-gogo · planned · sha256:c09d25bdf1db_

**The problem.** `validateConfigBlock` composes a schema from the declared `validation`, allowed
child/port/framework keys and `additionalProperties: false`. At the platform root `load.ts` passes
`onlyUnknownKeys` built from `configRuntime.sources.argv`, so an unknown key that comes from
`.blong_devrc` or a source config block is filtered out and never reported; validation on the root
is therefore silent for everything except command-line flags. Under typebox 1.1.8 a sealed schema
reported one `additionalProperties` error, which the filter could narrow. Typebox 1.4.10 also emits
a `boolean` error at each rejected property (`schemaPath: '#/additionalProperties'`), and
`validateConfigBlock` passes every non-`required`, non-`additionalProperties` error straight into
`explain` as an issue. The result is that a shared root `.blong_devrc` carrying `agent:` for a suite
that does not load `agent` fails with `agent: schema is false` — even though the same key is
silently accepted today.

**What we are building.** A config-validation core that computes unknown keys from the block and the
composed allow-list rather than from typebox's error shape, and an optional-component key syntax: a
key ending in `?` (`agent?:`, `workspace?:`, `agentDispatch?:`) names a component whose config is
resolved only when that component is present and active in this load; otherwise the key is ignored
and never validated. The platform root stops exempting every rc key and relies on the `?` marker for
keys shared across packages, so an unmarked unknown realm key is a real error. The same resolution
is threaded through child/layer config delivery and reload validation, and a new loader-level test
proves an invalid rc or source config fails the load rather than passing silently.

Planned in [#573](https://github.com/feasibleone/blong/issues/573).

### R-008 — Multi-crud follow-ups — dialect boundary, shared preparation and procedure conventions

> _2026-12-20 · core/blong-gogo · planned · sha256:c6bd4cb60d08_

**The problem.** The multi-crud concept says the knex procedure chain is dialect-neutral and that
future dialects should add a backend rather than a hand-maintained procedure per model. Today
`core/blong-gogo/src/adapter/schema/knex/procedure.ts` builds its SQL with a `mysql2` knex compiler
and MySQL literal quoting, and `multiCrud.ts` emits `JSON_TABLE`, `SIGNAL`, `FROM_BASE64` and
`DECLARE EXIT HANDLER` directly. `realm/blong-sport/adapter/db/profile.ts` also reproduces payload
normalisation and key generation instead of sharing the generic path. Error rows map to a generic
`knex.procedure` error without SQL state or error number, and only `get`/`add`/`edit` with a single
key and single FK are covered.

**What we are building.** A dialect boundary for generated procedures, one shared payload
preparation path for the generic adapter and profile handlers, typed procedure errors, and a
documented set of lifecycle and convention follow-ups. Each piece keeps the existing aggregate
contract and generated-procedure opt-in, and lands with tests that pin the SQL and the round trip.

Planned in [#570](https://github.com/feasibleone/blong/issues/570).

### R-015 — Multi-crud pretty procedure SQL — readable generated stored procedures

> _2026-12-21 · core/blong-gogo · planned · sha256:50e4fbcb52fa_

**The problem.** `ProcedureBuilder.compile()` joins every recorded statement with `;\n`, but each
statement is one very long line. The generated multi-crud procedure (for example
`realm/blong-sport/meta/model/_sport_athleteMultiCrud.sql`) is a tracked artifact and the main
review surface for the aggregate contract, yet a single `INSERT … SELECT … FROM JSON_TABLE …`
outgrew a readable width long ago. The blueprint suggests subclassing a knex dialect query compiler
to uppercase keywords and indent clauses, but its example is MSSQL and the Blong generator emits
MySQL procedures built from a mix of knex-compiled builders and raw SQL fragments.

**What we are building.** A literal-safe SQL scanner/formatter inside
`core/blong-gogo/src/adapter/schema/knex/`, a compile-only `PrettyQueryCompiler` (extending knex's
MySQL compiler) plus its client, and a single formatting pass in `ProcedureBuilder.compile()` that
serves knex-compiled statements, raw statements and metadata resultsets. The pretty subclass is
confined to procedure text generation; runtime knex connections keep the stock compiler. Golden
fixtures and checked-in generated `.sql` artifacts are regenerated to the new layout.

Planned in [#590](https://github.com/feasibleone/blong/issues/590).

### R-023 — API docs from the portal — a model browse page over deployed Swagger UIs

> _2026-12-17 · core/blong-gogo · planned · sha256:96b6c66c9730_

**The problem.** `@fastify/swagger-ui` serves the OpenAPI document and UI at `/documentation` on
every gateway, and `isPublic` makes that path reachable without a session. In a monolith that is the
whole API. In a split deployment a gateway only serves the routes its own process carries, so each
Deployment has a different API document. The kustomize portal hosts only route `/documentation` to
the process behind the portal; the other Deployments' `/documentation` pages are not reachable from
the portal's host, and nothing tells a reader which Deployments have API documentation to open.

**What we are building.** The gateway will keep serving `/documentation` and add one alias,
`/documentation/<namespace>`, for every namespace its own routes belong to. The kustomize generator
will route `/documentation/<namespace>` to the namespace's Service beside the existing
`/rpc/<namespace>` paths, and will write a `blong-api-docs` ConfigMap containing one entry per
namespace across the whole deployment (its serving realm, Deployment, that realm's package version
and documentation URL), mounted into the suite's processes. A new read method `blong.doc.find` in
`core/blong-realm` reads that inventory and falls back to the local `/documentation` page when no
inventory exists. A new model, `blong.doc`, generates the `API docs` card page under the `Observe`
menu, showing each namespace as a card whose link opens the selected Swagger UI in a new tab.
`TableWidget` gains a `view: 'grid'` card mode like Explorer's grid, and the `link` widget is
rendered by the shared cell renderer so both table cells and cards open links in a new tab.

Planned in [#542](https://github.com/feasibleone/blong/issues/542).

### R-025 — Code scanning alerts — batch fixes for the open CodeQL findings

> _2026-12-17 · core/blong-gogo · planned · sha256:205d625b4a22_

**The problem.** In plan scope the CodeQL default suite reports 42 regex denial-of-service findings,
3 missing-rate-limiting findings, 3 path-injection findings, 2 incomplete multi-character
sanitization findings, 3 incomplete string escaping findings, 2 prototype-pollution findings, 2
prototype-polluting assignments, 2 bad HTML tag filter findings, 2 stack-trace exposures, and
singletons for URL substring checks, request forgery, open redirect and weak hashing. Several are
real defects in paths that process user or file input; several are over-approximations of framework
hooks. Left unaddressed they drown the security signal and leave the real guards unfixed. The 12
findings in `ext/rest-fs` (9 missing rate limiting, 2 tainted format strings, 1 command-line
injection) are handled in a separate issue as the owner requested.

**What we are building.** No new realm, layer or handler. The work lands in existing modules: linear
replacements for ambiguous regexes across `tools/blong-dev`, `core/blong-browser`, `core/blong-lib`,
`core/lukaot`, `core/blong`, `core/blong-asset`, `core/blong-cucumber`, `core/blong-lint` and
`tools/blong-ttk`; containment, URL and error-response fixes in `tools/blong-dev` docs/proxy,
`realm/blong-party`'s Google mock, `core/blong-gogo` and `core/lukaot`; sanitization and escaping
fixes in `tools/blong-dev/src/plan`, `core/blong-lib/ci/report`, `test/blong-ci-report` and
`tools/blong-ttk`; dangerous-key guards in three recursive mergers; and SHA-256 for the persona
prompt id.

Planned in [#536](https://github.com/feasibleone/blong/issues/536).

### R-026 — Optimize the release pipeline — reuse pull-request artifacts and scan before release

> _2026-12-17 · core/blong-gogo · planned · sha256:a0d1fb023ffe_

**The problem.** The pipeline builds the same tree three times and releases the third build:

**What we are building.** A pipeline in which Build owns the artifacts and their evidence. Pull
requests build and scan the framework image and write the vulnerability result into the run summary.
A release-please PR whose diff is provably metadata-only is gated by a metadata check and builds
only the release artifacts (scoped dist and the image from the bumped tree). The Release workflow
resolves the released tag commit, finds the matching Build run by tree equality, downloads its
`build` artifact, and promotes the scanned image digest to
`ghcr.io/feasibleone/blong-gogo:v<version>` instead of rebuilding; a missing or mismatched source
falls back to the current build-and-scan path. Deploy reuses the release dist artifact for its
scenario deploy and upgrades the operator whenever the framework changes, before any tenant is
converged, waiting for the new operator to report the new framework version.

Planned in [#532](https://github.com/feasibleone/blong/issues/532).

### R-030 — Stateful schedule orchestrator — implementation plan

> _2026-12-08 · core/blong-gogo · planned · sha256:a7da5905aed2_

**The problem.** Three gaps, and each one is a duplicate run waiting to happen.

**What we are building.** A clock port in `blong-gogo` that owns no namespace and no jobs of its
own. The jobs are records it reads through four configured method names (`find`, `claim`,
`complete`, `edit`); a record carries the cron expression, the method and params to dispatch, its
parallelism and its catch-up flag, and the outcome of its last run. The port arms one timer at the
earliest due job or at the refresh interval, whichever is sooner. `blong-core` supplies those four
methods over one new table, `core.schedule` — two are the knex adapter's own predicates and two are
handlers — and carries the first instance pointed at them. Without those names configured the port
still runs, from jobs in its own config, keeping its state in memory — which is what a test and a
single-process deployment use.

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

### R-037 — Schema table order — banded realm-local numbers, suite-order realms

> _2026-12-12 · core/blong-gogo · planned · sha256:2a17f08e881f_

**The problem.** `ready()` in `core/blong-gogo/src/adapter/server/knex.ts` merges every realm's
table declarations into one flat map and sorts it by the numeric `order`. The sorting key carries no
realm, so a realm can only avoid collisions with every other realm by claiming a band — and only the
constraint pass makes the order matter at all: it walks the tables in the same order, so an FK
applied before its target's primary key fails with
`Missing index for constraint in the referenced table` (`@@F-582`). Moving a realm in a deployment,
or adding one, means renumbering every number after it.

**What we are building.** The registry records each adapter handler group's `config` in attach
order; the knex adapter orders tables by the realm's rank in that record and then by the realm-local
`order`, so a realm's numbers never mention another realm. The record is the load order, which is
the suite's `children` order — the framework realms first, because the loader owns that (`@@D-580`)
— so the solution's children decide the order between realms. A foreign key that names a table of a
realm listed later is logged as a warning, and every realm in the tree is renumbered into the bands.
The existing `schema.tables` map stays flat: CRUD, dropdowns and `resolveTableSpec` read it by key
and are untouched.

Planned in [#490](https://github.com/feasibleone/blong/issues/490).

### R-038 — Child realm handler config reads through the live runtime after reload

> _2026-12-26 · core/blong-gogo · planned · sha256:809e3e7a357c_

**The problem.** A child realm's `loadConfig` branch (`core/blong-gogo/src/loadServer.ts`) returns
`merge({}, baseConfig, ...loadedConfigs, parentConfig)` because the parent block is an object rather
than the suite string that makes the root branch create a `ConfigRuntime`. The child realm's
`mergedConfig` is therefore a snapshot; `layerProxy` hands each handler group `resolveOptionalEntry`
of that snapshot, and `ConfigRuntime.liveLayerConfig` re-merges the same stale slice when the
runtime version bumps. `Watch._reloadConfig` updates the root snapshot and emits
`watch.config.reload`, but a handler in a child realm (the `configReload` realm in
`core/config-hot-reload` is one) still reads the load-time value. The handler-group `config.ts`
defaults merged by `LayerLoader._loadHandlers` are also baked into the realm config once: a child
copy never updates its `namespace.<group>` override, and a root realm's snapshot loses the folder
defaults on reload because the fresh snapshot is built without them.

**What we are building.** Every realm below the root gets its merged config as a
`ConfigRuntime.liveLayerConfig` proxy whose refresh recomputes the child's config from the realm's
static sources (`baseConfig`, the realm's declared config blocks, its platform block,
discovered-layer activations, `base`) plus the live block from `blockOf(configRuntime.rawSnapshot)`,
and reapplies registered handler-group `config.ts` defaults with the live `namespace.<group>`
override. Root realms keep the runtime proxy and gain folder-default reapplication inside
`ConfigRuntime.reload`. `LayerLoader._loadHandlers` registers each folder's defaults through a
WeakMap registrar keyed by the realm config so no registrar key appears in the config keys, diffs or
validation. `Watch._reloadUnit` passes the attached runtime into its `layerProxy` calls so a
reloaded handler group keeps the same live hook. Browser loads have no `ConfigRuntime` and stay
unchanged.

Planned in [the plan](https://github.com/feasibleone/blong/issues/623).

### R-040 — Clear the top five transitive Dependabot alerts

> _2026-12-26 · core/blong-gogo · planned · sha256:293981831c28_

**The problem.** The Rush lockfile resolves 2,847 packages. An OSV audit against the GitHub Advisory
Database finds 67 packages carrying 252 unique package-GHSA pairs; `pnpm audit` prints the same 252
pairs as 286 range-expanded entries (11 critical, 133 high, 117 moderate, 25 low). The five largest
transitive clusters contribute 101 pairs (40%): axios 36, tar 25, dompurify 15, fast-uri 15 and
websocket-driver 10. None of the five is declared by any package manifest. They enter through
`node-vault`, `allure` and `wait-on`; `tap` → `@tapjs/run` → `pacote`/`node-gyp`; `mermaid` and
`allure`; `fastify`/`ajv`/`fast-json-stringify`; and `@docusaurus/core` → `webpack-dev-server` →
`sockjs`. The Dependabot REST API returns 403 with this checkout's token, so the audit is rebuilt
from the lockfile with OSV and cross-checked with `pnpm audit`.

**What we are building.** One change to `common/config/rush/pnpm-config.json` (`globalOverrides`)
plus the three manifests that declare `allure`, one plain `rush update` writing
`common/config/rush/pnpm-lock.yaml`, a short policy paragraph in the dependencies concept page, and
a compatibility pass over the five consuming paths. Where we own and can upgrade the parent
(`allure`) we replace the stale dependency; where no direct manifest owns the resolution (`axios`,
`tar`, `fast-uri`, `websocket-driver`) we pin the clean version. `dompurify` needs no pin once
`allure` moves to 3.34.1.

Planned in [the plan](https://github.com/feasibleone/blong/issues/625).

## Implemented

### R-010 — Upgrade blong-gogo's major dependencies with a no-regression verification gate

> _2026-12-20 · core/blong-gogo · implemented · sha256:eae0c56e6c58_

Implemented: 2026-12-25

**The problem.** `core/blong-gogo` carries ten direct dependencies (eight runtime, and several also
declared as dev dependencies elsewhere in the workspace) whose installed major is behind the
registry's latest major. Several of those majors contain real breaking changes rather than
declaration bumps: `got` 15 removed the `isStream` option the HTTP adapter passes, `ky` 2 changed
hooks, `prefixUrl`, `.json()` on empty bodies and `searchParams` merging, `@fastify/static` 11
changed the dotfile default from `allow` to `ignore`, `@kubernetes/client-node` 2 replaced
`node-fetch` with `undici` and moved to Kubernetes API 1.36, `@apidevtools/swagger-parser` 13 adopts
JSON Schema Ref Parser 15 (strict RFC 6901 pointers and ESM), `chokidar` 6 rewrote its watcher
pipeline, and `uuid` 14 expects global `crypto` everywhere. Upgrading without a gate risks breaking
server HTTP calls, browser bundles, static asset serving, Kubernetes reconciliation or the watcher.

**What we are building.** One manifest change per dependency family in
`core/blong-gogo/package.json`, paired with the identical range update in the sibling packages that
already declare the same package so `rush check` and pnpm see one version. Code changes stay local
to `core/blong-gogo` where the new major actually changed behavior, and each batch gets targeted
tests plus a final full verification matrix: lint/typecheck, tap suite, browser bundle build,
browser runtime check, HTTP integration adapter and the Kubernetes integration adapter against the
local cluster.

Planned in [#575](https://github.com/feasibleone/blong/issues/575).
