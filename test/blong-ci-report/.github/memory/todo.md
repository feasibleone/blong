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
