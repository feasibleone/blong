# Code Coverage

Code coverage measures which lines, branches, and functions of the source code are exercised during
test execution. Blong uses V8's built-in coverage mechanism (via `c8`) to collect coverage data from
several packages across the monorepo and produce a single unified report.

## How Coverage Is Collected

Blong collects coverage at two levels:

1. **Server-side (tap tests)** — unit and integration tests that exercise the backend (handlers,
   orchestrators, adapters) directly through the JSON-RPC layer.
2. **Full-stack (Playwright tests)** — browser tests that exercise both the server backend and the
   client-side React UI through a real browser.

Both mechanisms produce coverage data in V8's native coverage format, which is then aggregated by
`c8` into a single `lcov.info` file and text report.

## Server-Side Coverage (tap)

The server-side coverage pipeline works as follows:

```mermaid
flowchart LR
    subgraph tap["tap (each package)"]
        testFiles["*.test.ts"]
        tapRun["tap run\n--coverage"]
        v8Files["V8 coverage JSON\n.tap/coverage/*.json"]
    end
    subgraph playwrightPW["Playwright --coverage"]
        server["blong server\n(NODE_V8_COVERAGE)"]
        browser["browser JS\n(page.coverage)"]
        pwFiles["pw-*.json\nV8 coverage files"]
    end
    subgraph c8["c8 (aggregation)"]
        merge["Copy all coverage\nfiles to single dir"]
        c8Report["c8 report\n--temp-directory"]
        lcov["lcov.info\ntext report"]
    end
    testFiles --> tapRun --> v8Files
    server --> pwFiles
    browser --> pwFiles
    v8Files --> merge --> c8Report --> lcov
    pwFiles --> merge
```

Each package that contributes to coverage runs `blong-dev test`, which wraps `tap` with:

```bash
--allow-incomplete-coverage --coverage-report=none --timeout=180
```

The timeout is raised from tap's 30s default because an integration entry point loads both platforms
before its first test (measured at 13.5s of a ~26s file in `realm/blong-access`), which a cold CI
runner can push past 30s — reported as `✖ timeout!` with no failing test. An explicit `--timeout` in
the invocation wins over it.

This tells tap to collect V8 coverage (which it does by default via `@tapjs/processinfo`) but skip
generating its own report. The raw V8 coverage JSON files land in `.tap/coverage/` within each
package's directory.

### Coverage Aggregation Script

The aggregation is orchestrated by `core/blong-gogo/run-coverage.sh`, invoked through the
`ci-coverage` Rush command. It:

1. **Stages a clean merge dir** — `core/blong-gogo/.tap/coverage-merge` is wiped and rebuilt on
   every run, so stale coverage can never distort the aggregated report.
2. **Merges raw V8 coverage JSON** — copies every `*.json` from each configured package's
   `.tap/coverage/` (tap + Playwright), prefixed by package name.
3. **Chooses which packages contribute** — the default set is the 46 maintained packages that
   exercise the framework, including `blong-gogo`, `framework` (`test/framework`),
   `blong-int-adapter`, `blong-int-sql`, `blong-sim-api`, `blong-sim-tcp`, `blong-int-kustomize`,
   the realms (`blong-agent`, `blong-chat`, `blong-kustomize`, `blong-core`, `blong-party`,
   `blong-access`, …), `config-hot-reload`, the demo/suite packages and the tooling packages.
   The package map resolves `blong-core` to `realm/blong-core`; the removed `semantic-log` entry is
   gone rather than pointing at a missing folder. Each package in the set adds its own
   `--include "$rel/**/*.ts"` glob to the `c8 report` call. Set `COVERAGE_PACKAGES`
   (space-separated short names) to override, e.g.
   `COVERAGE_PACKAGES="blong-gogo framework blong-int-adapter"`.
4. **Refuses an incomplete merge** — every package whose `.tap/coverage/*.json` references
   `blong-gogo/src` must be in the merge set; otherwise the script exits non-zero naming the
   unmerged package directories (`COVERAGE_ALLOW_UNMERGED_CONTRIBUTORS=1` turns that into a
   warning). Packages are never silently skipped when they contribute gogo coverage.
