# Todo — core/blong-kopi

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`core/blong-kopi`; anything cross-cutting belongs in the repository-root memory.

## Open

## Done

### T-1044 — Teach the bands in the kopi db template

> _2026-12-12 · core/blong-kopi · done · sha256:8c97ba2c9ab2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

`core/blong-kopi/meta/db/db.ts` declares `'$subject.$object': 1` and `'$subject.line': 2`; a new
realm should learn the rule from it, so make them 350 (`$object` has no foreign key) and 360 (`line`
references `$object`), and extend the header comment: numbers are local and banded, a number repeats
between tables that do not relate, the suite's children decide the order between realms, and a realm
that references another is listed after it.

- verify: `blong-dev lint --files meta/db/db.ts` from core/blong-kopi

kopi template declares 350 and 360 and its header teaches the band and children-order rule.
