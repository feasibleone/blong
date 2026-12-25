# Todo — core/blong-kukum

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`core/blong-kukum`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-072 — `blong-kukum` phases 0–6 landed, with several follow-ups open

> _2026-09-12 · core/blong-kukum · open · sha256:17079023395f_

`blong-kukum` phases 0 to 6 landed. Implemented: shared layer and template tables, `mkdirSync` on
the platform API, `@feasibleone/blong-lint`, the realm, the pure engine, the 14-primitive catalogue
with templates, catalogue-driven routes and handlers, in-file agent instructions, registry
introspection (`Registry.describe()`, `Watch.describe()` and `IGateway.describe()`), the meta
endpoints (`primitive.find`, `method.find`, `tree.find`, `activation.find`, `instruction.find`,
`source.get`, `source.check`), the `kukum` CLI (`core/blong-kukum/bin/kukum.ts`), the MCP item
(`blong-gogo/src/Mcp.ts`, `/mcp`, off by default), full `realm` delegation to the `blong-kopi`
template, overwrite warnings on `add` and `edit`, and 427 assertions across `engine`, `operations`,
`index` (real gateway plus meta endpoints) and `scaffold` (scaffolds a realm, runs its own suite
green, then adds every primitive and kind). The skills rewrite is done: `[KUKUM_API]` is the
canonical section in `_shared/conventions.md` and all 17 skills reference it; `blong-realm`'s
hand-written file tree and `blong-validation`'s "hand-write `~.schema.ts`" instruction, which
contradicted the framework's own generation, were replaced.

Whole-file generators are done: `schema`, `model`, `seed` and the subject-named `*.play.ts` used to
replace the file rather than merge it, and `add` now composes when the target carries the generated
marker — a sibling `meta/type/<object>.ts` for tables, the spliced `tables` map for `register`, an
appended `test.describe` for playwright, plus auto-registered test groups — with `--replace` for a
deliberate reset. `seed` turned out to be a per-entity file (`<subject><Object>Merge.yaml`), so it
never needed merging. The `blong-graph` code side is done too: `orchestrator/graph.ts` declares the
`graph` namespace (`imports: [/\.graph$/]`), the handler moved to
`orchestrator/graph/graphGraphGet.ts` and reads `this.registry.describe()`, `adapter/` is gone,
`server.ts` no longer declares phantom children or an unconsumed `graphDispatch` config,
`browser.ts` imports the component source instead of a gitignored build artifact, and `ci-test` was
added (12 tap tests, lint clean). The E2E now lives in `e2e.test.ts` against a generated fixture at
`core/blong-kukum/test/fixture/e2e-realm/`, adds a second entity, runs all three legs and asserts an
artifact to test matrix; the generated files are gitignored and regenerated on every run, only the
Playwright baselines are committed, and they are now the drift lock. Coverage is 93.1% statements
and 93.5% functions, with the `kukum` CLI and `bin/fixture.ts` the main gaps.

