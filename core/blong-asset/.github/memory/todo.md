# Todo — core/blong-asset

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`core/blong-asset`; anything cross-cutting belongs in the repository-root memory.

## Open

## Done

### T-1199 — Make blong-asset path trimming linear

> _2026-12-17 · core/blong-asset · done · sha256:55ca5656fa0e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix `js/polynomial-redos` at `core/blong-asset/src/paths.ts` line 79 by replacing `/^\/+|\/+$/g`
with a linear leading/trailing slash strip. Extend `src/paths.test.ts` with long slash runs and
relative `..` paths.

- verify: `cd core/blong-asset && blong-dev test`

Replaced asset path slash trim regex with linear loop; blong-asset tests pass.