5. **Unifies on istanbul coverage maps** — `c8` converts the server V8 coverage to an istanbul map
   (`--reporter json`), which is merged with blong-browser's vitest `coverage/coverage-final.json`
   by `mergeCoverage.mjs`. This matters because `c8` cannot read istanbul maps (it would report
   vitest coverage as 0%); merging at the istanbul level keeps the real browser hits.
6. **Renders `coverage/lcov.info`, `coverage/coverage-summary.json` and `coverage/lcov-report/`**
   with istanbul from the repository root, so paths stay correct for the deployed report.
7. **Guards the output** — fails loudly when no coverage JSON is found, or when the report would
   contain no `core/blong-gogo` coverage (override with `COVERAGE_ALLOW_NO_GOGO=1`), so a misleading
   browser-only report can never be produced silently.

To add a new test package to the report, add its short name to the default list and its folder to
`pkg_path` in `core/blong-gogo/run-coverage.sh`, make sure its `ci-test` produces
`.tap/coverage/*.json`, and run `blong-dev test` then `./core/blong-gogo/run-coverage.sh`. The
contributor guard will tell you if a package still contributes gogo hits without being listed.

### Current Baselines

- **Unit-only `core/blong-gogo`** (2026-12-22, commit `3fdb9c02`): 2,880 pass, 6 skip, 60.58%
  statements/lines.
- **Merged** (same run, 42 contributor packages): 61.69% overall statements/lines; **69.63% lines**
  for `core/blong-gogo/src` (32,540 / 46,730). The plan target is at least 75% merged lines for
  `core/blong-gogo`.

The resulting `coverage/lcov.info` is consumed by GitHub Actions to post coverage summaries on pull
requests. `c8` must run from the repository root so the `lcov.info` paths are correct.

### Why Not `--coverage-map`

Passing `--coverage-map` with TypeScript paths causes tap to exit 1 with "No coverage generated"
because `tsx` compiles files in-memory and the V8 coverage data does not match the original `.ts`
file paths. The separate c8 step handles this correctly.

### Rush Integration

The `ci-coverage` bulk command is defined in `common/config/rush/command-line.json`:

```json
{
    "commandKind": "bulk",
    "name": "ci-coverage",
    "summary": "Run code coverage reports",
    "ignoreMissingScript": true,
    ...
}
```

Only `@feasibleone/blong-gogo` implements this script in its `package.json`:

```json
"ci-coverage": "./run-coverage.sh"
```

In CI, `rush ci-coverage` runs after `rush ci-test` completes, so all test coverage data is
available before aggregation.

## Full-Stack Coverage (Playwright)

Playwright tests collect coverage from both the server and browser simultaneously:

- **Server-side**: The `blong-dev playwright --coverage` command sets `NODE_V8_COVERAGE` so the
  blong server process writes V8 coverage on exit. Coverage files are written to
  `.playwright/coverage/v8/` within the suite directory.
- **Browser-side**: The `@feasibleone/blong-browser/playwright` test object includes an automatic
  coverage fixture that uses Playwright's `page.coverage.startJSCoverage()` API. Browser scripts
  served by Vite are mapped back to filesystem paths and written as V8 coverage JSON files.
- **Aggregation**: After tests complete, both sets of coverage files are copied with a `pw-` prefix
  into `core/blong-gogo/.tap/coverage/`, where they are included in the unified `c8 report`
  aggregation.

See the [Playwright code coverage pattern](../patterns/playwright.md#code-coverage) for the full
pattern reference including setup instructions, the URL-to-file mapping mechanism, and CI
integration details.

## Key Constraints

- `c8` must run from the repository root so path mappings in `lcov.info` are correct for subsequent
  GitHub Actions steps.
- Use `-o <path>` (not `--reports-directory`) for the output directory.
- Coverage data must be on disk **before** `c8 report` runs — the tap-produced `.tap/coverage/`
  files must exist and be merged into a single temp directory.
