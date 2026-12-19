# Todo — tools/blong-ttk

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`tools/blong-ttk`; anything cross-cutting belongs in the repository-root memory.

## Open

## Done

### T-1213 — Escape backslashes and convert regexes safely in blong-ttk emitter

> _2026-12-17 · tools/blong-ttk · done · sha256:a6ebaf75d293_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix `js/incomplete-sanitization` at `tools/blong-ttk/library/emitter.ts:146` and the 2
`js/polynomial-redos` findings at lines 176-177 and 192-193. Escape backslashes before backticks in
template literals (escape the original value before placeholder substitution so generated
`${inputs.X}` stays intact). Replace the `pm.environment.set` and `expect(...)` conversion regexes
with linear delimited parsing that handles nested parentheses and does not backtrack. Add escaping
and long-input cases to `tools/blong-ttk/migration.test.ts` and `index.test.ts`.

- verify: `cd tools/blong-ttk && blong-dev test`

Escaped backslashes before template substitution and rewrote script/assertion conversion as linear
paren parsers; ttk tests pass.

### T-1214 — Escape quotes and backslashes in ttk rule converter values

> _2026-12-17 · tools/blong-ttk · done · sha256:aed73e13c56e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix `js/incomplete-sanitization` at
`tools/blong-ttk/migrate/orchestrator/migrate/migrateMigrateRuleConvert.ts:218` by escaping
backslashes before double quotes (or by using `JSON.stringify(value)` where quoting is required) so
values containing backslashes round-trip. Add a converter test for a value with backslashes, quotes
and YAML-special characters.

- verify: `cd tools/blong-ttk && blong-dev test`

Used JSON.stringify for YAML-special rule values and added round-trip test; ttk tests pass.