Still open. The `blong-graph` Playwright spec cannot run as committed: `tests/fixtures` serves
`.tsx` from a plain `http-server` with no transpiler, the three baselines (`graph-initial-state`,
`graph-with-details`, `graph-node-types`) were never committed, and the `_ci-ui` script is not
invoked by blong's `rush.yaml`, so the visual test still never runs in CI. Fixing it needs a real
build step for the fixture plus committed baselines, or dropping the spec in favour of the tap test.
Unverified end-to-end as well: the realm-level round trip, loading a suite and reading
`/rpc/graph/graph/get`. The skills' verbatim skeleton blocks were kept deliberately as "what the API
emits" references, and deleting them is a separate editorial pass. Lost with the E2E change: the
byte-for-byte "committed fixture equals generated output" assertion, so a template change that
alters non-UI output such as a handler body, a seed or a config is no longer detected by this
package. MCP `/mcp`, the `kukum` CLI and `@feasibleone/blong-lint` still have no tests. Finally, the
committed fixture's own runner still executes as part of `node --run test` in `core/blong-kukum`:
tap's positional file globs, `'*.test.ts' '**/*.test.ts'`, are hard-coded in `blong-dev test` and
bypass tap's `exclude` rules entirely, so neither `--exclude` nor the `fixture/` folder convention
applies. `KUKUM_SKIP_E2E=1` does not skip it, it runs twice, and it requires the dev database where
the rest of the package may not.

### T-073 — The kukum e2e fixture is destroyed while tap may still be reading it

> _2026-09-12 · core/blong-kukum · open · sha256:55f609cdc355_

`e2e.test.ts` rebuilds `core/blong-kukum/test/fixture/e2e-realm/` from scratch on every run, and tap
also collects that fixture's own `index.test.ts` as part of the package suite. A kill
mid-regeneration left the tree empty and produced three cascading failures. Two candidate fixes were
proposed: generate into a sibling temp directory and swap it into place, so a reader only ever sees
a complete tree; or stop tap collecting the fixture at all.

The second was tested directly with `tap list '*.test.ts' '**/*.test.ts' --exclude='**/fixture/**'`:
the fixture test is still listed, which confirms that positional globs ignore `--exclude`. It
matches the four approaches already tried and recorded in `friction.md`, and the verdict is
unchanged — leave it alone. Option (a) does not fully fix it either, because any delete-and-replace
swap still leaves a window where the path does not exist. The real fix is for `blong-dev test` to
honour a package-level tap `include`/`exclude` config instead of hard-coding globs, a shared-tool
change with repo-wide blast radius. Do not re-litigate this without deciding to change
`blong-dev test`. It is the blocker before Stage 2, the split of `catalog.ts`.

### T-363 — library check does not scan custom layer folders

> _2026-10-17 · core/blong-kukum · open · sha256:aa269aeaa8e7_

The audit walks only the well-known server layers (orchestrator, adapter, gateway, error, test, sim,
server/test). A realm that declares a custom layer with a layer.server.ts is not scanned, so a plain
module there still logs a load error unnoticed. To close it, add every realm-root directory that
holds a layer.server.ts or layer.browser.ts to the scanned layers in primitives/library.ts, and
cover it in library.test.ts with a temp realm that has such a folder.

### T-364 — library add could scaffold the group handler factory

> _2026-10-17 · core/blong-kukum · open · sha256:b5dd7794b189_

A new library bundle is only half of the pattern: the group also needs its `handlerGroup.ts`
(`export const handler = handlerGroup<TheGroupLib>()`). `kukum library add` now reports a notice
when the target group has none; the next step is to write or compose the file itself, as a kind on
the library primitive or a separate primitive, adding the bundle type to the intersection the same
way the schema and test primitives compose into the files they share.

### T-372 — Register added test groups in Test runs console

> _2026-10-18 · core/blong-kukum · open · sha256:77e3b60d016d_

The kukum test primitive appends a group to integration.watch.test but not to the Test runs console.
When it adds a server group it should also append `test.<object>` to testRealm.testRun.serverGroups
in index.ts for every intent block, and when it adds a browser or server group it should add the
matching catalog entry in `src/pages/<subject>TestRunCatalog.ts`. Keep the names in that catalog in
step with the group names the page loads.

## Done

### T-944 — The kukum schedule template emits the new shape

> _2026-12-08 · core/blong-kukum · done · sha256:fa290d228179_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

`primitives/orchestrator.ts`: the `schedule` kind generates a port that extends
`orchestrator.schedule`, names its `state` methods and leaves `job` empty, instead of the
`schedule: {name: '0 2 * * *'}` map no code reads. Keep the file's existing tests green — they
assert a file per kind, not its text.

- verify: `cd core/blong-kukum && node --run test`

kukum schedule template emits state methods and empty job block

### T-1334 — Enable the procedure opt-in in kukum model templates only

> _2026-12-18 · core/blong-kukum · done · sha256:cb6332f67158_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

Add `storedProcedure: true` (with a brief comment) to the model template in
`core/blong-kukum/primitives/model.ts`, and leave
`core/blong-kopi/meta/model/$subject$ObjectModel.ts` without it so scaffolding a new realm defaults
the opt-in off. Update/extend the kukum primitive/engine/scaffold tests to assert the kukum model
template carries the flag and a kopi-scaffolded model does not.

- verify: `cd core/blong-kukum && blong-dev test "engine.test.ts" "scaffold.test.ts"`

Kukum model template enables storedProcedure: true while the kopi scaffold leaves it off; kukum
engine/scaffold tests passed 507 tests pinning both.

### T-982 — Generate the audit columns in new scaffolds

> _2026-12-10 · core/blong-kukum · done · sha256:d3d1bc8e3148_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

The `schema`/`seed` primitives in `core/blong-kukum` (and the `blong-kopi` template) emit
`...type.audit('<object>')` in a new table definition (and nothing for a resource-backed one), so a
scaffolded realm starts consistent instead of adopting the contract later. A generated fixture
schema in the package's tests is the assertion.

- verify: `cd core/blong-kukum && node --run ci-test`

Kukum schema scaffolds and the kopi realm template emit type.audit for new tables; full kukum tests
pass.

### T-1002 — Audit every primitive's folder and shape in kukum

> _2026-12-11 · core/blong-kukum · done · sha256:b6b571c3ede0_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Add `audit` to `handler`, `model`, `schema`, `error` and `realm` in `core/blong-kukum/primitives/`
as described in [The audit](https://github.com/feasibleone/blong/issues/485#the-audit), reading
`placementProblems` from `@feasibleone/blong-lib/placements` rather than restating the table. Give
`handler` a `discover` using the `groupFiles` walk that `primitives/library.ts` already owns
(extract it to a shared module rather than importing one descriptor from another), and replace that
walk's hard-coded `HANDLER_LAYERS` list with `PLACEMENTS` so the two cannot disagree. Keep every
message a sentence that names the file and the folder it belongs in, in the shape the existing
`library.audit` messages have.

- verify: `cd core/blong-kukum && node --run test` with the new audit tests before the command
  exists; each broken case names its file once

Added audits to handler/model/schema/error/realm, shared groupFiles walk and handler.discover.

### T-1003 — Add a whole-tree `kukum audit check` command with TypeScript diagnostics

> _2026-12-11 · core/blong-kukum · done · sha256:b5174b5926fc_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Add `core/blong-kukum/orchestrator/kukum/auditCheck.ts` (a `library()`), register `kukumAuditCheck`
in `FIXED_METHODS` in `handlers.ts`, and document it in `bin/kukum.ts` and `README.md`. It runs
every descriptor's `audit({host, root})`, deduplicates the reported paths, runs `diagnoseFor` over
them and returns `{target, messages, diagnostics}`. Exit 1 when `messages` is non-empty or
`diagnostics.errors > 0` (the CLI already does this for `source check`). Make
`kukum realm check --target=…` delegate to it so one command validates a realm.

- verify: `cd core/blong-kukum && node --run test` and
  `kukum audit check --target=test/fixture/e2e-realm` (zero findings)

Added kukum.audit.check library, registered fixed method, CLI output/exit code, realm check
delegates.

### T-1006 — Pin the kukum audit against the same broken realm

> _2026-12-11 · core/blong-kukum · done · sha256:9ed87c3f7365_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Point the kukum test at `core/blong-gogo/test/fixture/broken-realm` from the case table rather than
adding a second fixture. Assert `kukum audit check` reports exactly the cases marked audit-visible
and no others, with `diagnose` supplied by a stub so the test does not run `tsc`; the runtime-only
case (`schema()` returning an array) is expected to be absent, which is what `CASES.md` says. Keep
the positive assertion over `e2e-realm` in the same file.

- verify: `cd core/blong-kukum && node --run test`

Added audit.test.ts pinning 4 audit-visible broken cases, zero e2e findings, and handler discovery.

### T-1007 — Run the conformance audit across every realm in CI

> _2026-12-11 · core/blong-kukum · done · sha256:3aaa01247404_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Add a repository-level tap test in `core/blong-kukum` that walks `realm/`, `core/`, `demo/` and
`suite/` (excluding `node_modules`, `.rush`, `dist`, report folders) and runs the descriptors'
audits over each package. It is the CI gate the prompt asks for: one failing primitive fails the
package's `ci-test`. Keep the walk to the on-disk audits only; do not run `tsc` over the whole tree
in this test.

- verify: `cd core/blong-kukum && node --run test` with the tree clean; introduce a mis-filing in a
  scratch copy and see the test fail

Added repository-tree conformance test in kukum audit.test.ts covering realm/core/demo/suite.

### T-1009 — Verify the conformance gates fail a broken realm and pass the fixture

> _2026-12-11 · core/blong-kukum · done · sha256:c7e64bc4338f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Run the three packages' suites and lint, then the audit over the repository, and record the counts.
This is the group's definition of done: the broken fixture is red, the e2e fixture and the tree are
green, and the summary's `problems` is empty for a clean suite.

- verify: from `core/blong-kukum`, `node --run test && node --run ci-lint`.
- verify: from `core/blong-kukum`, `kukum audit check --target=test/fixture/e2e-realm`.
- verify: from `core/blong-kukum`, `kukum audit check` with
  `--target=../blong-gogo/test/fixture/broken-realm`.

Verified kukum audit tests/lint (586 asserts), gogo new tests (55 asserts) and lint clean, audit 0
findings e2e/tree and 4 expected findings broken fixture.

### T-1140 — Extract public gateway methods from validations and public models

> _2026-12-14 · core/blong-kukum · done · sha256:88c9c4af28f6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

Add `core/blong-kukum/capabilityCoverage.ts` and its AST/YAML helpers. Implement the three surface
sources (manual `validation()` files, `public: true` model operations, generated `type Handler`
validations), literal route-option extraction, `.dev`/authorize-hook/OpenAPI exclusions,
`authorizeAs` resolution and the unparseable-definition finding. Add `yaml` to
`core/blong-kukum/package.json` dependencies and make `typescript` a dependency so the scanner is
not dev-only. Cover the rules with temp-realm fixture tests.

- verify: `cd core/blong-kukum && node --run test`

Added capabilityCoverage.ts with TS AST surface extraction for gateway validations, public models,
Handler declarations and route options, plus fixture tests.

### T-1141 — Read capability grants from realm seed YAML and the shared access seed

> _2026-12-14 · core/blong-kukum · done · sha256:5fee26786fe3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

In the same module parse `meta/db` and `meta/dbTest` YAML for both grant shapes
(`access.authorization.merge` and `gateway.bundle.merge`), splitting comma/newline/folded values and
normalizing by `methodId`. Resolve the shared `realm/blong-access/meta/db` seed by walking up to
`rush.json` (or accept an explicit option in tests) and accept it only from the two library realms
(`realm/blong-core`, `core/blong-realm`); classify production and test-only methods and reject
grants that exist only in another realm's seed, including a non-library realm's method on the shared
seed. Add tests for dotted and handler-name tokens, folded scalars, bundle actions, test-only
coverage (`party.fixture.get`), library-realm coverage (`core.*`, `blong.*`), refusal of
`feedback.session.add` in the shared seed and a grant in an unrelated realm.

- verify: `cd core/blong-kukum && node --run test`

Added seed YAML parsing for access.authorization.merge and gateway.bundle.merge, methodId
normalization, shared-seed/library rule, test-only classification and coverage tests.

### T-1142 — Compare methods with grants and report per-realm findings

> _2026-12-14 · core/blong-kukum · done · sha256:92bc224e3a22_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

Compose the extraction and seed readers into `checkCapabilityCoverage(host, root, options?)`, with
single-realm and repository-root discovery (`realm/*` plus `core/blong-realm`). Add the exemption
table and stale-entry check for `blong-kustomize`; emit one human-readable line per finding and a
JSON form. Test covered/missing/exempt/unparseable fixtures and assert a stale kustomize exemption
fails when the fixture gains a production seed.

- verify: `cd core/blong-kukum && node --run test`

Composed checkCapabilityCoverage with realm/repository discovery, kustomize exemption and stale
check, human/JSON findings and tests.

### T-1143 — Expose the coverage audit through `kukum gateway check`

> _2026-12-14 · core/blong-kukum · done · sha256:d1e385b88341_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

Add `audit` to `core/blong-kukum/primitives/gateway.ts` delegating to `checkCapabilityCoverage` (a
realm or a repository root), update `bin/kukum.ts` `exitCodeFor` so a `check` result with messages
exits 1 while `add` notices stay 0, and document the command in `core/blong-kukum/README.md` and the
CLI usage text. Running against a scratch realm with an unseeded validation must name the method and
definition file and exit 1.

- verify: `cd core/blong-kukum && node --run test`
- verify: `node bin/kukum.ts gateway check --target=../blong-agent` reports the 4 missing methods

Added gateway audit hook, gateway check special handling with structured findings/summary, CLI
exit-code gate and usage/README docs; verified zero and non-zero scratch runs.

### T-1144 — Grant report and dropdown.list in kukum seed scaffolding

> _2026-12-14 · core/blong-kukum · done · sha256:7c7b24c396cf_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

Extend `grants` in `core/blong-kukum/primitives/seed.ts` so `kukum seed add` appends the entity's
`report` and `${subject}.dropdown.list` actions beside the CRUD actions in `<subject>Manage`,
`<subject>Maintain` and `<subject>View`. Update `seed.test.ts` and `e2e.test.ts` expectations and
keep the append idempotent.

- verify: `cd core/blong-kukum && node --run test`

Extended kukum seed grants with report and ${subject}.dropdown.list, updated seed tests and
template/e2e fixture seeds.

### T-1154 — Add the repository-wide capability coverage tap gate

> _2026-12-14 · core/blong-kukum · done · sha256:afc684f5ccb5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

Add `core/blong-kukum/capabilityCoverage.repo.test.ts` using the same scanner over `realm/` and
`core/blong-realm` from the repository root; assert zero findings, and add a temp-fixture case that
removes a capability action and asserts the check reports the method. The test runs under `ci-test`,
so a new unseeded gateway method or public model fails the package's build.

- verify: `cd core/blong-kukum && node --run ci-test`

Added capabilityCoverage.repo.test.ts with zero-finding repository gate and missing-grant fixture
assertion; verified ci-test.

### T-1521 — Type kukum gateway validation from operation types

> _2026-12-21 · core/blong-kukum · done · sha256:34dd122656a9_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Replace the `type.Unknown()` params/result in `core/blong-kukum/orchestrator/kukum/validation.ts`
with schemas derived from the shared `OperationParams`/`OperationResult` and diagnostic types in
`core/blong-kukum/operation.ts` (per-primitive fields can stay open where a primitive accepts
arbitrary `params`, but the outer contract is typed). Add a test that the generated route catalogue
validates a known operation request and result.

- verify: `node --run ci-test` in `core/blong-kukum`

Typed kukum's gateway validation from OperationParams/OperationResult and diagnostic/meta shapes,
with open primitive params only where arbitrary input is accepted; validation tests and lint pass.

### T-1526 — Make kukum handler scaffolds emit concrete types

> _2026-12-21 · core/blong-kukum · done · sha256:097e06918a2e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Update `core/blong-kukum/primitives/handler.ts` templates so the generated `db`, `super` and library
scaffolds do not start with `Promise<unknown>`/`params: unknown` where a concrete placeholder exists
(for example a typed row record for `db`, `IMeta` and an open record for `super`), and update
scaffold tests/snapshots. The generated `type Handler` should compile and produce a schema without
`Type.Unknown()` for the default API handler.

- verify: `node --run ci-test` in `core/blong-kukum`

Updated kukum handler templates: typed db row record, IMeta and Payload for super overrides, generic
library bindings and API Handler stays concrete; added scaffold test proving API template generates
a schema without Type.Unknown.
