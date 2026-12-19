# Why the CI report is one document

A monorepo of forty packages that each report their own test results produces the failure mode every
CI system eventually reaches: a green check nobody trusts, a wall of per-package logs, and a
question at the end of it — "is this failure new?" — that no single artefact can answer. The build
is slow because it is thorough, and the thoroughness is invisible because nobody reads four
gigabytes of logs.

The decision this page records is that **the run summary and the pull-request comment are the same
document**. `ci-report.md` is written once per run, published as an artefact and used verbatim as
the comment. There is no summary that summarises the summary, nothing to reconcile when the two
disagree, and nothing a reviewer has to read twice.

The path that decision produces, from a push to the answer somebody looking at a red build actually
wants — which test failed, and why:

<ArchifyDiagram
    slug="blong-ci"
    title="A CI run and the evidence it leaves"
    height="700px"
    posterLight={require('../concepts/img/diagrams/blong-ci-light.png').default}
    posterDark={require('../concepts/img/diagrams/blong-ci-dark.png').default}
/>

## One row per package, and the delta in the same cell

The report's core is a table with one row per test package. Its shape follows from a rule that
sounds like a detail and is not: **the change against the base branch lives in the same cell as the
value it changed.** A count is `10 (+2)`; a duration is `1m 05s (+5.0s)`; coverage is
`🔴 25% (-5.0pp)`. No column is needed for "what changed", so the reader compares nothing: a
regression is the number with a minus sign beside it, in the place the number already is.

Directly under the header is a bold **Total** row that sums the test counts, test time (with its
baseline delta and any material time spent outside the tests), coverage with its delta mark and the
memory columns across every package and the repository-level memory scope. The prose above the
table therefore keeps only what has no column: the package count and build number, the runner
split, missing or silent package warnings, skipped and todo tests, and failure attribution.

| Package   | Result | Passed | Failed | Flaky | Not run | Total        | Duration                           | Coverage               | Todo    | Friction | Decision | FAQ   | Report     |
| --------- | ------ | ------ | ------ | ----- | ------- | ------------ | ---------------------------------- | ---------------------- | ------- | -------- | -------- | ----- | ---------- |
| **Total** | ❌     | **26** | **3**  | **1** | **2**   | **32 (+12)** | **47s (+1m 28s outside)**          | **🟢 44.3% (+11.0pp)** | **3/5** | **4/9**  | **6/8**  | **1** | —          |
| fake-fail | ❌     | 8      | 2      | 0     | —       | 10 (+2)      | 20s (+5.2s) ⏱️ logs in… 11s        | 🔴 25% (-5.0pp)        | —       | 3/6      | 3/3      | —     | `[report]` |
| (root)    | —      | —      | —      | —     | —       | —            | —                                  | —                      | 2/3     | 1/2      | 1/2      | 1     | —          |

