# Todo — core/blong-lint

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`core/blong-lint`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-143 — A lint run that skips a tool must not look like a pass

> _2026-09-24 · core/blong-lint · open · sha256:66e3814afdfe_

Make a lint run say what it did not check. Two silent gaps, one cause: lintCollect gates tsc and
eslint on the current working directory (hasTsConfig(cwd), hasEslintConfig(cwd)) and prints only the
tools that ran, so a run from the repository root checks spelling and markdown, exits 0, and looks
like a pass; and ten packages ship no eslint config at all (core/blong-allure, core/blong-mle,
core/blong-template, core/config-hot-reload, realm/blong-access, realm/blong-access-mock,
realm/blong-core, realm/blong-gateway, demo/handler-test-poc, tools/blong-dev), so their ci-lint
never runs eslint either. Discover the tools from the packages the named files belong to, or print a
line naming the skipped tools and why; then decide whether the ten packages get the two-line config
that the others point at tools/eslint/config.mjs with, which will surface whatever eslint has been
missing there. See the friction on the file-scoped run that hid two type errors in a file I had just
edited.

Half of this landed with the earlier lint work: lintCli now refuses an unknown option, a path that
does not exist, and a run in which no tool read any named path, and it names every path it was
given. What remains is the whole-package side — the hasTsConfig/hasEslintConfig gating above still
skips a tool in silence — so this entry stays open for that half only.

## Done

### T-1201 — Make blong-lint markdownlint line parser linear

> _2026-12-17 · core/blong-lint · done · sha256:446805e4e687_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix `js/polynomial-redos` at `core/blong-lint/index.ts` line 355 by replacing `MARKDOWNLINT_LINE`'s
ambiguous whitespace/field expression with split/linear field parsing, preserving the reported
file/line/rule/message columns. Add long tab-separated and malformed lines to the lint tests.

- verify: `cd core/blong-lint && npm test`

Replaced markdownlint line regex with linear field parser; blong-lint tests pass.
