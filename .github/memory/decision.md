# Decisions

Decisions that were taken, with the reasoning the code does not show. Cross-cutting entries only:
anything specific to one package belongs in that package's `.github/memory/decision.md`.

## Active

### D-030 — Each realm owns its RBAC merge file under meta/dbTest

> _2026-08-23 · cross-cutting · active · sha256:a25fb1b50696_

Commander-specific RBAC (the `commanderAdmin` capability plus the `Admin` role's grant) moved OUT of
`core/blong-access/meta/dbTest/accessAuthorizationMerge.yaml` into the commander realm's own
`meta/dbTest/commander-accessAuthorizationMerge.yaml`; the access file keeps only access-realm RBAC
(testAdmin/Admin, `accessModelAdmin`, `loginCapability`, …). `commanderAdmin` had never been in a
committed version of the access file — it was an uncommitted working-tree addition — so removing it
returned that file to its committed state.

### D-031 — The mongosh liveness probe crash-looped the dev MongoDB pod

> _2026-08-23 · ci · active · sha256:6e5688121395_

The dev integration MongoDB pod crash-looped even though `mongod` was healthy: the `mongosh` exec
liveness probe (Node 16 startup plus connect) exceeded its 10-second timeout.
`test/integration/mongodb-deployment.yaml` now uses a `tcpSocket` probe on 27017 with a 512Mi memory
limit, and the pod is stable with 0 restarts. It is unrelated to the RBAC work it was found next to,
but it blocked it.

### D-051 — The deploy snapshot is regenerated, not deprecated

> _2026-08-18 · cross-cutting · active · sha256:e9772098d7b3_

`common/deploy/` is a generated, gitignored artifact used by the Docker build, so it was refreshed
with `rush deploy --overwrite` rather than annotated with ephemeral deprecation notes inside it.
`kopi.ts` now matches `core/` and `blong-kopi` is v1.9.0.

### D-052 — The eval harness globs were fixed beyond the rubric

> _2026-08-18 · cross-cutting · active · sha256:7301a09649e1_

Besides renaming `invoicing` to `invoice`, `plans/realm-eval/run.mjs` needed two fixes the rubric
did not ask for: `globToRegExp` did not match `**/` against zero directories, and `anyFile` had a
string-includes bug. Without them the "fixed items" (suite wiring and the like) could not score at
all, so they were fixed inside the change.

### D-068 — CI waits for real MySQL readiness and dumps diagnostics on failure

> _2026-08-21 · ci · active · sha256:3bbb7880bb08_

`test/integration/wait.sh` now waits for real MySQL readiness (`mysqladmin ping` plus a
`blong-admin SELECT 1`) instead of just a listening port, fixing the cold-start race behind
`test/blong-suite`'s "Process from config.webServer was not able to start". On failure a repo-owned
script, `test/integration/ci-diagnostics.sh`, dumps k8s and MySQL state: the shared
`feasibleone/actions` rush workflow detects the script in its `setup` "Config check" step and, only
when it exists, runs it and uploads a `ci-diagnostics` artifact, which keeps the shared action
repository-agnostic. Verified: `wait.sh` syntax OK and `rush.yaml` valid YAML.

### D-069 — CI metrics deltas compare against the last merged main state

> _2026-09-09 · ci · active · sha256:282c69a7958f_

Baseline storage is option B, a committed file updated by a main-side updater:
`.github/metrics.json` is committed on main and a reusable `update-metrics.yaml` folds the merged
PR's run snapshot into it, so the PR branch is never mutated and no build is re-triggered and no
required check goes stale. A delta therefore means "versus the last merged main state" and the
baseline only advances when a green PR merges. The report renders an aggregate line plus per-package
columns (tests count delta and coverage percentage-point delta); the committed file holds the latest
snapshot as the baseline plus a `history` array of the last ~10 merged runs, newest first. The
schema is metric-agnostic at the aggregate level (v1 covers only tests and coverage), so a future
metric adds a field and a small delta reducer in the same renderer. Everything (parse, baseline
diff, snapshot write, render) lives in the single `render-ci.mjs` embedded in `rush.yaml`'s "Render
CI summary" step, the `metrics.json` snapshot is uploaded as the `metrics` artifact, and the first
run with no baseline renders exactly as before. Keying conventions to keep: top-level
`coverage.lines = {hit, found}` and NOT `{hit, total}` (a renderer bug read `.total` and silently
produced null deltas), and per-package `packages[<name>].coverage = {linesHit, linesTotal}`. blong's
`release.yaml` gained an `update-metrics` job calling the reusable workflow at `@main` with
`RELEASE_PLEASE_TOKEN`.

### D-070 — Complex CI steps became composite actions in the actions repo

> _2026-09-09 · ci · active · sha256:9bf0ba09aa06_

The shared `rush.yaml` is a REUSABLE workflow consumed with `uses: …@main`, so it runs in the
CALLER's checkout and a plain `run: node scripts/x.mjs` from the actions repo would not resolve.
That had pushed logic into giant bash blocks and heredocs embedded in YAML, which are hard to lint,
test and diff and are full of quoting hazards. The two genuinely complex blocks became composite
actions committed in the actions repo and invoked as
`uses: feasibleone/actions/.github/actions/<name>@main` (GitHub clones the actions repo into
`${{ github.action_path }}` at runtime): `render-ci` (report parse, baseline diff, metrics snapshot,
step summary — dependency-free `.mjs`) and `deploy-report` (gh-pages publish: clone and init, copy,
prune numeric run directories, regenerate index.html, force push, resolve the pages URL).
Conventions that must hold: actions are dependency-free plain node with no `@actions/*` and no build
step; composite steps use `shell: bash` and `run: node "${{ github.action_path }}/index.mjs"`;
inputs flow through an explicit `env: INPUT_*:` mapping; outputs are appended to `$GITHUB_OUTPUT`
and declared under the action's `outputs:`; and all filesystem work is anchored to
`$GITHUB_WORKSPACE` by `process.chdir` or `join(workspace, …)`. `publish-report` gained a `- *node`
setup step so Node is guaranteed on PATH. Deferred: the remaining small bash (Assemble comment, List
reports, Config check, List Dockerfiles). Consumers stay pinned to `rush.yaml@main`, so these
actions are exercised only after merging to the actions repo's main.

### D-071 — Packages are grouped into six category folders

> _2026-09-12 · cross-cutting · active · sha256:1fff17612e20_

The repository was reorganised into `core/`, `realm/`, `suite/`, `demo/`, `test/` and `tools/` so
that search and discovery stay focused, with every package at depth 2 (`category/package`) keeping
relative paths such as `../../common/...` identical everywhere. Scope choice: only packages under
`core/` were relocated — `ext/rest-fs`, `docs/blong` and the gitignored `dev/` stayed put, even
though `ext/rest-fs` is dev tooling that would fit `tools/`, because the shared
`feasibleone/actions` CI workflow and both `.vscode/launch.json` files assume `ext/` exists.
User-confirmed assignments: framework to `core/`, reusable realms to `realm/`, reusable suites to
`suite/`, demonstration realms and suites to `demo/`, framework tests to `test/`, dev tooling to
`tools/`. Explicitly chosen: `config-hot-reload` and `blong-kopi` stay in `core/`; `blong-eip` goes
to `demo/`; `blong-access-mock` and `blong-test` to `realm/`; `blong-sim-api` and `blong-sim-tcp` to
`test/`; `blong-ttk` to `tools/`; `blong-allure`, `blong-chain` and `blong-cucumber` stay in
`core/`. Framework test packages merged into the pre-existing top-level `test/` folder (which also
holds the non-package `test/integration/` k8s manifests) and `@feasibleone/test` was renamed
`test/framework` to avoid `test/test/`. `core/common/chromatic.sh` moved to repo-root
`common/chromatic.sh`, removing the undocumented `core/common` sibling trick, and both consumers now
use `../../common/chromatic.sh`. `tools/blong-graph/tsconfig.json` extended
`core/blong/tsconfig.json`, whose `rootDir: "."` TypeScript resolves relative to the BASE config's
directory, so `rootDir` became `core/blong` and every blong-graph source file fell outside it
(TS6059) with `outDir` pointing at `core/blong/dist` — a pre-existing bug, verified with a minimal
repro, fixed by an explicit `rootDir`/`outDir` override in blong-graph's own config, with a note to
reconsider a standalone tsconfig. Deliberately not rewritten: `plans/**` (~1000 stale references),
`.github/memory/*.md` and the regenerated Docusaurus `docs/blong/build/`. `rush.json`'s `projects`
array was rewritten in place and never reordered, because `blong-browser/src/playwright/config.ts`
derives Playwright ports from each package's index.

### D-072 — The blong-theme skill distils the wood variant's lessons

> _2026-09-12 · skills · active · sha256:9657b14116c4_

After the wood variant was accepted the user asked for a skill so future themes are cheaper, "basing
the instructions on the lessons learned, the decisions and frictions during the wood theme
creation". It is workspace-scoped rather than personal — team knowledge that must roam with the repo
— so it lives in `.github/skills/blong-theme/` and is registered in the `[SKILLS_DELEGATOR]` table
of `copilot-instructions.md`, plus a routing sentence in blong-browser's description and body. It is
named `blong-theme` to match the `blong-<domain>` convention, and its subject is specifically VISUAL
VARIANT LAYERS rather than PrimeReact theme families, with components and pages routed to
blong-browser and Storybook to storybook-v10-setup. It has four reference files rather than one long
SKILL.md, for progressive loading: `design-match` (measurement, verification harnesses, environment
limits), `prime-react-cascade` (v10 layer mechanics, focus, CDP), `textures` (tiling law,
calibration, formats, delivery) and `wood-theme` (the worked example with the measured constants),
while SKILL.md stays 171 lines and carries the guardrails, procedure, variant contract and
definition of done. There is deliberately no `scripts/` directory: the measurement recipes live as
commands inside the references, because shipping executable code that was never run would be worse
than the recipes it replaced. The wood caret decision is codified as binding (guardrail 8: stop
after two failed attempts at a pixel-exact detail, get an explicit product decision, and never
"restore" such a decision) — the most expensive lesson of the session and the likeliest to be undone
by a helpful future agent. The stale `wood.css` header, which still claimed that inlining was
deliberate because Storybook does not rewrite relative `url()`, was corrected in passing so the two
headers cannot contradict each other.

### D-102 — One canonical skills section for the kukum API, not per-skill recipes

> _2026-09-12 · skills · active · sha256:4322a2e4f26d_

`[KUKUM_API]` in `_shared/conventions.md` is the source of truth and the skills link to it instead
of each carrying their own recipe. Verbatim skeletons were kept where they double as "what the API
emits" references rather than deleted, to avoid losing the worked examples while the prose is still
being trimmed.

### D-138 — The kukum docs keep every link inside the docs tree

> _2026-09-12 · docs · active · sha256:0264bc2e8ee4_

The docs site links only within `docs/blong/docs/`; the first draft linked two files outside the
tree (the package README and the blong-handler skill), and no other doc does that while
`docusaurus.config.js` sets `onBrokenLinks: 'throw'`, so an escaping relative link would probably
fail the build. Both became plain code spans, `core/blong-kukum/README.md` and
`.github/skills/blong-handler/SKILL.md`. Doc-to-doc links are relative siblings (`./x.md`,
`../patterns/x.md`), taken from the existing docs rather than the `../../../docs/...` form the
blong-docs skill shows for links from `.github/skills/`. New docs need no sidebar work because
`sidebars.js` is `{type: 'autogenerated', dirName: '.'}`. The full `docusaurus build` was NOT run:
verified instead that every relative link resolves on disk, that the new prose is MDX-safe with no
raw `<` or `{` outside code fences, and that cspell accepts the package README. These are reasoned
but unconfirmed, so run the build before merging if CI gates on it.

### D-156 — Each package's .ci-report directory is the only report contract

> _2026-09-15 · ci · active · sha256:86e835ff3005_

`<pkg>/.ci-report/` holds `report.json`, machine readable, plus a derived `summary.md`, written by
`blong-dev test` for tap through tap's built-in `json` reporter, by `blong-dev playwright` from
Allure results, and by `blong-dev report vitest`. Nothing outside the repository parses runner
output any more, so a consumer only has to read one JSON shape. The old pipeline reported only the
packages that feed the coverage report, the Playwright suites and `blong-browser`, because each
runner wrote a differently shaped `summary.md` that the workflow scraped with a regex, which made
tap-only packages invisible while the test step streamed every project's full output. Reconsider if
a runner appears whose results cannot be expressed as suites and tests.

### D-157 — Report rendering moved into blong-dev and render-ci was deleted

> _2026-09-15 · ci · active · sha256:326dcad021fe_

Rendering now lives in `blong-dev ci-report` and the `render-ci` composite action was deleted rather
than left as a second renderer. The workflow fetches the base-branch baseline, calls the
repository's `rush ci-report` hook and publishes what it produced. The workflow still owns the
surfaces — the action summary, the sticky pull-request comment and the published URLs — because
those only exist after publishing. Reconsider if another repository wants the report without blong's
tooling: the renderer would then have to come back as a shared action.

### D-158 — Metrics and history are rebuilt per run instead of appended

> _2026-09-15 · ci · active · sha256:1e2fd0d0d4bd_

`.github/metrics.json` and `.github/history.jsonl` are written as "base branch plus exactly this
run", so repeated runs of one pull request are idempotent and every run renders its trends against
`main`. `commit-metrics` pushes them onto the pull-request head with the workflow token, whose
pushes do not re-trigger workflows, guards on fork pull requests and on a `chore(metrics)` head
commit, and never fails the job; merging the pull request carries the entry to `main`, and blong's
post-merge `update-metrics` job was removed. A union merge on the JSONL tolerates concurrent pull
requests, with records keyed by run id and de-duplicated on read, and the Allure slice passed to
`allure awesome` is stripped of our package tag so Allure sees its native format.

### D-159 — The failures bundle is one stable URL built for agents

> _2026-09-15 · ci · active · sha256:787f82ae117d_

One `deploy-report` entry with `tool=failures` publishes `index.html`, `failures.json`,
`failures.md` and `traces/` for the failing tests only — real Allure results for Playwright and
synthesized ones for tap and vitest, so one report covers every failure — plus a `latest/` alias
that the `report` job removes again on the next green run. `failures.json` is deliberately
self-sufficient, because an agent is pointed at it instead of reading logs or the Allure HTML.

### D-160 — Unused CI steps were deleted and three placeholder jobs were kept

> _2026-09-15 · ci · active · sha256:ea0d9f44a3fd_

Deleted because nothing consumed them: the gist history sync, the `check-report` JUnit step, which
never had a file to read because the test command never produced one, `--verbose` on the test step,
replaced by a `ci-test-verbose` input, the `run-id` input of `deploy-report`, and the legacy
`allure-report` and `vitest-report` globs. Kept as placeholders, as requested: `reports-repository`,
the docker `changes` and `build` jobs, and the `audit` and `deprecation` jobs, which is why blong's
`command-line.json` still declares `ci-audit` and `ci-deprecation`.

### D-161 — Allure's history file is seeded then appended, one record per run

> _2026-09-15 · ci · active · sha256:8ac9d5f65ab6_

Allure's own history file appends one record per run: `AllureLocalHistory` opens the path in `r+`
and appends, and never rewrites existing lines. That is what makes the seed-then-append trick work —
the runner writes the base-branch slice into `<pkg>/.ci-report/history.jsonl` before calling
`allure awesome`, so the file ends up holding main's runs plus this run, and `ci-report` can then
replace that package's lines wholesale without double-counting. Each record carries every test
result of its run, tens of kilobytes, so the committed file is bounded to `DEFAULT_HISTORY_LIMIT` of
20 runs per package: trend charts only look at recent runs and everyone's checkout pays for the
file.

### D-162 — The tap report trusts the exit code, not the failures counter

> _2026-09-15 · ci · active · sha256:31841d1b96c1_

tap's JSON `failures` field counts skipped tests: `core/semantic-log` reports
`failures: 2, skipped: 2` with zero failing cases and still exits 0, reproducible on a two-skip
file. The old guard that never reported green when tap counted failures therefore turned a green
suite red in CI. A synthetic failure is now recorded only when tap exits non-zero and names no
failing test, and the fallback dump of the raw output tail plus "no report that could be parsed"
triggers only when the JSON is unparseable.

### D-163 — Childless tap subtests count as tests, or realm tests vanish

> _2026-09-15 · ci · active · sha256:bc68e45de970_

The blong runtime nests its realm tests, for example `addGadget`, as subtests that contain no
assertions, so tap records an empty plan (`plan.skipAll` with `ok: true`) while its TAP reporter
still prints `ok N - addGadget` and the JSON carries the subtest's duration. Treating those as "not
a test" silently dropped every realm test from the report: the fixture realm reported 0 total for 11
tests that had run. They count as tests now, and their status stays `passed` because only an
explicit skip or todo marker means a test did not run — tap's own `skipped` counter calls them
skipped, which would have reported thousands of passing realm tests as skipped.

### D-164 — A nested tap run must drop the inherited TAP\_\* environment

> _2026-09-15 · ci · active · sha256:1c571f43e22f_

tap exports its resolved config into the processes it spawns: `TAP_REPORTER`, `TAP_JOBS`, `TAP_CWD`,
`TAP_INCLUDE`, and the child markers `TAP_CHILD_ID` and `TAP_JOB_ID`. `blong-kukum`'s end-to-end
suite runs the fixture realm from inside its own tap process, so the nested tap saw those markers,
decided it was a child of the outer run, and ignored `--reporter=json` entirely — it printed plain
TAP, no report was written, and `TAP_CWD` and `TAP_INCLUDE` pointed at the calling package. `runTap`
now drops every `TAP` and `TAP_*` variable when it detects that it is itself nested, so a nested run
behaves like a standalone one. That is why the kukum end-to-end assertions moved from scraping
`ok N - <name>` out of the console to reading the fixture's structured `.ci-report/report.json`.

### D-165 — Committed metrics and history files are sorted by package key

> _2026-09-15 · ci · active · sha256:569fec36cf1e_

`metrics.json` and `history.jsonl` are both committed and reviewed as diffs, so their order must not
depend on collection order, which is rush folder order; otherwise adding, removing or moving one
package rewrites unrelated lines. `buildMetricsSnapshot` re-inserts the package map in name order
and `rebuildHistory` sorts its records by tag, stably, so a package's own runs keep their order. The
schema is unchanged, so existing baselines keep working.

### D-166 — commit-metrics pushes from a fresh clone of the branch tip

> _2026-09-15 · ci · active · sha256:36096e946080_

Committing in the CI checkout and pushing it means pushing a stale merge commit of the whole
repository, which races with whatever advanced the branch during a long test run — and on a
`release-please--*` branch that is routine, because the bot pushes whenever main moves, so "push
rejected, rebasing once" was the expected outcome. The action now clones the branch tip at depth 1
seconds before pushing, copies the two files, and pushes a fast-forward whose only new content is
those files; the retry path re-fetches the tip, resets and replays once, and reports a notice rather
than a warning. Verified against a local bare repository whose branch moved after the checkout: one
commit, only the two baseline files, unrelated commit preserved.

### D-167 — Hidden report folders need include-hidden-files on upload-artifact

> _2026-09-15 · ci · active · sha256:d49900002f81_

`.ci-report` and `.playwright` are hidden folders, and `upload-artifact` drops any file beginning
with a dot, or inside a folder beginning with a dot, unless the `include-hidden-files` input is set.
Every report therefore reached `publish-report` as "report source not found": the local list step
saw the directories on the tests runner, but the artifact carried only `ci-failures` and
`coverage/lcov-report`, the two non-hidden paths, which is why the failures bundle published while
seven package reports did not. `download-artifact` has no hidden-file filter, so extraction was
never the problem.

### D-169 — The legacy theme frictions are dropped as already covered by the theme refs

> _2026-09-15 · cross-cutting · active · sha256:358cedb9f8ab_

The friction migration drops the whole blong-theme block of the legacy document
(dev/memory-migration/friction.md lines 42-117 and 385-436) instead of transcribing it, because
every finding in it is now written up in .github/skills/blong-theme/references/: wood-theme.md
carries the missing-font limitation and rim ownership, textures.md the -strip/-depth rules, the
over-stretched-octave rule and the payload numbers, design-match.md the decay-profile method, the
multi-layer edge inventory, the clip-offset trap and the browser pixel limits,
prime-react-cascade.md the @layer primereact mechanics, and SKILL.md step 5 the devicePixelRatio
border snapping. Only one sub-detail had no home anywhere, Vite's ?direct query that makes a
page.setContent() harness able to load raw theme CSS, so that alone was migrated. Reconsider if the
theme skill references are ever retired.

### D-170 — One report is rendered once and posted to both places

> _2026-09-15 · ci · active · sha256:3c8de8cdcc97_

The CI report is rendered once, by `blong-dev ci-report`: it is written to `ci-report.md` and, in
addition, appended to the run summary, so the run summary and the sticky pull-request comment are
the same bytes. The workflow no longer assembles a comment (the published-reports table and the
separate failure-link lines are gone); the report derives every published URL instead -
`CI_REPORTS_BASE` plus the workflow slug and run number - which is what lets it be complete before
the publish jobs run. One table now carries result, test counts, test delta, coverage with its own
delta and the report link, so the separate coverage table was dropped. `ci-report.md` is written
unconditionally, never as an alternative to the step summary: it is the artifact the comment is
posted from, and writing it only when no step summary existed left CI with a summary and no
artifact, hence no comment.

### D-172 — The metrics baseline reaches the branch through a stacked pull request

> _2026-09-16 · ci · active · sha256:5085be3b1c1c_

Committing .github/metrics.json and .github/history.jsonl onto the pull-request head made that
skipped commit the branch tip, so the tip showed checks that never run instead of the checks of the
commit that was actually tested - and on a release-please branch, which the bot rewrites whenever
main moves, the trick of pushing onto it was fragile anyway. commit-metrics now does one thing: it
pushes the two files to a metrics branch named after the head branch and opens a pull request from
there onto the branch under test, kept at exactly one commit ahead by a force-push on every run, so
it rebases itself onto a branch that moved instead of conflicting with it and never accumulates
commits. The head branch keeps its own commits and their real checks, the baseline becomes
reviewable and optional (an unmerged one is simply rebuilt by the next run), and nothing is skipped:
the push and the pull request both use the workflow token, whose events start no run, so the stacked
commit carries no skip-ci marker - a marker there would travel into the head branch through the
merge commit and suppress the run for the merged result. No mode input: the old push-onto-the-branch
behaviour is gone rather than kept as an alternative, so the action has three inputs and rush.yaml
no longer has a metrics-commit-mode input either. That makes the caller responsible for
contents:write plus pull-requests:write and for the repository setting that lets GitHub Actions open
pull requests; with it off the branch is still pushed and the action warns, and the next run
retries. Verified against a bare repository standing in for GitHub plus a stubbed REST API: create,
refresh (PATCH), rebase after the branch moved, and skip when the baseline is already merged. D-158
still holds, except for where the files land; D-171 is superseded, since no commit is made on the
branch at all.

### D-187 — RBAC and ACL docs are three tiers, and refer to the README instead of linking it

> _2026-09-16 · docs · active · sha256:771f9dae5fa4_

The access-control documentation is split by tier as the blong-docs skill requires: concepts/rbac.md
and concepts/acl.md say what each layer is, rationale/rbac.md and rationale/acl.md explain why (bits
in the token, allocation, deny wins, query-time SQL, opt-in safety), and patterns/rbac.md and
patterns/acl.md carry the field tables, code and troubleshooting. The realm README is NOT duplicated
and NOT linked: the Docusaurus site builds from docs/blong/, so a relative link out of the site
breaks in the built output - out-of-site references are prose ('the blong-access README documents
...'), matching concepts/sessions.md. Tables must be pipe-aligned (MD060 style aligned), which the
padding script handles; docs are not lint-clean as a whole (patterns/schema-sync.md carries 22
pre-existing findings).

### D-232 — The dev shortcuts run package scripts, and t/p complete the package's test files

> _2026-09-19 · cross-cutting · active · sha256:127f9a3d703f_

i/t/p are shell functions in ~/.bash*aliases running 'node --run ci-test|test|playwright -- "$@"' in
whichever package contains the cwd (the nearest package.json upward). Functions, not aliases: bash
expands an alias before it looks up a completion, so an alias's TAB would complete for 'node'.
Completion offers _files_ - the package's `*.test.ts(x)`for t,`_.play.ts`/`_.spec.ts` for p - named
relative to the cwd, since titles would need the runner's own listing on every TAB and '-g'/'--grep'
still work typed by hand. The scripts were seeded so every package that has tests also has 'test'
(17 packages) and 'ci-test' (tools/blong-dev, tools/blong-log); tools/blong-dev invokes 'node
bin/blong-dev.ts' because it cannot resolve its own binary from PATH; core/semantic-log and
tools/blong-log gave up raw 'tap' glob arguments for 'blong-dev test' so one file narrows, at the
cost of the terminal coverage table; tools/blong-graph gained 'playwright' while its 'test' stays
its UI suite. ## Superseded ## Superseded

### D-314 — Only the job that runs rush rebuild may write the shared pnpm cache

> _2026-09-28 · ci · active · sha256:20daac7765f0_

Fixing the poisoned cache meant choosing between a minimal rule and a structural split. The rule
wins for now: the release jobs that do not build, publish-package and chromatic in
release-docker.yaml, use actions/cache/restore, so the job that runs rush rebuild is the only
writer, and the shared key keeps its pnpm store and dist benefit. The structural alternative, giving
the build outputs a key of their own that is saved per run, would remove the whole class rather than
this instance, but it touches both workflows and the org cache quota, so it is left as a todo
together with the reasoning. Also considered and not taken: wiring the blong-dev export condition
into the blong-dev tooling, which would let the tests resolve types.ts and need no dist at all; it
changes module resolution for every process a test spawns, so it needs a decision of its own.

### D-316 — Trace links are predicted from the reports base URL

> _2026-09-28 · ci · active · sha256:f29bb1ef025e_

Both reports build the `trace.playwright.dev` URL from the base the workflow resolves
(`CI_REPORTS_BASE`), not from what the publish jobs actually did, so a failed publish still leaves a
dead link behind a report that reads as complete (T-054). The summary report does it at render time
and falls back to the plain `traces/<file>` name when the tool has no published page; `linkTraces`
in `allurePublish` rewrites each staged result at publish time instead. That is why `rush.yaml`
resolves the base URL before `Run Tests` rather than after it - a package renders its own report
while the tests are running, so the value has to be in the environment by then.

### D-317 — The role baseline was regenerated locally, not in CI

> _2026-09-28 · ci · active · sha256:8a066224ac51_

The access user role baseline was regenerated on this machine and committed, because the failure was
a real spec bug - the pivot granted row 0 of a role list that carried no filter, which is the first
seeded role and not `Manager` - and neither run showed a font-rendering difference. A CI capture of
baselines stays unneeded until a diff that is genuinely renderer-dependent shows up, so no capture
job is added for it; the spec now filters the pivot to the role it means, which is also what the
package's own notes recorded.

### D-320 — The rebuild is coordinated by two durable counters, not a dirty flag

> _2026-09-29 · cross-cutting · active · sha256:946a73690fd8_

The first cut of the coordination marked the materialized paths dirty with a boolean row in
core_counter and let a reader fall back to the source views. Review against the production topology
killed both halves. A flag is cleared by any rebuild on its way out, so a rebuild running in process
A that started before process B's merge committed removes B's marker without ever covering B's
edges: B's own drain then sees nothing owed and the edge stays out of the paths until some later
rebuild happens to run — a lost update, which is exactly what this was. The counter pair removes
that: the generation counts every write that skipped its own rebuild and is bumped inside the
writer's transaction, so it can never count an edge that has not committed; a rebuild reads it at
its start and publishes that value as covered at its end, so a write committing during a rebuild
stays uncovered and owes another rebuild. Coverage only grows, and the procedure publishes it
itself, so a caller that rebuilds without going through the coordinator still records what it
covered. The procedure also locks the row it publishes to, which is what serializes rebuilds across
processes — before that, two rebuilds interleaving their DELETE and INSERT over core_path could
collide on its primary key. The reader was reverted to the materialized paths alone, deliberately: a
request may be a millisecond behind a write, but never behind a write no rebuild will ever cover,
and keeping the views on the auth path for a case the counters now prevent would have been the more
expensive way to be less safe.

### D-321 — A management write is atomic with its rebuild; a deferred one is counted

> _2026-09-29 · cross-cutting · active · sha256:06198f9029f7_

The guarantee that the flattened paths cannot miss an update is now split by the kind of writer,
because the two kinds have different things to lose. A write that comes from a request — a UI edit
or an API call — writes its edges and runs the rebuild in ONE transaction, so a crash rolls both
back and there is nothing to rescue: that is why accessModel's syncEdges no longer calls
core.triple.merge with refreshPath false and rebuilds in a later transaction, and why
access.user.remove and access.capability.remove rebuild at the end of the transaction that removed
their edges instead of before it. A write that comes from the seed batch is counted in the durable
generation instead, because one rebuild per merge is exactly what the batch exists to avoid, and the
batch drains until the counters say nothing is owed. On top of both, every process start drains
once: the counters are durable and a rebuild publishes what it covered, so a writer that died before
the rebuild it owed is repaired when the next instance starts, rather than waiting for the next
write. The key that outlives all of it is the direction the paths fail in: a request may read the
paths a millisecond before a write lands, which is acceptable, but a write that committed is never
allowed to be absent from them with nothing recording that it is.

### D-324 — core and blong-access are library realms, and super is how a realm reaches them

> _2026-09-29 · cross-cutting · active · sha256:ad226519d027_

Every process that calls blong-core carries its own copy of the realm, and the core schema is
created in every database such a process writes to; the same holds for blong-access, which can
supply access control to services that run off their own database. The graph therefore cannot be a
service somewhere else: a solution with two databases has two resource graphs, a resourceId is
meaningful only in the database that minted it, and a call into core is a local call on the caller's
own connection. That is what lets core.resource.ensure be the first statement of a transaction the
caller owns rather than a step that has already committed before it opens, and it is what D-323 got
wrong — it treated the split of business realms as a split of the graph they are all built on. The
way in is prototype-chain delegation, `super.<name>`, because an import would freeze a topology into
the source, a library() function cannot cross realms (lib is assembled per handler group) and the
handler proxy is the IoC path for calls that may be remote or mocked, which a knex transaction
cannot travel through. The requirement that comes with it is ordering: the providing realm must be
attached before the caller, so a suite lists it as an early child (srv, login, core, access), which
the canonical suites already do. blong-party is deliberately not a library realm — it holds business
data that must not be copied per database — and what that means where a party-referencing realm also
carries access is to be worked out.

### D-326 — Delegation reaches an earlier group on the same port, and nothing else

> _2026-09-29 · cross-cutting · active · sha256:d4f97329d0f4_

The decision to reach a library realm by delegation (D-324) says what a call into core or access
should look like, but not where delegation is available, and the difference is not visible in the
call. It needs three things at once: the provider attached earlier in the suite's children, the
caller in a handler group attached after it, and both on the same port. A realm's whole adapter/db
layer is attached to the single srv.db port, which is what makes one realm's db handler able to
delegate into another's, and it is also why a handler that delegates must be written as an object
literal — a plain function expression has no super to reference, so the function form has to be
restructured before it can delegate. Two callers keep the handler proxy: a handler calling a member
of its own group, because siblings sit in the same local object and never on the prototype chain the
literal inherits, and a handler in another port, which in practice means the test layer, whose
handlers are attached to their own auto-provisioned testDispatch port rather than srv.db. Recording
this closes the question the user raised twice: the remaining 'db/coreResourceEnsure' bindings were
not an oversight of the conversion, they were the two cases delegation cannot serve.

### D-338 — A package with no Allure report publishes a rendered page

> _2026-10-01 · ci · active · sha256:e69716c99e05_

Making the tap runner an Allure producer was considered, one result file per test, so that every
package would have an Allure report to link. Taken instead: when no producer left Allure results,
publishAllureReport renders .ci-report/report.json into .ci-report/publish/index.html, which is what
the summary Report cell links. The rendering step was chosen over the producer because the page is
built from data the aggregate report already reads, and because pushing thousands of unit-test
results through Allure on every run is a cost every package would pay for a link. Only index.html is
written, so the directory stays one report per package and a later Allure report replaces the page
instead of sitting beside a stale copy of it.

### D-339 — The browser preflight belongs to the leg, not to the workflow

> _2026-10-01 · ci · active · sha256:c3f73af59d9e_

Each leg installs the Chromium revision its own Playwright resolves before it runs:
`blong-dev playwright` always installs them, and `blong-dev browsers` exists for the legs a package
script drives directly, which is the Storybook test runner in tools/blong-log and
core/blong-browser. The workflow install stays as a head start and as the one place the system
libraries are installed, as root, before anything else runs. Chosen over looping every
node_modules/.bin/playwright in the workflow because the leg is what knows which copy it launches,
and because it leaves PLAYWRIGHT_SKIP_INSTALL meaning only "do not install system packages from a
test process".

### D-385 — Prose names the layer a component is, not the older term port

> _2026-10-06 · cross-cutting · active · sha256:a1cf26af396e_

port is the framework's older word for an adapter or an orchestrator, and it stays where it names
code: registry.ports, and the per-component config slice whose key is the port id. In prose this
exercise replaced it with the layer it actually is — the deploy orchestrator, adapter/cluster.ts —
or with the realm or the component, so a reader who wants the layer is not sent looking for a file
called port. The sweep covered only the prose this exercise wrote; the framework's own docs use the
term deliberately, and rewriting them is a separate decision.

### D-391 — The blog is for ideas, not for incident detail

> _2026-10-06 · docs · active · sha256:303907a86352_

Two articles about this exercise were drafted and reverted by the reviewer: the publish list that
shipped one file short per package, and the reconcile loop whose reply shape made it log its own
request as a successful pass. Both describe very specific issues and are not interesting to a
general audience, which is what the blog is for. The material stays as engineering evidence in the
kustomize plan and in the memory entries, and must not be turned into an article without a general
idea to carry.

### D-423 — Configuration collections are maps keyed by an alias, not arrays

> _2026-10-06 · cross-cutting · active · sha256:204b9efe4c44_

Stated by the user as a general pattern they are adding to the instructions: a collection in
configuration is a map with a singular name rather than an array, because an array cannot be merged.
Two config sources, a suite and a CR, or two overlays can each add an entry to a map without knowing
the others, while an array makes the order load-bearing and forces whoever merges to concatenate.
The case in hand was the deploy realm portal list, now portal: {web: {...}, admin: {...}} keyed by
an alias that is the portals name: the alias names the generated Service (alias-http), it is what
the errors quote, and it is stable across a profile change in a way a deployment name is not. A
declaration that is genuinely ordered is the exception and has to say why it is: intents is one,
because the trailing intent is what names the rc file the process reads.

### D-428 — The intents split into what runs a realm, what tests it, and what deploys it

> _2026-10-07 · cross-cutting · active · sha256:39c15cef8ead_

Deployments therefore stop passing microservice: DEFAULT_SUITE_INTENTS is release, the CRD no longer
defaults the field, and generator.deploymentIntents drops microservice, dev, integration and
playwright from whatever a CR names, keeping release last because the trailing intent is what picks
the rc file the tree mounts. The browser platform has no deployment split, so its runtime layers
(backend, component, action, actions, browser/api, browser/orchestrator) are default-on while its
test layers stay integration-only. A suite's cluster config moved off microservice: the resolver and
in-process self-dispatch are the framework's release defaults, the database adapter's imports and
in-cluster host/port are its own release block, and the credentials stay the suite's.

### D-429 — Intents do not imply each other, but each may imply layers

> _2026-10-07 · cross-cutting · active · sha256:f32ea3f4ba7b_

The split that makes it predictable: microservice activates layers for the realms a process already
carries, dev and integration activate the realms their runs need, k8s activates every realm the
suite declares plus those layers so the registry it introspects is complete, and release activates
neither — a deployed process loads the realms and layers its own `--<realm>.<layer>` flags name, soi
each pod carries only what it serves and starts fast. T-265 tracks the remaining work.

### D-452 — A skill that the tool cannot load is read from its SKILL.md

> _2026-10-08 · skills · active · sha256:c03cddc36771_

Eleven workspace skills are past the prompt budget and the `skill` tool refuses them, so the
workaround is to read the file directly: `.github/skills/<name>/SKILL.md`, with any `references/` or
`_shared/` file it points at read the same way. This is a workaround and not a fix, and it is
recorded as one: the file still has to be pulled into context by hand, the tool keeps reporting the
skill as missing, and nothing about the router changes, so the delegator table in the instructions
stays the index of what exists. The deferred work is F-433, whose open question is whether the
corpus shrinks or the extension learns to resolve a name from the folders it already tracks.

### D-487 — Test seeds replace; production seeds should keep user edits

> _2026-10-10 · cross-cutting · active · sha256:ba38278f61b7_

A test seed replaces. Everything a `dbTest.asset` seed declares is the complete set for the rows it
names, so a list it shortens retracts what it dropped: the seed is the authority for its own data,
and nothing accumulates between runs of a suite.

A production seed should instead leave user-edited records alone. It may create and update what
nobody has touched, but it must not overwrite a record somebody edited. That needs two things that
do not exist yet: a schema that records who edited a row, and seeds executed as a predefined user
id, so that an edit carrying the seed's own id is one the seed may replace while every other edit is
kept.

Until then, and for any case this policy does not cover, stop and ask before changing seed behaviour
— the next agent that touches seeds must raise the question rather than infer a semantics from the
code. Test-seed replacement is the one part already settled.

### D-493 — A package's test time is the tests, not the run

> _2026-10-10 · ci · active · sha256:41ca2ddbce79_

The CI report summed each runner's own slice, and the slices were not the same kind of number: tap
reports its process clock, so a hook that waited for a service, a dev server starting or a browser
launching all landed in it, while Playwright reports per-test durations — and the two were added
together and called a package's test time. A package that waited six minutes therefore read as a
package whose tests had got six minutes slower: blong-party, whose run took 8m42s while its cases
carried 2m09s, and whose summary showed the difference as a +6m29s regression. The tests' own
durations are now the number a baseline compares and the only number a delta is printed on, with the
rest of the run named beside it as outside the tests rather than summed into them, and per-runner
times on the package's runner split so a two-leg package says which leg grew. The run's clock stays
in the snapshot beside it, additively, because it is real context: a baseline written before the
field exists simply shows no test-time delta until one carries it. The alternative — one number, and
a reader taught to discount it — was rejected because the discount depends on a wait that the report
itself cannot see.

### D-494 — The stale screenshot was fixed in the test, not the baseline

> _2026-10-10 · ci · active · sha256:16b4abc0558d_

The user asked to regenerate the stale keycloak screenshot and the regeneration did rewrite both
baselines, but opening the old and the new image showed the same page: the difference was
rasterisation, and the CI diff the user then supplied put the cause in the _selection_ — the test
drilled the first realm with children, which is `blong-integration` as soon as that realm holds a
user, while the shot is about `master`. Fixing the test keeps the runner-captured baselines and
removes the drift; regenerating locally would have replaced them with a developer machine's pixels
and traded one environment's green for another's red, which is why the files were restored and the
spec now filters to the realm it means to open.

### D-495 — A group whose test failed is published broken, from tap's verdict

> _2026-10-10 · ci · active · sha256:b0e87b138d07_

A test group is published as failed only when a step recorded a failure, so a group cut off by a
timeout was written as `passed` — `blong-party`'s `acl diagnostics` was `not ok` in tap while the
published report said `passed`, which is the misleading report this fixes. The verdict now comes
from tap's own `passing()` on the group's test (a method since tap 21, a boolean before), and the
group is written as `broken` — Allure's status for a test that could not finish — with the group's
own span, since a hung step has no end time to read a duration from. A failed step still speaks for
the group: the runner only adds a verdict when no recorded step failed. The alternative considered
and rejected was reconciling at session end, which cannot help here — the group did finish and did
write its result; what it lacked was the timeout's verdict, and only the test framework knows it.

### D-498 — The kafka dev broker seeds itself on every start

> _2026-10-10 · ci · active · sha256:8c49ca406f4d_

The dev/CI Kafka broker now seeds its deterministic message from the Deployment's `postStart` hook,
not only from the one-shot `kafka-topic-init` Job. The container keeps no volume, so every restart
loses the topic's messages while the hook recreates an _empty_ `blong-integration` topic — and the
Job has long since completed by then, leaving the topic empty for every reader. That is not theory:
the local pod had restarted fourteen times, the Job had finished nine hours earlier, and a read
straight off the partition returned nothing, which is one of the two reasons the commander's
`message` level had no shot (T-314). The hook now runs the same message-guarded seed as the Job and
reads by partition and offset for the reason the Job documents: a consumer group's
`group.initial.rebalance.delay.ms` outlives a group-based read on a topic that is actually empty, so
a group-based guard would report "no seed" for a topic that is not yet seeded. Guarding on the
message rather than the topic keeps both seeder paths idempotent, so a topic that already has the
seed is left untouched however often the container restarts.

The guard and the partition/offset read are not new: `F-121@test/blong-int-adapter` recorded both
when the Job was made idempotent, including why a group-based probe reports "no seed" for a topic
that has one. What is new is that the deployment hook runs it too.

### D-521 — The deploy keeps includeNpmIgnoreFiles, and the ignore files are what change

> _2026-10-11 · cross-cutting · active · sha256:b57a0cb95eab_

Declined the tempting reading that the flag is the workaround to remove. rush deploy reuses each
package's .npmignore, and a deployment needs every module a process can import, including the ones
no entry point names (plan.ts beside the handler that uses it, server.ts in a realm nothing outside
it loads) and the runtime layers a realm activates; a publish list cannot express that, whether it
is written as an allow-list or as exclusions, and when it is wrong the failure is silent, which is
how F-376 reached a pod. The flag is the only Rush primitive that means copy the tree, so it stays
in all three scenarios and the wrong file it bypasses is what gets fixed. Reconsidering this costs a
change to Rush's own option, not a local edit, so the deploy half is settled; the open half is
publishing, where the same files ship four broken packages.

### D-522 — The publish guard fails on a present target, not on an unbuilt one

> _2026-10-11 · cross-cutting · active · sha256:9611c2d10423_

blong-dev publish check fails when a target a package declares exists in the checkout and is absent
from the tarball, and only reports a declared target this checkout has not built. The choice matters
because dist/ holds gitignored build output: a checkout that has not built lacks those targets for
reasons no reader of the failure can act on, and a gate that is red for an unbuilt tree is a gate
people learn to ignore. What must never slip through is the class that shipped four times (F-488) —
a file present in the package and missing from what npm receives — and that class is exactly what
the failure covers. The cost is accepted and mitigated by printing the unbuilt targets on every run,
so a package whose only problem is a build is visible rather than silent.

### D-526 — A gateway disables local resolution

> _2026-10-11 · cross-cutting · active · sha256:f339f09932aa_

Every call the deployed operator receives over its gateway dies in transport. Verified against the
pod through a port-forward that really bound: eight gateway unhandled error with TypeError fetch
failed in ninety seconds, raised for the realm own `kustomize.deployment.find` exactly as for
`subject.object.schema`, so the deployment page cannot populate a table whatever the schema answer
is. The mechanism is in `core/blong-gogo/src/Remote.ts` around line 203: local resolution is
attempted only when the gateway predicate answers that no gateway serves the method, so a process
that has a gateway configured for a method never looks that method up locally and hands it to the
client transport instead. The `remote.canSkipSocket` flag the operator entry sets is therefore
bypassed for every method its gateway exposes, and the transport resolves the suite coordinates the
tree inherited, which name Services that exist in the suite namespace and not beside the operator.
Three ways out: let `canSkipSocket` win over a configured gateway, since a gateway is a front end
for outside callers rather than a routing table that forces egress; name the remote address
explicitly as the gateway of the process itself; or stop configuring a gateway on a process that
must serve its own calls, which the routes need.

### D-540 — No automatic check judges a citation correct; the audit view is the tool

> _2026-10-13 · cross-cutting · active · sha256:3d205efa2b51_

A reference that resolves can still point at the wrong entry, and nothing automated tells the
difference. The realm sweep left 388 citations, and a word-overlap heuristic between a citation's
line and the title of the entry it named flagged 243 of them — no signal at all, because the right
entry abbreviates the reasoning the comment abbreviates differently, and the wrong one can share a
word by accident. The tooling therefore stops at making the audit cheap: refs --sites prints each
citation beside the title it resolved to, --changed lists the sites citing an entry the working tree
changed, and --fix-anchors rewrites only an anchor whose replacement is unambiguous. A converter is
asked to re-read the entry it cites, because that is the only check. One citation of the 388 was
wrong: a comment cited F-379 (.dockerignore) for the adapter method-naming fact F-395 holds.

### D-545 — The CI cache stays warm but stops gating the run

> _2026-10-14 · ci · active · sha256:44b734f0bf13_

The plan for the 58-minute run rests on four choices made after the measurements in @@F-522. The
dependency cache stays: a warm tree is worth keeping when third-party dependencies did not change,
and a cold install cannot be assumed to stay at its measured 2m43s — node-rdkafka alone is 1m47s of
it today and a future dependency may add a build of its own. The write moves off the critical path:
every job declares `needs: setup` today, so the 29-minute archive save at the end of that job delays
tests, chromatic, audit, deprecation and lint, and half of a miss run is the save. The change lands
in the shared reusable workflow in feasibleone/actions, which wanples and release-cd also drive, so
it has to keep working for their layouts (`app/`, `library/`) rather than being blong-local.
Wall-clock time comes before runner cost, and the work lands incrementally with a measurement after
each step: prune, then the key, then the gate. Lazy-loading node-rdkafka is kept as the fallback for
the case where the warm cache is abandoned, and a Docker dependency image is a candidate to be
re-decided by the step that re-measures, not part of the plan.

Two things the plan does not decide. The first is whether the cache can drop
`common/temp/node_modules` and `*/node_modules` — 132k of its files, and the only copy of
node-rdkafka's 556 MB build — and rely on the store plus pnpm's side-effects cache instead, which is
the first spike. The second is the lockfile key: the last 25 lockfile changes are dependency changes
spanning 2026-09-09 to 2026-10-13, and no release or version commit is among them, so a version bump
does not invalidate the cache; only a real dependency change does, which is what the `restore-keys`
fallback is for, and re-keying on the third-party sections would add little.

### D-546 — The cache archive can carry the pnpm store alone

> _2026-10-14 · ci · active · sha256:01473644e496_

The spike that decides the cache payload was run locally on 2026-10-14 and answered yes, so the next
commit to the shared workflow can shrink the archive. With `common/temp/node_modules` moved away and
both of Rush's install flags deleted — a store and nothing else — `rush install` finished in 23s
with `reused 2762, downloaded 0` and no `node-gyp` run, and node-rdkafka's 1.9 MB
`build/Release/node-librdkafka.node` came back with it: `require('node-rdkafka')` from
`core/blong-gogo` resolves that binding and reports `Producer: function`. Removing two projects'
`node_modules` alone is repaired in 8s with `added 2`, with their `.rush` state left in place, so
Rush re-links a project by itself. The mechanism is pnpm's side-effects cache folded into the
store's package index rather than a directory of its own: `pnpm-store/v11` holds `files` and
`index.db` and no `side-effects` dir, yet the build output travels inside it, which is why no
`.npmrc` change is needed to get this. What follows is that the archive can drop
`common/temp/node_modules`, every project's `node_modules` and `common/temp/install-run` — Rush
npm-installs that again in seconds — and keep the store plus the build outputs, where the file count
the save actually pays for is roughly halved. The local store's stale layout generations were
deleted first, which took `common/temp` from 8.4 GB and 462k files to 3.4 GB and 271k, but that part
is this machine's own artefact of the pnpm upgrade and the CI archive has to be measured rather than
assumed to hold it @@F-522.

### D-551 — The cache carries the store as one packed file

> _2026-10-14 · ci · active · sha256:ab4af84f2f68_

Step 2 of the CI cache plan is the choice the user made after run 38593732609 showed what a cache
step actually pays for: not the bytes but the enumeration of the paths it is handed, about 12 ms per
file for a save. The archive now carries the pnpm store as one `deps.tar.zst` — packed by a step
after the build and unpacked by an anchored step every job aliases before it installs — plus
`*/dist` and `*/.rush`, which drops the payload from 208 877 files and 2.8 GB to about 2 666 files
and 621 MB, where the 541 MB of that is a single already-compressed file. Measured locally on
2026-10-14: packing takes 1.5s, unpacking 2.3s restoring all 83 789 store files exactly, and the
install that follows takes 9.5s with `reused 2761, downloaded 0` and no `node-gyp` run — the
side-effects cache inside the store is what makes the native build unnecessary (@@D-546). The
derived trees are left out entirely: `common/temp/node_modules`, every project's `node_modules` and
`common/temp/install-run` are rebuilt from the store in seconds, and the project `node_modules` are
symlinks worth 427 files anyway. The same reasoning is why the audit job changed shape rather than
only its glob: no package in this repository defines a `ci-audit` script, so `rush ci-audit` skipped
every package and the upload's `**` glob resolved over the whole workspace to find no file at all —
20m40s of a runner for a step that was green because it did nothing (@@F-522). The job still runs
and reports, so a required status check is never left waiting, but its audit and upload steps are
now conditional on a `ci-audit` script existing, with a notice saying why when there is none, and
its upload lists the per-category paths instead of a recursive pattern. Both workflow files have to
agree on the payload, because `rush.yaml` and `release-docker.yaml` write the same
`Linux-pnpm-<lockfile hash>` key.

### D-556 — Storybooks are published from the docs' own origin

> _2026-10-15 · docs · active · sha256:e609971b85f0_

Each Storybook the docs embed is built by its own package and staged into
`docs/blong/static/storybook/<name>/` by `blong-dev docs storybook`, so it is served from the same
origin as the page that embeds it, under the same `/storybook/<name>/`, and published by the same
`npm run deploy`. Same origin was chosen over a second host (and over Chromatic's published
Storybook) because an embed then has no cross-site frame policy, no second certificate and no second
deploy to forget — the failure mode being a docs update that publishes the pages while the
Storybooks stay behind, which a reader meets as a page of empty frames.

The staged trees are 10 to 30 MB each and are deliberately not committed: they are build outputs,
and docs/blong installs its own node_modules with npm so that no monorepo build stands between a
docs change and a docusaurus build. Staging is therefore a step of the deploy (`npm run deploy` runs
it, `deploy-docs-only` does not), and in CI — where nothing is staged — every embed renders its
poster while `blong-dev docs verify` counts the embeds that rendered rather than the stories they
would have loaded.

### D-557 — Two published Storybook sites, not one composed build

> _2026-10-15 · docs · active · sha256:7c014f52f6e0_

docs/blong/storybook-sites.json registers three published Storybooks — browser (core/blong-browser),
suite (suite/blong-suite) and log (tools/blong-log) — each built and served under its own name,
rather than one composed build. A Storybook has exactly one preview file, and that file decides what
a story gets: blong-browser's preview renders its component stories from in-file withDispatch
fixtures with no platform at all, while a realm's preview loads the platform with the mock adapter.
Composing the two into one build would render one of the two kinds of story against the wrong
fixtures, so the split follows the previews the packages already have and a page names the site it
reads from.

### D-558 — An embed shows its poster until the reader asks for the story

> _2026-10-15 · docs · active · sha256:1942eccf8ce4_

`<StorybookStory>` renders the page's committed screenshot first and opens the live story on a click
when it is given a poster, and loads the frame immediately when it is not. The poster is the honest
default: a reader is not made to wait for a Storybook frame to decide whether they want it, and a
build that staged nothing — `npm run build`, which is the shape CI runs — still shows a picture
instead of an empty box. The pages whose embed is about comparing two variants (the glass and wood
pair in the theme pattern) leave the poster out deliberately, and accept that a docs-only build
shows an empty frame there.

### D-559 — docs/blong serves the build with the docs' own static server

> _2026-10-15 · docs · active · sha256:3aee2d757a3e_

docs/blong's `npm run serve` is `blong-dev docs serve`, not `docusaurus serve` — the Docusaurus one
is kept as `npm run serve:docusaurus`. The reason is that a Docusaurus serve rewrites URLs to clean
ones and loses what an embedded story needs: `/storybook/<name>/` becomes `/storybook/<name>`, so a
published Storybook's relative bundle imports resolve one directory above where they live and every
script 404s, and `/storybook/<name>/iframe.html?id=<story>` becomes `/storybook/<name>/iframe`, so
the preview is handed a URL with no story id and renders its "No Preview" notice. The docs package
already had a static server for the verification run (tools/blong-dev/src/docs/staticServer.ts) that
resolves an extension-less route to `<route>.html` and ignores the query string, so pointing `serve`
at it cost one verb rather than a second server to keep. The trade is a deliberately minimal server:
no range requests, no caching headers, no directory listing — enough for reading the built site, not
a replacement for a real web server.

### D-561 — The CI diagnosis command and skill take this shape

> _2026-10-16 · ci · active · sha256:6b81c5e86380_

Agreed shape for the CI diagnosis path (the questions answered on 2026-10-16 after the run 622
analysis).

The tool is a new `blong-dev ci` command group with `failures`, `runs` and `history`; it reads the
remote run and stays read-only unless `--write` is given, which stamps a new gitignored
`ci-diagnosis.md` rather than touching `ci-report.md` — that file belongs to the local aggregation
and is what CI posts as the sticky PR comment, so overwriting it from a remote run would leave one
name for two producers. It does warn when the root `ci-report.md` describes an older build than the
run it just inspected, which is when the stale file actually misleads.

The publisher is fixed in the same change: `failures.json` carries a `message`, a `location`, an
evidence excerpt and the `leg` per failure, and a package whose non-tap leg failed is published as
failed, so the ordinary diagnosis costs one HTTP request instead of the 44MB reports artifact.

The skill is `.github/skills/blong-ci/SKILL.md` in this repo, folder name equal to `name`. Its
default target is the open PR whose head branch is `release-please--branches--main`, else the newest
run on the default branch; `--pr`, `--run`, `--sha`, a branch or a run URL name another one. The
default output is the reason, a verdict hypothesis and the comparison with the package's previous
published run, with the artifact only behind `--full`. A verdict is a hypothesis with the numbers
behind it and the command exits 0 unless `--strict`.

It is blong-only for now, with `--repo`, `--workflow` and `--site` designed in so another repository
can adopt it. The reports site keeps 15 runs (`keep-reports: '15'` in `deploy/actions`), so
`ci history` falls back to GitHub run history for anything older.

### D-562 — A published package summary sits beside the page

> _2026-10-16 · ci · active · sha256:041556b0c4e8_

Every package now publishes `package-summary.json` in `.ci-report/publish/`, beside the page or the
Allure report it publishes there. Two things the diagnosis needed it for: a comparison against the
previous run of a package, and a document a tool can fetch rather than scrape. A package whose page
is ours had the summary only inside the HTML, and a package whose report is an Allure one had
a 4.3MB single-file report with its data embedded — no `widgets/summary.json`, no `data/` directory,
because it is published with `--single-file` — so neither could be read cheaply.

The name keeps clear of Allure's own `summary.json`, which sits in the same directory for the Allure
packages and holds Allure's document (`{stats, status, retries}`); ours holds the package's status,
counts, test time and per-leg breakdown, which is exactly what the tool compares. Both producers of
the published directory write it — `writePackagePage` for the page, `publishAllureReport` for the
Allure report — because the browser leg publishes Allure _over_ the page the tap leg wrote, so a
summary left behind by the earlier leg would describe a run the page no longer shows. That is the
same hazard the page's own doc comment used to avoid by publishing a single file, and writing the
pair from the report that is current is what answers it instead.

`site.ts` reads the summary first, falls back to the page for the runs published before it existed,
and then to the run's failure bundle — which is what keeps the fifteen runs already published
comparable with the ones that follow (@@F-545).

### D-583 — Browser test source pointers use Vite source maps

> _2026-10-18 · cross-cutting · active · sha256:4a1e316e0985_

V8 stack traces in the browser point at Vite's transformed module, so a captured step pointer named
a generated line (for example 42) instead of the assertion the developer wrote (45). Vite already
emits an inline source map for every dev module. `defineBlongViteConfig` installs
`sourceMapRegister`, which appends one statement to each `test/` module registering that map in
`globalThis.__BLONG_SOURCE_MAPS__` keyed by `import.meta.url`; the map is compacted without
`sourcesContent`. `core/blong-chain/sourceMap.ts` looks the captured position up synchronously and
walks the VLQ mappings, so `captureSourceLocation` stays synchronous and no assertion pays for a
fetch. The file field is deliberately left as the captured stack URL: it is what the source-link
resolver turns into a workspace path. The plugin is `apply: 'serve'` only, so production builds are
unchanged, and Node has no registry, so server-hosted steps keep their already-correct positions.

### D-614 — A key column reads its label from the row, not from a lookup

> _2026-10-25 · cross-cutting · active · sha256:62543330b2e6_

The reviewer of the sport pages found base64 ids in table cells, and the first fix resolved each
cell's key against the options map in the browser — a lookup per column, which the earlier framework
avoided by joining the label in the SQL and letting the column name the field to render. The port
keeps that shape literally: a column declares `widget.body` (the field holding the display text),
the browser sends those names as `labels` with a read, and `find`/`get` build a `LEFT JOIN` per
label into the row query itself, selecting the target's label column as the requested field. No
second query and no per-cell lookup. Both sides are derived, never trusted: a requested label must
be `<fk minus Id>Name` for a foreign key the table declares, the target comes from that declaration,
and the label column comes from the target's own metadata (its `dropdown.labelColumn`, then
`resource.nameColumn`, then `core_resource.resourceName`). A name that matches no declared key
projects nothing, so the parameter widens no query, and every join is a left join so a row whose key
points nowhere still comes back with the label empty. A join puts a second table in the statement,
so the base table's own columns are written qualified whenever a label join is present — the key
exists on both sides and MySQL calls an unqualified reference ambiguous. The option map stays as the
fallback for a table whose data carries no label, and a pick writes the label and the `lookup`
fields into the row so a saved record never carries a label that disagrees with its key. An adapter
override that reads its own row (like `sport.competition.get`) must delegate to `super.exec` to keep
the projection.

### D-624 — core.label is separate from core.translation

> _2026-10-25 · docs · active · sha256:9df7e52a1929_

UI labels are keyed by the English string, resource display names by resourceId. One table cannot
serve both without either polluting the resource graph with a row per label or losing the resource
identity the dropdowns need, so core gains core.label and core.translation keeps its resource rows.
The price is two seeds and two merge handlers; the benefit is that a label can exist with no
resource at all.

### D-625 — The translation key is the rendered English string

> _2026-10-25 · docs · active · sha256:c0d6b0ac373d_

The key is the exact English text a component renders, not an abstract id, because a missing
translation then degrades to readable English instead of a key nobody can read. That rule already
existed in useText and the collector depends on it: what Playwright harvests is what the developer
wrote in the JSX, so a seed line is written once and never renamed.

### D-626 — Seed ownership: editorId and a core.seed actor

> _2026-10-25 · docs · active · sha256:3ee81630bb8f_

A translation row records who last wrote it in editorId, and a seed writes its own rows with the
resource core.seed, which is a core.resource row with no access user and no credential and therefore
cannot log in. A merge replaces a row only when editorId is null or is the seed actor, keeping every
user edit and reporting the keys it skipped. This answers T-291 for the two translation tables; the
generic merge keeps its current behaviour and T-291 stays open for the rest of the tree.

### D-627 — Composition order: bundled, suite config, database

> _2026-10-25 · docs · active · sha256:5e5bba9fb10a_

The active dictionary is the layered merge of the dictionary compiled into blong-browser, the portal
translations a suite configures, and the rows the database returns for the language, with later
layers winning. English is the empty base, so a missing translation still falls back to the key.
Before a session exists only the first two layers are available, which is why the login labels must
be bundled.

### D-629 — core.translation gains a translationId primary key

> _2026-10-25 · docs · active · sha256:04d75feb8a64_

The table had a composite primary key of resourceId and languageCode, and the model system addresses
a row through a single keyField. Adding an ulid primary key and moving the pair to a unique
constraint makes the table a normal model page; the alternative was a bespoke editor page, which
would lose the generated Browse, Open and Report plumbing. The schema change reaches a deployed
database through the upgrade intent.

### D-630 — Portal config names the database readers

> _2026-10-25 · docs · active · sha256:4dfcfc743e10_

The merged portal config carries the names of the two handlers that read translations, and App calls
them only when present. blong-browser therefore gains a database-backed translation path without a
hard dependency on blong-core, the same indirection the portal config already uses for profile.get,
and a suite can point the names elsewhere.

### D-631 — The collector writes empty values, never invented text

> _2026-10-25 · docs · active · sha256:fc72b25eaa48_

When Playwright renders a string that no layer translates, the seed writer adds the key with nothing
after the separator. The merge skips empty values, so the UI keeps the English fallback and the file
is an explicit TODO list; a machine translation written into the seed would be indistinguishable
from a reviewed one in the diff.

### D-639 — The operator's gateway is the release trigger, gated by a token

> _2026-10-27 · ci · active · sha256:33cea5e5b7a4_

The operator's gateway is the release trigger, gated by a token, and it is reached over the operator
Ingress as plain JSON-RPC over HTTPS. No separate receiver. The existing kustomize gateway gains
kustomize.release.approve, which checks a shared token from a Kubernetes Secret
(BLONG_RELEASE_TOKEN) before delegating to kustomizeReleaseNotify. The route is declared auth: false
because auth: login makes the gateway demand an MLE-encrypted body, which a CI curl cannot produce;
the token in the body plus the ingress TLS is the price of a trigger that any runner can call. The
CLI keeps release-notify token-free. The operator remains the only writer of Deployments.

### D-642 — The deployment workflow is config-driven by release

> _2026-10-27 · ci · active · sha256:4460468f5b74_

The workflow is not sport-specific. .github/deployments.json maps a deployment alias to a
release-please component, package, scenario, artifact name, namespace and suite; a
`<component>-v<version>` release selects the entry, and workflow_dispatch names one. Sport is the
first entry. The framework image version is read from .release-please-manifest.json at the tag, and
the workflow polls for ghcr.io/feasibleone/blong-gogo:`v<gogoVersion>` before deploying. The zip is
attached to the selected release. A framework-only release does not bump a suite and is a manual
dispatch. Pull-request previews are out of scope.

### D-643 — The sport zip is a public GitHub Release asset, not an npm package

> _2026-10-27 · ci · active · sha256:7aeb6c8dd1aa_

The operator's fill Job fetches the artifact by URL and unpacks a zip, so the simplest public place
for it is the release that already exists. The CD workflow builds the zip from the release tag and
attaches it to that release, and the CR names the asset URL plus its sha256. An npm package at the
GitHub registry would add a publish path, a tarball the fill Job does not read, and a second version
to keep in step with the release tag. If a registry is wanted later, the operator's artifact source
is the one thing to extend, not the release flow.

### D-644 — The dev cluster gets Traefik and cert-manager

> _2026-10-27 · ci · active · sha256:294f63f27abb_

The k3d-create script stops disabling Traefik, removes --no-lb, maps host 8080/8443 to Traefik's
80/443, and keeps ServiceLB enabled so the LoadBalancer gets an address.
test/integration/cert-manager installs cert-manager v1.21.3 from its own chart — `helmCharts:` with
a pinned version, plus the Namespace the chart does not create — and adds staging and production
Let's Encrypt HTTP-01 ClusterIssuers on the traefik class; the operator and portal ingresses carry
TLS secretNames and the issuer annotation. The chart is applied as
`kubectl kustomize --enable-helm … | kubectl apply -f -`, because `apply -k` cannot read
`helmCharts` and the inflator needs a helm binary and a fetch. The wildcard DNS covers both hosts. A
staging certificate for the probe host was issued and verified; the temporary Ingress, Certificate
and Secret were removed.

### D-656 — Feedback is a realm of its own, not a table in blong-core

> _2026-10-28 · cross-cutting · active · sha256:225239253a0d_

The requester first named blong-core for persistence and then chose a separate realm once the
library-realm property was spelled out. Every process that attaches blong-core creates the core
schema in its own database, so a feedback row written by one process would be invisible to the
process that serves the review page in a multi-database deployment. Feedback is business data
written at runtime by many processes and read centrally by an administrator, which is the case the
library-realms rationale says must not be copied per database. realm/blong-feedback therefore
follows blong-party: a normal realm with its own database, reached over the network and deployed
once, which still registers its writers as core resources because it carries a copy of core like
every realm that writes a graph.

### D-668 — The feedback post uses the Playwright baselines as its pictures

> _2026-10-29 · docs · active · sha256:5565b583d5e6_

The docs skill asks for a docs-only Playwright spec under BLONG_CAPTURE_DOCS to produce page images,
which is what a concept or pattern page needs because a stale picture there is a lie about the code.
The blog post instead copies the two baselines the sport feedback spec already regenerates on every
run — the callouts over a real page and the review page's detail pane — into
blog/2026-10-29-point-at-what-is-wrong/img. The reason is that the two captures are exactly the two
claims the post makes, they are already asserted by a spec that must stay green, and a second
capture path would be a second thing to keep in step. If the post ever needs a picture the spec does
not take, that is when the docs capture belongs.

### D-673 — Both feedback stories are embedded now

> _2026-10-29 · docs · active · sha256:6ce9c14d7552_

The callouts story stayed a picture in the first pass because at article width its boxes crowded the
page. Smaller default boxes (212x128 at 0.72rem, the theme family instead of whatever a host had)
and a taller frame made it readable, so the post embeds it and the review story beside it, and both
keep a cropped poster for a build where no Storybook was staged. Embedding is the better answer for
a reader: the callouts can be clicked, the review queue can be walked.

### D-694 — A simulated server's port is the package's own, from rush.json

> _2026-10-30 · cross-cutting · active · sha256:b5e8af9f239a_

A mock in a `sim` layer is started by whichever process loads that layer, and a suite that consumes
a realm inherits its mock: blong-sport attaches blong-party for RBAC seeding, so a sport process
starts party's Google mock as well. `rush ci-test --parallelism=max` runs packages side by side, so
the fixed port 9082 made the second process log `EADDRINUSE` in build 648 while both operations
still passed.

The runner now derives the port per package from the package's index in `rush.json`, the scheme the
Playwright config already uses for the gateway (`9000 + index`) and the front end (`9100 + index`),
in a band nothing else derives: `9300 + index`. `blong-dev test` and `blong-dev playwright` export
it as `GOOGLE_MOCK_PORT`, which the mock already read, and the access realm's dev
`db.google.baseUrl` now reads it too, so the URL the backend hands the browser names the port the
mock bound. An explicit `GOOGLE_MOCK_PORT` always wins.

Two alternatives were rejected. Sharing one mock across packages leaves the second process binding
nothing and dependent on the first staying alive; switching the `sim` layer off for a consuming
suite has no per-suite switch, because the layer is auto-discovered from the folder and the intent.
A busy port is now one console line naming the variable instead of a stack trace, since two
hand-started processes still collide.

### D-731 — Architecture diagrams are staged and their posters committed

> _2026-11-02 · docs · active · sha256:16b03425ecb8_

The seven interactive architecture diagrams are authored as JSON candidates under
`docs/blong/draw/archify/`, registered in `docs/blong/diagrams.json`, and rendered by Archify to one
self-contained HTML file each. The rendered file is gitignored and staged by
`npm run stage-diagrams` before a deploy, and the committed artefact is the poster: a PNG of the
diagram's own nodes captured in both themes from the rendered bytes. Three reasons decided it. The
renderer is not a dependency of this repository, so a build must not need it, and a plain
`npm run build` — the CI shape — shows the poster instead of an empty frame, which is the
arrangement `storybook-sites.json` already uses for the Storybooks. The HTML is about a megabyte per
diagram, so committing seven of them puts build output in git for no review value, while a poster is
small and is exactly what a reviewer reads to check that a candidate edit did what was intended. And
serving the frames from the site's own origin keeps them working in `npm start`, in `npm run serve`
and on the published site with no second deploy and no frame policy to negotiate. The component
picks the poster with the `#gh-dark-mode-only` and `#gh-light-mode-only` fragments that
`src/css/custom.css` already switches on, rather than a theme hook, so no extra package is added to
the docs site.

### D-732 — A diagram renders without any environment variable

> _2026-11-02 · docs · active · sha256:e4eb89ef642f_

`blong-dev docs diagram` no longer needs any environment variable to render a diagram. The renderer
is found by searching, in order, `--archify`, `ARCHIFY_BIN`, the docs package's own
`node_modules/archify`, and the skill locations an agent installs into (`~/.agents/skills`,
`~/.claude/skills`, `~/.codex/skills`, `$XDG_CONFIG_HOME/agents/skills`); a missing one is reported
as the list of places looked, not as a stack trace. Archify cannot be a registry dependency: the
name `archify` on npm belongs to an unrelated 0.0.4 package, the real tool is `private: true` in its
own repository, and that repository's root package is a workspace rather than the package itself, so
a git dependency cannot reach `archify/` either. The browser likewise needs no variable: the
Chromium Playwright already installed for `docs verify` is passed as `ARCHIFY_CHROME`, and the
sandbox is turned off for the render unless `--chrome-sandbox` is passed, because the subject is a
local file this repository generated and most current distributions refuse unprivileged user
namespaces, which makes Chrome exit on the sandbox before reading anything.

### D-733 — The architecture diagram opens as a full page, not a frame

> _2026-11-02 · docs · active · sha256:398f59292b6c_

The architecture diagram is the one diagram the docs link to instead of framing. Archify's
desktop-readability gate projects an 8px label against a 930px reader unless the whole canvas is at
least 1.55 times as wide as it is tall, in which case the reader is allowed up to 1376px; a canvas
that misses the ratio falls back to the 930px budget. The six-process layout is about 1656x830, so
it keeps the wide contract and projects its labels at roughly 6.5px, while a 1328x900 version of the
same drawing drops to a ratio of 1.47 and fails at 5.6px. That is why an observability strip cannot
be added as a bottom row: those extra 100px of height are what break the ratio. Since a canvas that
wide would render its text at about 4px inside the documentation column, `ArchifyDiagram` takes a
`linked` prop that shows the poster as a link to the standalone file, and the architecture page uses
it.

### D-743 — A joined column is filtered through the table that carries it

> _2026-11-03 · cross-cutting · active · sha256:9b8a03b2a259_

A filter or order term on a column that a read joins in names the table that carries the column, not
the table the row is read from: the join alias the label is projected under, or the party table
behind a flat profile payload.

The base table was the wrong answer twice, in two shapes. The generic `find` qualifies every filter
key with the table it selects from so a join cannot make a key ambiguous, but a label
(`organizationName`, read through `label_organizationId`) is not a column of that table — the filter
answered `Unknown column`. `realm/blong-sport` reads a club as one flat payload (organisation
columns joined onto the club row), and its filter qualified every key with `sport_club`, so the
Legal Name column of a browse page failed the same way. Both now derive the carrier:
`attachLabelJoins` returns the alias map it built the projection from, and the profile helper asks
its own spec whether a column belongs to the party half.

Neither failure is visible to a screenshot: the page it produces is an error dialog over the list
the reader asked to narrow, and the specs that capture those pages had learned to avoid the filter
instead. That is why the fix carries a spec that asserts the answer
(`realm/blong-sport/test/clubFilter.play.ts`) rather than a baseline.

The order clause takes the same treatment, because the statement reads two tables and a name in both
of them is a question MySQL refuses to answer — `@@D-742` holds the client shape that reached it.

### D-778 — Each realm declares its own four access roles

> _2026-11-06 · cross-cutting · active · sha256:69ff2246267b_

Every realm that provisions access used to merge its capabilities into the four deployment-wide
roles, so granting somebody the sport pages meant granting Admin, and Admin carries every other
realm's capabilities too. Each realm now also declares its own four roles, named after the realm
with a space: Sport Admin, Sport Manager, Sport Customer, Sport Guest. They list only that realm's
capabilities plus loginCapability, which is realm-independent and is the gate that lets the holder
open the portal at all; without it the role exists and can do nothing. The shared Admin, Manager,
Customer and Guest lines stay, because the test accounts and the Storybook role switcher hold those
and a second deletion would churn every existing database. kukum's seed primitive creates the four
lines when it composes the RBAC seed, so a realm scaffolded before the roles existed gains them on
its next entity instead of needing a hand edit.

### D-783 — The reports site keeps fifteen summaries and two heavy runs

> _2026-11-06 · cross-cutting · active · sha256:6159afa773c2_

The reports site now keeps three windows, all in `deploy/actions/.github/workflows/rush.yaml` and
enforced by `deploy-report`: fifteen run directories of summaries (`keep-reports`, a per-tool map so
`coverage` keeps two), and two runs that keep their heavy artefacts — trace archives and the
rendered page (`keep-heavy`). Older runs keep their JSON, their markdown and a stub page that links
to them, because that is what a tool reads: `blong-dev ci history` prefers `package-summary.json`,
so a stripped run still answers.

The measurements behind it, taken from the gh-pages tree of 2026-11-06: 988MB of trace archives and
599MB of HTML in a 1.59GB site. Every failure trace was published three times — the per-package
page, `failures/<run>/` and `failures/latest/`, the last because the alias was a recursive copy of
the run — which is why the alias is now a redirect page plus the run's small JSON. The large pages
are Allure's, not `blong-dev`'s: the whole report, attachments included, is one 5.8MB script inside
`index.html`, so keeping the page for two runs is what buys the space; externalizing that script
would not save a byte, only move them.

### D-784 — Deletion mode is model configuration: prompt, cascade, block, deactivate

> _2026-11-06 · cross-cutting · active · sha256:20d7a72c31f0_

A model declares how a delete of one of its records resolves, and the browse page's delete button
carries it: prompt (ask, naming the referring rows, then cascade), cascade (take them without
asking), block (refuse with the counts) or deactivate (set a flag column instead of removing). The
counts come from the object's own scan route, subject.object.scan, which the validation generator
declares for every public model; the adapter answers it from INFORMATION_SCHEMA, so a realm writes
no handler and seeds no capability — the route is authorized as the object's remove through
authorizeAs on the validation. The delete sends cascade true to the same remove handler, and the
adapter walks the foreign keys deleting deepest first, leaving out the tables the record's own row
extends, because an athlete's party row is its identity and not something the delete takes with it.
Without the flag the adapter answers a foreign-key refusal with the counts it read, so a direct API
call gets the same sentence the page would show. Deactivate reads the record first, because the edit
is validated against the model and one changed column is not a whole record.

### D-793 — A list read reports its total only when asked (paging.count)

> _2026-11-07 · cross-cutting · active · sha256:a350962172ee_

The browse paginator's forward arrows were dead on every list in the suite, and the cause was not
the widget: no list read in the framework reported a total. `useTableList` read
`pagination.recordsTotal` and fell back to the rows it was handed, so a page of 25 rows said "total
25" and `first + pageSize >= total` was true on page one. The widget's contract was written for a
total the server never sent.

A list read now reports one when the caller asks: `paging.count: true` makes `find` count the same
statement — filters, search, label joins and the record-level ACL all still apply — before
`limit`/`offset` and without the page's ordering, and answer
`{items: rows, pagination: {recordsTotal}}` instead of the bare array. Asking is opt-in because a
bare array is what every other caller reads: tap tests, the Playwright cleanup, `Navigator`,
`Explorer` and any realm's own projection. `useTableList` always asks, and both implementations that
can answer are updated — the generic `find` in the gogo db adapter and `profileFind` in
`realm/blong-sport`.

`items` is the key rather than the object's name because `resultSet` defaults to `items` in the
widget and in the report factory; the model's `browser.resultSet` is not read anywhere. A read that
ignores the flag still works: the widget then has no total, and the paginator enables "next" while
the page is full (`rows.length >= pageSize`) and hides the page count and the last-page jump, which
need a total to be meaningful. That fallback is what keeps a realm's own list readable without
touching it.

### D-823 — Asking in chat is a skill, and the channel follows the work

> _2026-11-11 · skills · active · sha256:1c9e5f1dfbd6_

Asking a person in chat is not a planning feature. The same question is asked while a plan executes,
and in a session with no plan at all, so the guidance moved out of the planner agent into a skill
(blong-ask) that the agent and the repository router both point at; a copy in the agent was a second
place to keep in step, and the agent now says only when to use it and where the channel comes from.
Two rules are added with the move. The channel is used when the editor's question tool reports that
the user is away, or when the user says to ask in chat — never read away as permission to decide
alone. And the conversation follows the work: the active plan's conversationId from its front
matter, and where no plan is active the channel kept for ad-hoc questions, blong-ask. That channel
exists in the dev workspace, and its id is the default conversation in
realm/blong-chat/.blong_callrc (payload.chat.conversationId), so a call that names no conversation
lands there; a plan's ask names its own id, which overrides the default. The channel is named after
the skill rather than after the bot, because #blong-bot was already taken by other testing work and
an account alias is not a conversation.

### D-824 — Plan format and tooling are a skill, planning is an agent

> _2026-11-12 · skills · active · sha256:6e135c3c9e94_

The planner agent held two different kinds of rule: how to plan, and how a plan is written down and
kept. Only the first belongs to an agent that stops when the plan is approved, while the format and
the tooling are what an executing session reads — the task line it follows, the entry it closes, the
board it syncs. So the shared half moved into a blong-plan skill carrying the document template, the
task-line contract, the front matter, the publishing command, working one task at a time, the
closing ritual, adopting what exists and the gates before hand-over. The planner agent is now a
third of its size and says only what planning has to do plus the craft that makes a plan reviewable;
the repository router points at the same skill whenever an explicit plan was given, so a session
that merely inherits one finds the format without loading the planner.

### D-830 — The deploy workflow builds the artifact's own project list

> _2026-11-12 · ci · active · sha256:c9b163e5326c_

Two jobs of `.github/workflows/deploy.yaml` pay for the whole monorepo twice. Run 43207810220
(blong-sport-v0.9.0, 2026-11-12) measured it: `Install` 197 s, `Build the package` 238 s, and the
`Deploy the scenario` and `Zip it` steps 2 s and 3 s. The install is the framework's dev dependency
tree — `blong-gogo`'s, where node-rdkafka's native build is the bulk — and the artifact holds none
of it: the deploy tree of the sport scenario carries twelve production packages.

The build is broad for the same reason: `rush build --to <realm>` follows the realm's
devDependencies transitively, so it built 27 projects for an artifact of 12. Per-project times from
that run: blong-browser 13.2 s, blong-test 9.2 s, blong-chain 7.4 s, blong-allure 6.7 s and
blong-template 4.9 s are dev-only and produce nothing the zip can run, while blong-gogo's own
`build` is `true` — its 0.01 s is not the cost anybody sees, the install of its tree is.

So the workflow restores the pnpm store from the cache the shared CI workflow publishes (restore
only, never written here) and builds the deploy scenario's own project list, which `rush deploy`
answers in `extractor-metadata.json`. Measured locally: the filtered build of the twelve projects
took 104 s, against 238 s in CI, and a store-only install of this repository is 9.5 s (@@D-551).

The restore names CI's whole path list rather than the one file this job uses, because the action
hashes that list into the cache version: a narrower restore misses an archive that exists, which is
how the first release run after this change installed cold (@@F-725). The `*/.rush` trees the
archive carries are then deleted before the install — they hold the build cache, and a hit there
against a checkout with no dist reports every project as already built, so the stale output of
@@F-555 would arrive in an artifact rather than in a test. The two-pass deploy looks odd and is the
cheapest way to stay correct: a deploy is two seconds, and the shipped set read from Rush beats a
list in the workflow that the next realm to grow a build would outgrow.

### D-831 — The framework build skips its declaration bundle

> _2026-11-12 · ci · active · sha256:1b6fac39d995_

`core/blong` builds in two halves: `heft build --clean` writes `dist/types.js`, and
`dts-bundle-generator` writes `dist/types.d.ts` from `dts-gen.config.json`. Only the first half is
runtime: the package's `default` export condition resolves `dist/types.js`, `./types` resolves
`types.ts`, and the TypeScript config sets `declaration: false`, so nothing but the bundle ever
produced a `.d.ts` in `dist`. The bundle is 34.7 s of the 98.9 s the deploy job spends on the
framework, measured locally on 2026-11-12, and it runs twice per release page — once in each job of
`deploy.yaml`.

The switch is the `BLONG_SKIP_DTS` environment variable, read by
`core/blong/scripts/buildDeclarations.mjs`, and it defaults to bundling. That default is the part
that matters: the release pipeline publishes the dist that its `publish-image` job built and packed
as the `build` artifact, so a job that skipped the bundle there would publish a package without
declarations. Only `.github/workflows/deploy.yaml` sets the variable, where the artifact is a tree
that a runtime mounts and nothing type-checks.

The `;` that joined the two halves became `&&` in the same change. With `;` the bundle's exit code
was the build's, so a failed `heft build` — a type error, most likely — could still report a
successful build. Nothing in CI was hiding behind it at the time (the bundler reads the same
sources), which is why the correction is safe rather than a second change to argue about.

### D-832 — A release batch converges the deployments that follow it

> _2026-11-13 · ci · active · sha256:ed7b07f95df8_

Answer to T-642 (`batch-follows`): the deploy workflow answers the `Release` workflow finishing and
converges, once per batch, every deployment whose `follows` list names a component the batch
released. The predicate is an explicit list in `.github/deployments.json` rather than the dependency
graph, because the graph cannot discriminate: with dev edges counted `suite` carries 25 components,
`sport` 27 and `chat` 24, which is nearly the whole repository — following it would redeploy
everything on every release while looking selective.

Each list is the deployment's production closure (what the artifact carries) plus `core/blong-gogo`,
whose version keys the framework image, and `core/blong-browser`, which the portal bundle is built
from. The deployment's own `release` is always a trigger and is not repeated. A name that no
release-please component answers fails the plan rather than waiting for a release that cannot come,
and the first run of that guard found three shipped packages release-please does not publish at all
(`blong-feedback`, `blong-realm`, `blong-template`, T-644).

The trigger moved from `release: published` to `workflow_run` for a second reason: a batch is six to
twelve releases on one commit (measured 2026-11-13: published 09:46:18-09:46:31, all at `2683b29`),
so a per-release trigger starts a run per component and every one of them builds the same artifacts.
One run per batch builds each artifact once, and it runs on the default branch, so the pnpm store
restore finally matches what CI saved — a tag run only ever sees its own (empty) cache scope.

`artifact` became a matrix over the plan and absorbed the operator call, because a matrix leg's
`outputs` are not addressable per leg: the digest a leg uploads is the digest it reports.
`operator-artifact` answers a batch containing a `blong-kustomize` release and reads the operator's
own version from the manifest at the tag, since the tag's suffix no longer names it.

Rejected: the per-release trigger with a ledger in release assets (a batch would still start a dozen
runs that mostly skip, and the ledger is a clever thing to trust); and the category predicate
(`core/`, `realm/`, `demo/`, `suite/`), which is simpler than a list but says that a release of any
library in those folders changes every suite. Verified against the real batch: the plan yields
`sport`, `chat`, `suite` and the operator; `blong-marine` alone yields `suite`; and a
`blong-dev`+`blong-docs` batch yields nothing.

### D-835 — blong-blob is the realm's name

> _2026-11-14 · cross-cutting · active · sha256:5f6ae0f4e96d_

The realm is `realm/blong-blob`, package `@feasibleone/blong-blob`, namespace `blob`. `blong-asset`
was the first choice and is taken: `core/blong-asset` is the process that serves a suite's browser
bundle, and the glossary's `asset server` entry already means that process, so a second meaning
would make both unreadable. `blong-document` is reserved by `sportDocumentModel`, whose comment says
the table moves to a `blong-document` realm unchanged, and `blong-object` reads as the `object` of a
handler triple. The name was confirmed in `#blong-ask`.

### D-836 — Blobs are served at /a/realm/key under one scope cookie

> _2026-11-14 · cross-cutting · active · sha256:3164b2309da1_

Stored blobs are served at `/a/<realm>/<key>` and the scope cookie is set with `Path=/a/`. One top
level prefix carries a single cookie name and a single ingress rule, while the second segment keeps
a blob attributable to the realm that owns it and lets a namespace granular deployment route by
prefix. The alternative, a flat `/a/<key>`, was rejected because a later per-realm split would move
every stored reference. Confirmed in `#blong-ask`.

### D-837 — The blob realm keeps no database

> _2026-11-14 · cross-cutting · active · sha256:10c55dfbd82c_

The blob realm has no `adapter/db`, no `subject` orchestrator and no `meta/type`. Everything a read
needs — content type, size, scopes, crypto parameters, expiry — is stored beside the bytes in the
backend, so the serving path never opens a database connection and a companion instance needs no
schema. This is the difference from `core/blong-server`: `srv` stores rows, the blob realm stores
objects, and a table mirroring the backend would be a second source of truth to keep in step.

### D-838 — One backend vocabulary with metadata beside the bytes

> _2026-11-14 · cross-cutting · active · sha256:318f35a909ad_

The backend is one adapter vocabulary — `blobStorePut`, `blobStoreGet` returning a stream,
`blobStoreHead`, `blobStoreFind`, `blobStoreRemove` — with two implementations in the initial scope.
The filesystem backend is `cacache`, whose index stores the metadata beside the content and whose
`get.info` answers a head without reading bytes; the S3 backend is the framework's `adapter.s3`
extended with a streaming get, and keeps metadata in a sidecar object `<key>.meta.json` because AWS
caps user metadata at 2 KiB. `IBlobMeta` is capped at 8 KiB and 64 scopes so both backends answer
the same shapes.

### D-839 — CBC with a random IV per blob and a plaintext digest

> _2026-11-14 · cross-cutting · active · sha256:437a2dee8c44_

Content is encrypted at rest with AES-256-CBC through `ut-function.cbc`, the key is a config
property, and every blob gets a random IV recorded in its metadata, unlike `ut-document`'s fixed
buffer — a fixed IV under one key makes two equal files distinguishable. Metadata stays readable.
CBC is not authenticated, so the plaintext SHA-256 is recorded at write and checked at read; a
mismatch is reported and the stream destroyed, which is the only point at which it can be.

### D-840 — An upload is prepare, raw PUT, then commit

> _2026-11-14 · cross-cutting · active · sha256:aa0fc6842906_

An upload is `blob.upload.prepare` (JSON, metadata and scopes), a raw `PUT` of the bytes, then
`blob.upload.commit` or `blob.upload.discard`. The split is what lets the browser stream a video
without base64 and without a body limit, keeps metadata a validated payload rather than headers, and
gives a temporary record a definite lifetime before any byte arrives. Small payloads skip it through
`blob.blob.add` with `contentBase64`, capped by `base64MaxBytes`.

### D-841 — The gateway gains a raw-body route

> _2026-11-14 · cross-cutting · active · sha256:e1278dd52d5e_

The gateway could only accept JSON envelopes: every route validates a body against a TypeBox schema
and fastify's default limit is 1 MiB, which no file can cross. `core/blong-gogo` gains a raw-body
route — a stream content type parser registered when `gateway.rawBody` is on, plus a per-route
`bodyLimit` — so a handler receives a `Readable` and the gateway sends the returned one unchanged.
`RestFs` already adds such a parser for its own routes; this is that pattern given to a realm.

### D-842 — A record points at a blob with blob://realm/key

> _2026-11-14 · cross-cutting · active · sha256:0c667cea9c2d_

A record points at a blob with the URI `blob://<realm>/<key>`, stored in the URL column the record
already has — `party.person.photoUrl` and `sport.document.referenceUrl` — and an absolute or
relative URL keeps meaning an external file. A new column per model would double the ways to say the
same thing and need a migration for a change that is a value, not a schema.

### D-844 — Image variants come from sharp; PDF preview is deferred

> _2026-11-14 · cross-cutting · active · sha256:37fe4eb58141_

Image variants — thumbnail, normalised and cropped — are produced at commit by `sharp` and stored as
derived blobs under the same key, so the serving route never generates anything. A PDF preview needs
a rasteriser in the image, which the first scope does not carry: the route returns the document type
and the browser shows an icon, and the work is recorded as a todo.

### D-845 — Each realm that owns blobs declares its own claim

> _2026-11-14 · cross-cutting · active · sha256:35ec9550679a_

The realm is a companion, and the store belongs to the realm that owns the blobs. `blob` declares
`k8sRealmRole: 'companion'` and no volume of its own; `party` and `sport` each declare their claim
and their own `/a/<realm>` ingress rule, which is what makes the sport deployment grow two claims
rather than one. A single claim declared by the companion would be deduplicated across processes —
`blong-kustomize` keeps one claim per volume name, whoever declared it — and would have to be
ReadWriteMany, a class not every cluster offers, with every realm's files in one directory that
cannot be backed up or given a quota per realm. Filesystem is the default store, so a suite gains
storage by wiring the companion and declaring the claim beside the realm that writes.

### D-846 — The cipher is node's AES-256-CBC, not ut-function.cbc

> _2026-11-14 · cross-cutting · active · sha256:1efcde02aea3_

The store encrypts with node's own AES-256-CBC rather than `ut-function.cbc`. That package pads the
value and buffers it whole, so a 200 MiB upload would be held in memory, and it generates one
initial vector for the life of the cipher object rather than one per blob. The cipher is therefore a
`Transform` built from `crypto.createCipheriv`, taking the same hex key, `aes-256-cbc` by default,
and a random 16-byte IV recorded in the blob's own metadata. Everything else the plan decided
stands: metadata unencrypted, a plaintext SHA-256 in the record checked on the way out. The question
was put to `plan-blob` and is left open; if the answer is the package, the embedded base64 path can
use it while streams keep this one.

The owner confirmed this choice on 2026-11-14.

### D-847 — A realm group reads its own slice; a library reads settings passed to it

> _2026-11-14 · cross-cutting · active · sha256:8dc70d8c8acf_

In blong-blob the cipher needs the realm's key, and a library() closure cannot read the port's
block: `handler(({config}) => ...)` is handed the group's folder slice (`blob.blob`, `blob.upload`,
`blob.scope`), while the port's own block (`blob.blobDispatch`) is only visible as `this.config`
inside a handler method (@@F-641). `blobCipher` therefore takes `IBlobSettings['crypto']` as a
parameter and `blob/blobSettings.ts` is the single place that shapes a group slice plus the port
block into what a handler needs, with the port winning. A library that captures `config` at load
time sees an empty object and fails at run time with "no encryption key is configured", which reads
like a missing deployment secret rather than a wiring mistake.

