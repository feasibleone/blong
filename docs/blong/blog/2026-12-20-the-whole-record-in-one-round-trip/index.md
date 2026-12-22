---
slug: the-whole-record-in-one-round-trip
title: 'The whole record, one round trip'
authors: [kalinkrustev]
tags: [blong, data, design]
---

A save button looks like one action. Behind it, a page that edits a record with child rows usually
runs a small string of statements: insert the main row, insert the children that are new, update the
ones that changed, delete the ones that went away, then read everything back. Each statement is a
network round trip. If the writes must be atomic, the transaction stays open while the client sends
them one at a time, and the locks wait for the conversation to finish.

Multi-crud puts that sequence where the data is. The application sends one JSON payload — the main
object plus only the child rows that changed — and a generated stored procedure performs all the
writes in one transaction and returns the refreshed data integrity aggregate. Stored procedures were
always part of the plan; what is new is that knex builds them from the table declarations, so a
future dialect does not mean hand-maintaining another procedure for every model.

<!-- truncate -->

## One save is never one row

An edit page shows one record, but the record owns rows elsewhere. In the worked example the athlete
page edits the athlete together with participations, campaigns and qualifications. A save might add
two participations, withdraw one and delete a campaign — all from one click.

The contract is deliberately small. Reads return the data integrity aggregate with the main object
and the related tables as sibling keys:

```json
{
    "athlete": {"athleteId": "…", "athleteStatus": "active"},
    "participation": [{"participationId": "01J…", "participationStatus": "confirmed"}],
    "campaign": [],
    "qualification": []
}
```

Writes keep the main object complete and send only the tables that changed, each as a change
envelope:

```json
{
    "athlete": {"athleteId": "…", "athleteStatus": "active"},
    "participation": {
        "added": [{"editionId": "…", "sportId": "…", "participationStatus": "planned"}],
        "edited": [{"participationId": "01J…", "participationStatus": "withdrawn"}],
        "deleted": ["01J…"]
    }
}
```

An omitted table is unchanged. The model declares which tables belong to the record in `details`,
and reuses each related model's schema and cards rather than describing the fields again. That
declaration is the model system's automation of a more general idea: multi-crud is the pattern for
editing several tables atomically, and the athlete profile handler calls the same generated
procedure directly because its person half lives in another realm.

## Put the transaction where the data is

```mermaid
flowchart LR
    subgraph before["from the application"]
        direction TB
        B1["save"] --> B2["BEGIN"]
        B2 --> B3["insert main row"]
        B3 --> B4["insert / update / delete child rows"]
        B4 --> B5["read the data integrity aggregate back"]
        B5 --> B6["COMMIT"]
    end
    subgraph after["through a generated procedure"]
        direction TB
        A1["save<br/>main object + change envelopes"] --> A2["one CALL<br/>JSON payload"]
        A2 --> A3["one transaction inside the database<br/>all statements, local"]
        A3 --> A4["resultset pairs<br/>the fresh data integrity aggregate"]
    end
    classDef nowrap white-space:nowrap
    class B1,B2,B3,B4,B5,B6,A1,A2,A3,A4 nowrap
```

In the first picture the individual statements are cheap and the gaps between them are not: every
arrow crosses the network, and the transaction and its locks last as long as the whole exchange. In
the second there is one call carrying only data. The procedure turns the JSON into row sources
(`JSON_TABLE` on MySQL), performs the inserts, updates and deletes under one transaction, and
returns two resultsets per involved table: an odd metadata row naming the table and operation, then
an even data resultset with its rows. The adapter assembles those pairs into the same data integrity
aggregate the read returns.

Three things travel with the call instead of being re-implemented in each handler:

- **The scope.** The server generated the missing keys and stamped the foreign key; the procedure
  scopes every edited or deleted row to the host key. A client cannot move a row to another record
  or touch a row it does not own.
- **The rollback.** A `DECLARE EXIT HANDLER` rolls the transaction back and returns a reserved
  `__error` pair instead of leaving half the data integrity aggregate written.
- **The provenance.** Tables that declare audit columns get them stamped from the database clock and
  the caller's actor; caller-supplied audit values are ignored. No page code touches them.

