# Rationale — realm/blong-sport

The problem a plan starts from and the design intent behind it, kept after the plan is released.
Entries here concern `realm/blong-sport`; anything cross-cutting belongs in the repository-root
memory.

## Planned

### R-019 — Multi-crud phase 3 — generated MySQL stored procedures for generic knex multi-crud

> _2026-12-18 · realm/blong-sport · planned · sha256:fbdbd10c92d3_

**The problem.** Phase 2 proved multi-crud persistence for `sport.athlete` in a specialized profile
helper that opens a knex transaction and issues individual queries. Every other model with a
verified `details` declaration still has no generic multi-crud persistence, and the phase-1/2
contract (chained writes, envelope processing, metadata/data resultset pairs, reserved error
resultset) was never implemented in the knex adapter or the database. There is also no knex way to
chain query builders into one stored procedure, no model-driven procedure generation during
migration, and no tracked `.sql` artifact of what the database receives.

**What we are building.** Four layers that meet at the existing aggregate contract:

Planned in [#555](https://github.com/feasibleone/blong/issues/555).

## Implemented
