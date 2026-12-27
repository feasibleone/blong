# Todo — realm/blong-test

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`realm/blong-test`; anything cross-cutting belongs in the repository-root memory.

## Open

## Done

### T-1690 — blong-test still depends on private blong-browser

> _2026-12-27 · realm/blong-test · done · sha256:dda070c8ff14_

`realm/blong-test` lists `@feasibleone/blong-browser` in `dependencies`, and that package is still
marked private, so the next release publish of `blong-test` will fail with the same pnpm 12 error
that `@feasibleone/blong-gogo` hit for `blong-config` and `blong-mock`. Decide whether
`blong-browser` loses its private flag the same way or whether `blong-test` reaches it another way,
then confirm with `rush-pnpm pack` in `realm/blong-test`. The same check applies to any package that
adds a private workspace package to `dependencies`.

Removed "private" from core/blong-browser/package.json; rush-pnpm pack and publish --dry-run in
realm/blong-test now pass, and no publishable package lists a private workspace package in
dependencies.