(Those rows are the fixture's output — `npm run report:local` in `test/blong-ci-report` — shortened
only in the width of the slowest test's name and the report link.)

The columns that carry decisions rather than counts:

- **Result** — one icon per package, worst-status wins, and `⚠️` for a package that passed _with_
  flaky tests, so a suite that survives by retrying is not reported as healthy.
- **Coverage** — against the committed baseline, with a mark for a regression beyond one percentage
  point, and nothing when a package did not measure coverage this run.
- **Not run** — `skipped + todo`, emitted only when some package has one, because a suite that
  silently skipped half its tests is a green that must not look like the others.
- **Duration** — the run's total, the change, and the slowest single test's name, which is the one
  piece of information that makes "the build got slower" actionable.
- **Memory** — `Todo`, `Friction`, `Decision` and `FAQ` columns, emitted only when the checkout has
  memory data: `open/total` for todos and frictions, `active/total` for decisions, and the answered
  count for FAQs. A kind with no entries in a scope shows `—`. Repository-level memory
  (`.github/memory/`) gets a `(root)` row after the package rows and is included in the **Total**
  row, which keeps the totals true to `blong-dev memory summary`; the counts are read from the
  checkout so the report renders the same locally and in CI.
- **Report** — a link to the published detail, predicted from the reporting base rather than patched
  in afterwards, so the document is complete before anything is published.

## Three runners, one contract

The monorepo does not agree on a test runner, and that is deliberate: tap for the framework
packages, Playwright with Allure for the browser suites, vitest for `blong-browser`, jest for the
Storybook leg beside tap in `tools/blong-log`. What they agree on is the **contract** — a
per-package slice in `.ci-report/` — which each adapter writes:

| Runner              | Adapter                                                          | Who writes it          |
| ------------------- | ---------------------------------------------------------------- | ---------------------- |
| tap                 | `core/blong-lib/ci/report/tapReport.ts`                          | `blong-dev test`       |
| Playwright + Allure | `core/blong-lib/ci/report/allurePublish.ts`                      | `blong-dev playwright` |
| vitest              | `tools/blong-dev/src/report/vitestReport.ts` (`report vitest`)   | the package itself     |
| jest + Storybook    | `tools/blong-dev/src/report/vitestReport.ts` (`report jest`)     | `tools/blong-log`      |

Aggregation is then a sum over slices, not a runner-specific reader, which is the property that
keeps a new package cheap: choose a runner, wire its adapter, and the report learns nothing new. The
coverage half of this story — how the three runners' line data is merged — belongs to
[code coverage](../concepts/code-coverage.md).

## One page plus one shared bundle

Allure renders a "single-file" report by inlining its whole application into the page: about 3.5 MB
of a 4.8 MB document. That bundle is byte-for-byte identical in every report built by one Allure
version — only the report data changes per run — so `blong-dev` patches the page after Allure writes
it. The bundle becomes a content-addressed file (`allure-main-<hash>.js`), and the pages reference
one copy of it: the CI workflow sets `BLONG_ALLURE_MAIN_URL=../../../_assets/allure` and
`BLONG_ALLURE_MAIN_DIR=_assets/allure`, so every package writes the bundle into that one directory
and every page, from any tool and any run, loads the same URL three levels up at the site root. The
reports repository therefore stores one file instead of a multi-megabyte copy per package, and a
browser downloads and caches it once for all reports. A run without those variables keeps the file
beside the page, which is what makes a locally opened report self-contained. Upstream declined the
change that would have done this inside Allure itself
([allure3#353](https://github.com/allure-framework/allure3/pull/353)).

Allure's template also embeds a Google Analytics tag for its own property, and its plugin offers no
option to change or drop it. The same patch step rewrites that tag: `BLONG_ALLURE_GA_ID` points the
report at another measurement ID, and `BLONG_ALLURE_GA_ID=off` removes the analytics scripts, so an
internal report is not counted anywhere it was not meant to be. Unset — the default — the page keeps
the tag Allure wrote.

## History, provenance, and the question "is this new?"

A failure is only useful if the reader can tell whether it predates the branch, so each failing test
is characterised against the base branch's history:

| Provenance     | Meaning                                                    |
| -------------- | ---------------------------------------------------------- |
| `new`          | green on the base branch, red here — the branch broke it   |
| `recurring`    | already failing on the base — not this branch's doing      |
| `intermittent` | it has passed and failed before — flaky, and now it counts |

The history comes from `.github/history.jsonl`, which is _rebuilt_ per run from the per-package
slices rather than appended to, so a rebase cannot leave two histories interleaved. The baseline
numbers — totals, duration, coverage — live in `.github/metrics.json`, which is what the deltas are
computed against.

When a run is red, a **failure bundle** is published beside the report: an HTML index, the failing
tests as JSON and markdown, and the traces. It is built only for a red run and the previous bundle
is removed first, so a green build cannot leave a stale bundle behind for someone to debug months
later.

One absence is named rather than left to be inferred. The table can only carry the packages that
reported, and Rush skips the dependents of a project that failed — so a suite that died before it
could report, and one that never started, both look like silence. When the test step's own outcome
is a failure the report therefore lists every package that has a `ci-test` script and no slice for
the run, and tells the two apart by what Rush recorded of it: the command ran and stopped, or it
never ran at all. The gate is the step's outcome, passed in as `CI_TESTS_OUTCOME`, because a green
run cannot contain a skipped project — the skip is what a failure causes.

Flaky tests are surfaced rather than averaged away. They are counted in their own column, marked in
the result icon, listed as `🟡 flaky` in the failures table, and separated inside the bundle —
because the alternative, one passing count with the retries hidden inside it, is a build whose
health nobody can measure. The rerun and selective-failure diagnostics that would make them cheaper
to triage are described in [test rerun diagnostics](./test-rerun-diagnostics.md) and are **not
implemented** — that page is a design, and this one is a description of something that runs.

## What this repository can and cannot prove

The aggregation, the rendering, the metrics and the history are in this repository, with their tests
(`tools/blong-dev/src/report/*.test.ts`) and a local fixture that builds a complete report without
CI (`npm run report:local` in `test/blong-ci-report`, which is the invocation to use when changing
the contract). The workflow that **posts** the document as a pull-request comment lives in the
shared reusable workflow this repository calls, so the posting itself is out of sight from here: the
contract it consumes is `ci-report.md`, and that is the part this repository owns.
