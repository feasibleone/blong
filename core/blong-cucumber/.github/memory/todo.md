# Todo — core/blong-cucumber

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`core/blong-cucumber`; anything cross-cutting belongs in the repository-root memory.

## Open

## Done

### T-1200 — Make blong-cucumber gherkin placeholder substitution linear

> _2026-12-17 · core/blong-cucumber · done · sha256:90de248f88bc_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix `js/polynomial-redos` at `core/blong-cucumber/library/parseGherkin.ts` line 108 (`<([^>]+)>`)
with a single-pass scanner that replaces balanced `<...>` keys without nested quantifiers. Keep
unknown placeholders unchanged; add long `<`/`<=` repetition cases to the package test suite.

- verify: `cd core/blong-cucumber && blong-dev test`

Replaced gherkin placeholder regex with linear scanner and added long placeholder outline; cucumber
tests pass.
