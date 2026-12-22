# Todo — test/blong-int-sql

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`test/blong-int-sql`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-065 — Whole-transaction retry is missing for transient connection errors

> _2026-09-07 · test/blong-int-sql · open · sha256:64dc00df0af5_

Version 1 of the connection retry only retries builder and raw queries; transactions surface the
error. Consider re-invoking the transaction callback on retryable errors — knex rolls back on throw
— which needs care about external side effects.

### T-066 — `knex.retry` is not enabled for `blong-int-sql`'s own knex adapter

> _2026-08-21 · test/blong-int-sql · open · sha256:d5232b3e717a_

Enable `knex.retry` for `blong-int-sql`'s own `extends: 'adapter.knex'` adapter
(`core/blong-int-sql/mysql/adapter/sql.ts`). Currently only the shared `srv.db` adapter enables it.

## Done

### T-1554 — Cover schema lifecycle and SQL failure paths in int-sql

> _2026-12-21 · test/blong-int-sql · done · sha256:4cd8518190c1_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

`test/blong-int-sql` already covers query and deadlock; extend it with schema table ordering,
sync/drop, relation discovery, cascade/count dependants, binary/date codecs and connection or
deadlock retry paths. This package is not currently merged, so adding it also proves that a
dedicated SQL integration package contributes gogo coverage. Keep it on the real MySQL backend.

- verify: `../../test/integration/wait.sh mysql && blong-dev test` in `test/blong-int-sql`; confirm
  the package appears in `coverage/` after aggregation.

Added sql.parent/sql.child schema, schema sync/drop lifecycle and relation index probe;
testMysqlSchemaLifecycle covers idempotent sync/drop, relation discovery, uid/date/JSON codecs,
FK-referenced refusal and cascade delete against real MySQL; int-sql passes.
