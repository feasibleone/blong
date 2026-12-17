# FAQ — realm/blong-sport

Questions asked of the semantic index, the answer found and the evidence behind it. Entries here
concern `realm/blong-sport`; anything cross-cutting belongs in the repository-root memory.

## Open

## Answered

### Q-010 — Schema table creation order realms children?

> _2026-12-12 · realm/blong-sport · answered · sha256:96ea67547af3_

Asked: 2026-12-12 — "schema table creation order realms children"

Answer: Today `config.schema.tables` is one flat map across every realm, and `ready()` in
`core/blong-gogo/src/adapter/server/knex.ts` sorts all of it by the numeric `order`, so each realm
has to pick a globally unique band (core 1, access 200+, party 300+, sport 400+). The constraint
pass is why the order matters at all: it walks the tables in the same order, and an FK applied
before its target's PK fails with 'Missing index for constraint in the referenced table' — the cost
recorded in F-582. The realm-to-table provenance is lost in the merge, which is what the plan now
being written (realm-local `order`, realm rank from the suite's children) has to restore - @@D-1176.

Evidence: @@D-568 (0.737) @@D-344 (0.736) @@F-194 (0.729) @@D-439 (0.714) @@F-421 (0.713) @@D-224
(0.709) @@D-579 (0.691)

Certainty: 0.85

Confirmed: yes — read knex.ts ready() table sort and attachHandlers config merge, the realm db.ts
declarations, and F-582
