# Audit columns

Every row the framework writes records when and by whom it was written. The contract is four
prefixed columns declared once per table with `...type.audit('<object>')`:

| Column              | Meaning                                    |
| ------------------- | ------------------------------------------ |
| `<object>CreatedAt` | When the row was inserted (`DATETIME`)     |
| `<object>CreatedBy` | `$meta.auth.actorId` of the inserting call |
| `<object>UpdatedAt` | When the row was last written              |
| `<object>UpdatedBy` | `$meta.auth.actorId` of the last write     |

The prefix is the table's object name (`core.resource` reads `resourceCreatedAt`, `party_person`
`personCreatedAt`, `ticket_workflow` `workflowCreatedAt`, `feedback_item` `itemCreatedAt`). The
columns are nullable in the schema because the gateway derives required CRUD properties from
`NotNull` columns; the write path is what always fills them.

## Who writes them

The knex adapter discovers the audit columns once during `ready()` and owns their values:

- `add` stamps all four.
- `edit`, `insert` and `update` stamp `UpdatedAt`/`UpdatedBy`.
- `merge` stamps the created pair on insert and advances the updated pair on conflict.
- Caller-supplied audit values are overwritten; the actor comes from `$meta.auth.actorId`.
- Timestamps are the database clock (`qb.fn.now()` / `CURRENT_TIMESTAMP`), never a `Date` read in
  Node.
- An opted-in model's generated multi-crud procedure stamps the same columns from
  `CURRENT_TIMESTAMP` and the payload's `$audit.actorId`, so a procedure-backed model page needs no
  separate update.
- An actor that is not a 16-byte resource id has no `core_resource` row and leaves the actor column
  null.

A custom db handler calls `qb.audit($meta)` rather than copying the columns or reading the adapter
context itself (`@@D-1406`). It derives the subject and object from `$meta.method`, the full table
name from them for the server (`subject_object` on MySQL, `subject.object` on MSSQL), the mode from
the operation (`add`/`merge` → create, `edit` → update), the actor from `$meta.auth.actorId` and the
timestamp from the query builder's `fn.now()`. A handler that writes another table or mode passes
them explicitly — `qb.audit($meta, 'update', 'ticket', 'event')` — with subject and object separate
so the adapter can qualify the table name. Where a table is resource-backed (its primary key is a
foreign key to `core_resource.resourceId`), it declares no audit columns of its own: the adapter
stamps the `core_resource` row in the same transaction and the generic read returns
`resourceCreatedAt`/`resourceCreatedBy`/`resourceUpdatedAt`/`resourceUpdatedBy` from the join.

## The migration user

Seeds are dispatched with `$meta.auth.actorId` set to `MIGRATION_ACTOR_ID` — a fixed UUID exported
by `@feasibleone/blong` (`@@D-1153`). The `blong-access` production seed creates the matching
`migration` user (`access.user`, `isActive: 1`, no email, no credential and no `hasRole` edge), so
seeded rows are attributable to a stable, credential-less actor that cannot authenticate. A seed
never sends actor columns in its payload; provenance is who called, not a field a seed can forget.

## Legacy columns and the backfill

Tables that already carried bare `createdAt`/`updatedAt` gained the prefixed columns and keep both
during the transition (`@@D-1156`). The stamp mirrors the same values into the legacy columns while
they exist, and the generic read selects `COALESCE(<object>CreatedAt, createdAt)` so historical rows
remain visible. `tools/blong-dev/sql/audit-backfill.sql` copies non-null legacy timestamps into the
prefixed columns after the release; it is guarded per table and safe to re-run. Marine's legacy
actor columns are integers, so only its timestamps are copied and its prefixed actors stay null.

Dropping the legacy columns is a later release (`@@T-963`).

## What a seed claims

This contract records provenance; it does not change what a seed replaces. The policy that a
production seed replaces only rows carrying its own actor is deferred to `@@T-291` / `@@D-487`.