### D-851 — The scope cookie cadence is proven in the shell, not in the realm's browser run

> _2026-11-14 · cross-cutting · active · sha256:dab62861d7b8_

The plan put the scope cookie's issue call in a realm browser orchestrator and its verify in the
realm's browser tap run (`realm/blong-blob`, `npm run ci-test`). A browser test group cannot reach
it: `findHandlers` walks the calling port's own `importedMap`, and a test group loads into the test
layer's port, so `portalConfigGet` resolved to a sibling port and the call went remote
(`remote.bindingFailed`). Party's browser groups only ever call server methods over HTTP, which is
why the limitation had not shown. So the realm publishes the name through `portalConfigGet`
(`browser/orchestrator/scope/blobScopeIssue.ts`) and the cadence — one issue per session, a second
after a grant changes, none when the suite names no method, and a failure that leaves the page up —
is proven in `core/blong-browser`'s `App.test.tsx`, where the effect lives. The realm's tap run is
left exactly as it was (242/242).

### D-861 — Planning decisions get a list, and an entry each

> _2026-11-15 · cross-cutting · active · sha256:a95823fd5b5a_

A plan makes choices before it is approved — which store, which layer, which default — and until now
they lived in the prose of `## 2. Technical approach`. The decisions taken while _executing_ the
plan had entries with ids and a line on the board; the planning ones had neither, so a comment could
not cite them, `plan status` did not count them, and a reader who wanted the reasoning reconstructed
it from sentences. The blob plan made three decisions during drafting and recorded them only once
the work had started, which is the wrong order: a decision is what the tasks rest on.

