# Rationale — core/blong

The problem a plan starts from and the design intent behind it, kept after the plan is released.
Entries here concern `core/blong`; anything cross-cutting belongs in the repository-root memory.

## Planned

### R-020 — Multi-crud phase 2 — specialized persistence and generated gateway validation

> _2026-12-18 · core/blong · planned · sha256:6b6bc65d2938_

**The problem.** Phase 1 proved the contract in the portal and in test-only handlers, but the
deployed `sport.athlete.add`/`edit` handlers still ignore related writes and return only the main
profile plus whatever participation rows already existed. The athlete gateway validations are manual
TypeBox files in `realm/blong-sport/gateway/sport/sportAthlete{Get,Add,Edit}.ts`, the
integration-only `test.athlete.*` handlers and `store.ts` implement a second in-memory copy of the
contract, and nothing verifies a model's `details` declaration against the table schema constraints
the real persistence must honor. As a result the portal page can show an edited, added or deleted
participation row after save, but reopening the athlete loses it.

**What we are building.** Two halves that meet at the phase-1 contract:

Planned in [#554](https://github.com/feasibleone/blong/issues/554).

### R-021 — Multi-crud phase 1 — portal and model support for editing related tables

> _2026-12-18 · core/blong · planned · sha256:945a5a945e66_

**The problem.** The model system already has a partial master-detail mechanism
(`IModelSpec.details` renders sibling arrays as editable tables, `withDefaults` injects cards/tabs,
`blong-mock` validation includes optional sibling arrays, and the knex adapter auto-detects child
tables by FK). It cannot express that `sport.athlete` edits `sport.participation`: the host model
has to repeat the related table's field schema and UI properties inline, there is no reuse of the
related model's schema/cards/layouts, no cross-realm model reference, no add/edit/delete change
tracking for the back end, and no defined API shape for returning generated keys and derived values
from the back end after create. The existing sport athlete page only projects `participations`
read-only from `profileGet`, so the Results tab cannot be edited at all.

**What we are building.** A model-level declaration of related models (extending `details` with a
model reference, FK/key defaults and overrides), resolution in the browser model composition that
reuses the related model's schema, widgets, cards and layouts (including a cross-realm `realm.table`
reference), an editable related page/tab auto-generated per detail in the generated New/Open pages —
with a model override to place a detail as a dedicated card inside an existing tab — whose row
editor reuses the related model's cards/layouts, baseline diffing that turns form values into a
per-table `{added, edited, deleted}` envelope, and Editor load/save handling that applies the
aggregate response (with generated PKs and derived values) back to the form so create transitions
cleanly to edit. The athlete model declares `participation` as a related model; the deployed sport
handlers accept the envelope and keep persisting only the main profile (secondary data is not
persisted in phase 1), while test handlers in `realm/blong-sport/server/test/` implement the full
contract in memory and manual gateway validations describe it. No phase 2 or phase 3 persistence
code lands here.

Planned in [#553](https://github.com/feasibleone/blong/issues/553).

### R-027 — Seed audit columns and the migration user — implementation plan

> _2026-12-10 · core/blong · planned · sha256:563dc142d01e_

**The problem.** A seed merge is an upsert with no identity: nothing in the row says a seed wrote
it, so a later seed cannot tell a record nobody has touched from one a person edited, and
`@@D-487`'s "leave user edits alone" rule has nothing to read. The realm tables are also
inconsistent — `ticket`, `agent`, `chat` and `feedback` already carry `createdAt`/`updatedAt` filled
by hand in their db handlers, while the seeded tables (`access_role`, `party_person`,
`sport_athlete`, …) carry neither timestamps nor actors. The 32 `*Merge.ts` seeds therefore write
rows whose origin is unknowable.

**What we are building.** One audit contract — `<object>CreatedAt`, `<object>CreatedBy`,
`<object>UpdatedAt`, `<object>UpdatedBy` — declared once as `type.audit('<object>')` and spread into
a table schema, filled once by the generic write path in
`core/blong-gogo/src/adapter/server/knex.ts` for `add`, `edit`, `insert`, `update` and `merge`, from
`$meta.auth.actorId` and the database clock. Seeds are dispatched with a fixed, credential-less
`access.user` named `migration` as the actor, so every seeded row is attributable to the seed.
Tables whose PK is a foreign key to `core.resource` do not repeat the columns: they reuse
`resourceCreatedAt`/`resourceCreatedBy`/`resourceUpdatedAt`/`resourceUpdatedBy` on `core_resource`,
which the adapter writes instead. Tables that already carry bare `createdAt`/`updatedAt` gain the
prefixed pair, are written with both during the transition, and lose the bare columns in a later
release after a guarded SQL backfill.

Planned in [#479](https://github.com/feasibleone/blong/issues/479).

## Implemented
