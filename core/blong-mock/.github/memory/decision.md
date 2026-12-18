# Decisions — core/blong-mock

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`core/blong-mock`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-056 — Detail arrays are optional in generated add/edit validation

> _2026-08-18 · core/blong-mock · active · sha256:57308af708de_

`crudParams()` in `core/blong-mock` marks sibling detail arrays `Type.Optional` so a master without
details is valid. Without it the RBAC 403 test got a 400 validation error before authorization was
evaluated, which made the test exercise the wrong layer.

### D-1333 — One classification marks a related detail for browser resolution and server validation

> _2026-12-18 · core/blong-mock · active · sha256:0c60ca991f10_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

`withDefaults` records `modelReference: boolean` on each resolved detail using the phase-1 rule now
duplicated in `core/blong-browser/src/model/compose.ts`: a detail is legacy inline when the host
schema declares non-empty `schema.properties[<detail key>].items.properties` and the raw declaration
has no related hints (`foreignKey`, `keyField`, `presentation`, `tab`, `schema`, `cards`, `layouts`,
or a dotted `object`); otherwise it references a model. The browser composer consumes this flag
instead of recomputing it, so browser rendering and server validation cannot disagree about which
details carry the change envelope.

### D-1334 — Generated multi-crud validation is built from table schemas and only for verified related details

> _2026-12-18 · core/blong-mock · active · sha256:7aee5f8e9de0_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

The validation generator uses the table schema map passed from `subject.validation`
(`meta/type/schema.ts`) as the authoritative schema for main and related objects, because the
model's UI schema overlays carry untyped properties (`title`, `widget`) that are not validation
types. A related detail is eligible only when its table schema exists, `keyField` is a property, and
`foreignKey` appears in `constraints.foreign` mapping to
`${host.subject}.${host.object}.${host.keyField}`; a detail that fails verification keeps the
existing fallback validation rather than emitting a half-checked envelope. Legacy inline details
keep their optional sibling arrays, and `find`/`report`/`remove`/`scan`/`dropdown.list` stay
unchanged. This avoids breaking the existing inline master-detail models while making the new
contract automatic from the model.

### D-1335 — The add payload drops the main key while edit and get require identity

> _2026-12-18 · core/blong-mock · active · sha256:ff75abfa106c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

On a multi-crud model, generated `add` validation omits the main key property from the main object
schema (the server/party generates it), generated `edit` keeps the key required, and generated `get`
params require the key. Related envelope validation uses added rows without key/FK properties (a
missing/null/empty key is a new row), edited rows with the key required and the FK omitted,
`deleted` as the key property's non-null branch, and `additionalProperties: false` on the envelope
object. Result schemas for get/add/edit use table schemas with `additionalProperties: true` so
derived fields (`personName`), labels and read-only projections the model does not describe
(`campaigns`, `conferrals`, `attachments`) survive gateway serialization instead of being stripped.
Main request objects also allow extra properties so the flat party fields of a shared-PK profile
validate without the UI overlay.

## Superseded