So the plan format gained `### Decisions this plan takes` as the first subsection of the technical
approach, `- <title> · area: <area>` with the detail indented below, and `plan init` converts each
line into a `D-` entry exactly as it converts a task into a `T-`: the entry holds the reasoning, the
line keeps the title and a link, `plan check` reports an uncreated or drifted one, `plan sync`
re-renders it, and `plan status` counts it. A plain bullet was chosen over a checkbox so the task
parser never reads a decision as work, and the heading is looked up by its text so a plan without
one parses exactly as it did before.

What stays separate is the `## Decisions and frictions` section the tool writes: a decision taken
_while_ the plan is executed goes in with `memory add decision --plan`, because the two lists answer
different questions. The decisions list is the approach's premises, read before approval; the board
is the record of what changed on the way, read afterwards.

### D-862 — Markdown is repaired by lint --fix, not by a script

> _2026-11-15 · cross-cutting · active · sha256:8116bf088372_

Fixing markdown by hand was costing sessions more than the work that produced the text: a table
whose pipes did not line up and a paragraph wrapped at 96 columns were re-flowed with a throwaway
`python3` block, which is neither reproducible nor what CI checks. The editor already repairs both
on save — `markdownlint` is registered as the markdown formatter — and the same repair was already
in the repository as `lintFix`, which runs prettier, then `markdownlint --fix`, then prettier again.

