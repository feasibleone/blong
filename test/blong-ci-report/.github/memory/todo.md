# Todo — test/blong-ci-report

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`test/blong-ci-report`; anything cross-cutting belongs in the repository-root memory.

## Open

## Done

### T-1212 — Escape the trace path correctly in the CI report test regex

> _2026-12-17 · test/blong-ci-report · done · sha256:c56beb34c2e3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix `js/incomplete-sanitization` at `test/blong-ci-report/index.test.ts:680`. Replace
`TRACE_FILE.replace(/\./g, '\\.')` with a local `escapeRegExp` that escapes backslashes first and
then regex metacharacters (or assert against escaped text without a dynamic regex). Keep the
published Playwright trace link expectation.

- verify: `cd test/blong-ci-report && blong-dev test --jobs=1`

Added local escapeRegExp escaping backslashes and metacharacters; ci-report tests pass.

### T-1374 — Extend the CI report fixture and tests for memory columns and the totals row

> _2026-12-19 · test/blong-ci-report · done · sha256:e1be01376983_

Planned in [the plan](https://github.com/feasibleone/blong/issues/561).

Add `.github/memory/` and a package memory file to `createFixtureWorkspace`, then update
`test/blong-ci-report/index.test.ts` to assert the memory columns (`open/total`, `active/total`,
FAQ, `—` for empty kinds), the `(root)` row, the bold totals row with deltas and outside-test time,
the trimmed prose (no repeated counts, no `vs last merged main` line), and the absence of memory
columns when a checkout has no memory files. Run `npm run report:local` to inspect the rendered
table.

- verify: `cd test/blong-ci-report && blong-dev test && npm run report:local`

Added root and package memory files to createFixtureWorkspace and updated CI report tests for memory
columns, (root) row, totals row, trimmed prose and absent columns; blong-ci-report tests and
report:local pass.
