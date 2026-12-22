# Rationale: Multi-crud

## The problem

A page that edits a record and its children is one user action, but it is rarely one row. An athlete
page edits the athlete, its participations, campaigns and qualifications; saving it may insert some
child rows, update others and delete a few. The straightforward implementation turns that into a fan
of queries: insert the main row, insert every added row, update every edited row, delete every
removed key, then read the data integrity aggregate back.

Doing it from the application has two costs. Each statement is a separate round trip over the
network, and if the writes must be atomic the transaction stays open while the client sends them one
by one, so locks are held for the duration of the conversation. The rules around the rows — which
key is generated, which foreign key it belongs to, which host owns it, what the audit columns say —
are also repeated in every handler that writes a related table, and a forgotten transaction or a
missing scope predicate silently produces a half-written data integrity aggregate.

The obvious answer is to move the sequence into a stored procedure. Then there is one call, one
transaction and the database does all the work locally. The catch is maintenance: hand-written
procedures multiply with every model and every dialect, drift from the table declarations, and
become a second schema to keep in sync.

## The approach

Multi-crud takes the data integrity aggregate and its change envelope as the unit of work and
generates the procedure that applies it. The client sends only data: the main object, and for each
related table whose rows changed, the `{added, edited, deleted}` lists. The server normalises it —
generating missing keys, stamping the host foreign key, filtering columns to the table schema — and
sends one `CALL` with a JSON payload. Inside the database the generated procedure turns the JSON
into row sources (`JSON_TABLE` in MySQL), applies every write in one transaction, and returns the
refreshed data integrity aggregate as metadata/data resultset pairs. If anything fails, the
transaction rolls back and the reserved `__error` pair is returned instead of partial data.

The model declaration is the trigger, not the requirement. Multi-crud is the abstract pattern for
editing several tables atomically; the model system is a way to automate its most common shape — one
main table with related tables pointing at it through a single foreign key — and the athlete profile
handler uses the same generated procedure directly because its party half lives in another realm.

```mermaid
flowchart LR
    S["table schemas + model details"] --> G["schema sync<br/>generates the procedure"]
    U["one save<br/>main object + change envelopes"] -- "one CALL, data only" --> P["generated procedure<br/>one transaction"]
    G --> P
    P --> T["main table<br/>+ related tables"]
    T --> R["metadata/data resultset pairs<br/>the fresh<br/>data integrity aggregate"]
    R --> U
    classDef nowrap white-space:nowrap
    class S,G,U,P,T,R nowrap
```

## Stored procedures were always in scope

This is not an idea that appeared alongside multi-crud. Declarative schema management was designed
around a gradual spectrum: auto-bound CRUD for a straightforward table, `.sql` procedure files for
queries that belong in the database (exposed through the same handler dispatch as everything else),
and TypeScript handlers when the logic outgrows SQL. The question "why not store procedures for
everything?" was never a rejection of procedures; it was a warning that hand-written ones are harder
to test, version and refactor.

Multi-crud does not reverse that trade-off. It removes the reason for it: the procedure is generated
from the same TypeBox table declarations that create the tables, so it does not drift, and it exists
only for the repeated data integrity aggregate-write pattern. Hand-written procedures remain a
deliberate, reviewable choice for logic that is genuinely bespoke.

## What is new: knex builds the procedure

The new piece is the way the procedure is produced. Knex is already the query builder and the schema
abstraction in the adapter. The procedure builder records a sequence of ordinary knex query builders
the same way `knex.transaction(trx => …)` hands a scoped builder to a callback, compiles each
recorded operation with `toSQL()`, inlines the bindings as safe literals (a `CREATE PROCEDURE` body
cannot carry `?` markers), and wraps the result in `CREATE PROCEDURE` with a transaction and an
error handler.

That changes the maintenance equation:

- the table and column shapes come from the declarations schema sync already uses, so changing a
  column changes the generated procedure from the same declaration;
- the builder records knex query builders and lets knex compile them, so the chain need not carry a
  hand-written copy of every statement per dialect;
- the dialect-specific parts — the `JSON_TABLE` row sources, the procedure DDL and the resultset
  protocol — are the pieces a dialect backend replaces, rather than something each model repeats.

MySQL 8 is the first dialect, and the current generator still emits MySQL-specific SQL for the
procedure body — `JSON_TABLE`, `SIGNAL`, `FROM_BASE64` and the procedure DDL. That SQL is generated,
not maintained, and it is where the dialect boundary is needed. Supporting another database should
then mean adding a dialect backend that renders those parts, not maintaining a separate hand-written
procedure for every model in every dialect. Until that backend exists, non-MySQL clients are out of
scope; the current generator is honest about being MySQL-specific.

## Trade-offs and boundaries

**Opt-in is per model.** A model sets `storedProcedure: true`; the others keep the inline path.
Release and microservice runs verify that the procedure exists and fall back with a warning when it
is missing. During schema sync the generated `.sql` artifact is written beside the model
deterministically (no timestamps or machine paths), tracked in git and synced only when its body
differs, so what the database runs is reviewable in a diff.

**The database executes the plan.** This is what buys the single round trip and the local
transaction with short lock lifetimes. It also means the artifact and the generated error pair are
the debugging surface, so generation is pinned by golden SQL tests and a real MySQL round trip.

**The first scope is deliberately narrow.** One main table, one single-column key per table, one
foreign key per detail, `get`/`add`/`edit` only, and no nested details or cross-realm composition
inside the procedure. The athlete's party write stays outside the sport transaction; that is an
accepted boundary, not an oversight. MySQL stored-procedure DDL implicitly commits, so generated
procedures run on the top-level query builder and ad-hoc procedures create, call and drop in a
`finally` path.

## What comes next

The current shape is a foundation. Useful directions are:

- **More operations** — extend generated procedures to `remove`, `find`/`report`, `scan`, `merge`
  and bulk operations, with the matching core helpers for resource deletion and graph cleanup.
- **Richer shapes** — composite keys, several foreign keys per detail, keyed-by-PK payload maps and
  nested or many-to-many details.
- **Better error handling** — typed domain errors instead of the generic `multiCrud.database` pair,
  per-row validation results and preserved SQL state/error number.
- **More conventions** — procedure versioning and drift checks, opt-in options, optimistic
  concurrency and soft delete. The audit columns work (issue #479) is the template: multi-crud now
  strips caller-supplied audit values and stamps
  `<object>CreatedAt`/`CreatedBy`/`UpdatedAt`/`UpdatedBy` from the database clock and
  `$audit.actorId`, so a procedure-backed page needs no separate handling.
- **More dialects** — factor the MySQL pieces behind a dialect backend and support PostgreSQL, MSSQL
  and SQLite through knex's compilers.
- **Cross-realm atomicity** — compose the party and profile writes in one transaction, or adopt a
  durable saga/outbox where a single transaction cannot span the realms.
- **Reuse and lifecycle** — the profile helper currently duplicates payload normalisation and key
  generation; one shared preparation path would keep both entry points in step. Automatic
  regeneration on hot reload and a drift check in CI are the natural next lifecycle steps.

- What it is: [concept](../concepts/multi-crud.md)
- How to use it: [pattern guide](../patterns/multi-crud.md)
- The story: [blog post](/blog/the-whole-record-in-one-round-trip)