So there is one repair and it is a command: `blong-dev lint --fix --files <paths>`. What each half
covers is worth knowing. markdownlint fixes the mechanical rules — list markers, blank lines around
lists and fences, trailing spaces, emphasis style, trailing newline — and it does **not** fix
`MD013` or `MD060`, because only a formatter knows the configured width; prettier is what re-wraps
the prose and aligns the table, which is why it runs first and last. `lint` now also counts the
findings a formatter would repair and says so, so the next session does not have to discover the
command by reading its source.

The commands that write a markdown document call the same function instead of wrapping their own
text: `glossary add` and `glossary remove` repair the page after they write it. Memory files are the
one exception, and deliberately: a memory file is a format — a generated index, ids allocated across
files, and a `## Manual` section that is the user's own and must survive byte-for-byte — so
`blong-dev memory format` stays its fixer (@@D-819). A path prettier ignores (`dev/`, `plans/`) is
skipped silently, which is why a run that only prints `✎ prettier` proves nothing; `git diff` does.

### D-863 — A memory title names the thing, within 100 characters

> _2026-11-15 · cross-cutting · active · sha256:d8c669604284_

A memory title is the only handle a reader has. Ids are a side note — nobody searches for `T-668` —
so the title is what a list, a search hit and the plan's own board show, and two things about it
were wrong.

