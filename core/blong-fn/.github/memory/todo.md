# Todo — core/blong-fn

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`core/blong-fn`; anything cross-cutting belongs in the repository-root memory.

## Open

## Done

### T-1510 — Export shared table-schema helpers for CRUD validation

> _2026-12-21 · core/blong-fn · done · sha256:e7fdba0e2f96_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Add `core/blong-fn/model/schema.ts` (exported from `core/blong-fn/model/index.ts`) with pure helpers
for `openRow(table)`, `keyParamsOf(table, keyField)`, `listParamsOf(table)`,
`requestRowOf(table, keyField, 'add' | 'edit')` and `envelopeOf(object, row, details)`. Use TypeBox
`Type` and the existing nullable/required conventions, keep `additionalProperties: true` on result
rows, and accept a table/`IObjectSchema` structurally without importing realm code. Export the new
subpath if consumers need it. Add unit tests for nullable columns, missing key properties, custom
primary keys and open results. Do not change runtime behavior yet beyond the exported helpers.

- verify: `node --run ci-test` in `core/blong-fn` and `core/blong-mock`

Added core/blong-fn/model/schema.ts with openRow, key/list/request/envelope helpers, exported the
subpath and covered nullable/custom-key/open-row cases; 7 tests and ci-lint pass.

### T-1511 — Derive model CRUD validations from the table schemas

> _2026-12-21 · core/blong-fn · done · sha256:b245eaf4a79c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Rewrite the validation builders in `core/blong-fn/model/validation.ts` to use the helpers and
`schemas[subject][object]` for every CRUD operation in the table above. Remove the `model.schema`
fallback and the `Type.Unknown()` results for single-table models; keep the legacy inline detail
fallback only when no table validates the detail; derive detail arrays from schema FKs where the
table relationship is declared. Keep `find`'s two result shapes and make `add`/`edit` request rows
omit the key on add and require it on edit. Update `core/blong-mock/validation.test.ts` with cases
for each operation (`Value.Check` valid and invalid payloads, nullable edit values, derived extra
result keys), preserving existing master-detail tests.

- verify: `node --run ci-test` in `core/blong-mock` and `core/blong-fn`

Rewrote model/validation.ts to derive CRUD validations from collected table schemas via the shared
helpers, keeping permissive fallback only when no table exists; blong-mock validation tests and mock
response shapes pass.