The procedure itself is generated during schema sync, after the tables and constraints, from the
same TypeBox declarations that created those tables. Its `.sql` artifact is written beside the model
(a deterministic file with no timestamps, tracked in git and rewritten only when the body changes),
so what the database runs is still something a reviewer can read in a diff.

## Stored procedures were always on the map

It is worth being clear that this is not a sudden discovery. The declarative schema design was built
around a spectrum: auto-bound CRUD for a plain table, `.sql` procedure files for logic that belongs
in the database — exposed as synthetic handlers through the same dispatch as everything else — and
TypeScript handlers when the logic outgrows SQL. The old question, "why not store procedures for
everything?", was a warning that hand-written procedures are hard to test, version and refactor. It
was never a rejection of the database doing the work.

Multi-crud removes the reason for the warning rather than overriding it. Nobody writes the procedure
for the data integrity aggregate by hand: schema sync derives it from the model and table
declarations, and the rules it enforces (keys, foreign key, scope, audit) live once in the
generator. Hand-written procedures remain for logic that is genuinely bespoke.

## Why knex is the interesting part

The tempting way to get here would be a MySQL procedure template, copied and edited per model — and
then a second copy for the next database. That is exactly the maintenance problem the schema layer
was built to avoid.

Knex is already the adapter's query builder and schema abstraction, so the procedure builder uses
the same vocabulary. It records ordinary knex query builders the way a `knex.transaction(trx => …)`
callback receives a scoped builder, compiles each recorded operation with `toSQL()`, inlines its
bindings as safe SQL literals (a `CREATE PROCEDURE` body cannot carry `?` markers), and emits one
deterministic `CREATE PROCEDURE` wrapped in a transaction and an error handler. The model generator
resolves tables and columns from the collected `meta/type/schema.ts` definitions and builds its
chain through that same builder.

Today the generated procedure body is still MySQL-specific: `JSON_TABLE`, `SIGNAL`, `FROM_BASE64`
and procedure DDL are MySQL's answers, and the generator emits them. The change that matters is that
they are generated from declarations through the builder rather than copied by hand per model. The
model resolution and payload contract are shared, so a second database becomes a dialect backend
that renders those dialect-specific parts — not a second hand-maintained procedure for every model.

## What it buys, and what is still ahead

| Working today                                                                              | Next                                                                                                  |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| One call and one transaction for the main table and its related tables                     | More operations: `remove`, `find`/`report`, `scan`, `merge` and bulk methods                          |
| Keys, foreign keys, row scope and audit columns handled once in the generated procedure    | Richer shapes: composite keys, several foreign keys per detail, keyed-by-PK maps, nested details      |
| Deterministic `.sql` artifact tracked beside the model and synced only when it differs     | Better error handling: typed domain errors, per-row validation results, preserved SQL state and errno |
| Opt-in per model with a verified fallback to the inline path when the procedure is missing | More dialects through a knex-backed dialect layer (PostgreSQL, MSSQL, SQLite)                         |
| Golden SQL tests and a real-MySQL round trip covering generation, execution and rollback   | Cross-realm atomicity; shared preparation path with the profile helper; drift checks and hot reload   |

The audit-column work (issue 479) shows the direction clearly. It added four automatic columns to a
table with one declaration and taught the generic write path to fill them; multi-crud now does the
same from the generated procedure, with no page code involved. Every future convention — a version
column for optimistic concurrency, a soft-delete marker, a procedure drift check — can follow the
same route.

The current scope is deliberately narrow: one main table, a single-column key per table, one foreign
key per detail, `get`/`add`/`edit` only, and no cross-realm writes inside the transaction. The
athlete's party write stays outside the sport transaction for now. Those are boundaries, not
surprises; the foundation is in place to move them one at a time.

## Where to read more

- [What multi-crud is](/docs/concepts/multi-crud) — the pattern in one page
- [How to declare and use it](/docs/patterns/multi-crud) — the declaration, envelopes, validation
  and generated procedure reference
- [Why it is shaped this way](/docs/rationale/multi-crud) — the trade-offs and the follow-up map