The first is the budget: 80 characters, inherited from a screen width, was short enough that a title
naming both its subject and its verb had to be abbreviated into a generic phrase. It is now 100, the
same width prose is wrapped at, so a title can say what it means in one line (@@D-807 keeps the task
line's contract and now carries the number).

The second is the shape. A plan that ends each group with a verification task produced
`Group 3 verification` four times in one plan: a title that names a position in a document nobody
will read again, and the same title in every later plan, so the entries cannot be told apart. A
title has to survive its plan — the group, the numbering and the order are gone by the time it is
found. So a group's verification task is titled with what it proves ("Verify the store is a
configuration value, not a code path"), the planner agent and the plan skill say so where the titles
are written, and `plan check` reports two shapes as notes rather than errors: a title that is
positional (a position word plus nothing but `verification`, `tests`, `docs` and their kin), and one
that repeats an existing entry's title. A note, not a problem, because the plans that already carry
those titles are finished work — `F-746`, `D-860` and the rest are cited by their ids, and renaming
an entry to make a checker happy costs a reference and buys nothing.

### D-877 — A plan's body sits below a blank line, indented four spaces

> _2026-11-18 · cross-cutting · active · sha256:f304f968ddfa_

A plan's detail is a blank line and then a paragraph indented four spaces, and a title the formatter
wraps is still one logical line. Prettier is kept for plans — the exemption idea was withdrawn — so
the format has to be one prettier leaves alone: a lazy continuation is re-flowed into the title's
paragraph and a `- verify:` at six spaces is glued to the prose above it, which is how a save once
destroyed nine task lines, seven areas and twenty-six verify items. With the blank line, prettier
re-indents to its own four spaces, wraps the prose at the print width and leaves the list items
alone. A title wider than the print width still wraps, which is why `readWrappedTitle` in
`planParse.ts` joins every indented line up to the first blank back into the title and re-parses it;
a task whose area genuinely does not arrive is still reported rather than guessed.

### D-899 — Reference scheme becomes `lukaot://`

> _2026-11-18 · cross-cutting · active · sha256:d589cf71f716_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

A v2 that still prints `semlog://` is a

half rename that every later reader has to learn. The editor link handler and `blong-dev log` are
the only two consumers, both in this repository, and both are updated in one task.

### D-900 — The framework's call sites are converted here; the rest are follow-ups

> _2026-11-18 · cross-cutting · active · sha256:9472376c7840_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

All

93 `this.log?.level` sites in `core/blong-gogo` become declared `framework.*` signals in this plan,
and `realm/blong-agent` proves a realm's shape beside them. The other 46 sites — 13 in
`realm/blong-kustomize`, 10 in `core/blong-mock`, 5 in `realm/blong-chat`, 3 each in
`core/blong-browser` and `test/framework`, and one or two in four more — stay on `this.log` until
their own sweep. That is why lukaot keeps a compatibility logger: a remaining call _declares_ a
legacy signal per namespace, level and message on first use, so it has identity, policy and
retention meanwhile, and the list of what it declared is the work order for the follow-ups.

### D-911 — The level-call sweep stops where packages own no port

> _2026-11-19 · cross-cutting · active · sha256:2c2d5e043a4b_

The sweep that removed the framework's level calls reached every package that owns a port, and
stopped at the three that do not. A port's vocabulary is the declarations of the layer folder the
port serves: `attachSignals` is handed one layer's `lukaot/` bundle by `layerProxy`, so a name
exists on a port only if a _layer_ declared it. `core/blong-mock` is a bundle a host realm attaches,
`core/blong-chain` is a class with an injected logger and no port at all, and `core/blong-browser`
runs on the browser platform, where `load.ts` resolves the attacher to `undefined` because
`signals.ts` reaches lukaot's root and thereby `node:async_hooks` (the same reach T-732 records).

So the 15 calls still counted by `blong-dev legacy` are not a conversion left undone; they are a
seam that does not exist. The decision is to stop the sweep there rather than to declare the
identifiers in each host layer: a name declared by a consumer, matched by a library's string, is a
coupling no compiler checks, and it would have to be repeated in every realm that attaches the
bundle. What is missing is the one rule a package-scoped vocabulary needs — the declarations a
package ships compose into the vocabulary of the port its code runs on, the way the framework's own
vocabulary composes — and that rule is worth its own pass with the browser platform as the second
half of the proof, not a tail on this one.

### D-915 — The lukaot docs are organised by kind, each with the old code beside the new

> _2026-11-19 · docs · active · sha256:3773b1e1dfed_

The lukaot pages are organised by the **kind** a reader is writing, not by the part of the machinery
it travels through. Each kind has one section in the pattern page and the same three parts in the
same order: the code a service writes today, the declaration that replaces it, then the field
reference and what the declaration buys. A reader who has to add an error does not have to know
where errors sit in the pipeline first, and a reader comparing the two approaches compares like with
like.

Two things follow. The concept page is deliberately a map rather than an introduction to logging:
four rows, four links. And the rationale page carries the **evolution** — a sentence, structured
logging, the previous package's derived identity, declared identity — because the design only makes
sense as the third answer to a problem the first two could not finish, and a reader who does not
know the second answer will read the third as arbitrary.

### D-918 — A library contributes to the port that hosts it; a class with a logger builds a view

> _2026-11-19 · cross-cutting · active · sha256:237aeb1fc11f_

Two shapes were possible for the packages that own no port, and the tree needs both. A **library
whose code runs on a host's port** — `blong-mock`'s handlers, which execute on whichever realm
attached them — declares with `contribute`: the names are registered at the package's module load
and composed into every port the framework attaches a vocabulary to, ahead of the layer's own. A
host cannot redeclare one, because composition refuses a duplicate where it always did, so a
library's names are the library's. A **class handed a logger** — `blong-chain`'s executor, which a
test run or a demo constructs with no port anywhere — is not on a port and cannot be: it builds a
view over its own logger with `signalView`, the same three lines the flow fixtures use, from its own
declaration.

Keeping these apart is what stops `contribute` from becoming a process-wide registry that everything
dumps into: a name is contributed only when the code that reports it can run on a port it does not
own. The alternative for `blong-mock` was for every host to declare the mock's names in its own
layer vocabulary — the same ten names copied per realm, matched by a string no compiler checks — and
that is what this removes.

The browser half is not covered: `BrowserLog` carries no `signalFor`, so a component in a page has
no proxy to call, and the loader skips the attacher for that platform. That is the remaining three
call sites and it is a change to the browser log rather than to this seam, which is why it is a task
of its own.

### D-942 — tsconfig types: `["node"]` is free here and stays

> _2026-11-20 · cross-cutting · active · sha256:7db177675e5b_

`"types": ["node"]` in a package tsconfig costs nothing on the TS server here and is worth keeping.
The field only controls automatic inclusion of `@types` packages as global declarations; it does not
affect files reached through imports and it does not change `lib`. Rush with pnpm isolation gives
each package a `node_modules/@types` holding only the types it declares, and the repository root has
no `node_modules/@types` at all, so there is nothing else to auto-include. Measured on the 16
projects the semantic server loads, switching every one of them from its declared list to
`types: []` changes no file at all: 19254 source files either way, because the node declarations
arrive through imports in every package. What the field does cost, when it does anything, is the
node globals themselves: a program with `types: ["node"]` holds 107 files more than one with
`types: []` (66 in `@types/node`, 41 in `undici-types`) and about 23 MB of heap, validated against a
real root file because `createProgram` silently includes no automatic directives when the root list
is empty. So the `@types/node` dependencies added for lukaot to several packages do not add a type
graph, and they add no second copy: all 16 programs resolve one physical `@types/node` (24.12.0)
even though 17.0.45 also sits in the pnpm store. The field therefore has no effect on the heap
problem of `F-782`. Its value is determinism: it keeps a hoisted `@types` package from silently
injecting globals, and in `tools/blong-graph` it is what makes the node globals exist at all, which
is why that package gained `@types/node` in the same commit. The thing to watch is the opposite
direction: a package that relies on globals from another `@types` package loses them unless they are
listed, which is why `ext/rest-fs` names `["node", "vscode"]` and others name `["jest"]` or
`["bun", "web"]`.

### D-960 — A lost log batch is an error, not a warning

> _2026-11-22 · cross-cutting · active · sha256:bf8e00ab7b95_

A writer that could not send a batch used to say so with `process.emitWarning`, and the framework
turned that event into a record at warn level. A lost batch is not a caution: the records in it are
gone, and an operator filtering at warn level reads those lines as noise beside a deprecation. The
writer cannot report it as a record of its own, because a record about the destination's failure
would travel through the destination (F-811), so the channel stays the runtime's `warning` event and
only the severity changes: the event is emitted with `type: 'Error'` so the terminal line reads as
an error rather than a Warning, and the framework's reporter writes the record at error level under
a declared identifier of its own (`frameworkLogDestinationFailed`, keyed on the code the writer
exports). The generic `frameworkProcessWarning` keeps the warn level that a deprecation or a
listener leak deserves. Two identifiers rather than one because the level is the whole difference a
reader sees, and a declaration carries exactly one level.

### D-982 — The worker pins the runtime to the SDK's copilotCliVersion, not the newest release

> _2026-11-24 · cross-cutting · active · sha256:a99e1fb60537_

realm/blong-agent/copilot-runtime.sh (moved there from common/) provisioned v1.0.115-8 while
@microsoft/copilot-sdk 2.0.1 declares copilotCliVersion 1.0.114 and refuses a runtime outside
protocol window 4 on connect (`dist/client.js`), so the pin is one string (RUNTIME*VERSION) that
moves with the SDK bump. The 1.0.115-8 tag is also a prerelease, which releases/latest does not
resolve. The script's COPILOT_PROVIDER_API_KEY is likewise written for a manual run only: 1.0.114
reads COPILOT_CONNECTION_TOKEN, COPILOT_HOME and the COPILOT_RUNTIME*\* pair and nothing else, while
a realm session carries its own key from the account's apiKeyEnv.

### D-983 — The worker's GitHub credential is a fine-grained token held by the gh CLI, not a deploy key

> _2026-11-24 · cross-cutting · active · sha256:d93ea4c158aa_

The harness's bundled skills shell out to `gh` for pull requests, issues, `gh api` and CI
(`gh pr create|edit|view|comment|merge`, `gh issue view`, `gh auth status|token` in the 1.0.114
bundle), so a deploy key covers none of it and an SSH key alone leaves the agent unable to open a PR
or read a run. GitHub's manual says a fine-grained token should not go through
`gh auth login --with-token` (the inherent scoping confuses commands that reason about it) but
through `GH_TOKEN`, so that is where copilot-runtime.sh puts it: the worker's environment file,
which the unit loads, so gh and every child of the runtime read it. git presents the same token
through gh's credential helper, and an SSH-shaped github.com remote is rewritten to the HTTPS form,
so either URL a ticket names reaches the same credential. A GitHub App minting per-installation
tokens is the fleet-scale successor and is not built; until then every host holds a long-lived
token, which is why it must be fine-grained, limited to the served repositories and given an expiry.

### D-1002 — The dev Kafka broker keeps its log on a volume and provisions no topic

> _2026-11-27 · ci · active · sha256:729aa7b004f5_

The k3d broker in `test/integration/kafka-deployment.yaml` now keeps its log on a `kafka-pvc`
PersistentVolumeClaim mounted at `/var/lib/kafka/data`, which is what `KAFKA_LOG_DIRS` names, so the
topics and their records survive a cluster restart. Before it kept no volume and every restart
brought the broker up empty, which is why the Deployment carried a `postStart` hook that recreated
`blong-integration` and re-seeded it and why a one-shot Job existed beside it (`D-498`). The
deployment now provisions no topic and seeds no message: a realm declares the topics it reads or
writes, seed rows included, in its own `meta/kafka/`, and the adapter provisions them at start
(`@@D-1001`). The Job is gone with the hook, and the commander's explorer declares the demo row it
shows.

The strategy is `Recreate` because one ReadWriteOnce volume cannot be mounted by two pods and a
rolling update would leave the new pod waiting for the old one to let go of it. No `securityContext`
is set, matching the mysql and mongodb manifests in the same folder: the cluster's default
`local-path` storage class hands the pod a writable directory, so the image's own user needs no
`fsGroup`. In combined broker/controller mode the metadata log lives in the same directory as the
data, which is why `KAFKA_LOG_DIRS` is set and `metadata.log.dir` deliberately is not — Kafka
refuses that setting when the process is a broker too. This is the Kafka half of `T-062`; minio,
redis and vault are still ephemeral, as that entry says.

### D-1014 — A forbidden call in the architecture diagram is a dashed edge labelled discouraged

> _2026-11-25 · docs · active · sha256:801ea0f64b7b_

In `docs/blong/draw/archify/blong-architecture.json` a call the layer rules forbid is drawn as an
edge with `variant: "security"` — the stylesheet's only dashed variant — and `label: "discouraged"`,
matching the orchestrator-to-foreign-adapter arrow that was already there rather than inventing a
fourth look; the legend chip and the view note carry what the red dashed line means in prose. A
process is a narrow vertical stack whose adjacent boxes are already joined, so a forbidden edge
between two boxes of one process needs an explicit `via` corridor: the admin SQL adapter leaves its
right side at `x=264` and re-enters the orchestrator, and the chat adapter leaves its left side at
`x=1130` into the webhook adapter because the chat column's right corridor is already taken by the
edge that joins the chat orchestrator to the agent process. A view whose `focus` names one endpoint
must name the other, so the chat view gained the outbound adapter in the same change.

### D-1018 — A command is run so its silence means something, and that rule is written where agents read it

> _2026-11-25 · cross-cutting · active · sha256:f5622ff0d0f5_

A command is run so that its silence means something. The rules that follow from that, and the one
place they are written so every agent reads them rather than rediscovering them one empty result at
a time, are the `[CRITICAL_COMMANDS]` block of `.github/copilot-instructions.md`.

Three of the four rules exist because a run that reported nothing had not failed — it had asked a
question or been moved aside. `npx <tool>` at the repository root invents an install and prompts,
which is why a package's tool runs from its package or through `blong-dev`; a redirect to a file
hides the prompt in the file, which is why a command that is meant to be waited on uses `tee` and
keeps stdout on screen; and a `timeout` wrapper makes the runner treat the process as idle and take
its output with it, which is why the bound is the runner's own detection rather than a number picked
in advance.

The fourth is about the verdict rather than the visibility: the exit code is printed in the same
invocation, because `cmd | tail -3` reports the status of `tail` — a passing tail over a failing
command is green. A narrowed view is read after the run, from the log, never instead of it.

### D-1021 — A runbook is a script, and a resource it provisions is a kustomization

> _2026-11-26 · cross-cutting · active · sha256:fb5c610becd1_

A runbook that says what to type drifts from what the cluster needs, and a heredoc in a workflow is
a resource nobody reviews. The rule for a deployment: whatever the operator can provision belongs in
the operator — the suite's identity grant is the case that widened its rights for exactly that
reason — and what remains is a command whose resources are committed YAML, applied with
`kubectl kustomize <dir> | kubectl apply -f -`. That remainder is short and each piece exists only
because something must be there before the operator is asked: the namespace a declaration lives in,
the tenant's rc Secret and its master key, the operator's own grants, an optional database restore
for a cut-over, and the declaration itself. The prose keeps the why and names the command, stating
only what a command cannot: why the data goes first, why the operator may not grant itself, why the
rc file is the tenant's, why its secrets are sealed, and why the first declaration is a draft. The
command is `blong-kustomize provision`, in `realm/blong-kustomize/bin/provision.ts` rather than a
shell script of one tenant's: it takes the suite or realm it is run in, or a generic configuration
when the folder is nobody's package, and `blong-kustomize init` writes the two files a tenant edits.
`suite/blong-suite/system/provision/` is the same folder shape for the deployment CI runs, and it
replaced the workflow step that created the namespace and the rc Secret by hand.

### D-1023 — The master key is part of a deployment, and the tooling owns its value form

> _2026-11-26 · cross-cutting · active · sha256:c100c4eaf2f3_

`BLONG_MASTER_KEY` was documented as the switch that decrypts a configuration's secrets and nothing
in the repository used it: no tree put it in a workload, no command wrote a sealed value, and a
coding agent reading an rc file — or `kubectl get secret -o yaml` — saw every credential in
plaintext. Three things changed together. `core/blong-lib/secret.ts` owns the form: a value is
`${decrypt('<hex>')}`, the ciphertext is hex because `cbc.decrypt` answers an empty string for
base64 rather than failing, the key is 64 hex characters because `cbc` reads a string key as hex and
`aes-256-cbc` takes 32 bytes, and `secretDecrypt` refuses anything it could not read rather than
handing back nothing. Every workload in a generated tree reads `BLONG_MASTER_KEY` from the
`blong-master-key` Secret as a required variable, so a tenant without the key fails to start instead
of holding a credential that cannot work. And `provision tenant` creates that Secret from the key in
its own environment, leaving an existing one alone: rotating a key makes every ciphertext that used
it unreadable, which is the tenant's decision and not a provisioning step's. The tooling is
`blong-kustomize secret key|value|seal|open|list`, which never prints the key and never echoes a
plaintext it did not have to.

### D-1049 — The deploy workflow fails on the deployment's outcome, not on the announcement

> _2026-11-29 · ci · active · sha256:9fcbaecf5bc9_

A green Deploy job was not a deployed release: the tenant seam of kustomize.release.approve patches
the CR and answers immediately, so HTTP 200 meant the declaration was patched and the job exited
before the pass that could fail. The workflow now judges the announcement itself (JSON-RPC error,
report.updated, and report.pass.failures for the operator's synchronous pass), polls the sibling
route kustomize.release.status after announcing, and waits for a phase at the released
observedVersion — Ready succeeds, Failed names the operator's own message, no convergence within
DEPLOY_TIMEOUT fails. An operator without the route answers 404 or -32601 and the step says so
instead of failing the release. The operator alias can now be dispatched on its own, so a batch
whose operator-artifact job was skipped can be repaired without inventing a release.

### D-1064 — The factory map is an Archify candidate, not mermaid

> _2026-12-02 · docs · active · sha256:e631f09ee55d_

The factory map is an Archify architecture candidate
(`docs/blong/draw/archify/software-factory.json`), and both the concept page and the blog post frame
it instead of carrying a mermaid block. The mermaid version was measured at 50% empty canvas with
labels that shrank to nothing in a docs column, because dagre picks the geometry: five attempts at
nested subgraphs and rank hints produced 4:1 and 1:2.2 aspect ratios with no way to say where a node
goes. An architecture candidate inverts that: `pos` and `size` are authored, a host is a
`boundaries` region over the nodes it wraps, a brand mark comes from the catalogue (MySQL, DeepSeek,
Ollama, qwen), and `meta.views` gives a reader the loop, the hosts and the two tokens one at a time.
A hand-built `@xyflow/react` page was the alternative and is not needed: the viewer the pipeline
already stages is an interactive canvas with zoom, focus and view modes, and it costs the docs
package one `draw/archify` candidate rather than a component, a CSS layer, a dark-mode variant and a
dependency bump in a package nothing uses. The gates are strict but mechanical — `validate` reports
the exact square a label or route offends, and the composition profile (`showcase`) is what a
reader's legibility is checked against. Hand routing is the trap: `via` points are validated against
perpendicular edges, region borders and crossings, and eight finalize cycles reduced to leaving
`route`/`via` unset and letting the planner place the lines. The poster is captured at
deviceScaleFactor 0.75, so at 1688 units wide it lands at 1212px and reads as a thumbnail inside a
docs column; the frame's zoom, its views and "Open full screen" are how the labels are read. Two
facts the picture must keep: `blong-chat` ships in the same deployment as `blong-agent`, so it sits
inside that host's boundary rather than beside Slack, and Hindsight is reached by the Copilot
runtimes, not by the realm — with two calls, `retain` and `recall`, which is what those arrows mean.
The geometry is what keeps it readable: GitHub in one column, each runtime host a row of two — the
runtime beside the cluster it drives — and no wider corridor than the arrows need. The memory tool
is drawn as one `retain`/`recall` pair from runtime A rather than a pair from each host: four arrows
between two runtimes and one bank had to cross the clone column, and every attempt to route them
either cut a node or fenced the delegation arrows. One pair plus the card saying both runtimes call
the bank keeps the picture honest and the corridor clear. The architecture renderer draws a single
arrowhead (only `marker-end`), so a two-way call is a single-direction dashed edge whose label names
both calls — and each runtime keeps its own channel, because dropping one leaves that host with no
line to the bank.

### D-1065 — A browser glob excludes tests, so a colocated test cannot ship

> _2026-12-03 · cross-cutting · active · sha256:67999edb1075_

A browser build imports its folders, not a list of files: the loader's browser entries hand
`import.meta.glob` a pattern, and a pattern imports what it matches.
`core/blong-gogo/src/codec/browser.ts` matched `./adapter/**/*.ts`, so a test colocated beside an
adapter was a codec as far as the build was concerned. The OpenAPI client change added exactly that
file, and the browser graph then carried tap — with glob, mkdirp, rimraf, resolve-import and the
rest of tap's tree behind it — into every browser build and every Storybook build.

The symptom was two failures that looked unrelated. `blong-browser`'s `browserBundle` test failed on
rule 2 with 109 node builtins and no import of the application's own to explain them, and Chromatic
build 402 failed two BlobImage stories whose `play` could not find a button: with tap in the graph
the built storybook renders an empty `blong-app` div, so the interaction had nothing to query. Both
were reproduced locally by putting the test file back, and both disappear with the exclusion.

So the three browser globs exclude `*.test.ts`, and the bundle test asserts that no test module is
in the graph — naming the file and the chain that imported it, which is what the 109-builtin message
could not do. The rule is narrow on purpose: a test is never a module any build should reach, and
the browser entries are the only globs in the loader that import a folder whole.

### D-1156 — The legacy unprefixed columns are mirrored until they are dropped

> _2026-12-10 · cross-cutting · active · sha256:939045a74941_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`ticket`, `agent`, `chat`, `feedback`, `gateway_subscription` and `blong-marine` already declare
`createdAt`/`updatedAt` (marine also `createdBy`/`updatedBy`, as integers). They gain the prefixed
pair and keep the old names for now: the helper detects both sets on the table spec and writes the
same value to both, so a legacy `NotNull` column stays satisfied and a reader that predates the
release keeps working. The mirror is deleted with the column, and historical rows are backfilled in
between (next bullet).

### D-1157 — Historical rows are backfilled by a guarded SQL script after the release

> _2026-12-10 · cross-cutting · active · sha256:137337ddbcd6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`tools/blong-dev/sql/audit-backfill.sql`, run once per database after the new version is deployed
(the columns must exist first). One block per table checks `information_schema.tables` and runs the
`UPDATE` through `PREPARE`/`EXECUTE`, because a statement naming a table that does not exist fails
at parse time; the assignment is `COALESCE(<object>CreatedAt, createdAt)` so a second run never
overwrites a value written since the deploy. `blong-marine`'s legacy actor columns are integers, not
resource ids, so only its timestamps are copied and the prefixed actors stay `NULL`.

### D-1158 — This plan records provenance; it does not change what a seed replaces

> _2026-12-10 · cross-cutting · active · sha256:8fb0002928c5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`@@D-487` is explicit that seed semantics must not be inferred from the code: until the
replace-vs-keep policy is decided, a merge keeps replacing what it names. This plan makes the
decision possible by recording who wrote a row; `@@T-291` stays open for the policy itself.

### D-1181 — Numbers follow the 350/360/370 bands and may repeat between unrelated tables

> _2026-12-12 · cross-cutting · active · sha256:3ee15b228d4b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

A band states the table's dependency shape, not a reservation: `350`–`359` has no foreign key,
`360`–`369` one, `370`–`379` more than one. Two tables in a band that do not relate share the
number, so a realm's numbers stay short and a new dependency moves one number rather than a
sequence. Leaving the 200/300/400 bands would keep the coordination burden the request removes; the
relative order inside a dependency chain is unchanged.

### D-1182 — A dependency overrides the band

> _2026-12-12 · cross-cutting · active · sha256:5c5f831110b6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

The band is the default and the foreign key still has to be created after its target. `ticket.tag`
carries one foreign key and would sit in the 360 band, while `ticket.assignee` and `ticket.event`
carry two and share `ticket.ticket`'s band. All three point at `ticket.ticket` (five foreign
keys, 370), so each takes 371. The same promotion puts `feedback.item` and `feedback.shot` at 371,
`gateway.subscription` at 371, `sport.attachment` at 371, and `core.property` and `core.label` at
361 (within their own band, above `core.resource`). A promoted table keeps the band of its deepest
dependency and the declaration carries a comment saying which target put it there.

### D-1183 — A realm a suite ships is a runtime dependency, not a dev one

> _2026-12-12 · cross-cutting · active · sha256:dc476283f772_

A framework realm is built-in only where it resolves, so a package whose browser half attaches
`@feasibleone/blong-realm/browser.ts` declares the same package as a runtime dependency. The loader
asks the manifest in all three dependency maps, which is right for a workspace and wrong for an
artifact: `devDependencies` resolve in the repository and are excluded from the deploy closure, so
the realm was drawn and unserved. The alternatives were rejected for narrow reasons. Making the
deploy closure add the framework realms would contradict the loader rule that the suite's manifest
decides which realms it ships, and would carry realms a suite never uses. Failing hard on an
unresolved declared realm would break a package whose own tests load it from the repository, where
the declaration is honest. The declaration therefore moves to `dependencies` and the loader warns,
naming the realm and the remedy, because the silent skip is what let a broken deployment look like a
cipher problem.

### D-1223 — The realm is a release-please component, so a change to it reaches the deployment

> _2026-12-12 · ci · active · sha256:eba8cc8a9b2c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/505).

