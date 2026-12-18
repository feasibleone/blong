# Todo — core/blong-mock

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`core/blong-mock`; anything cross-cutting belongs in the repository-root memory.

## Open

## Done

### T-1303 — Mark related details once in model defaults

> _2026-12-18 · core/blong-mock · done · sha256:f829aecd2af3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

In `core/blong-mock/defaults.ts`, compute the related-vs-inline classification currently local to
`core/blong-browser/src/model/compose.ts` (`hasRelatedHints` plus host inline
`schema.properties[<detailKey>].items.properties`): a detail is legacy inline when the host declares
inline item properties and the raw declaration has no related hints; otherwise it references a
model. Add `modelReference: boolean` to `IModelDetailResolved` in `core/blong/model.ts` and cover
both classifications in `core/blong-mock/master-detail.test.ts`; keep resolved defaults and warnings
unchanged.

- verify: `cd core/blong-mock && blong-dev test`

Implemented and verified in group 1.

### T-1304 — Generate verified multi-crud validation from model and table schema

> _2026-12-18 · core/blong-mock · done · sha256:11a81540552a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

Extend `validation(models, schemas?)` (split the generator into `core/blong-mock/validation.ts` and
re-export it from `index.ts` if clearer) to build phase-2 gateway schemas for models with resolved
related details. Verify each detail against `schemas[detail.subject]?.[detail.relatedObject]`: table
exists, `keyField` is a property, and `foreignKey` is in `constraints.foreign` mapping to
`${host.subject}.${host.object}.${host.keyField}`. For verified details: build add/edit params from
the main table schema plus optional `{added, edited, deleted}` envelopes with
`additionalProperties: false`; omit the main key in `add`, require it in `edit`, require it in `get`
params; build added rows without key/FK requirements, edited rows with key required and FK omitted,
deleted from the key property's non-null branch; build get/add/edit results as
`{main, ...relatedArrays}` from table schemas with `additionalProperties: true`. Leave legacy inline
details on the existing optional-array schema, unverifiable related details on the fallback, and
`find`/`report`/`remove`/`scan`/`dropdown.list` unchanged. Cover generated shapes with TypeBox
`Value.Check` in `core/blong-mock/master-detail.test.ts` (or a new validation test): valid envelope
passes, malformed envelope and missing required participation column fail, legacy inline arrays
pass, FK/key mismatch falls back, and an aggregate result keeps extra keys.

- verify: `cd core/blong-mock && blong-dev test`

Implemented and verified in group 1.

### T-1307 — Verify generated validation preserves inline details and accepts related envelopes

> _2026-12-18 · core/blong-mock · done · sha256:e7b9af57b121_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

Run the `blong-mock` tests and lint after classification and generator changes, and confirm the
browser model resolution tests still pass; the regression case must show legacy inline master-detail
models keep their optional sibling arrays while a model with a verified related detail gets the
envelope and aggregate schemas.

- verify:

  ```text
  cd core/blong-mock && blong-dev test && blong-dev lint && cd ../blong-browser && npx vitest run src/model/compose.test.ts src/model/multi.test.ts
  ```

Implemented and verified in group 1.
