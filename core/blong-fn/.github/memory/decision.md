# Decisions — core/blong-fn

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`core/blong-fn`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-1446 — Dependency-free functions live in @feasibleone/blong-fn

> _2026-12-20 · core/blong-fn · active · sha256:961321a262a6_

`@feasibleone/blong` is the type surface and must stay free of functional code that realms can use
directly. The dependency-free functions move to a new package, `core/blong-fn`, published as
`@feasibleone/blong-fn` and imported by file or folder subpath: `@feasibleone/blong-fn/apiDocs`,
`@feasibleone/blong-fn/copilotSession`, `@feasibleone/blong-fn/secret`, and
`@feasibleone/blong-fn/model` (the `model` folder holds `defaults.ts`, `validation.ts` and
`index.ts`, with `model/defaults` and `model/validation` also exported). Its only runtime dependency
is `typebox`; the shared types (`ICipher` and the model shapes) are consumed through import type
from `@feasibleone/blong` as a workspace dev dependency, erased at runtime. The YAML seal/open
helpers (`sealYaml`, `openYaml`, `sealedPaths`, `sealMarked`, `isSecretKeyPath`) move beside the
`blong-kustomize` CLI in `bin/secretYaml.ts` because they alone need `yaml`; the cipher, envelope
and key helpers stay in `blong-fn/secret` with only `node:crypto`. The model helpers stay injected
through runtime `lib` (the runtime `lib` injection rule survives), `blong-lib` keeps its
compatibility re-exports, and `blong` drops the function subpaths. `blong-gogo` depends on
`blong-fn`, so it joins the platform closure; `fill.ts` links both `@feasibleone/blong` and
`@feasibleone/blong-fn`, and the runtime import guard and artifact tree check allow the pair.
Rejected: leaving the functions in `@feasibleone/blong`, duplicating them per realm, importing model
types from `blong` as a runtime dependency, and making `blong-fn` depend on `yaml`.

### D-1465 — Table schema is the source of truth for generated CRUD validation

> _2026-12-21 · core/blong-fn · active · sha256:ea0859aabee8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

`validation(models, schemas)` already receives the collected `IObjectSchema`. Deriving rows, keys,
filters and envelopes from `schemas[subject][object]` removes the `model.schema` UI overlay from the
validation path (UI widgets and `required: true` must not become table rules) and keeps model CRUD,
manual gateway overrides and OpenAPI on one shape. Fields that are derived at read time
(`resourceName`, `tagText`, audit joins) remain permitted because result rows stay open at the
object level.

### D-1466 — Result rows stay open while request rows follow table rules

> _2026-12-21 · core/blong-fn · active · sha256:18d240845b42_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Generic CRUD results carry joined, derived and projection fields the table does not declare. Result
schemas therefore wrap the table properties with `additionalProperties: true`; request schemas take
`required`/nullable branches from the table, allow the existing extra payload fields, and never set
`additionalProperties: false` on a route's params object (it strips route auth, recorded in
`@@F-903`). This preserves existing callers while giving validation and docs real fields.

### D-1468 — Shared schema helpers live in `@feasibleone/blong-fn/model`

> _2026-12-21 · core/blong-fn · active · sha256:1cd5ad6abb25_

Schema helpers (isTableSchema, jsonSafeSchema, tableOf, foreignTarget, requiredOf, nonNullBranch,
keyFieldOf, objectOf, openRow, openRowOf, partialRowOf, keyParamsOf, pagingOf, listParamsOf,
readParamsOf, requestRowOf, envelopeOf, detailTablesOf) are pure TypeBox builders implemented once
in @feasibleone/blong-fn/model/schema and declared on ISchemaLib/ILib. The runtime injects them into
every handler and validation through lib (re-exported by @feasibleone/blong-lib), so a realm's
manual gateway validation uses lib.tableOf, lib.openRowOf and the rest without adding a package
dependency; the validation generator imports the same functions internally.

## Superseded