`deploy.yaml` plans a deployment from the components a release batch published, so a package
release-please does not publish merges with no tag, no batch and no deployment — the gap
`@@T-644@root` records. This plan registers the realm and adds it to sport's `follows`; the guard
refuses the name otherwise.

### D-1280 — The framework image is built and scanned in the pull-request Build

> _2026-12-17 · ci · active · sha256:90acb2e6fb6f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

`build.yaml` gains an image job that runs on release-please PRs and on source PRs whose changed
paths can affect the framework image (the Dockerfile, `rush.json`, Rush config/lockfile, and the
packages in `blong-gogo`'s deploy closure). It calls the existing shared Docker workflow with
`anchore/scan-action` failing on criticals, pushes a staging tag keyed by the checkout tree
(`ghcr.io/feasibleone/blong-gogo:tree-<tree>`), and uploads a small `image-release` metadata
artifact holding the tree, staging tag, digest, version label and scan verdict. Vulnerability
information is therefore available before a release PR is merged.

### D-1281 — The release promotes the release-please PR's image, never a feature PR's

> _2026-12-17 · ci · active · sha256:08c5314f7c82_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

Release-please bumps `package.json` versions in the release PR, so a feature PR image carries stale
versions. The release PR's tree already carries the bumped versions and changelogs, and its image is
built from that tree; release checks the tree equals the released tag commit's tree and that the
scan verdict passed for that digest, then retags the digest to `v<version>` with
`docker buildx imagetools create`. A feature PR image is never promoted across a version bump.

### D-1282 — Release work is anchored to the released tag commit, not to main HEAD

> _2026-12-17 · ci · active · sha256:27a5d530f916_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

A metrics commit can land on main right after a release PR merge: the tags for v1.67.0 point at
`fc83cd8a` while the Release workflow ran at `19a9e590`. HEAD's tree therefore cannot identify the
tested source. The `release` job resolves the released tag commit (all tags in a batch point at the
same commit) and exposes it as an output; `setup-node`, `publish-package` and `publish-image` check
out that commit. Reuse checks compare against its tree.

### D-1283 — A failing release-PR image scan stops release-please before it creates tags

> _2026-12-17 · ci · active · sha256:73fbf7c8aa5c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

The Release workflow cannot rely on required checks because main is unprotected. Before
`googleapis/release-please-action` runs, the `release` job detects when HEAD is the merge commit of
a `release-please--*` PR (via the GitHub API and `git tag --points-at HEAD` being empty) and
requires the Build run for that PR's head SHA to carry a tree-matching `image-release` with
`scan=pass`. A missing or failing verdict fails the job with the reason in the run summary, so tags
and releases are not created. Pushes that are not a release-PR merge and repair runs with tags
already at HEAD skip this preflight; the existing scan on the publish path still gates them.

### D-1284 — The vulnerability summary is parsed from structured scan output and always written

> _2026-12-17 · ci · active · sha256:721159ed605b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

`anchore/scan-action@v7` exposes `json`/`sarif` outputs and an `output-file`, not `table`. The
shared Docker workflow asks for JSON, renders the critical rows and counts with `jq`, and appends
the section to `GITHUB_STEP_SUMMARY` for pull requests and pushes alike (currently it writes only on
non-PR failures). A failing scan also keeps the sticky PR comment. `cache-db: true` keeps the Grype
database warm between runs.

### D-1285 — The release gate produces the build artifact that release and deploy reuse

> _2026-12-17 · ci · active · sha256:d982fad322b5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

Source PRs run the full Build and upload `build` plus `ci-meta` (tree, targets=all, tests=run). A
release-please PR runs the full Build by default; only a verified reuse of the previous base
commit's full Build skips the suite, and then the release gate builds only the packages that publish
(`ci-publish`) or feed Chromatic (`ci-chromatic`) using repeated `rush rebuild --to`, packing the
same `common/temp/build.tar.zst` shape and recording tests=reused and reusedFrom in `ci-meta`.
Release downloads that artifact when the tree matches the tag commit instead of running
`rush rebuild`, and publish and Chromatic consume it unchanged. Deploy downloads the Release run's
build artifact for its scenario deploy, falling back to its filtered build if the artifact is absent
or mismatched.

### D-1286 — Shared workflow changes land in place; other consumers adapt on their own

> _2026-12-17 · ci · active · sha256:da67cd8542ff_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

`feasibleone/actions` is shared with wanples and release-cd, but no backwards-compatibility shims or
opt-in flags are added for them. `docker.yaml` and `release-docker.yaml` are changed directly to the
new contract (one Buildx build, staged digest, structured scan summary, release artifact reuse,
tag-commit anchoring); those repositories update their callers. Only blong-specific configuration —
the Dockerfile path, the image-affecting path filter and the release metadata files — stays in this
repository's workflows where it names blong's own layout, not as a compatibility layer.

### D-1287 — The operator follows the framework and is upgraded before tenants

> _2026-12-17 · ci · active · sha256:b5d6711b994c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

A framework release changes the code the operator runs, so the operator is upgraded on every batch
that changes `blong-gogo`, not only when `blong-kustomize` releases. The operator entry in
`.github/deployments.json` follows `blong-gogo` as well as its own package; the operator artifact is
rebuilt from the batch tag (which carries the new framework and the current realm) and the
self-update passes the new framework image/version even when the kustomize version did not change.
Tenant jobs depend on the operator update and wait until the operator reports the new framework
version, so a tenant never converges against an operator that cannot process the realms it deploys.
A failed operator update stops the tenant deployments instead of leaving them on the new framework
with the old operator.

### D-1289 — Release-please PRs run the full Build unless the previous commit has a verified Build

> _2026-12-17 · ci · active · sha256:7a0953ebcfee_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

The earlier guard treated a metadata-only diff as proof the release PR was already tested, and
skipped the full suite. That assumption is wrong: release-please rebases its PR onto main, so the PR
tree includes the other changes in the release, and a release PR that became out of date can even
merge a newer main than the commit it was written against. The full Build now runs on every
release-please PR by default, against the PR merge ref (the tree the merge will commit).

The only exception is a verified reuse. The diff guard must classify the PR metadata-only (manifest,
package version, changelog, metrics bookkeeping), the release commit's parent must equal the PR base
(the PR is directly on the commit it claims to sit on), and a completed full Build must be found for
the merged pull request that produced that base commit whose ci-meta artifact records the base
commit's exact tree with tests=run and targets=all. Only then does a release gate skip the suite,
build the versioned publish and Chromatic targets, and record tests=reused and reusedFrom in its
ci-meta; the run summary points at the previous Build run. Any other case — source change, outdated
PR, direct push base with no Build, missing or non-full previous run — runs the full Build. The
release preflight re-checks that a reused run was itself a successful full run before letting
release-please create tags.

### D-1290 — Kustomize E2E reuses the Build workflow's staged framework image

> _2026-12-17 · ci · active · sha256:0f7ffd617b6a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

The Kustomize E2E workflow used to run `docker build` for `blong-gogo.Dockerfile` at the start of
each E2E job, while the Build workflow's `Build and scan the framework image` job also built and
pushed the same Dockerfile for the same PR tree (staging tag
`ghcr.io/feasibleone/blong-gogo:tree-<tree>`). The E2E now defers image acquisition until after its
prep steps and reuses the Build job's staging image when one exists: it waits for the Build job on
the PR head SHA, downloads the `image-release` artifact, checks its tree equals the E2E checkout
tree, pulls the recorded staging digest, retags it `docker.io/library/blong-gogo:1`, and imports it
into k3d. This removes the second build for framework PRs and release PRs. PRs whose path filter
does not trigger the Build image job, workflow dispatches, timeouts, or missing/mismatched artifacts
fall back to the local Dockerfile build, so the E2E remains self-sufficient. The image build and
scan still happen once, in Build, and the E2E no longer competes for the runner while that build
runs.

### D-1291 — ReDoS fixes replace ambiguous regexes with linear string operations

> _2026-12-17 · cross-cutting · active · sha256:8aff33b9dedb_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

CodeQL's `js/polynomial-redos` accounts for 42 of the 65 in-scope findings and they share quadratic
shapes: trailing-quantifier expressions such as `\/+$`, `\.+$` and `\s+$`, overlapping `\s*`/`\s+`
prefixes before markers, nested character classes such as `<([^>]+)>` and `(?<text>.*)` after `\s*`,
and alternations that let the engine re-scan from every suffix. Replace them with
`endsWith`/`trimEnd` loops, single-pass scanners or disjoint anchored patterns, preserve the
existing output on normal fixtures, and add long-repetition regression tests. Dismissing all 42 is
rejected: they run on markdown, memory files, URLs and command lines in hot paths, and each linear
edit is cheaper and proves the behavior.

### D-1292 — CodeQL hook false positives are fixed by helper extraction

> _2026-12-17 · cross-cutting · active · sha256:b35fc5fee1cb_

CodeQL flags fastify addHook callbacks as route handlers that authorize or touch the filesystem
without rate limiting, although these are framework hooks, not routes. Inline codeql[] comments
tried in commit 3df00de05 were not honored by code scanning. The hook bodies now live in named
helper functions (decodeMleParams, jwtPreValidation, restoreSnapshot) called by the thin hook or
plugin callback, so the query no longer attributes the work to a route handler. Do not add a no-op
limiter to a hook; the lukaot restore is registered as a plugin awaiting the same ready state.

### D-1295 — Recursive mergers reject `__proto__`, `constructor` and `prototype` keys

> _2026-12-17 · cross-cutting · active · sha256:d5e3bd66262a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

`core/blong-lib`'s `mergeWithSymbols`, `tools/blong-dev`'s `setPath` and `realm/blong-kustomize`'s
secrets walker copy keys from parsed or user-supplied objects into plain objects. Reject those three
string keys at every write (skip in merge walkers, throw a clear error in the CLI path setter), keep
symbol-key support, and add a JSON `{"__proto__":{"polluted":true}}` regression test. Null-prototype
objects are rejected because callers serialize and merge plain objects and the guard belongs at the
write sites.

### D-1363 — Generated procedures supersede the phase-2 handoff contract

> _2026-12-19 · docs · active · sha256:225c4fa186ed_

Phase 3 implements the stored-procedure contract the phase-2 handoff documented: an opted-in model
with `storedProcedure: true` gets one private `_<subject>_<object>MultiCrud` procedure generated
from its table schemas, synced with a tracked `.sql` artifact beside the model, and called by
generic get/add/edit and the athlete profile helper. The odd metadata and even data resultset pairs
name the next resultset and carry table/operation details, the reserved `__error` pair maps to a
typed knex error, and core-schema bookkeeping is delegated to private `_core_*` helper procedures in
blong-core. The handoff note is superseded because the contract now lives in the generator,
procedure builder, adapter routing, `docs/blong/docs/patterns/multi-crud.md` and the integration
tests.

### D-1389 — The release-please diff guard reports through a GitHub notice annotation

> _2026-12-19 · ci · active · sha256:d6191259497d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/561).

An annotation attaches to the classify step where the guard ran, rather than adding a section the
reader has to scroll the summary to find. One compact `::notice` carries kind, direct-on- base and
the reasons (joined, with `%` and newlines escaped for workflow commands), which stays inside
GitHub's per-step annotation cap; the existing `::notice` lines in the previous-build step stay as
they are.

### D-1402 — Hindsight bank settings live in hindsight.sh; the recall budget is CLI config

> _2026-12-20 · cross-cutting · active · sha256:eeaee5ed92fc_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Observation toggles, mission, strategies, limits and consolidation token budgets are per-bank and
must be applied together by `common/hindsight.sh`. The live bank was configured directly and
Hindsight has not been re-provisioned recently, so the script has not regressed it yet, but the
script holds only five of the overrides the bank carries and sets `enable_observations: false`, so
the next provisioning would. The script therefore owns the full override set idempotently, while the
CLI keeps only `url`, `bank` and the recall token budget in `hindsightConfig.ts` (environment then
`.blong_devrc`). Reranking and text search stay on as `@@D-336` and `@@D-337` decided, and the
consolidation model and budgets stay overrideable script settings.

### D-1403 — Observations are piloted on a small bank before the full rebuild, and old ones are discarded

> _2026-12-20 · cross-cutting · active · sha256:ae76b2892334_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Observation consolidation is slow and the full bank is large, so a full run before the settings are
proven would cost hours and tell nothing new. A separate pilot bank with a representative sample of
open entries proves the mission, bounds, token budgets and group command first; only then are the
old per-kind observations deleted — they are not needed if the new themes and groups are better —
and the full bank re-indexed and consolidated as the last step.

### D-1412 — The coding instructions document rationale entries outside plan init

> _2026-12-20 · skills · active · sha256:528720f0718a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

The new `rationale` (`R-`) memory kind is introduced by this plan, and today the only way it is
created is `plan init` writing the draft's two overview paragraphs.
`.github/copilot-instructions.md` and the shared conventions must also tell agents that rationale
entries are recorded through `blong-dev memory add rationale` whenever the work records a problem
and its design intent — in ordinary sessions, not only during plan init — and name the
`--plan`/`--no-plan` rule so an agent outside a plan records one instead of leaving it in prose.

### D-1418 — Upgrade typebox to the latest 1.4.x everywhere, through the Rush lockfile

> _2026-12-20 · cross-cutting · active · sha256:42f89c19c9df_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573).

Typebox 1.4.10 changed the error stream for sealed objects; staying on 1.1.x keeps the validator
untested against the representation the ecosystem now produces. Every package currently pins
`^1.1.5`, so the version is bumped together and `common/config/rush/pnpm-lock.yaml` is refreshed
with `rush update`; dependent packages are type-checked because the error and value types are part
of the upgrade.

### D-1427 — Playwright and tap move through the workspace global overrides, not only the manifest

> _2026-12-20 · cross-cutting · active · sha256:0abaa6bc99e8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/574).

`pnpm-config.json` pins `playwright`, `playwright-core` and `tap` for the whole workspace
(`@@F-330`), so editing only `core/blong-gogo/package.json` would be silently overridden. The
Playwright move also adds `@playwright/test` 1.66.1 to the override set: `@playwright/test` 1.63.0
depends on `playwright` 1.63.0 exactly, and 21 workspace packages resolve `@playwright/test` 1.63.0,
so moving the driver alone would mismatch runner and driver. Moving all four overrides changes every
Playwright/tap leg and the Chromium revision; the browser preflight and a downstream Playwright
suite therefore become verification gates. The user confirmed the workspace-wide Playwright and tap
move.

### D-1429 — The lockfile is refreshed with plain `rush update` and audited against the target list

> _2026-12-20 · cross-cutting · active · sha256:2530d503b7d5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/574).

Plain `rush update` reconciles the intended edits while keeping existing pins; `rush update --full`
re-resolves unrelated ranges and broke the deployed suite (`@@F-424`). The lockfile diff is reviewed
before tests: only the target packages and the moved overrides may change, and any unrelated drift
is reverted and re-run (`@@F-827`).

### D-1437 — Platform closure stays in suite artifacts until the blong-boundary plan

> _2026-12-20 · cross-cutting · active · sha256:64c6cb8cedd6_

Removed the platform closure linking and platform-project exclusion from the artifact policy before
pushing #567: suite artifacts still carry the platform packages. The boundary rework — only
@feasibleone/blong resolved from the image, direct references to other platform packages removed or
injected through lib, and blong-mock's validation/defaults/warning helpers injected through lib — is
planned separately as blong-boundary.

### D-1449 — 0.x workspace dependencies use the bare workspace:^ specifier

> _2026-12-20 · cross-cutting · active · sha256:8833ffb2347e_

Dependents of a 0.x package must declare it as `workspace:^` rather than a pinned minor such as
`workspace:^0.1.0`. Release-please bumps a 0.x package on a feature commit (0.1.0 to 0.2.0) and does
not rewrite the dependents' specifiers — the repository has no node-workspace plugin, and
`realm/blong-kustomize` at 0.17.1 and `realm/blong-analytics` at 0.2.0 were still declared as
`workspace:^0.1.0`.

With a pnpm filtered install (`rush install --to @feasibleone/blong-gogo` in the framework
Dockerfile) a specifier whose range does not match the local version makes pnpm drop that project
from the install scope. The workspace symlink still resolves, so TypeScript follows it into a
project whose node_modules was never created, and the build fails inside the dependency's sources
(TS2307 for `typebox` and `@feasibleone/blong`) rather than in the importing package. The
`workspace:^` form without a version, already used for `@feasibleone/lukaot`, resolves to the local
package at any version and publishes as a caret range.

### D-1467 — Custom CRUD handlers carry the typed override when they diverge

> _2026-12-21 · cross-cutting · active · sha256:c4725587d426_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

`subject.validation` applies to every public model, including handlers a realm overrides (for
example `access.user.remove` returns `{success, userId, userName}`, not the generic deleted-row
count). A custom handler declares a concrete `type Handler` or an explicit gateway validation with
its real shape; the later registration replaces the auto schema by the existing
`Registry._validations()` rule. Mock CRUD responses are aligned with the real generic shapes where
they differ, or covered by the same override.

### D-1471 — Opaque external payloads keep one documented permissive schema

> _2026-12-21 · cross-cutting · active · sha256:9bc28629f429_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Lukaot/viewer records whose producers may add fields, observer service responses that own their
contract, and binary `permissionMap`-style values stay open where precision would reject valid data.
They carry a `@@D-` reason or an explicit allowlist entry; every payload with a known table,
interface or local handler contract gets real properties/types instead.

### D-1476 — No new hard coverage threshold until the merged baseline is stable

> _2026-12-21 · cross-cutting · active · sha256:ca832dd8c60b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

The current `blong-dev test` already prints incomplete-coverage errors for partial runs and package
thresholds would fail test workers for unrelated packages. First make the measurement complete, then
gate it.

### D-1488 — AGER, FUMIGRADE and data integrity aggregate name the vocabulary

> _2026-12-22 · cross-cutting · active · sha256:fc2f393f210c_

The framework's verb vocabulary is now in the glossary: AGER is the internal name for the four
single-record standard predicates add, get, edit and remove, Blong's alternative to CRUD; FUMIGRADE
is the internal name for all nine standard predicates find, update, merge, insert, get, remove, add,
delete and edit, and also a verb for aligning an external vocabulary to Blong (to fumigrade an API).
The multi-crud concept keeps its name because external developers already understand it, while the
aggregate it reads and writes is named data integrity aggregate, after the data integrity logic
definition, and the docs use that term instead of bare aggregate. Chosen by the user on 2026-12-22.

### D-1497 — Align shared dependency ranges across the workspace instead of allowing alternatives

> _2026-12-23 · cross-cutting · active · sha256:3b4694485682_

Plain `rush update` with strict blong-gogo ranges required `allowedAlternativeVersions`
(`@@D-1496`), which left two fastify copies resolved; `fastify-plugin` and `@fastify/*` type
augmentations then bound to the hoisted `5.12.7` copy and `tsc` reported 40 errors. Following
`@@D-1433`, every workspace package declaring one of the shared target dependencies was moved to the
same target range and the alternative entries removed. `rush check` is clean and single versions
resolve. Two `@types/node` 24.19.5 source breaks were fixed: `ELDHistogram` replaces
`IntervalHistogram` in `processMetrics.ts`, and `loadServer.ts` narrows `readFileSync` through a
wrapper matching `IPlatformApi`.

### D-1500 — Observations stay a lifecycle-scoped index; theme grouping stays recall-backed

> _2026-12-23 · cross-cutting · active · sha256:2b24e0cbd343_

The pilot's consolidator (`qwen3.5:9b`) produced one observation per entry across three mission
wordings and batch sizes 16 and 4; it never applied `same_as_fact` grouping. Rather than delay the
rebuild for a stronger model, observations stay enabled under the bounded work:open (40) and
work:closed (10) scopes as a lifecycle-scoped index, and theme grouping stays the recall-backed
`memory group <query>` path (1.6 s on the pilot; ~38 s on the full bank with reranking).
`--from-observations` works and is kept, useful when a stronger model merges facts. The mission
stays in `common/hindsight.sh` so a model that obeys it earns shared themes without a code change.

### D-1503 — Observation consolidation is off by default; the live bank keeps 50 bounded observations

> _2026-12-24 · cross-cutting · active · sha256:67c3e616b955_

The full bank was rebuilt under the `work:open` and `work:closed` scopes and consolidated. The 40/10
caps filled after about 900 of 4525 facts, leaving 50 observations; from then on the consolidator's
capacity note made `qwen3.5:9b` answer `adds: no` for every fact, so Hindsight re-asked facts one at
a time (119 LLM calls for 100 memories, each ~35-50 s at ~18k input tokens). At 12 hours it had
reached 20% (82 of 3725 facts in the running round) and the remaining consolidation was projected at
~50 hours with zero new observations. Observation consolidation and auto-consolidation are therefore
switched off on the live bank, and `common/hindsight.sh` defaults `OBSERVATIONS=0`; the bank keeps
the 50 bounded observations and the scoped settings so a future validated model can re-enable them
(clear the partial observations first). Theme grouping stays the recall-backed `memory group` path,
measured at about 22 s on the full bank.

### D-1506 — Observations are workstream themes grouped by package, not single facts

> _2026-12-24 · cross-cutting · active · sha256:7eec008b1730_

The observation mission turns consolidation from single-fact extraction into workstream themes. Its
text (in `common/hindsight.sh`) overrides the one-facet rule: a theme is the package or subsystem
named by the entry's area or package path, one observation per theme, the first fact of a theme
creates it, every later fact of the same theme cites it with `same_as_fact` or updates its text with
`effect: changes`, and facts always attach to an existing theme even when the CAPACITY CONSTRAINT
forbids new observations. On the pilot bank (25 entries with entities, clean observations) this
produced 6 theme observations — 3 `memory/work:open` (`tools/blong-dev` 9 entries, `core/blong-gogo`
11, `realm/blong-kustomize` 2) and 3 `memory/work:closed` (`tools/blong-dev`, `ci`,
`realm/blong-ticket`) — citing all 25 entries in 3 LLM calls and 2m22s, with no re-asks. The cap
defaults stay above the expected theme count (100 open, 40 closed): a capped scope truncates new
observations and then re-asks every fact with adds:no, which is the 50-hour loop seen on the full
bank. Docs and skill chunks of a single page cannot be identified in the prompt (they carry no
path), so consolidation is triggered for the `memory/work:open` and `memory/work:closed` scopes only
and background auto-consolidation stays off by default.

### D-1527 — Rank by distinct GHSA advisories and take the five largest transitive clusters

> _2026-12-26 · cross-cutting · active · sha256:39845c112b13_

Planned in [the plan](https://github.com/feasibleone/blong/issues/625).

Dependabot raises alerts per GitHub advisory, not per vulnerable range. `pnpm audit` repeats an
advisory for every matched range (`fast-uri` 15 GHSAs → 22 entries; `brace-expansion` 7 → 19 across
three versions), so it is a cross-check only. The five chosen packages cover 101 of 252 pairs; the
first excluded packages are `adm-zip` (7) and `brace-expansion` (7). If review prefers
range-expanded counting, `brace-expansion` replaces `websocket-driver`.

### D-1530 — Accept cross-major overrides for `tar` 8.2.1 and `websocket-driver` 0.8.3

> _2026-12-26 · cross-cutting · active · sha256:f8d940abbc34_

Planned in [the plan](https://github.com/feasibleone/blong/issues/625).

No fixed tar 7.x exists (`7.5.24` still matches 22 advisories; the clean line starts at 8.0.2), and
`pacote` 22.0.2 (latest) still declares `tar ^7.4.3`. No fixed websocket-driver 0.7.x exists
(`0.7.5` still matches 8 advisories); `sockjs` 0.3.24 (latest) declares `^0.7.4` but runtime calls
go through `faye-websocket`, whose `>=0.5.1` accepts 0.8.3. Both overrides therefore need the
consuming-path tests in group 3 rather than an upstream upgrade.

### D-1531 — Pin transitives in Rush `globalOverrides` with one plain `rush update`

> _2026-12-26 · cross-cutting · active · sha256:66537820691f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/625).

`tap` is a devDependency of 51 packages and `fastify`/`mermaid` are declared in several; editing
manifests to add direct copies would not control transitive resolution and would churn dozens of
files. Rush's existing `globalOverrides` (Playwright, mermaid, tap) is copied into pnpm's workspace
overrides; plain `rush update` (not `--full`) is the only lockfile writer.

### D-1532 — Verify closure from the lockfile with `pnpm audit` plus consuming-path tests

> _2026-12-26 · ci · active · sha256:0eaf3335e890_

Planned in [the plan](https://github.com/feasibleone/blong/issues/625).

The checkout's token cannot read the Dependabot alerts API, so completion is proven from
`common/config/rush/pnpm-lock.yaml` using `pnpm audit --json` from `common/temp`, filtered to the
five modules, cross-checked against OSV, plus the package tests that exercise each parent API.
`.grype.yaml` is not edited: it suppresses container-image CVEs, not lockfile alerts.

### D-1542 — Ask-tool questions are a skill rule, with chat.prompt.ask as the fallback

> _2026-12-26 · skills · active · sha256:58e83f812b78_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

Native plan sessions are offered `askHuman`; editor sessions are offered the question tool. The
skills make that tool the first choice for every decision, and `blong-dev call chat.prompt.ask` only
the path when no tool exists. A question written as prose in the reply ends the turn and asks for a
new message, which is the behaviour the sessions currently show; a card keeps the answer's value and
the supersede path that already turns a typed review into a continuation (`@@T-1095`). The BYOK
scenario asserts prompt cards rather than only posted text.

### D-1544 — A completed plan asks commit-to-main, PR or leave-for-review before releasing

> _2026-12-26 · skills · active · sha256:d967ac7f4715_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

Review feedback, a push and a pull request are decisions the session does not take (`@@D-1141`), and
the current closing text asks a generic "what happens next" instead. One card with the values
`commit`, `pr` and `review` (plus a placeholder for anything typed) ends the turn with the choice
visible where the person already is. The commit prefix is `feat:` or `fix:` chosen from the change;
the PR path switches the checkout back to `main` so the next plan starts from the guardrail's
branch. Direct review text supersedes the card and proceeds as the review.

### D-1572 — Move Rush to `5.183.0` first on pnpm `11.28.5`, then move pnpm to `12.31.0`

> _2026-12-27 · cross-cutting · active · sha256:3f2a9fcb6b63_

Planned in [the plan](https://github.com/feasibleone/blong/issues/643).

Rush `5.183.0` is the latest Rush release (no 6.x exists) and the release that adds PNPM 11/12
support, requiring pnpm `12.8.0` or newer for PNPM 12. Landing Rush alone first proves the
bootstrap, lockfile validation and workspace generation under the known pnpm 11 line before pnpm 12
changes resolution; a failure then has one suspect instead of two.

### D-1573 — Refresh `common/scripts/install-run*.js` from the Rush `5.183.0` package assets

> _2026-12-27 · cross-cutting · active · sha256:8610d96e049a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/643).

The scripts are generated Rush assets, and the `5.183.0` `install-run.js` adds
`normalizePnpmEnvironmentVariables` and `getNpmrcSettingNames` for PNPM 11/12 environment and
`rush-pnpm` store handling, while `install-run-rush.js` carries bootstrap handoff changes. Leaving
the `5.181.0` copies would silently bypass the fixes that `ci-publish` and
`browser-compat-check.mjs` rely on.

### D-1574 — Keep Rush's generated pnpm workspace settings; do not migrate to `.npmrc`

> _2026-12-27 · cross-cutting · active · sha256:3dcffd5e5c27_

Planned in [the plan](https://github.com/feasibleone/blong/issues/643).

pnpm 12 validates `pnpm-workspace.yaml` settings and pnpm 11+ ignores settings such as
`hoistPattern`, `publicHoistPattern` and `nodeLinker` in `.npmrc`; Rush `5.183.0` writes those
through `pnpmWorkspaceSettings` and warns about ignored `.npmrc` keys. This repository uses none of
them: `.npmrc` holds only registry/auth, and `pnpm-config.json` holds `useWorkspaces`,
`globalOverrides`, `globalPeerDependencyRules`, `globalAllowBuilds` and `minimumReleaseAgeExclude`.
The generated keys were accepted by a pnpm `12.31.0` scratch install; change no config unless the
actual install reports a warning, and if it does, migrate the named setting rather than work around
it.

### D-1575 — Change the lockfile only through plain `rush update`, never `--full` or hand edits

> _2026-12-27 · cross-cutting · active · sha256:76b8a9ebfac7_

Planned in [the plan](https://github.com/feasibleone/blong/issues/643).

`@@F-424` records the lockfile drift and broken suite caused by `rush update --full`. pnpm 12's
canonical cyclic peer resolution can legitimately re-key peer variants on the first resolving
install, so the task audits the diff against a saved baseline and treats any dependency version or
specifier change as a regression to diagnose, not churn to accept. `@@F-820` keeps build allowances
specific: if pnpm refuses a new native postinstall, add only that package to `globalAllowBuilds`
with a reason.

### D-1576 — Verify from a cold install as well as the warm workspace

> _2026-12-27 · cross-cutting · active · sha256:8cfa0cc436ff_

Planned in [the plan](https://github.com/feasibleone/blong/issues/643).

Rush `5.183.0` performs a one-time clean install when pnpm 12 takes over a workspace marked current
by an older Rush, and pnpm 12 changes workspace link handling. A warm `node_modules` or cached store
can hide stale links or lockfile drift, so one task installs in a fresh checkout copy with an empty
store and repeats `rush install` to prove the frozen-preferring path and idempotence.

### D-1578 — Leave Node support and lockfile format unchanged

> _2026-12-27 · cross-cutting · active · sha256:f4e426b5fdc6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/643).

Rush `5.183.0` requires Node `>=20.9.0`, pnpm `12.31.0` declares Node `>=18`, and CI/local use Node
24, so `nodeSupportedVersionRange: ">=20.10.0"` remains valid. A pnpm `12.31.0` scratch install
still writes `lockfileVersion: '9.0'`, so no lockfile format migration or schema URL change is
required; if execution observes otherwise, it records a decision before changing it.

### D-1580 — Fix two mismatched workspace:^1.0.0 ranges to workspace:^ for pnpm 12

> _2026-12-27 · cross-cutting · active · sha256:452eafeabddd_

pnpm 12 enforces the version range in a `workspace:` dependency specifier, while pnpm 11 linked the
local package regardless of its version. Two manifests declared `workspace:^1.0.0` for 0.x workspace
packages: `realm/blong-agent` on `@feasibleone/blong-chat` (0.17.0) and `suite/blong-suite` on
`@feasibleone/blong-fs` (0.1.0), so plain `rush update` failed with
`ERR_PNPM_NO_MATCHING_VERSION_INSIDE_WORKSPACE` on the first pnpm 12 resolve. Both specifiers were
relaxed to `workspace:^`, matching the sibling 0.x workspace dependencies in the same manifests and
keeping the publish-time replacement (`^<version>`) correct. This is the only manifest change the
upgrade needs; no dependency version or other range changes.

### D-1581 — Accept pnpm 12 lockfile diff as canonical peer-variant re-keying

> _2026-12-27 · cross-cutting · active · sha256:535c59306e44_

Accepted the lockfile diff produced by plain `rush update` under pnpm 12.31.0. `lockfileVersion`
stays 9.0; the only importer specifier changes are the two workspace range fixes
(`@feasibleone/blong-chat` and `@feasibleone/blong-fs` to `workspace:^`). Package identities,
versions and integrity values are unchanged. Snapshots grew from 2950 to 2956 keys (71 added, 65
removed), all peer-variant re-keying and reordering of existing package versions with no dependency
edge additions/removals and no base version change. Other metadata: `overrides` order,
`pnpmfileChecksum` (Rush 5.183.0 shim), added peerDependencies metadata and dropped legacy
array-form `engines`. pnpm 12 warns that `peerDependencyRules` in the generated
`pnpm-workspace.yaml` is deprecated for pnpm 13 (Rush 5.183.0 generates it from
`globalPeerDependencyRules`; left for a future pnpm 13 plan) and that three false
`globalAllowBuilds` entries matched no dependency (two browser/native packages and one database
driver). No dependency version or specifier drift.

### D-1582 — Remove private from blong-config and blong-mock for pnpm 12

> _2026-12-27 · cross-cutting · active · sha256:c8fde52a18ae_

pnpm 12 refuses to pack a package whose dependencies name a private workspace package
(ERR_PNPM_PRIVATE_WORKSPACE_DEPENDENCY), so the release publish of `@feasibleone/blong-gogo` failed
over `@feasibleone/blong-config` and `@feasibleone/blong-mock`. The two private flags were removed
rather than moving those packages to devDependencies, which would declare runtime imports as
development-only, or listing them in bundleDependencies: pnpm resolves a bundled workspace package
to its real directory and refuses anything outside the workspace boundary, which under Rush is
`common/temp` while the packages live in `core/`, so the bundle is skipped and the private check
still fails. Publishing is decided by the `ci-publish` script the release workflow reads, not by the
private flag — sibling unpublished packages (`blong-fn`, `blong-lib`, `blong-mle`) are already
non-private — and the npm package is not a working install path in any case, since the framework is
consumed from the container image or a git clone.

## Superseded

### D-171 — The metrics commit carries skip ci

> _2026-09-15 · ci · superseded · sha256:4d5aba6fd7e3_

The assumption that a workflow-token push cannot start a run proved false in practice: metrics
commits did start runs, attributed to `github-actions[bot]`, and the most recent landed as
`action_required` - a maintainer had to approve a full re-run of CI to commit two files the previous
run had already validated. `paths-ignore` cannot suppress that, because it only fires when those
files are the pull requests only changes. Trade-off recorded where it bites: a skipped workflow
leaves its checks pending, which is safe only while the branch requires no status checks (blong
`main` is unprotected).

Superseded by `D-172`.

Superseded: the action no longer has a mode that commits onto the pull-request branch, so no metrics
commit and no skip-ci marker exists in any flow.

### D-318 — The rebuild follows the last write, and a lagging read falls back

> _2026-09-28 · cross-cutting · superseded · sha256:724e987280c6_

Two fixes were offered and both are in place, because they answer different questions. The ordering
half is the real one: the seed phase defers the materialized-path rebuild, and a bare rebuild at the
end of the batch can overtake a merge that entered while the batch was open, so the edge never
reaches the paths — that is the missing blong.flow.find. The runtime now hands every connection a
coordinator (core/blong-gogo/src/adapter/server/pathRefresh.ts), each edge writer registers before
it reads the deferral, the seed's drain waits for the count to reach zero and repeats while a writer
registers during the rebuild, and the last writer out rebuilds what the deferral left owed. The
fallback half is the belt: a merge that skips its rebuild marks the materialization as behind in
core_counter (access_pathRefresh.pending, cleared by the procedure itself), and
access.permission.list augments its answer with core_path's own source views while that marker is
set. The marker is deliberately the durable signal rather than an in-memory flag, because it is
written inside the writer's transaction and is therefore visible exactly when the edges are.

Superseded by `D-320`.

Superseded: a boolean marker cannot survive a rebuild in another process clearing it, so a write
committing during that rebuild was lost rather than owed. The generation and covered counters in
D-320 replace both the marker and the read-side fallback, neither of which is still in the code.

### D-323 — Atomicity stops at the handler boundary, and that boundary is the topology

> _2026-09-29 · cross-cutting · superseded · sha256:1cc95524ca90_

The realm add and edit handlers now wrap their own writes in one transaction, but the resource
ensure that creates the entity row cannot be inside it, and the tempting fix — turn
core.resource.ensure into an injected library function the realms import — is the wrong one. A realm
cannot import another realm: in the split topology core and access are separate services, so the
ensure is a remote call by definition and there is no transaction to join, and in the monolith the
same import would make the code behave differently by deployment, which is the property the
framework exists to avoid. What the boundary costs is bounded because the operations on it are
idempotent and self-healing: the ensure returns the existing resource, heals an entity row that is
missing, and the next attempt completes whatever a failure interrupted. That is why the guarantee is
stated as 'the handler's own writes commit together, and the resource it points at is either reused
or created idempotently' rather than 'the whole add is atomic' — the second claim is not available
across a service boundary and pretending otherwise would hide it.

Superseded: the boundary it described came from treating a split of business realms as a split of
the graph they are built on. core is a library realm, so the ensure is a local call and joins the
caller's transaction.

Superseded by `D-324`.

### D-336 — The bank embedding model is the one irreversible choice

> _2026-09-30 · cross-cutting · superseded · sha256:d6b8f87c76d6_

The running Hindsight container predates the embeddings configuration now in
`plans/memory-index/hindsight.sh`, so it used the built-in `local` provider
(`BAAI/bge-small-en-v1.5`, 384 dimensions), and the 48 entries ingested while verifying this feature
are embedded with it. Adopting `nomic-embed-text` (768 dimensions) as the plan intends needs the
container recreated from the script, the documents wiped and the backfill re-run, because stored
vectors cannot be re-dimensioned in place. Nothing is lost by wiping: the markdown tree is the
source of truth and `blong-dev memory index --semantic` rebuilds the bank in about a minute. Either
switch the model now or keep the container as it is — but decide before the bank is filled with real
entries, because the cost of changing grows with the tree.

Answered by measurement: with reranking on, local (384), nomic-embed-text (768) and
mxbai-embed-large (1024) rank all 36 benchmark queries identically (92% hit@1, MRR .929, zero rank
differences); with reranking off they differ by noise only (39-44% hit@1, MRR .554-.560). A stronger
embedding model buys nothing observable, so the built-in local model is kept and no wipe or
re-embedding is owed.

Evidence in plans/memory-index/embedding-model-comparison.md, harness and results in
plans/memory-index/eval/.

### D-569 — How to make CI test the framework build of its own commit

> _2026-10-17 · ci · superseded · sha256:9793b07b411c_

F-555 can be fixed three ways and the choice is the user's, because it changes shared infrastructure
that four repositories run on. Option A carries each project's dist as a per-run artifact, uploaded
by setup and downloaded by the jobs that need it, leaving the lockfile-keyed cache to the pnpm store
and the per-project .rush trees; it is the durable fix and the one recommended. Option B sets
NODE_OPTIONS=--conditions=blong-dev on the test jobs so CI resolves core/blong/types.ts the way the
dev shell does, which makes the suites test framework source and leaves the default condition of the
exports map untested. Option C bumps the cache key prefix once, which unblocks the current run and
brings the trap back on the next types.ts change. Until one is applied, Build stays red for the
release pull request and no change to a runtime export or runtime logic in types.ts reaches CI.

Option A was applied on 2026-10-17 in feasibleone/actions: rush.yaml and release-docker.yaml pack
the dist trees of the run into a build artifact, the lockfile-keyed cache keeps only the dependency
store and the .rush trees, publish-package and chromatic read the artifact of their own run, and
setup-node in the release workflow now builds on every release so that artifact always exists.

### D-628 — Dropdown labels are translated client side

> _2026-10-25 · docs · superseded · sha256:aec2d74b4fa1_

Resource-backed options already carry the base64 resource id as their value, so a resourceId to
translatedName map loaded after login is enough to translate them at render. This keeps the generic
dropdown list free of language and lets the in-session language switcher change a dropdown without
logging in again, which a server-side join on the token language could not do.

Superseded by `D-635@CORE/BLONG-BROWSER`.

Replaced: a record's name is translated by the read, not by a client-side map (D-635).

### D-669 — The feedback post embeds the review page and shows the callouts as a picture

> _2026-10-29 · docs · superseded · sha256:429c90ad4e93_

Both sport feedback stories exist and both are staged, but only the review page survives an
article-width frame: the callouts story places boxes over a model page whose solver needs room, and
at 592 to 740 pixels they crowd each other and cover the page the reader is supposed to look at,
while the review page — a queue, a picture and a comment column — was made to wrap its panes at that
width and reads well. So the post keeps the capture the spec takes for the callouts (crops of
890x430 and 880x470, near one to one at the article width) and embeds feedback-review--open live
from the new feedback site. The alternative, embedding both, was tried and looked worse; the images
are also the only form that survives a build where no Storybook was staged.

Both stories are embedded now; the reason the callouts stayed a picture no longer holds.

Superseded by `D-673`.

### D-843 — The realm is both a companion and a process

> _2026-11-14 · cross-cutting · superseded · sha256:acc28e08c440_

The realm declares `k8sRealmRole: 'both'`: it is carried in every process so a writing realm reaches
the store in-process, and it owns a process so `/a/` has a Service to route to. The filesystem
backend therefore contributes a ReadWriteOnce claim and runs one replica; two processes on two nodes
sharing a local directory is the failure mode S3 exists for, and the deployment documentation says
which backend a profile expects.

A companion declares no volume; the realm that writes declares the claim

Superseded by `D-845`.

Replaced by the per-realm claim model, which yields one claim per realm instead of one shared store

### D-876 — plans/ is exempt from prettier because a plan's shape is its parser contract

> _2026-11-18 · cross-cutting · superseded · sha256:a214d0034bef_

`plans/` is listed in `.prettierignore` rather than left to `.gitignore`. A plan file's shape is
what `blong-dev plan` parses — a task line above its indented detail, and `- verify:` as a list item
— and prettier's markdown formatter rewrites exactly those into paragraphs, so a format-on-save
silently turns a valid board into one whose titles carry their first detail line and whose verify
markers are prose. The CLI never formats the folder because it is gitignored, but the VS Code
prettier extension reads only `.prettierignore`, which is why the entry has to exist for the editor
even though it changes nothing for `blong-dev lint`.

Superseded by `D-877`.

### D-1063 — The factory map is mermaid; the Archify version is a todo

> _2026-12-02 · docs · superseded · sha256:829134ae5d05_

The factory page and the blog post carry their map as an inline mermaid flowchart, not as an Archify
candidate like the other architecture diagrams. The reason is the shape of the subject: the loop has
twenty components across four hosts and a dozen cross-boundary relationships, and the Archify
showcase gates are built for a map a reader explores one path at a time. A first candidate was
authored to that contract and failed validation on the class of defect a twenty-node map produces: a
label zero pixels from another relationship's route, a boundary whose frame enclosed a node it did
not wrap, a route that left the viewBox, and two labels needing more clear gap than the row had. The
repairs are each mechanical — regroup the podman back-ends into one compact block, drop the fan-out
labels beside the short gaps, move the pipeline row inward — but they are dozens of them, and a
mermaid block that renders today explains the loop to a reader who came to understand it.

The docs rule agrees: mermaid is preferred inline, theme-aware, translatable and reviewable in a
diff, and Archify is for the picture a reader must explore. The interactive version is worth having
later — it is the only way to carry real product marks for GitHub, Kubernetes, MySQL, Kafka,
DeepSeek and Ollama, which mermaid cannot do — and it is tracked as a todo rather than left as a
failed draft (`@@T-856`).

Superseded by `D-1064`.

Superseded: the map is now an Archify architecture candidate, framed by both pages (D-1064).

### D-1279 — A release-please PR is gated by a metadata-only diff check

> _2026-12-17 · ci · superseded · sha256:f9ea43d0f1a0_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

The branch name is not trusted: the gate compares the PR against its base and accepts only
`.release-please-manifest.json`, `package.json` files whose parsed JSON differs solely in `version`,
`CHANGELOG.md` files, and the committed metrics/history bookkeeping. The manifest version for every
package must equal its package.json version. Any other change is classified as `source` and runs the
full `rush.yaml` Build. This is safe because every source commit merged to main was already tested
by its feature PR; the release PR changes versions and changelogs, not executable code.

Superseded by `D-1289`.

Superseded: a release-please PR is rebased onto main and includes the release's other changes, so
metadata diff alone cannot skip tests; only a verified previous Build reuse is allowed (D-1289).

### D-1327 — The phase 2 and phase 3 handoff is a documented contract, not code here

> _2026-12-18 · docs · superseded · sha256:8b26c7d96bf4_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

A pattern page records the model declaration, the aggregate/change-envelope payloads, row identity
and key rules, create-to-edit behaviour, error mapping and the phase 3 resultset expectations (two
resultsets per involved table, metadata in the odd set naming the next resultset or details, a
predefined error resultset name), so the next phase plans consume one contract.

Superseded by `D-1363`.

Superseded by D-1363: the phase-3 generator, adapter routing and tracked .sql artifact implement the
contract.

### D-1496 — Keep sibling declarations on old ranges through allowedAlternativeVersions

> _2026-12-23 · cross-cutting · superseded · sha256:59cf2e587646_

The plan updates only `core/blong-gogo/package.json`, but `rush.json` sets
`ensureConsistentVersions: true`, so plain `rush update` refused with 18 mis-matching dependencies
before touching the lockfile. Following `@@D-1433`'s alternative for strict-scope upgrades,
`common/config/rush/common-versions.json` `allowedAlternativeVersions` now lists the 18 sibling
ranges while blong-gogo's new ranges become the inferred usual version. Sibling manifests stay
untouched, `rush check` passes, and pnpm is steered to the new ranges rather than installing
duplicate copies.

Dual resolved copies broke fastify type augmentation; workspace declarations are now aligned
instead.

Superseded by `D-1497`.

## Retired

- D-684 — renumbered to D-694 (2026-10-30)
- D-790 — retired 2026-11-07 — wrong file: it belongs to realm/blong-sport
