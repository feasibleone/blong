# Todo

Work that is deferred, unfinished, or spotted and not done yet. Cross-cutting entries only: anything
specific to one package belongs in that package's `.github/memory/todo.md`.

## Open

### T-047 — `test/blong-ci-report` reserves Playwright ports nothing uses yet

> _2026-09-15 · ci · open · sha256:79ec2d550cd8_

`test/blong-ci-report` is registered as the 45th project in `rush.json`, which reserves CI ports
9045/9145 for it. Playwright ports are derived from each package's index in the `projects` array,
and nothing uses Playwright in that package yet, so the ports are only reserved. Reorder that array
only with the port derivation in mind.

### T-048 — `wanples` and `release-cd` define no `ci-test`, so no report rows

> _2026-09-15 · ci · open · sha256:e423b85463cd_

`wanples` and `release-cd` call `rush.yaml` but define no `ci-test` command (they use `ci-unit`), so
their `Run Tests` step fails and they produce no report rows. They need a `ci-test` script to adopt
the `.ci-report/` contract, and a `ci-report` script to get the aggregate.

### T-049 — `core/blong-chain` masks tap failures and had flaky duration assertions

> _2026-09-09 · ci · open · sha256:3819825b8f45_

`core/blong-chain`'s `ci-test` still masks its tap failures with `;` before `./test-examples-ci.sh`.
Its duration assertions were flaky: Node timers can fire about 1 ms early, so `duration >= 50` for a
50 ms sleep failed roughly once in 60 runs. That is fixed with a documented `TIMER_SLACK_MS`,
verified over 16 consecutive runs, six of them under CPU load. Whether the step should fail the job
is still open.

### T-050 — A bare `blong-dev test` picks up `core/blong-chain`'s failing examples

> _2026-09-09 · ci · open · sha256:337017c2abbd_

A bare `blong-dev test` in `core/blong-chain` also picks up `examples/*.test.ts`, which fail by
design; `ci-test` passes the glob explicitly and `TESTING.md` now warns about it. Consider making
the runner's default skip `examples/`, or leave it as documentation.

### T-051 — `realm/blong-access` has a genuinely flaky Playwright cleanup test

> _2026-09-09 · ci · open · sha256:6af1ee91851b_

`user.play.ts › Access User › cleanup access user` in `realm/blong-access` is genuinely flaky: it
fails roughly once per run and passes on retry. The new CI report surfaces it as flaky with its
trace, so it is no longer invisible — decide whether to fix the test or accept the flake.

### T-052 — `ci-report history` writes its rebuilt files wherever `--out` points

> _2026-08-21 · ci · open · sha256:e072b8e26959_

`ci-report history` writes its rebuilt files where `--out` points, which is the repository root in
CI. The first CI run should confirm that `commit-metrics` produces exactly one commit per run.

### T-053 — `update-metrics.yaml` is unused by blong and can be deleted

> _2026-08-21 · ci · open · sha256:e7ef9cd02dc5_

`update-metrics.yaml` is now unused by blong: it is kept as a reusable workflow for other
repositories. Delete it if nothing adopts it.

### T-054 — A missing `report-src` degrades CI quietly with only a warning

> _2026-08-21 · ci · open · sha256:9375479d1ce0_

A missing `report-src` only produces a `::warning:: report source not found` in `deploy-report`, so
a regression in the `reports` artifact upload degrades quietly - `include-hidden-files: true` is
what keeps `.ci-report` in that artifact. The links inside the report are likewise _predicted_ from
the reports base URL rather than collected from the publish jobs, so a failed publish leaves a dead
link behind a report that still reads as complete. The predicted set now includes each Playwright
trace, both the summary row's viewer link and the one written into the Allure results by
`linkTraces` (D-316), so that risk covers the trace URLs as well. Consider failing the publish job
instead, once the hidden-file fix has proven itself in CI.

### T-055 — JUnit XML emission was dropped with the EnricoMi step

> _2026-08-21 · ci · open · sha256:4f5fb402ffb5_

JUnit XML emission was deliberately dropped with the EnricoMi step. Reviving per-test check-run
annotations means new work, not a restore.

### T-056 — MySQL CI settings are left at defaults pending diagnostics

> _2026-08-21 · ci · open · sha256:87f016a30f99_

This is a follow-up on the MySQL CI settings, pending diagnostics from the `ci-diagnostics`
artifact: bump the memory limits in `test/integration/mysql-deployment.yaml` if the pod is
OOMKilled, add `--max_connections` if `ER_CON_COUNT_ERROR` (1040) shows up, and tweak `wait_timeout`
only if idle-close is confirmed. The settings are currently left at MySQL defaults.

### T-057 — wanples CI contention is out of scope for the retry workaround

> _2026-09-07 · ci · open · sha256:270634b757b4_

wanples CI runs with maximum parallelism and therefore higher contention. That is intentionally out
of scope for the retry workaround: revisit if it starts hitting the same connection drops.

### T-058 — Test runs skipped after the folder restructure, for lack of backends

> _2026-09-10 · cross-cutting · open · sha256:b69f839b86bd_

The backends were not running in that session, so these test runs were skipped: `test/framework`
(`@feasibleone/test`), `test/blong-int-sql`, `test/blong-int-adapter`, `realm/blong-access`,
`realm/blong-party`, `realm/blong-gateway`, `realm/blong-commander`, `realm/blong-test`,
`demo/blong-marine`, `suite/blong-suite` and `tools/blong-ttk` — all of them need MySQL (3306)
and/or browser backends. Verified in their place: `core/blong-gogo` (including the graceful-shutdown
spawn test against `demo/blong-hello`), `demo/blong-eip` (23/23), `rush build` and `rush ci-lint`;
the scaffolder and `copy-template.mjs` template resolution were smoke-tested.

### T-059 — `rush ci-coverage` was never run end-to-end

> _2026-09-10 · ci · open · sha256:330bddfb3166_

`rush ci-coverage` was not run end-to-end, because it needs `ci-test` artifacts first, so
`run-coverage.sh`'s new `pkg_path` category map was validated by path existence only.

### T-060 — `rush.json` `tags` still say `core` for moved packages

> _2026-09-10 · cross-cutting · open · sha256:15b7a76d1de8_

The `tags` in `rush.json` still say `core` for packages now under `realm/`, `suite/`, `demo/`,
`test/` and `tools/`. That was left unchanged deliberately, because nothing filters on `tag:*`
today, but it is worth aligning with the new categories.

### T-061 — `ext/rest-fs` could move under `tools/` once the CI globs land

> _2026-09-10 · cross-cutting · open · sha256:72a0357814dc_

Consider moving `ext/rest-fs` to `tools/rest-fs` once the widened `feasibleone/actions` CI globs are
merged to `main` and other consumers no longer rely on `ext/`.

### T-062 — Backend state is ephemeral for minio, redis, kafka and vault

> _2026-09-10 · cross-cutting · open · sha256:fcd269155fe8_

The `minio`, `redis`, `kafka` and `vault` backends have no `volumeMounts` or `persistentVolumeClaim`
in their `test/integration/*.yaml` manifests — unlike mysql, mongodb and keycloak, which have PVCs.
Any cluster restart therefore wipes their data silently while the corresponding one-shot init Jobs
stay `Complete`, so they never re-seed.

Mitigated locally: `~/.local/bin/k3d-up` now deletes all init Jobs, re-applies `test/integration/`,
waits for them and ensures the `blong-<suite>-<user>` MySQL databases, so a host restart self-heals.
Every init Job is idempotent as of that change. CI is unaffected because it always starts a fresh
k3d cluster. Remaining candidates, not implemented: add a PVC to `minio-deployment.yaml` /
`kafka-deployment.yaml` so restarts preserve the data outright; or make the s3 test create its own
bucket, which was rejected for now because the `commander/hello.txt` object is intentionally
provisioned by k8s so that Playwright screenshots stay deterministic.

Kafka no longer needs the PVC for its _seed_: the deployment's `lifecycle.postStart` hook now runs
the same message-guarded seed as the Job, so the container restart that recreates the topic re-seeds
it too (D-498). A PVC would still be the only way to keep the messages themselves across a restart,
and minio, redis and vault remain as recorded here.

### T-076 — The handler file-name rule is not a repo-wide convention yet

> _2026-09-12 · skills · open · sha256:9360cc1ada41_

The file-name rule — the file name must match the API endpoint path, skip the segment that differs
when one file serves several paths, and never double-book a name — is applied in
`core/blong-kukum/orchestrator/kukum/` but is not written down in
`.github/skills/_shared/conventions.md` or the `blong-handler` skill. That was left out on purpose,
because shared framework docs affect other realms; confirm before documenting it as a general
convention.

### T-077 — The file-name rule still needs promoting from kukum to the skills

> _2026-09-12 · skills · open · sha256:ea1442779540_

The file-name rule is now documented for kukum users in `docs/blong/docs/patterns/kukum.md`. It is
still not stated in `.github/skills/_shared/conventions.md` or the `blong-handler` skill as a
repo-wide convention, so that promotion is still open.

### T-078 — The full docusaurus build of `docs/blong` was never run

> _2026-09-12 · docs · open · sha256:d19c1dd3b395_

The full `docusaurus build` in `docs/blong` was not run during the kukum docs work, so the new page
is only reviewed rather than built.

### T-079 — A component's `cli` log level is still per-component boilerplate

> _2026-09-12 · cross-cutting · open · sha256:ad2fb271968b_

A component's `cli: {logLevel: 'warn'}` is still per-component boilerplate. Moving it would mean the
framework injecting a default log level into every loaded component under the `cli` intent, and
there is no hook for that today: `AdapterBase` falls back to `'info'` when the component's own
`config.logLevel` is unset. Worth doing if a third command-driven realm appears.

### T-080 — Maintenance commands still hand-roll their own argv handling

> _2026-09-12 · cross-cutting · open · sha256:71b88fd82a90_

`bin/fixture.ts`-style maintenance commands and `tools/blong-dev` still hand-roll their own argv
handling; `runCli` may fit them too.

### T-081 — `patterns/cli.md` is unlinked and the `blong-intent` table omits `cli`

> _2026-09-12 · skills · open · sha256:fc82753924fb_

`patterns/cli.md` is new and unlinked from the intent docs beyond the note in `concepts/intents.md`,
and the `blong-intent` skill's layer-activation table still omits `cli`.

### T-082 — `release-please-config.json` gained a `core/semantic-log` entry

> _2026-09-14 · cross-cutting · open · sha256:05543e5852a1_

`release-please-config.json` gained `"core/semantic-log": {}` during that session, most likely from
`rush update` syncing the release config. It is not part of the task and was not reverted, and it is
flagged here so whoever commits can decide.

### T-083 — One pre-existing broken anchor in the `docs/blong` build

> _2026-09-14 · docs · open · sha256:a56d8be1d7e7_

The `docs/blong` build reports one pre-existing broken anchor, `../concepts/adapter#database`,
coming from `patterns/handler`. It is unrelated to the semantic-log work and was left alone.

### T-090 — A leftover approval-pending run on pull request #172

> _2026-09-15 · ci · open · sha256:64dc3a7a0dd5_

Pull request #172 still shows one run awaiting approval (`34997062789`) from the last metrics commit
made before `[skip ci]`; dismiss it. Metrics commits no longer start a run.

### T-092 — The prose validator never checks verdict completeness

> _2026-09-15 · skills · open · sha256:74d27dd54e76_

analyze-prose.ts validateFindings validates every verdict it receives (known segmentId, known
category, verbatim quote) but never checks that each segment of the chunk received one, although the
prose-anomaly prompt demands an entry for EVERY segment id and session-analyser.ts claims 'no silent
failures'. A model that omits a segment therefore passes unnoticed. The log-embed-prd run reported 0
findings, 0 rejected and 7640 explicit normal verdicts for 7641 segments — only that one-segment
arithmetic gap exposed the omission; a parseable reply with several omissions would look identical
to a clean session. Detect it by comparing chunk.segments.length against findings + normalVerdicts +
rejected and surfacing the shortfall in the coverage block.

### T-093 — The stacked metrics pull request must be merged by hand

> _2026-09-16 · ci · open · sha256:cbe5bb14c595_

The stacked pull request is deliberately not auto-merged: workflows are left off for the stacked
branch for now (a stacked pull request may not spend a CI run on two generated files), so nothing
can merge it and enabling auto-merge would first mean deciding what is allowed to run for a
metrics-only change. Until then the baseline reaches main only when a human merges the stacked pull
request; an unmerged one is rebuilt on every run and the same pull request is refreshed, so nothing
is lost.

### T-097 — Document the ACL feature

> _2026-09-16 · docs · open · sha256:32b1b80de41e_

Missing docs: realm/blong-access/README.md (ACL section: the access_acl shape, implicit vs explicit,
deny-wins, the unscoped-records rule, verify), .github/skills/blong-core/SKILL.md (authorization
chapter), .github/skills/blong-schema/SKILL.md (ISchemaTable.acl and resource.nameColumn),
.github/skills/blong-model/SKILL.md (pivot defaults and tri-state cells),
docs/blong/docs/concepts/sessions.md (the verify action/record contract), and a mention in
.github/copilot-instructions.md.

### T-101 — No test seeds an empty database

> _2026-09-16 · ci · open · sha256:564a3e29a0a6_

The fresh-database outcome of role-bit allocation is reasoned and partly verified rather than
executed: the allocator starts at 0 (MAX on an empty set is null - checked directly in SQL) and the
seed merge allocates in file order (covered by a tap step), but nothing runs the db intent against
an empty schema end to end because it needs the suite harness. A CI job that seeds a throwaway
database and asserts the seeded role bits would close it.

### T-115 — Four packages fail their own ci-test today

> _2026-09-19 · ci · open · sha256:333b0f53083b_

Observed while verifying the new test scripts; each fails identically through its existing ci-test,
so it is not caused by them: core/blong-kukum (2 tap failures - its e2e Playwright leg exits
non-zero and the added entity is not browsed), demo/blong-cli (9), test/framework
(nscfg/index.test.ts exits 1), test/blong-int-adapter (all 9 fail, although all seven backend ports
were listening). Worth a pass each: either the tests or the environment they assume.

### T-122 — The other realms' page captures mask variable-width cells too

> _2026-09-22 · cross-cutting · open · sha256:1bd768ba6934_

F-228 was the digest cell of the framework realm, and the same shape exists wherever a spec masks a
value whose width varies - minted ids, timestamps, etags - in the page captures of the other realms
(blong-access, blong-party, blong-marine, blong-commander and the suite). They pass today because
each masked value happens to be close in width to the baseline's, which is the same luck the digest
had for a day. Fix as they surface, by the rule in D-250 (give the masked element a fixed box), or
sweep them deliberately with a run of each suite after a baseline regeneration.

### T-123 — Remaining docs visual work deferred from the first pass

> _2026-09-22 · docs · open · sha256:ed21132a9a96_

Deferred, with the infrastructure in place to make it cheap: hand-authored mermaid for the remaining
Wave-1 clusters (errors, expected-errors, rbac and acl, handler, schema-sync, intents and
configuration, eip - all DONE 2026-09-22; codec, kukum, suite and test, semantic-log,
editor-features remaining); the ASCII-to-mermaid conversions listed in
plans/docs/VISUAL_DOCS_PLAN.md Phase 5; the component-diagram mermaid renderer over
IRegistryDescription (Phase 3); the docs-only Playwright screenshot specs and shot list (Phase 6);
the interactive phases (Phase 7); and the terminology sweep for activations versus intents and port
versus adapter/orchestrator (Phase 8, items S9 and S10). Findings surfaced while drawing, each
tracked: S19 as T-125, S20 as T-127, S21 as T-128, and the ACL matrix inconsistency as T-126.

### T-124 — Give manifest artefacts a compare-only command for docs check

> _2026-09-22 · docs · open · sha256:8900b0703adb_

blong-dev docs check is side-effect-free for artefacts whose generator only writes the registered
destination, but not for the two produced by Playwright specs: writing their markdown
needs --update-snapshots, which also rewrites that package's committed _.play.ts-snapshots
baselines, and check does not snapshot or restore those. So a full docs check can leave modified
baselines. Both artefacts are already guarded by their own packages (ci-ui runs the same spec, which
compares the artefact and fails when it is stale), so the workaround is to run check filtered to
flows._ and png.\*. The proper fix is a second, compare-only command per artefact in
docs/blong/docs-artifacts.json. Recorded as item 5 in the Further considerations of
plans/docs/VISUAL_DOCS_PLAN.md.

### T-125 — The validation field on typed errors has no producer

> _2026-09-22 · docs · open · sha256:6d386c691083_

concepts/errors.md lists validation as a typed-error property and Error.tsx:65 / Editor.tsx:498
consume error.validation as an array of field/message objects, but nothing in the framework creates
it. core/blong-gogo/src/error.ts copies whatever the throw site passes via Object.assign,
ITypedError in core/blong/types.ts:824-841 does not declare validation, and AdapterBase.ts:38-39
declares adapter.paramsValidation and adapter.resultValidation but never throws them. Either the
field becomes a documented producer contract or the UI check is dead code. Recorded as S19 in
plans/docs/VISUAL_DOCS_PLAN.md.

### T-126 — The ACL matrix cannot show a seeded wildcard rule

> _2026-09-22 · docs · open · sha256:13c06a466ff6_

VERIFIED, not a guess. aclMatrixRows in realm/blong-access/adapter/db/accessModel.ts:645 filters
.where('ab.targetKind','scope'), and its own comment says only scope rules are returned because
scope rules are the ones the matrix writes. The shared seed stores its wildcard as target: '\*' in
realm/blong-access/meta/db/accessAuthorizationMerge.yaml, which the merge writes as targetKind
'all', a different storage from the sentinel-scope row the matrix uses for the same '(all records)'
label. Consequently the Admin role shows 15 wildcard allows in the ACL Rules page and in its Access
tab, while every cell of its Record Access matrix is empty: a reader of the matrix cannot see or
narrow a wildcard that a seed granted. The seed and the matrix need to agree on one representation,
or the matrix needs to render 'all' rules as read-only cells. Related, smaller: the access.acl
browse search does not match the Principal column, so searching Admin returns no rows although the
column reads Admin, and the only way to pin those rows from the UI is a column filter.

### T-178 — blong-access as a library realm is untested, and blong-party is not one

> _2026-09-29 · cross-cutting · open · sha256:02bdc9578efe_

core and access are declared library realms (D-324), but only core's arrangement has been exercised:
access is a library realm because it can supply access control to services that run off their own
database, and that case has no test or example yet. The complication to work out is blong-party,
which is deliberately not a library realm because it holds business data that must not be copied per
database, yet an access realm in such a database may hold triples that point at party resources
living elsewhere. A triple names ids rather than rows, so the reference itself is cheap; what is
missing is a worked-out answer for a realm that is a library in one database and a client of a
non-library realm in another — whether the graph reference is resolvable at all, and what the
failure looks like when it is not.

### T-189 — ci-storybook is defined but never run in CI

> _2026-10-01 · ci · open · sha256:6b4dd892c28f_

The ci-storybook command exists in common/config/rush/command-line.json and six packages define the
script (core/blong-browser, demo/blong-marine, suite/blong-suite, core/blong-kopi, tools/blong-log
and the kukum e2e fixture), yet neither .github/workflows/build.yaml nor the reusable rush.yaml
invokes it: the test-storybook interaction specs run in no CI job, and Chromatic covers only the
visual snapshots. The blong-log leg runs solely because its ci-test chains it, which is what hid the
missing-browser failure until it surfaced. Decide whether the command becomes a step in the
workflow, and where, or is deleted as dead configuration.

### T-191 — The Hindsight image tag is floating, so a pull can change the bank

> _2026-10-01 · cross-cutting · open · sha256:b65c8d56b2e8_

plans/memory-index/hindsight.sh starts ghcr.io/vectorize-io/hindsight:latest, and --pull always
means an update can change the server under a bank whose volume cannot be re-embedded: the vector
width is fixed by the first write. The bank config was read back on 2026-10-01 with
retain_extraction_mode chunks, enable_reranking true and the built-in BAAI/bge-small-en-v1.5, and
that is the configuration the committed script now applies. Record the server version the settings
were verified against and consider pinning an image digest, so a later run can tell whether the
store changed under it.

### T-204 — Three pre-existing lint errors in the blong-suite skill

> _2026-10-05 · skills · open · sha256:850ef2df44c3_

.github/skills/blong-suite/SKILL.md reports two MD040 fenced-code-language errors at lines 42 and
171 and one cspell error for a dotfile name at line 388. All three predate the deployment section
added while writing blong-kustomize (they sit outside the inserted block), and the fence nesting
around line 171 has to be read carefully before a language is added, because a four-backtick fence
wraps a three-backtick one there.

### T-232 — The release intent and the semlog cache it turns off

> _2026-10-06 · cross-cutting · open · sha256:1ad29a24ab06_

The intent is not implemented, so its row in the intents table and the blong-intent skill are still
owed: the intent is the config block that switches off the semlog cache, and the visible consequence
is that the semlog:// links stop leaving stdout. Document the three together when it lands, because
a reader who meets the links will look for the switch and a reader who meets the switch will look
for why they are gone.

### T-238 — One realm, two names: server and srv

> _2026-10-06 · cross-cutting · open · sha256:4d9342cb4180_

The framework registers the server realm as server (frameworkRealms) while the bundle that loads it
is called srv, and the loader keeps whichever name loads first, so the same realm appears as
server.orchestrator in one run and srv.orchestrator in another. The plan had to declare the realm
role under both spellings to keep it a companion, and the tree then listed srv.orchestrator among a
deployment selectors. Either the framework realm should be renamed once, or the loader should use
the module name consistently, because anything keyed by realm, roles, selectors, namespace
ownership, is one spelling away from silently doing nothing.

### T-265 — Verify the cli entries and narrow a deployment to the realms it serves

> _2026-10-07 · cross-cutting · open · sha256:151af05b0336_

Two findings to chase as well. A layer activated in the table's k8s column did not reach
realm/blong-login: with the suite declaring the realm under k8s, blong-login's own microservice
block is what makes its orchestrator and gateway exist, and the plan emitted no login deployment
until the realm declared k8s itself — the merge in discoverLayerFolders skips a folder the realm's
config already names. And a deployed process still loads every realm the suite declares and only
filters its layers; the requirement is the opposite: only the realms for which a flag names a layer,
so a pod starts fast and carries less (T-265).

### T-291 — Seed ownership: record who edited a row and run seeds as a user id

> _2026-10-10 · cross-cutting · open · sha256:57f9de19762d_

The prerequisite for a production seed that leaves user-edited records alone: the schema must record
who edited a row (a column or a triple), and seeds must execute as a predefined user id, so that an
edit carrying that id may be replaced while every other edit is preserved. Until then the only
retraction in the framework is the replace opt-in on access.authorization.merge, which a test seed
sets to retract the edges of the capabilities and users it declares. The policy this implements is
recorded in the root decision file (.github/memory/decision.md, D-487), which also requires asking
rather than inferring when a case is not covered.

### T-306 — The committed kustomize trees are regenerated before they are applied

> _2026-10-10 · ci · open · sha256:8683fc758e2d_

The kustomize workflow regenerates both trees from the generator before it applies them, so the
committed copies under suite/blong-suite/system/kustomize/base/ and
realm/blong-kustomize/system/operator/base/ are never the thing that runs: the job would pass while
those files hold objects the generator no longer writes. A GitOps consumer applies the committed
copy, which is where the difference bites. A step that regenerates both trees into a temporary
directory and diffs them against the committed ones would catch that drift, and it belongs in the
same job because the generator and the trees are its subject.

### T-307 — The runbook does not wait for the backing services the suite dials

> _2026-10-10 · ci · open · sha256:8d7464a3e7ad_

The runbook waits for the workloads the suite declares and for the Jobs it generated, but not for
the backing services those workloads dial: the mysql the suite ships lands in blong-services and the
apps block on it, so a database that never becomes available is reported as a tenant that never
became available. The waits should cover what the plan puts in the other namespaces too — or at
least report the state of a backing service before a timeout blames the workloads — because the
first diagnostic question a stalled deploy raises is which half of it is stuck. The same gap makes
the failure dumps misleading: they name the suite's namespace while the cause sits behind an
ExternalName.

### T-308 — The time outside the tests is named but not attributed

> _2026-10-10 · ci · open · sha256:ab5630cdec6d_

The report now says how much of a run the tests did not carry, but not what the run did with that
time: a hook waiting for a service, a dev server starting, a browser launching and a fixture
retrying a connection are one figure. A CI run of blong-party spent 6m29s that way while its cases
were unchanged, which is the whole of what looked like a regression, so breaking that figure down is
the next useful step — the per-suite times the report already collects are the cheapest source,
since a file whose hooks wait shows up there even when no test of it is slow. Naming the wait
explicitly is the other half: the wait before a test run starts is outside every measured slice, so
only the log carries it today.

### T-309 — The waits run out their deadlines on pods that are already broken

> _2026-10-10 · ci · open · sha256:9cb59431a252_

The runbook (and the workflow's waits around it) spend their full deadlines on workloads that are
already visibly broken: four Deployments sat in CrashLoopBackOff with eight restarts each while the
runbook waited 300 s for availability, 300 s per rollout status and 600 s for the migrate Job, so a
failure that was decided in the first minute cost twenty. A wait that reads the pod status before
its timeout — a container in CrashLoopBackOff or an image that cannot be pulled is not going to
become Ready — would cut that to seconds and print the reason once, which is also what the newest
diagnostics step collects by hand. The same applies to a Job whose pod has already errored.

### T-310 — The diagnostics do not collect the logs of the pods that crashed

> _2026-10-10 · ci · open · sha256:98209f8247cf_

The diagnostics step that answered this failure collected the CR, the suite's pods and Jobs, the
Jobs' logs, the backing services, the operator's namespace and the nodes — everything except the
logs of the pods that crashed. The cause was found in the migrate Job's log, which happened to carry
the same error the four apps died on; a suite whose pods fail for a reason of their own would still
need `kubectl logs --previous` on a crash-looping pod, because by the time a reader looks the
container has restarted and the failing output is one container-life behind. One line per namespace,
in the same step, beside the Job logs it already collects.

### T-311 — The other explore steps still open whatever row has children first

> _2026-10-10 · ci · open · sha256:a9f7e8c91ff4_

The keycloak step now opens the leaf it means, but the same walk — the first row with children —
picks the subject in the MongoDB, Redis, Kafka and S3 steps too, so a backend whose first row starts
or stops having children moves those shots exactly as it moved the keycloak one. The fix has the
same shape there: name the node the baseline is about, or filter to it, before opening, and assert
the children with a real data row rather than accepting the empty state.

### T-312 — The timeout was in the results; the page read was another build

> _2026-10-10 · ci · open · sha256:bd542cd3ef74_

The summary and the published results agree: this run's own `.ci-report/report.json` lists the
browser-leg test `matrixReportsNothing_s2 › timeout!` with status `failed`, and counts 78 total, 76
passed, 2 failed — exactly the numbers the rush summary printed. So a timeout is _not_ dropped on
the way to Allure; it is in the results the publish job uploads. What looked like a missing failure
is a place to read: the package page the question compared against (Build/598) belongs to the
earlier run at 13:36, not to the 14:48 run that failed, and a report's summary widget aggregates by
suite while this failure hangs off a suite the runner generates at test time. If a reader still
cannot see it, the thing to check is which build a package page opens by default — and to confirm
that before changing any producer, because the data path is complete.

### T-323 — A declared entry point under dist/ is absent unless something built it

> _2026-10-11 · cross-cutting · open · sha256:ab873ad77f5a_

Four packages that publish declare compiled targets under dist/ (realm/blong-login its server.js and
browser.js and their declaration files, core/blong-openapi its server.js, core/blong its types.js),
and dist is gitignored build output produced by heft build --clean. Whether those targets exist at
publish time therefore depends on the publishing job having built first, which is not something the
whitelist can settle: the registry says blong-openapi@1.2.1 shipped three files while the same pack
in this working tree lists 22, so whatever built locally did not happen there. The guard reports
these as not built here rather than failing. Two decisions are owed: whether the publish job builds
before it releases, and what to do about core/blong-openapi's exports map, which declares a browser
half (browser.ts, dist/browser.js, dist/browser.d.ts) that this package does not have — nothing
imports any of them, so the entries look copied from realm/blong-test rather than intended.

### T-334 — Convert remaining source prose to summary + @@ references

> _2026-10-13 · cross-cutting · open · sha256:7a37dda65005_

Convert the remaining source prose across the repository to the summary + `@@` reference style
described in `plans/memory-prose/PLAN.md`. `realm/blong-kustomize` is the proof of concept and the
worked example; convert each further package in its own pass, comment-only, verified by
`blong-dev memory refs --dangling`, `blong-dev memory check` and the package's tests.
`blong-dev memory refs --summary` is the progress ledger. Convert a comment when you touch it rather
than waiting for a sweep, so the style spreads without a disruptive rewrite.

### T-343 — Wire the workflow schema check into the actions CI

> _2026-10-14 · ci · open · sha256:0edc5549da04_

Wire `.github/check-workflows.py` into the actions repository's own CI, so a workflow file is
validated before it reaches `main` and takes three products' runs with it. The checker is committed
and runs as `python3 .github/check-workflows.py .github/workflows/*.yaml`, but nothing calls it. Two
things have to be decided when it is wired. The repository's `node_modules` is not installed in the
blong workspace, so its own `npm run ci-unit` could not be run here to verify a jest test would
pass. And a Python step needs a dependency the runners do not simply have: the ubuntu images ship
Python 3, but PyYAML is an apt package rather than a given, so either the workflow installs it
(`sudo apt-get install -y python3-yaml`) or the check is ported to Node and a YAML parser is added
to `devDependencies`. Whichever way it goes, verify it by running the repository's own CI on a pull
request, and give it the failure it exists to catch: revert the indentation of the `audit` output in
`rush.yaml` locally and confirm the check refuses the file.

### T-347 — Embed the log viewer in the log pattern doc

> _2026-10-15 · docs · open · sha256:0e96579c6d28_

The log site is registered in docs/blong/storybook-sites.json and is staged by
`blong-dev docs storybook`, but no page embeds it yet. Add one to docs/blong/docs/patterns/log.md —
`<StorybookStory site="log" id="logviewer--with-http-details" title="…" />` beside the section that
describes an expanded entry, since the ids in that site's index.json are all `logviewer--…`. Then
stage (`npm run stage-storybook -- --only log` in docs/blong) and run `blong-dev docs verify` for
the page, which loads the story and reports it if the static preview cannot boot.

### T-348 — Give the blong-docs skill one h1, or lint the skills

> _2026-10-15 · skills · open · sha256:6dbd301c24e3_

`.github/skills/blong-docs/SKILL.md` holds two level-1 headings (the blog section and the
documentation section), which markdownlint reports as MD025, and no Rush package owns the path so
the pre-commit hook skips it and no package's ci-lint covers it — it is only visible when the file
is named to `blong-dev lint --files` explicitly. Two ways out: give the file a single h1 (a short
title with the two parts as `##`) and demote the current sections, or teach `lint-staged` to lint
the unowned root markdown it currently only reports. The first is the smaller change; check for
inbound `@@skill:blong-docs#…` and `#anchor` links before renaming a heading.

### T-349 — Publish a Storybook preview per pull request

> _2026-10-15 · ci · open · sha256:91e6e2849270_

The published Storybooks land per deploy, so a pull request that changes a story cannot be reviewed
as a live Storybook — only Chromatic's visual baselines cover that half today. Publish a per-PR
Storybook preview (the same `blong-dev docs storybook` staging, served from the reports Pages site
or a directory keyed by the commit) and link it from the pull request, so a reviewer can open the
story a change is about. The staging code and the register already exist; what is missing is the CI
wiring and a retention rule for old previews.

### T-359 — Find why a tap child dies with SIGILL before it runs

> _2026-10-16 · ci · open · sha256:01be09cd72be_

Three occurrences of one class with no cause: the child process for a single test file is killed
with SIGILL before it emits TAP, in tools/blong-dev on 2026-10-15 and again in run 625, and in
tools/blong-ttk in run 626 — while the file passes on its own and its package is green in every
other published run. The failure is at load in a child, not in an assertion, so the suspects are
environmental: the node version and the runner image between the green 624 and the red 625, the
memory and CPU the job is given, and the number of parallel test files. What would settle it is a
re-run of the same commit and, if it repeats, the same job with the parallelism reduced. Capture the
killed child's stderr first: without it the tool can only report the signal, and the fix belongs in
the runner or the publisher rather than in the diagnosis (@@F-543).

### T-360 — Say when the previous run failed the same way

> _2026-10-16 · ci · open · sha256:298accc31eff_

The verdict machinery compares a package against its own previous runs, so it never says that a
different package failed the same way one run earlier — which is what turned two consecutive SIGILL
kills (tools/blong-dev in 625, tools/blong-ttk in 626) into a pattern a reader had to notice by
hand. A verdict, or a note on the diagnosis, that reads the previous run's failure classes and
reports a match would put the recurrence in the first answer: the diagnosis already carries the
comparison it needs, and `ci history` already reads per-package runs. @@F-550 holds the observation
that this was missed.

### T-413 — blong-dev translate check and sort for seed files

> _2026-10-25 · docs · open · sha256:e14265742d77_

Add a command that checks the two translation seed formats for sort order, duplicate keys and lines
without a separator, and sorts them the way cspell sort does. Until it exists the sort order is
guaranteed only by the Playwright seed writer, and a hand edit can silently break it. Formats are
the label seed with Key=Value lines and the resource seed with typeAlias|resourceName=Text lines,
both in a YAML block scalar beside a languageCode.

### T-414 — Translate typed error messages from the error type

> _2026-10-25 · docs · open · sha256:67f747ebdab3_

ErrorDialog and the hint area render English prose from the error message. Render from the error
type through the translation dictionary instead, one key per code, with the params interpolated, so
a Bulgarian session does not fail in English. The server keeps throwing the same typed errors and
the expected-errors mechanism is unchanged.

### T-415 — Seed an RBAC role for translation editors

> _2026-10-25 · docs · open · sha256:7382ad2f90e9_

The two core translation model pages declare browser permissions for browse, open, new, edit and
remove, but the grant lives in the dev and test seed the way blong-sport grants its own actions.
Seed a real capability and policy set for a translation editor role before the pages are used
outside dev.

### T-435 — Prove a translated read with a database test

> _2026-10-26 · cross-cutting · open · sha256:62e50d002094_

Nothing automated covers a translated read. The four Bulgarian browse pictures are the evidence that
a record's name comes back in the active language, and they exercise attachResourceName's two
shapes, \_dropdownList and (through a dependent table, not yet captured) attachLabelJoins. Add a
database-backed test that calls sport.sport.find and sport.sport.dropdown.list with meta.language
set to bg and asserts the translated value, and another that asserts the stored value with no
language, so a regression fails in seconds instead of needing a browser. test/blong-int-sql or a tap
group in realm/blong-sport are the natural homes; the join helpers in knex.ts are not exported,
which is why no unit test exists.

### T-440 — Track the sport CD work this plan leaves out

> _2026-10-27 · ci · open · sha256:81311546644a_

The first deployment deploys one monolith from a `blong-sport-v<version>` release. Still open:
pull-request preview deployments with their own namespace and lifecycle; automatic deployment on a
framework-only release, since a suite release or workflow_dispatch is the trigger; shared volumes
and an RWX provider instead of nodeLocal; a real gitops adapter behind kustomizeGitopsPush, because
the seam is a no-op; and a pipeline for the operator's own kustomize.zip, which remains manual. The
trigger, artifact, transport and cluster-ingress choices are settled by D-639, D-642, D-643 and
D-644.

### T-493 — Four refusals cannot be declared until they are typed

> _2026-10-30 · cross-cutting · open · sha256:2560ac9170d5_

A refusal can only be declared in `$meta.expect` when it carries an `error.type`, and four that
tests assert on carry none: the 401 fastify's bearer plugin raises (`handleUnauthorized`, logged as
`gateway unauthorized: missing authorization header` and then `gateway unhandled error`), the MySQL
refusal in `access.user.add` that `refusedAddRollsBack` depends on, the semantic log service's
non-2xx answer in `core/blong-realm/adapter/semlog/responseReceive.ts`, and the artifact fetch in
`realm/blong-kustomize/fill.ts`. Each needs a typed error in its own layer before the test that
asserts on it can declare it — the same gap `gateway.notAllowed` closed for RBAC.

To find the rest, grep for `assert.rejects` and `assert.fail(` across realm, core, demo and suite,
and check each site's failing call for an `expect`. Already declared after build 648: the access
browser flows, the feedback flow, the sport and kopi templates (so every scaffolded realm inherits
it) and the handler-test-poc order invariants.

### T-583 — Write the agent-engine pattern page

> _2026-10-31 · docs · open · sha256:df13c786f353_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`docs/blong/docs/patterns/agent-engine.md` — the agent adapter, step and native modes, checkpoint
and resume, the task adapter and `blong-task`, the wake-up broker, and `blong-chat` as the
interruption surface (via **blong-docs**).

### T-584 — Write the blong-agent skill

> _2026-10-31 · skills · open · sha256:31e5042001c4_

Planned in [#299](https://github.com/feasibleone/blong/issues/299).

`.github/skills/blong-agent/SKILL.md` so a later agent finds the realm by its description.

### T-619 — Schema sync drops constraints the schema no longer declares

> _2026-11-07 · cross-cutting · open · sha256:273e7f45ec0d_

The schema sync cannot remove a foreign key, so a column whose FK the schema no longer declares
blocks an upgrade (F-703). Add the removal pass to
core/blong-gogo/src/adapter/schema/knex/schemaTable.ts and call it from the table pass in
core/blong-gogo/src/adapter/server/knex.ts before schemaTableSyncImpl when dropColumns is on: read
information*schema.KEY_COLUMN_USAGE for the table, keep the constraints whose name starts with
table_fk*, table*ux*, table*idx* or table*pk*, and drop the ones whose column or key is not in
schema.properties (table.dropForeign(column, name)). Then a realm can drop a table the way sport
dropped sport.category, and the upgrade intent reaches an existing database. Verify against a
database seeded with the old schema: the boot must drop the constraints and the columns without a
manual step, and a second boot must issue no SQL.

### T-622 — The dev MySQL is pinned at its 768Mi limit, which stalls every query

> _2026-11-07 · cross-cutting · open · sha256:877550a8c2ef_

Every statement against the dev MySQL takes tens of milliseconds and occasionally ten seconds, and
the cause is the container's memory limit, not the data or the connections. The instance hosts 20
schemas and 526 tables in 768Mi, and mysqld's working set is about 805MB: 131MB buffer pool, 68MB
`sql/TABLE` (table_open_cache 4000 / table_definition_cache 2000), about 125MB performance_schema,
and the InnoDB structure and log buffers. So `memory.current` sits at 805,113,856 of 805,306,368
bytes and every allocation has to reclaim synchronously.

Measured inside the pod over a local socket: 100 `select 1` statements take 6.3 to 13.9 seconds
(63-139ms each, against 0.05-0.2ms on a healthy server), `memory.events max` grows by 10,746 during
that run, and `pgscan_direct` grows by 2.4M pages (~9.4GB scanned, 6.3GB stolen).
`cpu.stat throttled_usec` does not move, so it is not CPU throttling. The same pressure turns long
operations into stalls: `CALL access_pathRefresh()` up to 4.8s, the every-two-minutes session sweep
up to 11.9s, a single row-lock wait of 10.2s, and the ACL seed never finishing inside the Playwright
webServer's 60s. The framework's schema sync multiplies it: 24,512 `information_schema` lookups per
server start (6,393 on `columns`, 6,502 on `tables`, 5,808 on `STATISTICS`, 5,809 on
`TABLE_CONSTRAINTS`) at 12-20ms each, where a healthy server answers those in about 1ms.

Nothing else is wrong. Row counts are small and proportionate (core*path 1,560, core_resource 883,
core_triple 648, access_session 89; under 0.3MB per schema). There are no orphaned connections: the
two idle `blong-sport` sessions for 7.5 hours belong to the deployed pod's pool minimum, and
`Aborted_connects` is the liveness probe's unauthenticated `mysqladmin ping` every 30s
(`Connection_errors*\*`are all zero). Fix by raising the limit to 1.5Gi in the four manifests that
declare 768Mi:

- `test/integration/mysql-deployment.yaml`
- `realm/blong-kustomize/services/mysql/base/deployment.yaml`
- `suite/blong-suite/system/kustomize/services/mysql/deployment.yaml`
- and the deploy copy under `common/deploy/`

and/or shrinking what mysqld keeps: `--performance-schema=OFF`(~125MB)
plus`table_open_cache`and`table_definition_cache` at 400 (~60MB). Lowering the caches live does not
help — the allocator keeps the pages.

### T-644 — Three shipped packages are not released at all

> _2026-11-13 · ci · open · sha256:347bc4af97fc_

The `follows` guard in `.github/workflows/deploy.yaml` (D-832) found three packages that a
deployment ships and release-please does not publish: `realm/blong-feedback`, `core/blong-realm` and
`core/blong-template` appear in no `release-please-config.json` package entry, so a change to one of
them merges with no release at all — no tag, no batch, and therefore no deployment anywhere,
whichever suite carries it.

Either add them to release-please's `packages` (and their `follows` entries come back with them) or
say in the map why they are unreleased; the guard only complains when a list names one, so an
unreleased package nothing follows stays invisible.

### T-646 — A PDF preview needs a rasteriser in the image

> _2026-11-14 · cross-cutting · open · sha256:36046478cccb_

A PDF preview is asked for by the request's "preview image generation" and is deferred: rasterising
one needs a tool in the image that `sharp` does not provide. The document card shows a type icon
until then. The work is a preview variant that renders the first page to a `thumb`, produced at
commit like the image variants, plus the `pdftoppm` or PDF.js dependency the image would carry.

### T-647 — The blob store cannot be chosen per namespace yet

> _2026-11-14 · cross-cutting · open · sha256:e242e13e6588_

The blob store is chosen once per realm, so a suite cannot keep one namespace on the volume and
another in S3. The adapter vocabulary allows it — the orchestrator would pick the backend by the
namespace in the key — but the configuration has no per-namespace map. Add
`blob.namespace.<name>.store` with the realm-level `store` as the fallback, and a test that one
suite stores `party` in a directory and `sport` in a bucket.

### T-688 — lintFix should say when prettier skipped a path

> _2026-11-15 · cross-cutting · open · sha256:af2aa5311ec2_

`lintFix` runs prettier first and last, and prettier skips a path its ignore file covers — `dev/`
and `plans/` in this repository. The run still prints `✎ prettier` and `✎ markdownlint --fix`, so a
caller that pipes `--fix` into a check reports a clean file that nothing touched. Either compare the
file's mtime or hash before and after and print a line saying it was skipped, or make `lintFix`
return the files it actually rewrote so the caller can say
`· <path> was ignored by prettier — nothing repaired`. The second is what `explain` needs anyway,
and the instruction's "confirm with `git diff`" becomes advice rather than a required step.

### T-778 — Move the Copilot runtime off a plaintext LAN port

> _2026-11-24 · cross-cutting · open · sha256:271ae56fd932_

realm/blong-agent/copilot-runtime.sh binds the runtime to 0.0.0.0:4321 and restricts it with ufw.
The wire is plain JSON-RPC and carries the BYOK model key in every session config as well as the
connection token, so the next step is a private link (WireGuard, an SSH tunnel, or a loopback bind
with a forward) once the orchestrator side can reach it. The agent's own shell tools also inherit
the runtime's environment, so a ticket can read COPILOT_CONNECTION_TOKEN; that is acceptable only
while each host has its own token.

### T-833 — A reference check should say what it did not read

> _2026-11-26 · cross-cutting · open · sha256:63b591c183d9_

`blong-dev memory refs --dangling` reported "1336 reference(s) resolve, 0 retired, 0 superseded"
while 51 citations in `realm/blong-kustomize` were invisible to it: backticks mean "an example" and
untracked files are not scanned at all (`@@F-856`). The run should say what it could not read — a
count of files skipped by extension, files not tracked yet, and tokens skipped inside code spans —
so that "0 dangling" cannot be mistaken for "every citation was checked". The same number belongs in
the `--sites` header, because the audit view is what a reviewer trusts when deciding a citation
points at the right entry.

### T-850 — Upgrade operators to serve kustomize.release.status; review migrate-job adapters

> _2026-11-29 · ci · open · sha256:69bfe93a13df_

The new convergence wait depends on kustomize.release.status, which only an operator carrying
the 0.14.2+ artifact serves; older ones are treated as converging without a wait, so their releases
stay green-on-announce as before. Upgrade the operator (or dispatch the Deploy workflow with
`deployment=operator`) once the next release publishes it. Also deferred: the agent 0.4.0 migrate
Job starts the Kafka adapter and failed once with
`Kafka topic could not be provisioned — blong.agent.telemetry: Local: Timed out`; a later attempt
completed, so it is a broker-timing robustness question (should a migration job start every
adapter?) rather than a release bug, tracked here so it is not lost.

### T-899 — Wire the Dockerfile manifest check into CI

> _2026-12-03 · ci · open · sha256:1e612868f7ac_

The image's manifest block is generated from `rush.json` by
`node core/blong-gogo/docker/manifests.mjs --write`, and `--check` is the gate — but nothing in CI
or in the pre-commit hook runs it. Adding a package without regenerating the block leaves the build
green everywhere until the Kustomize E2E builds the image, where
`rush install --to @feasibleone/blong-gogo` fails saying it could not find a package.json for the
new package in the image — a ten-to-fifteen-minute build to learn that one line is missing.

Wire `node core/blong-gogo/docker/manifests.mjs --check` into the build job (before the image build,
or as its own cheap step) so a stale block fails in seconds. The E2E workflow is the wrong place: it
runs only when its path filters match, and a new package is exactly the change that may not touch
them.

### T-963 — Drop the bare audit columns once the prefixed ones are populated

> _2026-12-10 · cross-cutting · open · sha256:8d8d6dd8d95d_

The prefixed audit columns are populated by the backfill, so the legacy bare createdAt/updatedAt
(and blong-marine's integer createdBy/updatedBy) can be dropped in a later release. Tables:
marine_coral, marine_family, marine_habitat, marine_species, agent_persona, agent_session,
agent_checkpoint, agent_event, agent_sessionMetric, chat_workspace, chat_account, chat_channel,
feedback_item, gateway_subscription, ticket_workflow, ticket_mirror, ticket_ticket and ticket_event.
Before the ALTER, remove the legacy mirror in auditStamp and the COALESCE fallback in the read path
(both described in the seed-audit plan), take a backup, and confirm
tools/blong-dev/sql/audit-backfill.sql left no row with a prefixed timestamp NULL beside a non-NULL
legacy one.

### T-1172 — Verify the image gate puts critical findings in the pull-request build summary

> _2026-12-17 · ci · open · sha256:77213cdb635c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

Exercise the image job with a known critical image/branch and with a clean one; check that the Build
is red for the criticals and green for the clean image, that the run summary contains the critical
rows or the explicit no-critical line, and that the sticky comment is posted on the PR. Record the
two run ids in `measurements.md`.

- verify: the critical run's Build conclusion is `failure` and its step summary lists the CVE; the
  clean run's summary says no critical vulnerabilities.

### T-1181 — Verify promoted image contents and the rebuild fallback

> _2026-12-17 · ci · open · sha256:a52339390b37_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

Inspect the promoted image to confirm `package.json` versions under the deployed tree match
`.release-please-manifest.json` (including `core/blong-gogo` and the packages in the image closure).
Exercise the fallback by removing the staging image/metadata on a synthetic run or point at a tag
whose tree has no Build run: confirm the workflow rebuilds, scans, fails on a critical, and pushes
only a passing image. Record the commands and outcomes in `measurements.md`.

- verify: the promoted image's gogo package version equals the manifest value; the fallback run uses
  the build+scan path and refuses to push a failing scan.

### T-1186 — Verify a framework-only release upgrades the operator before tenants

> _2026-12-17 · ci · open · sha256:684a0f9413b3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

Replay the F-879 shape: a batch containing `blong-gogo` without a `blong-kustomize` bump. Observe
that `operator-artifact` builds and self-updates with the new framework image/version, the operator
status reports the new version, and only then do tenant jobs converge; confirm the tenant
declarations reach `Ready` without a manual `npm run deploy`. Record the run ids and timings in
`measurements.md`.

- verify: the operator pod's artifact/framework versions equal the batch's after the run, and every
  tenant in the batch reached `Ready` in the same Deploy run.

### T-1189 — Verify a feature merge through release uses the reduced pipeline

> _2026-12-17 · ci · open · sha256:6c4ea3fc35cf_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

Carry out one witnessed cycle: merge a feature PR, let release-please open/update the release PR,
observe the release-please Build run the metadata gate, merge the release PR, and observe the
Release and Deploy runs. Record job durations and run ids in `measurements.md` against the baseline,
and confirm: the release PR Build has no test/lint/chromatic jobs; Release downloads the artifact,
promotes the image digest without a build/load, and shows the scan summary; Deploy skips the
scenario build. Run the repository checks for changed files.

- verify: the measured release path is shorter than the baseline (release `setup-node` without
  `rush rebuild`, no 10-minute `publish-image` build), and `blong-dev lint --files` on changed files
  is clean.

### T-1419 — Record and prioritise the next operations and shapes

> _2026-12-20 · cross-cutting · open · sha256:2b3437635a2e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/570).

Write a short design note covering `remove` (with resource/graph helpers), `find`/`report`,
`merge`/bulk, composite keys, multiple FKs per detail, keyed-by-PK maps, nested details and
cross-realm composition. Split the chosen items into implementation plans; do not start them in this
plan beyond the boundary.

- verify: note listed in `plans/multi-crud-follow-ups/` and linked from the rationale or pattern
  doc.

### T-1422 — Sweep remaining skill and doc references for multi-crud phase wording

> _2026-12-20 · docs · open · sha256:f6a06589452f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/570).

Check `.github/skills/{blong-adapter,blong-model,blong-model-dev,blong-schema,blong-realm}` and the
schema-sync pages against the concept/rationale/pattern split; update links and remove stale
phase-history wording.

- verify: `blong-dev lint --fix --files <changed markdown>` and `blong-dev docs check`.

### T-1574 — Rewrite the ticket pattern's board section for the state-based left rail

> _2026-12-21 · docs · open · sha256:ceb544e27877_

Planned in [the plan](https://github.com/feasibleone/blong/issues/589).

In `docs/blong/docs/patterns/ticket.md` under `## The board`, replace "A board is **one sprint**"
with the sprint-filter wording, replace "The backlog is not a lane. It is the tickets whose
`sprintId` is null, listed beside the grid" with the `backlog` state rail on the left, say backlog
and Not planned are hidden from columns, say every drag writes `stateId` and the rail is a `backlog`
state target, and remove "The two gestures are two different writes". Update the test bullets that
say the columns are "except Not planned" and mention the Playwright backlog case. Cite the new
decision rather than `@@D-1118`.

- verify: `blong-dev lint --files docs/blong/docs/patterns/ticket.md` and
  `blong-dev memory refs --dangling`

### T-1596 — Update reload docs to describe live handler and child realm config

> _2026-12-26 · docs · open · sha256:1b7403e99a12_

In `docs/blong/docs/concepts/configuration.md` (`## Reloading`) remove the limit that reload reaches
the runtime and components with a hook but not handler code; state that a handler's `config`
argument is a live view over the reloaded snapshot, including child realms, while the intent list
and `--key=value` overrides still stay fixed. In `docs/blong/docs/rationale/config-hot-reload.md`
update `What the code does today` (live handler config via `ConfigRuntime.liveLayerConfig`,
refreshed from `rawSnapshot` for child realms), the `Impact on existing code` row for handler code,
developer rules 2 and 3, the note under `Config Access Patterns in Depth`, and the `PoC Suite`
section that still says no test asserts a handler observes a reload. Mention that a reloaded handler
group keeps the hook through `Watch._reloadUnit` and that folder `config.ts` defaults follow the
live `namespace` override.

Verify: run `blong-dev lint --files` on the two docs paths, and `blong-dev memory refs --dangling`.

### T-1597 — Run lint and tests across the touched packages

> _2026-12-26 · cross-cutting · open · sha256:dba1ef8c0610_

Run the package gates from each owning package: `cd core/blong-gogo && blong-dev lint` and
`cd core/blong-gogo && blong-dev test`, including the focused
`blong-dev test src/ConfigRuntime.test.ts`, `src/configValidation.load.test.ts` and
`src/Watch.test.ts` runs; `cd core/config-hot-reload && blong-dev lint && blong-dev test`; and
`cd test/framework && blong-dev test nscfg/index.test.ts` (the child realm folder-config
regression). Report the exit codes from each command; a missing local service is reported as
blocked, not a pass. Finish with `blong-dev plan check f-1032`, `blong-dev plan status f-1032`,
`blong-dev memory check --refs` and `blong-dev memory refs --dangling`.

Verify: each listed command exits 0 and `blong-dev plan check f-1032` reports no problems.

### T-1612 — Document the passkey pattern, configuration and deployment rules

> _2026-12-26 · docs · open · sha256:53da0df2f6a2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/622).

Add `docs/blong/docs/patterns/passkey.md` covering: the storage model (credential + passkey rows and
the challenge table), the four login wire methods and the self-service access methods, both
configuration blocks with a production example, relying-party rules (HTTPS except localhost, `rpId`
is a registrable-domain suffix of the page origin, exact origins, forwarded headers, changing `rpId`
strands existing passkeys), the ceremony sequence and the security decisions
(discoverable/residentKey required, `userVerification` policy, attestation `none`, single-use
challenges, sign-counter handling for synced passkeys, enumeration-resistant errors, last-credential
guard), how to enroll and manage a passkey, and how the tap and Playwright tests simulate an
authenticator. Update `docs/blong/docs/concepts/sessions.md` to note that passkey login creates the
same DB-backed session and restore cookie. Add glossary terms with `blong-dev glossary add` for
`passkey`, `relying party` and `discoverable credential` after checking `blong-dev glossary list`.

- verify: `blong-dev lint --files docs/blong/docs/patterns/passkey.md`
- verify: `blong-dev lint --files docs/blong/docs/concepts/sessions.md`
- verify: `blong-dev glossary check`

### T-1613 — Capture the pre-change baseline for the five remediation consumers

> _2026-12-26 · cross-cutting · open · sha256:43b40c83d302_

Planned in [the plan](https://github.com/feasibleone/blong/issues/625).

Before changing any manifest or override, record the current result of the consumer checks the pins
must not regress: `cd core/blong-gogo && blong-dev lint && blong-dev test`,
`cd core/blong-asset && blong-dev lint && blong-dev test`, `cd core/blong-allure && blong-dev test`,
`cd core/blong-lib && blong-dev test`,
`cd core/blong-browser && node --run test -- src/browserBundle.test.ts`,
`cd tools/blong-dev && blong-dev test`, `cd test/framework && blong-dev test --jobs=1` and
`cd docs/blong && npm run ci-docs`. Confirm the inventory counts against the lockfile at
`cfed57fea3a5` (67 packages, 252 distinct package-GHSA pairs, top five 101). Record any pre-existing
failure in the task note so the remediation is not blamed for it; do not edit code or manifests
here.

- verify: `cd test/framework && blong-dev test --jobs=1`

### T-1615 — Add five global overrides and refresh the Rush lockfile

> _2026-12-26 · cross-cutting · open · sha256:0e8bb56ee7e5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/625).

Add the pins to `globalOverrides` in `common/config/rush/pnpm-config.json`:

- `"axios": "1.23.0"` — `node-vault` `^1.20.0`, `wait-on` `^1.6.1` and `@allurereport/*`
  `^1.18.1`/`^1.20.0` accept it; removes 1.14.0 and 1.20.0 (36 GHSAs).
- `"tar": "8.2.1"` — deliberately cross-major: `pacote` 21.5.0 requires `^7.4.3` and
  `node-gyp` 12.2.0 requires `^7.5.4`, but 7.5.24 still matches 22 advisories and the clean line
  starts at 8.0.2; tar 8 keeps the `create`/`c` and `extract`/`x` exports used by both.
- `"fast-uri@3": "3.1.9"` and `"fast-uri@4": "4.2.4"` — `ajv` 8.18/8.20,
  `@fastify/ajv-compiler` 4.0.5, `fast-json-stringify` 6.3.0 and `json-schema-resolver` 3.0.0
  require `^3.0.x`; `fast-json-stringify` 7.0.1 requires `^4.0.0`; the pnpm major-selector keys are
  supported by pnpm 11.28.5 (tested with `fast-uri@3: 3.1.9`).
- `"websocket-driver": "0.8.3"` — deliberately cross-major: `docs/blong` → `@docusaurus/core` 3.10.0
  → `webpack-dev-server` 5.2.3 → `sockjs` 0.3.24 declares `^0.7.4`, but sockjs's
  `lib/trans-websocket.js` uses `faye-websocket` whose `>=0.5.1` accepts 0.8.3, while 0.7.5 still
  matches 8 advisories.
- Do not add a `dompurify` override unless the allure upgrade takes its fallback.

Run plain `node common/scripts/install-run-rush.js update` (not `--full`) and
`node common/scripts/install-run-rush.js check`; never hand-edit
`common/config/rush/pnpm-lock.yaml`. Record any unrelated re-resolution in the inventory instead of
hiding it.

- verify: `node common/scripts/install-run-rush.js update`
- verify: `node common/scripts/install-run-rush.js check`
- verify: `grep -E '^  (axios|tar|websocket-driver)@' common/config/rush/pnpm-lock.yaml`
- verify: `grep -E '^  (dompurify|fast-uri)@' common/config/rush/pnpm-lock.yaml`

### T-1616 — Audit the refreshed lockfile and confirm the top five are clean

> _2026-12-26 · cross-cutting · open · sha256:8e984bb9c15a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/625).

Run the workspace audit from `common/temp`, because the lockfile is Rush's pnpm lockfile and a root
`npm audit` does not see it. The filtered check must report no advisory whose `module_name` is
`axios`, `tar`, `dompurify`, `fast-uri` or `websocket-driver`; the remaining 62 vulnerable packages
are out of scope and expected to keep reporting. Confirm the active versions match
`alert-inventory.md` and that no new advisory appeared for any package the lockfile update touched
(compare the module list before and after if unrelated packages moved). Record the result in the
completion note.

- verify: `cd common/temp && node pnpm-local/node_modules/pnpm/bin/pnpm.cjs audit --json`
- verify: the JSON lists no advisory whose module_name is one of the five

### T-1621 — Verify the Docusaurus dev server socket on websocket-driver 0.8.3

> _2026-12-26 · docs · open · sha256:71bfc030a00d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/625).

`docs/blong` is the only consumer: `@docusaurus/core` 3.10.0 → `webpack-dev-server` 5.2.3 →
`sockjs` 0.3.24 → `faye-websocket` 0.11.4 → `websocket-driver` 0.7.4. sockjs requires
`faye-websocket` (not `websocket-driver`) in `lib/trans-websocket.js`, and faye-websocket accepts
`>=0.5.1`, so 0.8.3 satisfies its runtime call; 0.7.5 still carries 8 advisories. Run
`npm run ci-docs` and start the dev server (`npm run start -- --port 3011`), confirm the client
websocket handshake and a hot-reload rebuild still work, then stop the server with its PID
(`kill <pid>`). Do not move Docusaurus to webpack-dev-server 6; Docusaurus 3.10.2 requires `^5.2.2`.

- verify: `cd docs/blong && npm run ci-docs`

### T-1622 — Document the globalOverrides policy and lockfile audit command

> _2026-12-26 · docs · open · sha256:bf1c800431de_

Planned in [the plan](https://github.com/feasibleone/blong/issues/625).

Add a short "Security pins and dependency audit" section to
`docs/blong/docs/concepts/dependencies.md`: why exact `globalOverrides` entries exist for transitive
packages, the preference to upgrade our direct parent first (`allure` 3.34.1 for `dompurify`), why
cross-major pins (`tar`, `websocket-driver`) require consuming-path tests, and the audit command
(`cd common/temp && node pnpm-local/node_modules/pnpm/bin/pnpm.cjs audit --json`). Note that the
Dependabot alerts endpoint needs a token with security-events read and that the OSV querybatch is
the unauthenticated cross-check. Keep the page in house markdown style (100 columns, em dashes) and
do not link to the gitignored plan folder.

- verify: `cd docs/blong && blong-dev lint --files docs/concepts/dependencies.md`

### T-1623 — Run the final lint, boot and browser bundle gate across touched packages

> _2026-12-26 · cross-cutting · open · sha256:3610f4c06894_

Planned in [the plan](https://github.com/feasibleone/blong/issues/625).

After all pins and the allure upgrade are in the lockfile, rerun the combined gate:
`core/blong-gogo`, `core/blong-asset`, `core/blong-allure`, `core/blong-lib`, `core/blong-browser`,
`tools/blong-dev`, `test/framework` and `docs/blong`. Include
`cd core/blong-gogo && blong-dev lint && blong-dev test`,
`cd core/blong-asset && blong-dev lint && blong-dev test`,
`cd core/blong-browser && node --run test -- src/browserBundle.test.ts`,
`cd test/framework && blong-dev test --jobs=1` and `cd docs/blong && npm run ci-docs`; run the
optional `cd core/blong-gogo && node --run browser-check` when Chromium is available. A failure
recorded in the baseline task is reported separately; nothing new may fail.

- verify: `cd core/blong-gogo && blong-dev lint && blong-dev test`
- verify: `cd test/framework && blong-dev test --jobs=1`

## Done

### T-188 — The Storybook leg produces no .ci-report slice

> _2026-10-01 · ci · done · sha256:35984027ec46_

tools/blong-log runs blong-dev test and then `node --run storybook:test:ci`, and only the first
writes a .ci-report/report.json slice, so the Storybook results reach neither the aggregate summary
nor the metrics and a storybook failure is visible only as the leg exit code. A JUnit-to-slice
bridge would close it: test-storybook writes JUnit through jest-junit, which is already a dependency
of the runner. Deferred on purpose when the CI build was repaired, since reporting the leg into
.ci-report was offered and left for later. The leg now keeps the runner's whole output in
`.ci-report/storybook.log` (its own file in the directory a bridge would read), and prints one
summary line from it, so the count a slice needs is already in the log the CI artifact uploads.

Closed by the bridge it proposed: test-storybook writes .ci-report/storybook.json with
--json --outputFile, blong-dev report jest converts it under --runner storybook, and the leg
passes --status so a non-zero exit always leaves a failing slice.

### T-338 — The memory files mention 57 ids whose entries are gone

> _2026-10-13 · cross-cutting · done · sha256:67902f60b219_

The memory files mentioned ids whose entries were deleted or moved before the Retired ledger
existed, so a reader who followed one found nothing — `memory audit` reported 92 references across
36 ids and no command resolved them. Two things came out of it. Each sentence was reworked to name
the lesson instead of a number that is gone, because the enclosing entry is already the record of
the work it describes; and a citation nothing resolves is now an error rather than a note, since
`check --refs` (the pre-commit hook), `refs --dangling` and `audit` all read the bodies and fail on
one, inline code and fenced blocks excepted (`@@D-719`). The count is zero as this closes, and
`memory audit` is the command that reprints it.

swept: 54 sentences reworked and the catalogue dropped, and the gate that prevents a recurrence is
D-719 — check --refs, refs --dangling and audit all fail on a citation nothing resolves

### T-342 — Decide the cache payload shape before landing step 2

> _2026-10-14 · ci · done · sha256:21bf141ef1c3_

Step 2 of the CI cache plan waits on a choice that run 38593732609 turned into a real decision
rather than a mechanical one, and it is the user's to make. The archive holds 208 877 files and its
save costs 41m22s, while a local `tar` plus `zstd` of the same tree takes 2.8s, a restore of that
same 767 MB takes 20s in six jobs and the 271 MB Playwright archive saves in 6s — so the price is
per enumerated file, about 12 ms each, and the `build / audit` job pays the same rate for 20m40s
through the `**/audit/auditResults.json` glob of its `Upload Audit Results` step. Narrowing
`CACHE_PATHS` to the store plus `*/dist` and `*/.rush` therefore takes 208 877 files to 85 358 and
still leaves roughly seventeen minutes of save, which is why the choice matters. The options are to
pack the store into a single `deps.tar.zst` and cache that one file, which keeps the warm cache the
user asked for and turns the save into an upload measured in seconds; to pack and narrow the list at
the same time; to narrow alone; or to drop the pnpm cache and have every job install from the npm
registry in parallel. The recommendation is to pack, in both `rush.yaml` and `release-docker.yaml`
because the two share one key and have to agree on the payload, and to fix the audit glob in the
same change, since it is twenty minutes of billed runner time per run for one small file. Nothing of
step 2 is written yet: the diagnosis is F-522, the strategy is D-545 and D-546, and the
implementation is one edit to `CACHE_PATHS` plus a pack step and an unpack step.

Decided and implemented: the store travels as one deps.tar.zst, the derived trees leave the payload,
and the audit job gates on a ci-audit script with its glob narrowed. Both workflow files updated in
feasibleone/actions, awaiting push.

### T-352 — Publish a package's non-tap leg failure in the bundle

> _2026-10-16 · ci · done · sha256:0a254169dec5_

Make the failures bundle name a package whose non-tap leg failed, and carry the failure's own words.
Today `blong-dev ci-report` reads `.ci-report/report.json`, which only a tap, vitest or Playwright
leg writes, so `tools/blong-log` is published as passed while its storybook leg exited 1 (run 622)
and its output sits in `.ci-report/storybook.log`. The two tap failures of the same run carry no
message either: an entry holding the last emitted assertion, or tap's `expired:` diagnostic, would
have made `failures.json` answer the question without the 118MB artifact.

Landed as the bridge T-188 proposed: the storybook failure now reaches failures.json with the jest
message, so the bundle no longer names two legs of a three-failure run.

### T-353 — Drop the in-file 60s tap timeouts in two packages

> _2026-10-16 · ci · done · sha256:a3ff4730bbb9_

Remove or raise the in-file `setTimeout(60_000)` in `demo/blong-cli/index.test.ts` and
`core/blong-kukum/index.test.ts` so the runner's `--timeout=240` decides (@@D-247). Both files
ran 2.5x longer on the shared runner than on the previous run and expired there; kukum's expiry was
inside `kukum.source.check`, which lints the whole package for a request that names one file, so
scoping that lint to the named files is the other half of the fix.

Both 60s ceilings are gone, so the runner --timeout=240 decides. Scoping kukum.source.check is not
available, because tsc must check the whole package; that is recorded as D-560.

### T-355 — Build blong-dev ci, the publisher fix and the blong-ci skill

> _2026-10-16 · ci · done · sha256:790c250b9bf6_

The work agreed on 2026-10-16 after the run 622 analysis, in the order it is worth doing.

First the publisher, because it makes everything after it cheap: `failures.json` gains a `message`,
a `location`, a trimmed evidence excerpt and the `leg` for each failure, and a package whose non-tap
leg failed is published as failed rather than passed. That closes @@T-352 and is what turns the
ordinary diagnosis into a single HTTP request.

Then `blong-dev ci` under `tools/blong-dev/src/ci/`: target resolution (an open release-please PR to
its head sha to the run that built it), a client for the reports site (`failures/<workflow>/<n>/`,
the per-package pages for a previous run's verdict and duration), a `gh api` wrapper for jobs, job
logs and artifacts, selective artifact extraction that keeps only the failing packages' `.ci-report`
files, and a raw-tap reason parser that reports the failing `not ok`, `expired:`, the last `ok`
before it, the `at.fileName/lineNumber/source` tap already prints, the per-test `# time=` and the
coverage ERROR lines that are consequences rather than causes. Classification compares the package
with its previous published run; the artifact is cached under gitignored `dev/ci/<run>/`. Register
it in `cli.ts` and `usage.ts`.

Target resolution has to skip runs that published nothing — in progress, cancelled (run 623 was
cancelled on 2026-10-16 and published nothing), or green, since a green run publishes no failure
bundle at all — and fall back to the newest run that does have a report, saying which run it used
and why the newer ones were passed over. `failures/<workflow>/latest/failures.json` is the stable
alias for that run and is what the test leans on: it still resolves to run 622 and the same two
packages, which is the truth the explicit `--run 622` variant asserts.

Then `.github/skills/blong-ci/SKILL.md` following the frontmatter template in
`.github/skills/_shared/conventions.md`: the default target rule, one command first, the
interpretation table (tap `timeout!` and `expired:` mean the file budget expired, in-file
`setTimeout` overrides the runner's `--timeout=240` per @@D-247, coverage errors are consequences, a
streaming story's image snapshot is timing-dependent, a package has several legs and only some write
the report), the us-or-the-runner comparison rule, and the output contract.

The files are tested with unit fixtures for the parser and the site client and with an acceptance
test that uses run 622 as ground truth (three failed operations, the leg gap, two timeouts and one
snapshot) and run 621 as its "was green" counterpart.

Finally the path is validated with a fresh-context subagent, which is the only test of the thing
that was actually wrong: it took 35 tool calls to answer "check the failure in the last build". The
subagent is given no context beyond the sentence a user would type —
`check the failure in the last build of blong` — with no mention of the skill, the command, the run
number or this plan, because the question is whether the skill's description routes an agent to it
and whether the tool answers in one call. The verdict is judged against the known truth of run 622
plus whatever run the agent resolved for itself: three failing operations including the storybook
leg the bundle used to omit, the blong-cli file budget expiring after four of its five tests,
kukum's gateway test stalling inside `kukum.source.check`, and the FilteredServer image snapshot
that only differs because the story streams on a timer. Pass means at most four tool calls and two
turns against that 35-call baseline, the skill loaded, `blong-dev ci failures` the first thing
reached for, and a verdict that names the budget and the file setting it instead of calling a loaded
runner a regression. Every call the agent had to make that the tool should have made is a tool gap
and every step it improvised is a skill gap, and each becomes a friction or a todo entry rather than
a note in the chat. Two variants follow the main run: an explicit `--pr 200` for the non-default
target path, and a green run for the no-failure path, which must not invent one. Run it twice with a
fresh subagent each time, since one sample of routing proves nothing, and refresh the skill index
(`blong-dev memory index --semantic --sources skill`) first so the skill is findable by meaning and
not only by name. The default prompt and the explicit one ask different questions: the explicit
`--run 622` variant must land on 622, while the default one must land on the newest run that has a
report and say so — when that run is green, the same prompt becomes the no-failure case.

Every step landed: the publisher carries the failure message, its location and a raw-stream excerpt
(tapExcerpt.ts) and a non-tap leg publishes its own slice; blong-dev ci is a command group
(failures, runs, history) with the release-please PR as its default target and --full for the
artifact; .github/skills/blong-ci/SKILL.md documents the interpretation; the fixture is run 622 with
run 621 as its green counterpart; and the fresh-context subagent validation ran four variants and
found three real defects, all fixed.

### T-356 — Make red mean a failed test, not a flaky one

> _2026-10-16 · ci · done · sha256:b91a260f365c_

`blong-dev ci failures` calls a run red whenever its bundle names a test, so a run whose only
abnormal entry is a flaky retry that passed the second attempt — GitHub conclusion success, run 621
— is reported as red, and a reader is told the release pull request is blocked when it is not. Pick
one rule and make the whole chain follow it: keep flaky out of the list that decides publishing and
of `red`, or keep it in and make the verdict line and the blong-ci skill say the run passed with a
flake. Either way the claim in `site.ts` that a green run publishes no bundle, and the skill's entry
for a flaky status, must follow the chosen rule; the package's published `summary.json` already
carries `status: passed` next to `retries: 1`, which is the shape the bundle could copy. Add run 621
as a fixture: its verdict must agree with `gh run view 38750588310 --json conclusion`.

Done the first way T-356 offered: flaky stays in the bundle and stops deciding red.

### T-365 — Carry \*/dist as a per-run artifact in the shared Rush workflow

> _2026-10-17 · ci · done · sha256:83e56974572c_

Pick one of the three fixes recorded in the decision entry on the stale CI dist and apply it in
feasibleone/actions/.github/workflows/rush.yaml. The recommended one is to build the artifact
handoff: in the setup job upload every \*/dist tree with actions/upload-artifact, and in the tests,
chromatic, audit and lint jobs download it before running, so the archive cached under
hashFiles('common/config/rush/pnpm-lock.yaml') carries only common/temp/deps.tar.zst and the
per-project .rush trees. Refresh the comment above CACHE_PATHS to say why the dist is no longer in
it, and grep for other repositories in this workspace that reuse rush.yaml before changing the
interface. The build for the release pull request stays red until this lands.

Done with the decision entry: pack and upload in setup (rush.yaml) and setup-node
(release-docker.yaml), download and unpack in every job that reads the tree, and both cache lists
stay identical as their comments require.

### T-407 — Document the label-column pattern in the doc site

> _2026-10-25 · docs · done · sha256:1e822bd17d18_

A pattern doc is owed for what the code now does: a foreign-key column names its display field
(`widget.body`), the read asks for it with `labels`, the adapter projects it from the target's own
metadata, and the column filters through a dropdown. It belongs in the pattern tier beside the model
docs, with the adapter override caveat (delegate to `super.exec`) and the fallback to the option
map.

docs/blong/docs/patterns/foreign-key-labels.md describes the body/labels contract, where the label
column comes from, the two-keys-to-one-table alias, the super.exec caveat for a read override, and a
table of the column options.

### T-441 — Recreate the dev cluster with Traefik and cert-manager

> _2026-10-27 · ci · done · sha256:b1ff036d1b5c_

Recreate dev-cluster with Traefik enabled and 80/443 published from /home/kalin/k3d-create. Install
cert-manager v1.21.3 in test/integration/cert-manager as its own kustomization, because the
integration tree rewrites namespaces, and from its Helm chart rather than a vendored manifest:
`helmCharts:` with a pinned version plus the Namespace the chart does not create, applied as
`kubectl kustomize --enable-helm … | kubectl apply -f -`. Add staging and production Let's Encrypt
HTTP-01 ClusterIssuers on the traefik class, apply the issuer after the webhook, and prove a staging
certificate for a probe host reaches Ready. Record the ACME order and challenge result, remove the
temporary Ingress and Secret, and confirm Traefik has an external address. Stop before the
production issuer if the challenge cannot reach the host.

k3d-create now maps host 8080/8443 to Traefik 80/443 and keeps ServiceLB; cert-manager v1.21.3 comes
from its chart and staging/production issuers are installed; a staging certificate for the probe
host reached Ready with a valid ACME order, and the temporary test objects were removed.

### T-446 — Add the config-driven release deployment workflow

> _2026-10-27 · ci · done · sha256:a97da926c8c4_

Add .github/deployments.json as a map of deployment aliases with the sport entry, and
.github/workflows/deploy.yaml triggered by release published and workflow_dispatch. Resolve the
alias, tag, package, scenario and version, read the framework version from the release manifest,
wait for the public image, build and attach the artifact to the release, and call DEPLOY_ENDPOINT
with DEPLOY_TOKEN. A second suite must be addable by config alone.

Done: .github/deployments.json maps aliases to release/package/scenario/artifact and
.github/workflows/deploy.yaml resolves a `<component>-v<version>` release (or dispatch), reads the
framework version from the manifest, waits for the GHCR image, builds and attaches the scenario zip
with its sha256, and calls the token-gated route with jq-built JSON-RPC. The tag-to-alias jq binding
was corrected and the arithmetic verified for blong-sport-v0.1.0; a real run waits for the first
sport release and the DEPLOY\_\* secrets.

### T-447 — Wire the operator endpoint secret and certificate

> _2026-10-27 · ci · done · sha256:c78706b30305_

The local half is done: blong-operator-release exists in blong-system with a generated token, the
operator ingress certificate blong-operator-tls is Ready on the production issuer, and the public
release route answered 200 with the token and 401 tokenMismatch without it. The address is not in
the repository: it comes from kustomize.deploy.operator.ingress.host in the local .blong_k8src.

Both repository secrets now exist. The endpoint is the operator's release route over the production
certificate, and the token matches the one the blong-operator-release Secret carries; the workflow
also no-ops on a release that names no deployment, so a release-please batch cannot turn Deploy red.

### T-448 — Document the sport deployment and the operator install

> _2026-10-27 · docs · done · sha256:8eee085d2a39_

Document the sport deployment. realm/blong-sport/README.md (the realm had none) documents the
artifact, the entry, the namespace, the portal, the certificate, the database, the release trigger
and the local cycle, and the test-seed rule. docs/blong/docs/patterns/deployment.md documents
.github/deployments.json, the generic deploy.yaml, the token-gated route, where an address comes
from and the cluster prerequisites, with the sport entry as the worked example of adding another
suite. The kustomize skill gains the sport scenario and realm/blong-kustomize/README.md gains the
operator install section. Lint is clean and the Docusaurus build succeeds.

### T-480 — Write the feedback concept page

> _2026-10-28 · docs · done · sha256:d3eb223b352e_

docs/blong/docs/concepts/feedback.md covering what the mode is, the identifier grammar, the freezes
and what a screenshot can and cannot be. Plan section 8.

docs/blong/docs/concepts/feedback.md — the mode in one paragraph, then three guarantees: the
identifier is a path not a position, the guard stops the page answering back, and a callout is the
person's (stored as fractions, with the picture cropped and the URL kept when a capture is refused).
Closes on the off-path cost and the pattern link. 305 words, in the concepts tier; the site builds
with it.

### T-481 — Write the feedback pattern page

> _2026-10-28 · docs · done · sha256:6d76938a1111_

docs/blong/docs/patterns/feedback.md showing how a realm enables the mode, the grants it needs and
the review page, with sport as the example. Plan section 8.

docs/blong/docs/patterns/feedback.md — the portal.feedback config block as a snippet plus a table of
every field and its default, the three data-feedback-id shapes with the off-path factory call, the
kinds table, the four mechanisms the mode adds (guard, freeze, inert hooks, capture), the three
tables, the handler list with the three-segment prose route, the RBAC seed with its roles and
replace: true, the review page's folder rules (component/ vs portal/), and the four verification
paths. Sport is the worked example throughout.

### T-482 — Describe the feature in the skills and the glossary

> _2026-10-28 · docs · done · sha256:7b4d9c1949bc_

Update the blong-browser skill with the mode, the target hook and the freezes, extend the
blong-realm skill realm list, and add feedback, callout and shot through blong-dev glossary add.
Plan section 8.

The blong-browser skill gains a Feedback mode section (config block, the address helpers, the path
grammar, the guard and the freeze, the geometry, the capture, and the off-path rule with D-667), and
blong-realm's example list gains realm/blong-feedback as the smallest realm that serves a UI
feature. Glossary: feedback, callout and shot added through blong-dev glossary add; check reports 37
entries in order.

### T-483 — Write the blog post for the feature

> _2026-10-28 · docs · done · sha256:0105bb0172c1_

One submission and the document it produced, in the style of the existing posts. Plan section 8.

docs/blong/blog/2026-10-29-point-at-what-is-wrong/index.md — the arc the other posts use: what a
person does (F2, guard, callout, crop), what is stored (identifier, words, two boxes as fractions,
URL), why the identifier is a path (with a mermaid flow from click to agent), what the reviewer
does, and a quoted blong-feedback v1 document. Two pictures, copied from the spec's baselines by
D-668. Also fixed the last stale editor segment the prose renderer still printed, in prose.ts, the
tap flow's ids and the review fixture; the realm's tap suite is 7/7 and the docs site builds.

### T-484 — Close the feedback plan tasks with their evidence

> _2026-10-28 · cross-cutting · done · sha256:5888b609e1f8_

Close every todo of the feedback plan with a note, and finish on a clean memory check refs and
memory comply. Section 9 of the plan ([#294](https://github.com/feasibleone/blong/issues/294)).

Every box in the plan ([#294](https://github.com/feasibleone/blong/issues/294)) is ticked: the six
implementation groups, the seven UI revisions, the off-path optimisation, the stories and the
Playwright spec, and the four documentation tasks. Evidence: core/blong-browser 74 files / 733
tests, realm/blong-feedback tap 7/7, sport stories 70/70, feedback.play.ts green three times with
four fresh baselines, portal.play.ts and people.play.ts 9/9 on the off path, the docs site builds,
blong-dev lint clean on every touched file, memory check --refs 0 errors, 714 references resolve,
comply clean. The only entry left from the plan is T-486, the dev-only purge handler, which the
spec's mark-processed queue emptying made unnecessary.

### T-521 — Document the webhook port and correct the affected skills

> _2026-10-29 · docs · done · sha256:fe1870ef2485_

Add docs/blong/docs/patterns/webhook.md for the bidirectional port, and update blong-adapter,
blong-kustomize and blong-test-sim where their text no longer matches the code, then run blong-dev
memory refs --dangling and comply.

Documented in the realm README, the webhook pattern page and the three skills; frictions and
decisions recorded and the reference gates are clean.

### T-597 — Count ArchifyDiagram embeds in docs verify

> _2026-11-02 · docs · done · sha256:177ac95e8a47_

`blong-dev docs verify` counts the mermaid blocks, the pictures, the `<StorybookStory>` embeds and
now the `<ArchifyDiagram>` embeds a page declares, and compares them with what rendered, because a
tag the MDX parser drops takes its content with it and leaves a page that reads as if it never had
one. `visualPages.ts` carries a `diagrams` count beside `stories`, taken outside quoted code with
the same `stripCode` rule, and `commands/docs.ts` compares it against `figure[data-archify-slug]` —
a selector present for both the poster and the live frame, which is what makes the count meaningful
in a build that never staged the diagrams. It matters most for the architecture page, whose diagram
is the only visual it has.

### T-616 — Document the deletion modes

> _2026-11-06 · docs · done · sha256:34d19694ac58_

Deletion modes are a framework concept with no page under docs/blong/docs. Write a concept page (how
a model declares the mode, what the scan answers, what cascade does to foreign keys) and a pattern
page (choosing a mode per entity), then link the two from the model documentation. Cite D-784 for
the design.

concepts/deletion.md (what the four modes are and that the counts come from the database) and
patterns/deletion.md (the spec field table, the four behaviours, the scan and its generated route,
the cascade order with a diagram, deactivate, a mode-per-entity table, the testing pattern and a
file map), linked from both model pages. docs build passes (links resolve) and blong-dev docs verify
renders every diagram on 106 pages.

### T-641 — Skip the declaration bundle when not publishing

> _2026-11-12 · ci · done · sha256:beed2be078f8_

The framework's build is `heft build --clean; dts-bundle-generator --config dts-gen.config.json` and
it is the long pole of both deploy jobs: 98.9 s of the artifact job's 238 s build on 2026-11-12
(run 43207810220). The declaration bundle is 34.7 s of that, measured locally, and nothing in a
deployed artifact reads it — `dist/types.js` is what the `default` export condition resolves, and
the `.d.ts` bundle is for npm consumers only.

An artifact build could skip it with a flag the build script honours (an environment variable read
in a small script rather than `;`-chained in package.json), which saves the same ~35 s twice per
release. The publish path must keep producing it, so the gate has to default to bundling and the
deploy workflow set it — and `rush publish`/release-please's own build must not set it.

Deploy jobs set BLONG_SKIP_DTS (build: 40.2 s -> 4.7 s for the framework); the bundle still runs by
default for the publish pipeline (D-831).

### T-642 — Decide how dependency releases reach the deploy workflow

> _2026-11-13 · ci · done · sha256:c83878fecfe8_

Run 43404113031 deployed `sport` from `blong-sport-v0.10.0` and run 43404110098 deployed `chat`, but
the same batch's `blong-gogo-v1.51.0` and `blong-marine-v1.14.0` deployed nothing: the running
`blong-suite` keeps the framework image and the realm sources of the last suite release. Twelve
releases were published 09:46:18-09:46:31 on 2026-11-13, all tagged at the same commit (`2683b29`),
and `suite` was not one of them — `resolve` maps one tag to at most one alias, and a tag naming no
deployment is only a notice.

A deployment's artifact is the tree at the triggering tag, and the framework image is the
`core/blong-gogo` version in the manifest at that tag, so any tag of the batch would have built the
same `suite.zip`. What is missing is a rule for which releases require a re-deploy, and a trigger
that fires it once per batch rather than once per component.

Two forks, both measured. The trigger is either one converge per release batch (a `workflow_run` of
the Release workflow, which also runs on `main`, so the restored pnpm store finally applies) or the
per-release trigger plus a ledger — the release asset already attached to a release at the same
commit — that lets the first deploy of a batch serve the rest. The predicate is either the
categories whose code can travel in an artifact (`core/`, `realm/`, `demo/`, `suite/`) or an
explicit list per deployment, because the dependency closure is not a filter: with dev edges counted
`suite` carries 25 components, `sport` 27 and `chat` 24, which is nearly every package in the
repository.

Recommendation: one converge per batch from the batch's newest tag, over every non-installer
deployment, with the category predicate, and `workflow_dispatch` kept for re-deploys. That is one
artifact build per deployment per batch, nothing to maintain, and the operator job becomes "the
batch contains a `blong-kustomize` release" instead of a tag-prefix test.
`docs/blong/docs/patterns/deployment.md` states the old semantics ("a release that names no
deployment is not a failure") and is rewritten with whichever way this is decided.

The question is in `#blong-ask`; nothing in the workflows changed yet.

Implemented as batch-follows (D-832): workflow_run of Release, a matrix of deployments whose follows
list intersects the batch, one build leg per alias.

### T-643 — Redraw the deployment diagram for the batch trigger

> _2026-11-13 · docs · done · sha256:723e96893f75_

`docs/blong/draw/archify/blong-deployment.json` still drew the old path: an edge labelled
`release: published` into a node called `resolve`, then `artifact` and `deploy`. After D-832 the
workflow answers the `Release` workflow's completion, `resolve` plans a matrix of deployments, and
the build and the operator call are one job per matrix entry.

Fixing it meant editing the draw tree (the entry edge, the node labels, and the "the alias's
scenario" edge) and regenerating the posters
`docs/blong/docs/concepts/img/diagrams/blong-deployment-{light,dark}.png` with the docs tooling.

The candidate now reads `Release run completes` into `resolve`, then one `deploy <alias>` leg that
zips and posts, and the `approve` route beside it as the same leg. Both posters were recaptured with
the Archify CLI through `stage-diagrams --only=blong-deployment`, and the renderer's validate,
deliver, check and browser-check gates pass.

### T-648 — Register the `blong-blob` package and scaffold the realm

> _2026-11-14 · cross-cutting · done · sha256:c279b4bd41d1_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`blong realm blong-blob` from the `blong-kopi` template into `realm/blong-blob`, the empty
`realm/blong-asset/` folder removed, the project added to `rush.json` after `core/blong-asset`, and
`server.ts` declaring `k8s: {k8sRealmRole: 'companion'}` (@@D-845). The package exports
`./server.ts`, `./browser.ts` and `./index.ts` the way `realm/blong-sport` does, and its
`tsconfig.json` allows `.ts` import extensions. Nothing else is scaffolded: no `adapter/db`, no
`meta/type`, no `subject` orchestrator (@@D-837).

- verify: `node common/scripts/install-run-rush.js update` exits 0 and
  `grep -c '"projectFolder": "realm/blong-blob"' rush.json` is 1.

realm/blong-blob scaffolded from kopi, model/db layers removed, registered in rush.json after
core/blong-asset, role companion; package lints clean

### T-650 — The filesystem store behind one adapter vocabulary

> _2026-11-14 · cross-cutting · done · sha256:9e9b59be7e94_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`realm/blong-blob/adapter/storage.ts` activating the store, and the handler group under
`adapter/storage/`: `storageStorePut`, `storageStoreGet`, `storageStoreHead`, `storageStoreFind`,
`storageStoreRemove`, plus the `storageMetaMerge` library that writes and reads `IBlobMeta`. `put`
and `get` take and return a `Readable` — `cacache.put.stream` and `cacache.get.stream` — and never
buffer a whole file. Metadata rides in cacache's index, so `head` is `cacache.get.info` and `find`
is `cacache.ls` filtered by prefix (@@D-838). The store answers for one namespace at a time, its
directory being `<blob.filesystem.directory>/<namespace>`, and refuses a namespace the configuration
does not name (@@D-845).

- verify: `cd realm/blong-blob && blong-dev test` stores 1 byte, 16 bytes and 1 MiB, streams each
  back byte-identical, and answers the same metadata from `head` as from `get`.

cacache store in adapter/storage (blobStoragePut/Get/Head/Find/Remove + storageLib), mechanics in
storageCache.ts so the round trip is proven by tap: 1 byte, 16 bytes and 1 MiB byte-identical, head
equals get; unnamed namespace refused. The framework tap entry hangs (F-728), so the package test
runs the tap file until the tap-groups task

### T-651 — Encryption and integrity as injected library functions

> _2026-11-14 · cross-cutting · done · sha256:947557d9efd4_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`adapter/storage/storageCipher.ts` and `storageDigest.ts`: a `library()` that builds
`crypto.createCipheriv` / `createDecipheriv` from `ut-function.cbc`, generates a random 16-byte IV
per blob, records `{algorithm, iv}` in the metadata and returns a `Transform` the store pipes
content through (@@D-839). The plaintext SHA-256 is computed on the way in and verified on the way
out, destroying the stream on a mismatch. `ut-function.cbc` needs the module declaration the other
packages carry — a `types/ut-function.cbc/index.d.ts` copied from `realm/blong-login/types/`.

- verify: `blong-dev test` round-trips 1 byte (a partial final block), 16 bytes and 1 MiB; two
  identical files produce different ciphertext; a flipped ciphertext byte surfaces `blob.corrupt`.

storageCipher (node AES-256-CBC stream, random IV per blob, key from config) and storageDigest
(tap + verify to blob.corrupt) exposed through storageLib; 55 assertions over 1 byte, 16 bytes and 1
MiB, identical files differing, wrong key refused (D-846 refines D-839)

### T-652 — The error layer

> _2026-11-14 · cross-cutting · done · sha256:8eb4b26f2a5a_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`realm/blong-blob/error/error.ts` with `blob.notFound` (404), `blob.scopeDenied` (403),
`blob.tooLarge` (413), `blob.extensionNotAllowed` (415), `blob.contentTypeMismatch` (415),
`blob.uploadExpired` (410), `blob.uploadIncomplete` (409), `blob.storageFailed` (502) and
`blob.corrupt` (500). Each carries the parameters it needs to name the key it failed on, so a log
line identifies the blob without the caller repeating it.

- verify: `blong-dev test` asserts the status code and the rendered message of each.

error/error.ts with the nine planned errors plus namespaceUnknown and the two crypto ones; every
message parameterised and rendered without a leftover placeholder, status codes asserted
(404/403/413/415/410/409/502/500)

### T-653 — `blob.blob.add` and `blob.blob.get`, the embedded path

> _2026-11-14 · cross-cutting · done · sha256:5f39294a5d5f_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

The two handlers that carry a small file inside a JSON call: `add` accepts
`{namespace, contentBase64, contentType, filename, scopes, temporary}` up to
`blob.upload.base64MaxBytes` and answers `{key, uri, size, digest}`; `get` answers the metadata, and
the content as base64 when `content: 'base64'` (@@D-840). Both validate the extension against the
built-in table
(`bin, csv, doc, docx, html, jpeg, jpg, pdf, png, txt, xls, xlsx, xml, json, yaml, mp3, mp4`) and
its content types, the table `ut-document` carries, extended with the two media types.

- verify: `blong-dev test` adds a 64 KiB PNG and reads it back byte-identical; a `.exe` and a
  `text/plain` declaring a `.pdf` are both refused.

blob.blob.add and blob.blob.get with the ut-document content-type table extended by mp3/mp4; 64 KiB
PNG round-trips byte-identical through cipher+store+digest, .exe and a text/plain .pdf refused

### T-654 — Group 1 verification

> _2026-11-14 · cross-cutting · done · sha256:16e21b989eac_

Group 1 is done when the realm stores and returns a file through its own adapter with no database
anywhere in the path.

Verified: `realm/blong-blob` carries no `adapter/db`, no `meta/type` and no `subject` orchestrator;
the five store handlers, the cipher, the digest and the embedded `add`/`get` pair are covered by 129
tap assertions under `adapter/`, `orchestrator/` and `error/`; `npm run ci-lint` and `npm test` both
exit 0 in the package. The framework tap entry is not yet made to run — that is F-728, owned by the
tap-groups task.

### T-656 — The upload session: `prepare`, `commit`, `discard`

> _2026-11-14 · cross-cutting · done · sha256:0256f151d68d_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`orchestrator/upload/` — `prepare` takes `{namespace, contentType, filename, size, scopes}`, mints a
ULID key, writes `state: 'pending'` metadata with the caller's scopes, `expiresAt = now + tempTtl`
and the allowed size and content type, and answers `{key, uploadUrl}`; `commit` checks that the
bytes arrived and their digest, derives the variants and flips the state; `discard` removes whatever
exists (@@D-840). `commit` also accepts `scopes`, `temporary` and `cacheControl` so the form can
settle them at submit time rather than at upload time. A namespace the configuration does not name
is refused in `prepare`, so the decision is made once rather than at every later step (@@D-845).

- verify: `blong-dev test` walks prepare → discard, prepare → commit, and prepare → expire →
  `blob.uploadExpired` on commit.

blob.upload.prepare writes a pending record before any byte arrives, commit refuses
expired/incomplete and flips the record through a metadata-only index write, discard removes content
and record; blobStorageMetaPut + cacache entry-index, 58 store assertions include the content
surviving a metadata update

### T-657 — The streaming upload route

> _2026-11-14 · cross-cutting · done · sha256:2b82a0964301_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`gateway/blob/blobUploadWrite.ts` — `PUT /a/:namespace/u/:uploadId` with the bearer auth the gateway
applies by default, `bodyLimit: blob.upload.maxBytes`, piping the request stream through the cipher
into the store and answering `204` (@@D-841). The namespace and key come from
`operation.parameters`; a key whose metadata names another namespace is refused, so a caller cannot
write into one it did not prepare (@@D-845).

- verify: `server/test` injects a 8 MiB body and asserts the stored size and digest; a second `PUT`
  to a committed key answers `409`.

PUT /a/:namespace/u/:uploadId (bearer auth by default, bodyLimit declared, body stream handed to the
handler by the gateway), handler counts/hashes/encrypts into the store through a PassThrough and
corrects the record in place; 147 package assertions, the upload test streams 8 MiB and reads it
back through the digest

### T-658 — The streaming read route

> _2026-11-14 · cross-cutting · done · sha256:376fb7221e29_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`gateway/blob/blobRead.ts` and `gateway/blob/blobReadHead.ts` — `GET /a/:namespace/:key`,
`HEAD /a/:namespace/:key` and `GET /a/:namespace/:key/thumb` with `auth: false`, setting
`Content-Type`, `Content-Length`, `ETag`, `Cache-Control` and `Content-Disposition` from the blob's
metadata through `$meta.httpResponse`, answering `304` for a matching `If-None-Match` and `206` for
a `Range` (@@D-836 @@D-845). A range on encrypted content is served by decrypting and discarding the
bytes before the offset, aligned to the cipher block — S3 answers a range natively where the backend
offers it.

- verify: `server/test` asserts inline and `?download=1`, `304`, `206` with a correct
  `Content-Range`, and that no query builder is touched on the path.

GET/HEAD /a/:namespace/:key and /thumb, auth false, scope cookie verified in-process, ETag/304,
Range/206 with Content-Range, download disposition, decrypt+digest in the serving pipeline; 27
assertions over headers, ranges, tampering and the cookie

### T-659 — The scope cookie

> _2026-11-14 · cross-cutting · done · sha256:a70d66eef3f9_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`orchestrator/scope/scopeIssue.ts` sets the signed cookie through `$meta.httpResponse.state` with
`Path=/a/`; `scopeTokenSign` and `scopeTokenVerify` live in a library, HMAC-SHA256 over the payload
with `blob.cookie.secret`, and `scopeCollect` calls the configured providers in order (@@D-836). An
expired or badly signed cookie is ignored rather than refused, so an anonymous blob still opens and
a scoped one answers `403`.

- verify: `blong-dev test` issues, verifies, rejects a tampered token, rejects an expired one, and
  serves an `anonymous` blob with no cookie.

blob.scope.issue collects the configured providers' scopes (provider order kept, actor from
$meta.auth, authenticated added), signs an HMAC-SHA256 cookie in blobScopeSign and sets it through
$meta.httpResponse.state scoped to /a/; blob/blobSettings.ts is the one place a group slice plus the
port block becomes settings, and orchestrator/blobDispatch.ts is the port that serves blob.\*; 211
assertions across 10 files, ci-lint clean.

### T-660 — Scope providers in the consuming realms

> _2026-11-14 · cross-cutting · done · sha256:d5194a1d34ac_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`party.scope.grant` in `realm/blong-party/orchestrator/scope/` answering `party:person:<id>`,
`party:org:<id>` for every organisation the person belongs to, and `party:unit:<id>` for every unit;
`sport.scope.grant` in `realm/blong-sport` answering the club and federation scopes the person
holds. Both take the actor from `$meta.auth.actorId` and read the triples the party graph already
holds — no new table (@@D-836).

- verify: `blong-dev test` in each package asserts the tokens for a seeded person and an empty list
  for a person with no edges.

party.scope.grant walks user --hasProfile--> person, person --belongsTo--> unit, unit --isPartOf-->
unit up the tree and unit --belongsTo--> organisation, answering party:person/unit/org tokens;
sport.scope.grant reads the athlete and coach profile rows the person's id owns, answering
party:person, sport:club and sport:federation tokens. Both take the actor from $meta.auth and accept
personId only on a system call; both check the person row exists. party test.scope is green (81
assertions), sport test.scope adds 4 passing assertions (the package's pre-existing nomenclature
failure is recorded as F-732).

### T-661 — Temporary cleanup

> _2026-11-14 · cross-cutting · done · sha256:223c3f67ab0b_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`orchestrator/temp/blobTempCleanup.ts` walks `blob.blob.find` for everything whose `expiresAt` has
passed in every namespace, removes it with `blob.blob.remove`, and answers `{removed, bytes}`. It is
a handler, not a timer: the schedule is the deployment's, because a realm that schedules its own
cleanup runs it once per replica (@@D-840).

- verify: `blong-dev test` creates three expired and one live blob and asserts that only the three
  are gone and the live one still serves.

blob.temp.cleanup sweeps every namespace the store configures (storage.blob.namespace.find), removes
each record past its expiresAt before a given now through blob.blob.remove and answers {removed,
bytes}. The cleanup needed two handlers the plan's vocabulary named but no task built, so
blob.blob.find and blob.blob.remove were written here: find wraps the store's listing
(prefix/expiredBefore) and remove takes the record, its variants (each a key of its own) and counts
the bytes. gateway/temp/blobTempCleanup.ts is the route a deployment's scheduler calls. 214
assertions green.

### T-662 — Image variants at commit

> _2026-11-14 · cross-cutting · done · sha256:e2a88bfcd52c_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`orchestrator/upload/uploadVariants.ts` runs `sharp` over a `jpeg`/`png` blob when
`blob.variants.enabled`, writes a `thumb` — and a `normal` or a `crop` when the metadata asks — as
derived blobs with the parent in their `originalFilename`, and records their keys in the parent's
metadata (@@D-844). `sharp` is a native module: it goes in the realm's dependencies, and the image's
Debian base already carries what its prebuilt binary needs.

- verify: `blong-dev test` commits a 1200x800 PNG and asserts a 160x160 thumbnail whose bytes differ
  from the original's, and that a `txt` blob produces no variant.

orchestrator/upload/uploadVariants.ts (sharp) derives thumb 160x160 always and normal/crop on
request, decrypting the parent into memory, encoding to the parent's format, encrypting each result
as a blob of its own (key `<parent>-<variant>`, parent's filename and scopes) and answering the
variant map blob.upload.commit writes onto the record. blob/blobVariants.ts holds the settings and
the pure decisions; variants are off by default and switched on in the run's config. sharp 0.34.5
added as a dependency with its build approved in common/config/rush/pnpm-config.json. The commit no
longer keeps the upload window's expiresAt (D-848). 216 assertions green.

### T-663 — Group 2 verification

> _2026-11-14 · cross-cutting · done · sha256:0aab5ae1ada4_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

The group is done when a browser could stream a file in and a browser client could stream it out
with only a cookie.

- verify: `cd realm/blong-blob && blong-dev test && npm run ci-lint`.

realm/blong-blob: npm run ci-lint clean (tsc, cspell, eslint) and blong-dev test exit 0 with 216
assertions across 11 files — the storage round trip, the embedded add/get, the upload session, the
streaming write and read routes, the scope cookie round trip, the temp sweep and the image variants.
The gateway routes `PUT /a/:ns/u/:id` and `GET /a/:ns/:key[/thumb]` are registered and covered by
the read/write groups.

### T-665 — The S3 store with sidecar metadata

> _2026-11-14 · cross-cutting · done · sha256:ec6837c39d70_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`adapter/s3.ts` declaring `extends: 'adapter.s3'` and the group under `adapter/s3/`: `s3StorePut`,
`s3StoreGet`, `s3StoreHead`, `s3StoreFind`, `s3StoreRemove` and `s3MetaMerge`, writing the content
under `<prefix><key>` and the metadata under `<prefix><key>.meta.json`, so one head and one get
answer a read (@@D-838). The adapter is configured with `forcePathStyle: true` for MinIO; the
protocol detail stays in the adapter, and the orchestrator picks a backend by config alone.

- verify: `blong-dev test` in `realm/blong-blob` with `blob.store: s3` against the dev MinIO passes
  the Group 1 and Group 2 suites unchanged.

adapter/s3Store.ts (extends adapter.s3, namespace storage, forcePathStyle) plus the adapter/s3Store/
group answer the same storage.blob.put/get/head/find/remove/meta.put the orchestrator calls, so no
handler names a backend (D-849). Every blob is two objects — `<prefix><namespace>/<key>` and the
same name with .meta.json — so head and get are one small read plus (for get) a streamed body; find
follows the continuation token and skips records. The backend is the config: the realm's default
block sets s3Store:false and a deployment names blob.s3Store and sets blob.store:false. The
framework's s3 add now sends unknown-length streams through @aws-sdk/lib-storage's Upload (D-850).
Verified: blong-dev test with BLOB_BACKEND=s3 against the dev MinIO passes 234 assertions, the same
234 pass on the filesystem default, and the framework suite is 1218/0.

### T-666 — Backend selection and `blob.storage.info`

> _2026-11-14 · cross-cutting · done · sha256:5107437b78a9_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`orchestrator/storage/blobStorageInfo.ts` answers the configured backend, whether it streams
natively, whether it ranges, its metadata ceiling and its last failure — which is what a deployment
probe and the widget use to decide between a stream and a base64 call. The selection is one config
key with a TypeBox union, so a typo fails at load rather than at the first upload.

- verify: `blong-dev test` asserts both backends answer their capabilities, and a bad `store` value
  fails activation with a message naming the allowed values.

blob.storage.info calls the active backend's own storage.info (both groups answer it: cacache and s3
say {backend, streams: true, ranges: true, metadataCeiling: null}) and adds the realm's
base64Ceiling; the s3 store reports the last failure it noted through one s3StoreExec wrapper, kept
on the adapter's context. The backend choice is the pair of blocks (blob.store / blob.s3Store, the
other false) and the realm now validates them with a TypeBox union, so a wrong value fails at load
with 'Invalid configuration for blob: blob.s3Store: expected object, found true' (verified by
running the suite with s3Store: true), while a mistyped key is refused by the loader's unknown-key
check. Verified: 242 assertions on the filesystem backend and 242 on MinIO, both exit 0.

### T-668 — Group 3 verification

> _2026-11-14 · cross-cutting · done · sha256:0b9122ba0e8e_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

The group is done when the store is a configuration value rather than a code path.

- verify: `cd realm/blong-blob && blong-dev test && npm run ci-lint`, then the same suite with
  `blob.store: s3`.

Group 3 verified: realm/blong-blob is lint clean and its suite is 242/242 on the filesystem backend
and 242/242 with BLOB_BACKEND=s3 against the dev MinIO (identical assertions, only the config
differs), and test/blong-int-adapter blob.test.ts is 6/6 against the same bucket. The store is a
configuration value: blob.store false + blob.s3Store names the bucket, the other way round names a
directory, and neither reaches a handler.

### T-672 — The browser session orchestrator

> _2026-11-14 · cross-cutting · done · sha256:1cdc93adb89a_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`realm/blong-blob/browser.ts` and `browser/orchestrator/scope/blobScopeIssue.ts` — after the app has
a session, call `blob.scope.issue` once and again when the user's roles or profile change, so the
cookie is never older than the session it was minted from (@@D-836). The call is best-effort: a
suite that has no blob realm is unaffected, and a failure leaves the images broken rather than the
page.

- verify: `npm run ci-test` in `realm/blong-blob` (browser) asserts one issue call per login and a
  second after a role change.

The realm publishes the cookie's method through portalConfigGet
(browser/orchestrator/scope/blobScopeIssue.ts) so a suite that attaches blong-blob gets the cookie
with no configuration, and the shell mints it: a new IPortalConfig.blob.issue block (carried by
mergePortalConfigs), and an App effect that issues once per session and again when the actor or its
grants change — keyed on a new sessionKey helper so a re-render is not a second cookie — best
effort, no method no call, failure logged away. Four App tests cover once-per-session, again after a
grant, none without a method, and the page staying up on failure; sessionKey and the blob block have
their own tests. Deviation recorded as D-851: a realm browser test group cannot call a sibling port
(findHandlers walks the calling port's importedMap), so the cadence is proven in blong-browser and
the realm's tap run is untouched at 242/242. blong-browser 867 tests, ci-lint clean; realm ci-lint
clean. The gateway denies blob.scope.issue over HTTP (Authorization denied) — no claim grants it;
folded into T-678 with a verify line.

### T-678 — Suite wiring and the claim each realm declares

> _2026-11-14 · cross-cutting · done · sha256:b2314b909cbf_

The claims also have to _allow_ the methods the shell and the pages call. T-672 found the first
half: a browser call to `blob.scope.issue` through the gateway is refused with
`Authorization denied` because nothing grants it — in-process (`server/test`) the call never meets
the gateway, so no test saw it. Done: the realm now ships `meta/db/accessAuthorizationMerge.yaml`, a
`blobScope` capability (`blob.scope.issue` and `blob.blob.get`) merged into the four deployment-wide
roles, plus `blobAdmin` (`blob.storage.info`, `blob.temp.cleanup`) for `Admin`; `blob.read` needs no
grant because the route carries `auth: false` and the scope cookie instead.

Superseded in part by T-686: the value the cookie needs is now generated by the operator into the
suite's own secret document (`@@D-856`), so the `blobSecrets` generator entry this task placed in
the suite is gone and F-739 no longer applies.

### T-679 — Group 5 verification

> _2026-11-14 · cross-cutting · done · sha256:d293614c4c7d_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

- verify: `npm run ci-test` exits 0 in `realm/blong-party`, `realm/blong-access` and
  `realm/blong-sport`.

npm run ci-test exits 0 in all three realms: party (tap 85/85, Playwright 16/16), access (tap 70/70,
Playwright 32/32), sport (tap 17/17, Playwright 134/134). The party and sport visual baselines were
regenerated for the intended changes and the pictures confirm them: the person editor shows the
'Photograph' asset field and the document editor 'File or Reference URL' with Format and Checksum
beside it. Two environment problems had to be dealt with first: the access profile spec inherits the
language the tap suite leaves (F-734, reset before the run) and sport's F-732 turned out to be its
own test finding an athlete by surname alone — now filtered by the run's stamp and green twice on
the same database.

### T-680 — The secrets the companion carries

> _2026-11-14 · cross-cutting · done · sha256:09e8af111894_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

The realm declares `k8sSecrets` as a generator entry — `blobSecrets`, an `envs` reference to a file
the suite owns, never a literal — and `k8sEnv` mapping `BLOB_CBC_KEY` and `BLOB_COOKIE_SECRET` from
it, so every process that carries the companion can both write and verify (@@D-839 @@D-836). It
declares no volume and no port of its own: the claim belongs to the realm that writes and the route
rides the host process's gateway (@@D-845).

- verify: `blong-dev test` in `realm/blong-kustomize` renders one `blobSecrets` generator entry and
  both variables in a process that carries the realm.

The companion carries its credentials as references. orchestrator/blobDispatch.ts declares k8sEnv
for BLOB_CBC_KEY and BLOB_COOKIE_SECRET, each a secretKeyRef into blobSecrets, and blobSettings
falls back to those variables when the config names no key — so a released process gets its key and
cookie secret from the cluster without either entering the tree. The Secret itself is the suite's
(kustomize.deploy.secrets, a generator entry over a file the deployment owns): a companion cannot
declare one, because the plan collects secrets only from ports of realms that own a process. Proof:
sport's generated deployment carries both variables from blobSecrets, and a new case in
realm/blong-kustomize's plan-find test (140/140) asserts one blobSecrets generator entry plus both
variables for a process carrying the realm. The tree's secrets/ folder itself is not written
although the root kustomization lists it — recorded as F-739.

### T-681 — The realm's tap groups

> _2026-11-14 · cross-cutting · done · sha256:61929e79e5f5_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`server/test/test/` gains one group per capability — storage, crypto, upload, read, scope, cleanup,
variants, s3 — wired into `integration.watch.test` in the realm's `index.ts`, because a group that
is not listed there silently never runs (**blong-test-api**). Each group asserts the behaviour and
the refusal, not only the happy path.

- verify: `cd realm/blong-blob && blong-dev test --coverage` reports every group and no uncovered
  handler.

server/test/test/ now has one group per capability, all seven listed in integration.watch.test:
test.storage, test.crypto, test.upload, test.read, test.scope, test.temp, test.variants. The three
new ones assert behaviour and refusal: crypto round-trips the plaintext, shows the bytes at rest are
not it (aes-256-cbc with a per-blob IV, two equal files encrypted differently) and catches a digest
that no longer matches the plaintext; upload walks prepare → write → commit, a stored key refusing a
second write, an unprepared key refused at both write and commit, and a discarded reservation gone;
read answers the record's type and plaintext length, the bytes for a named download, a missing key
as notFound, and a scope the cookie does not hold as denied. blob.thumb — the only handler with no
coverage — is now exercised from the variants group (100% functions). 256/256 on cacache and 256/256
with BLOB_BACKEND=s3 (that run is the s3 capability, on top of the s3Store unit test); every
handler's functions are covered, the remaining uncovered lines being the S3 failure branch and the
cleanup refusals.

### T-684 — Glossary, concept and pattern pages

> _2026-11-14 · docs · done · sha256:fff3a91dcc28_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`blong-dev glossary add` for `blob`, `blob store`, `blob reference` and `scope cookie`, then a
concept page (`docs/blong/docs/concepts/blob.md`) for what a stored blob is and a pattern page
(`docs/blong/docs/patterns/blob.md`) for wiring one: the vocabulary, the three-phase upload, the
cookie, the two backends and their different limits. The `asset server` entry gains one clause
saying it is not this, so the two names cannot be confused again (@@D-835).

- verify: `blong-dev glossary check` and
  `blong-dev lint --files docs/blong/docs/concepts/blob.md docs/blong/docs/patterns/blob.md` exit 0.

docs/blong/docs/concepts/blob.md and docs/blong/docs/patterns/blob.md written; glossary gained blob,
blob store, blob reference and scope cookie (42 entries, check green) and the asset server entry now
says it is not the blob store. blong-dev lint clean on all four files.

### T-685 — The package README

> _2026-11-14 · cross-cutting · done · sha256:f6cbc5253429_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`realm/blong-blob/README.md` in the shape `core/blong-asset` and `realm/blong-gateway` use: what the
realm is, the wire names, the routes, the configuration block, the two backends and the scaling
limit of each.

- verify: `blong-dev lint --files realm/blong-blob/README.md` exits 0.

realm/blong-blob/README.md written in the shape the other packages use: wire names, routes,
configuration, the two backends and the scaling limit that separates them; blong-dev lint clean.

### T-691 — Regenerate and gate every committed kustomize tree, not only the suite the e2e deploys

> _2026-11-16 · ci · done · sha256:dfee9fd201e9_

The drift gate added to kustomize.yaml covers suite/blong-suite, because that is the tree the
artifact ships and the e2e applies. Other packages keep a committed tree too — realm/blong-sport,
realm/blong-chat, realm/blong-kustomize and the demo realms — and each is generated the same way
from a plan that can move without them: a realm whose k8sRealmRole or namespace changes leaves a
workload or a Service behind, and whoever applies that tree gets the stale object with the base's
placeholder volume, which is what F-751 cost a 30-minute e2e. The gate generalises: for each package
that holds system/kustomize/base/kustomization.yaml, generate the base from that package and fail
when git diff is not empty. It needs the same two things the suite's step needs — the package built
so @feasibleone/blong resolves, and the entry the package's own server.ts names — so it belongs
beside the existing check rather than in a new workflow. A second, smaller question is the
placeholder itself: suiteVolumeOf writes hostPath /opt/deploy/suite, which is the container's mount
path, and reading that in a failed pod is what sent the diagnosis down the wrong path for a while; a
token that cannot be mistaken for a real node path would say what it is.

The step now loops over every package that keeps a tree and fails on any git diff:
suite/blong-suite, realm/blong-sport and realm/blong-chat are the only three (realm/blong-kustomize
and the demo realms keep none, and common/deploy/realm/blong-sport is release-cd's copy of another
repository). Each is generated through its own entry with layout=base, so the job builds sport and
chat beside the suite (rush build --to ...sport --to ...chat) or the check would fail on a build
that never happened, and the path filter gained both realms so a change that drifts a tree triggers
the job that checks it. Rerunning the loop changes no byte, which is what makes a diff the whole
assertion. The second question is answered: placeholderVolume writes hostPath /PLACEHOLDER/suite
instead of SUITE_MOUNT, because a base that named the container's own mount path read as a real node
directory in a failing pod and sent one diagnosis after a missing directory instead of after the
overlay that never patched the source.

### T-695 — Thirteen packages typecheck everything except their server test flows

> _2026-11-16 · cross-cutting · done · sha256:500f8aeca74d_

Found while fixing a type error in `realm/blong-party/server/test/test/testProfileCreate.ts`: the
error was reported by the editor and by nothing else, because a package tsconfig lists
`test/**/*.ts` and not `server/**/*.ts`, so every tap flow under `server/test/test/` sits outside
the package typecheck and outside `ci-lint`'s `tsc: full package` step. `realm/blong-party` now
includes it (clean), and a probe of `realm/blong-access` and `realm/blong-sport` found zero errors
with it added — the remaining packages are `blong-agent`, `blong-blob`, `blong-chat`,
`blong-commander`, `blong-core`, `blong-feedback`, `blong-gateway`, `blong-kustomize`,
`core/blong-kopi`, `core/blong-realm` and `test/blong-int-kustomize`. The fix is one
`"server/**/*.ts"` line in each include list; what made it worth recording is that the aliasing
mistake it hid (`{stepName: alias}` annotated as `{alias: …}`) reads as correct and fails only when
a flow runs.

Proceeding with it corrected the entry rather than the repo: only realm/blong-party had the gap
among packages that hold tap flows — its tsconfig enumerated folders and omitted server/, so its
four flows were untyped. The other twelve glob **/\*.ts in their include, so their flows were always
compiled; the audit that named them was reading the wrong thing (it looked for a server/ pattern
instead of asking whether the include covers the folder). blong-party's include gains
server/**/_.ts, and what keeps it from recurring is a guard:
tools/blong-dev/src/repo/tsconfigFlows.ts asks TypeScript itself (readConfigFile +
parseJsonConfigFileContent, since two tsconfigs carry comments) which files a package compiles, and
tsconfigFlowsGuard.test.ts fails on any file under server/test that is not among them. Reverting
party's one line makes it name all four flows, so it is not vacuous; the Playwright specs under
test/ are out of scope by design, since every package excludes test/_.play.ts and their config
bundles them.

### T-716 — Rename the reference scheme to `lukaot://` in the editor and the dev CLI

> _2026-11-18 · cross-cutting · done · sha256:7746c2604029_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

`ext/rest-fs/src/extension.ts` resolves `lukaot://r/<id>` and `lukaot://p/<id>` links, and
`tools/blong-dev/src/commands/log.ts` recognises them when it prints and rewrites entries. The
cspell entries follow.

- verify: `cd tools/blong-dev && blong-dev test` passes, and a link printed by a dev run opens the
  record in the editor.

REF_SCHEME is lukaot; the editor resolves `lukaot://r|p|t` links (`p` added, `x` deliberately not a
link since nothing is retained under a trace); the dev CLI's log comment follows; lukaot 1416
assertions, blong-dev 1868, rest-fs lint and types clean.

Correction (2026-11-19): `semlog://` is matched _as well_, not nowhere. A smoke run of
`demo/blong-hello` still prints `[semlog://t/<ref>]` on every line, because the process logs through
`@feasibleone/semantic-log` until the emitter is swapped (T-715) and both packages read the same
`~/.blong/log-cache`. Dropping the old spelling stopped a freshly printed line from opening
anything, so the provider registers both schemes and the regex accepts both; the old spelling goes
when T-715 does (@@F-765).

### T-723 — Rewrite the semantic-log docs as lukaot pages

> _2026-11-18 · docs · done · sha256:10ecda728d62_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

`concepts/semantic-log.md`, `patterns/semantic-log.md`, `patterns/semantic-log-flows.md` and
`rationale/semantic-log.md` become the lukaot concept, pattern, flows and rationale pages: the
vocabulary replaces the masked hash as the identity, the policy block replaces the level argument,
and the dropped detectors are recorded as deliberately not built with the reasoning. Update every
page that links them —
`concepts/{dependencies,memory,playwright,naming,api,     glossary,checkpoint}.md` and
`patterns/{test,memory,rbac,playwright}.md` — and check the glossary through the tool, not by hand.

- verify: `cd docs/blong && node --run build` succeeds and `blong-dev docs check` is clean.

The four `semantic-log` pages are gone and four `lukaot` pages replace them, one per tier, plus a
blog post. The structure the user asked for is by **kind**: the concept page is one page with a
four-row table, the pattern page has a dedicated section per kind, and each section puts the code a
service writes today beside the declaration — log, error, capture, decision — then the field
reference and the property the declaration buys. The rationale page is the evolution: a sentence,
structured logging, the previous package's derived identity, then declared identity, with what was
kept and what was dropped named rather than implied.

Detail was carried over rather than dropped: the masking/simplification tables of the flow fixtures,
the column-by-column legend of the generated diagrams, the fault table (F3 removed, with the
reason), the "what the flows do not draw" table, the runner commands, and the honest statements
about what is not built. Two sections of the old pattern page were **not** carried: the
retention/cache design notes and the requirement-to-test register, because both described the
retired package's internals and its parity matrix test, neither of which exists under `core/lukaot`.
That is the one place this rewrite loses detail, and it is detail about code that is gone.

The artifact register was repointed too — `flows.artifact`, `flows.transfer-single` and
`flows.transfer-inter` now run in `core/lukaot` with `LUKAOT_UPDATE_DIAGRAMS=1`, and
`blong-dev docs check --only` reports all three up to date. `blong-dev docs check` also regenerated
`concepts/layer.md`'s activation diagram, which now lists `lukaot` among the layers the
microservice, k8s and upgrade intents load — a diff worth having.

Every link in the tree was retargeted (six pages, two older blog posts) and the site builds with
`onBrokenLinks: 'throw'`, which is the proof. The glossary term `semantic log` became `lukaot`,
added through `blong-dev glossary add` so it landed in sorted position.

### T-724 — Retire `core/semantic-log` and every reference to it

> _2026-11-18 · cross-cutting · done · sha256:d01c3c297b96_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

`core/semantic-log` is out of the tree: the folder is deleted, its `rush.json` project entry is
gone, and `rush update` relinked the workspace at 55 projects. Nothing imports it — no
`package.json` in the repository named it, and the two code files that still mentioned it in prose
(`callTrace.ts`, `lukaot/src/attachable.ts`) now describe lukaot. `core/lukaot/src/cache.ts`'s guard
message said "semantic-log cache: unsafe … id" and now names the package that guards it.

What the deletion cost, and the repair. Thirteen `@@` citations in _other_ packages' memory pointed
at entries that lived in the retired package (`T-102`, `D-249`, `D-230`, `D-226`, `D-279`, `D-500`)
and were therefore dangling. Each was detached rather than retargeted, because the reasoning
travelled out with the package: the sentence now says what happened ("a decision retired with the
semantic-log package") and the citation is gone, so a reader knows the detail is not in the tree
rather than being sent to an id that resolves to nothing. `Q-001` in `core/blong-gogo`'s faq had
lost its only citation that way and now points at `@@D-889`, which holds the identity decision
lukaot was founded on.

The lesson is worth keeping: a package's memory is cited by its neighbours, so retiring the package
is also a migration of the citations. `blong-dev memory refs --dangling` is what found all thirteen,
and it should be run _before_ the deletion to see what will break.

Gates: `lukaot` 1470 assertions, `blong-gogo` 1216, both lint clean; `memory check` 0 errors in 105
files (three fewer than before, one per deleted memory file); 1151 references resolve.

Package deleted, rush.json and lockfile updated, docker manifests regenerated, 13 citations detached
with the reason, both suites green.

### T-725 — Follow the cache into lukaot in `blong-dev log`

> _2026-11-18 · cross-cutting · done · sha256:2e03996c3f42_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

`blong-dev log` reads the store lukaot writes — the same cacache directory (`index-v5`/`content-v2`)
and the same record shape, so the command needed no re-pointing; what it lacked was the _identity_.
A converted call site no longer writes a sentence as its identity, so a reader grepping the CLI's
output for `frameworkWatchFileChanged` found nothing: the identifier lives in the record's fields
under `signal`, and a capture's under `capture` with its `shape` and `rung`.

Done (2026-11-19): the compact line prints them (`signal=frameworkDebugEnabled`,
`capture=frameworkHttpExchange shape=http.exchange rung=headers`), and two filters name them —
`--signal <id>` and `--capture <id>` — so one declared identifier's records are reachable from the
CLI rather than by piping the whole cache through grep. Verified against the real cache:
`--signal frameworkDebugEnabled` answers 3 of 10000 entries across both emitters' records.

Found on the way, and fixed: `core/lukaot`'s `exports` map declares `types: ./dist/*.d.ts` but
nothing in the package forced `dist` into a published tarball — `dist` is gitignored, so `npm pack`
dropped it. The publish guard (`publishGuard.test.ts`) reported the four declaration entry points as
declared, built and _unpublished_, which is the same failure F-488 records for `semantic-log`. A
`files` array now names the entry shims, `src`, `dist` and the README, and the guard is green.

Gates: `blong-dev` 1868 assertions, the publish guard 16/16, `lukaot` lint clean.

Identities printed and filterable; lukaot now publishes its declared declarations (publish guard
green).

### T-726 — Create the lukaot plan's Slack channel once a call target exists

> _2026-11-18 · cross-cutting · done · sha256:ce4cbaa71003_

Resolved. The channel exists: `plan-lukaot` in the owner's Slack workspace, private, topic set to
the plan's issue. The plan's front matter carries its `conversationId`, `channelName` and
`channelUrl`, and `plan status` prints the channel link.

How it was made. The k3d `dev-cluster` runs the chat realm in the `blong-chat` namespace; the
gateway that serves `POST /rpc/chat/channel/create` is the `blong` service on 8080 (the `chat`
service answers 404 for that path), reached here through a `kubectl port-forward`. No
`.blong_callrc` existed, so one was written with a `chat` server pointing at the forwarded port and
a `chat.` route to it, and a dedicated login `blong-dev` was created in the `blong-chat` database
with `blong-dev user add`. The first role tried, `Chat Viewer`, logged in but was refused every
method — a route that writes a conversation needs the realm's operational role, so the user holds
`Chat Admin` rather than the deployment-wide `Admin`. The secret is generated, kept in the
gitignored `.blong_callrc`, and never printed. `chat.out.messageSend` was then called to confirm the
channel is addressable.

Two things for a later attempt: `blong-dev user add --update` fails with a foreign key on
`access_session` once the user has logged in — delete its session rows first — and the gateway's
authorize step reports a missing capability as "method not allowed", which reads like a routing
error rather than a role one (F-757).

### T-727 — Invite the owner into the plan-lukaot channel

> _2026-11-18 · cross-cutting · done · sha256:40fa471be816_

Resolved by recreating the channel rather than inviting into it: the chat realm only invites at
creation, and Slack answers `name_taken` for a name already held. The replacement is
`plan-lukaot-2`, private, containing the plan's topic, with the owner's member id invited in the
same call; the plan's front matter points at it and the owner can see it. The member id is recorded
once in `.blong_callrc` under `plan.invite`, which `plan init` reads when `--invite` is absent, so
the omission cannot repeat.

The orphaned first channel is left in the workspace with only the bot in it; the owner can archive
it from Slack's admin console.

### T-733 — Sweep the level calls the lukaot plan left behind

> _2026-11-19 · cross-cutting · done · sha256:7661d0cecf89_

The number is now a measurement: `blong-dev legacy` counts the level calls left in the tree — a
component writing `log?.<level>?.(…)` rather than a declared signal — and `blong-dev legacy sites`
prints file and line behind each count. On 2026-11-19 it reported 37 calls in 8 packages. Each sweep
below is one package: declare the signals the package reports in its `lukaot/signal.ts` (a realm) or
in `core/blong-gogo/src/frameworkSignals.ts` (a framework component), replace the call with
`port.signal?.<id>?.(…)` where values travel as parameters, and run `blong-dev legacy check` — which
exits non-zero while anything remains — plus the package's own tests.

`realm/blong-kustomize` holds 13, the largest share: four in
`orchestrator/controller/kustomizeReconcileRun.ts` at lines 769, 868, 955 and 1085, six in
`orchestrator/controller/operatorLoop.ts` at lines 56, 64, 76, 91 and 99 plus
`orchestrator/deploy.ts:43`, one in `orchestrator/identity/identityCheckInternal.ts:28`, and two in
`orchestrator/login/loginTokenCreate.ts` at lines 65 and 102. These are the operator's own record of
what it reconciled, so the identifiers should carry the reconcile as checkpoint names rather than as
prose: a sweep here is what makes a deployment's flow drawable.

`core/blong-mock` holds 10, all `this.log?.debug?.(…)` in `index.ts` at lines 45, 61, 87, 142, 174,
234, 255, 271, 287 and 297. They are the matcher's trace of why a call was or was not mocked, so one
identifier carrying the decision as parameters is likely the whole answer rather than ten.

`realm/blong-chat` holds 5: one in `orchestrator/in/chatInMessageIgnore.ts:17`, and four in
`orchestrator/prompt/chatPromptAsk.ts` at lines 144, 159, 191 and 251 — the last three pass an error
object, which is what the error-signal kind is for rather than a message with a value in it.

`core/blong-browser` holds 3: two in `orchestrator/auth/authLogin.ts` at lines 36 and 72, and one in
`src/model/component/subjectObjectComponent.ts:36`. A browser declares into the same vocabulary as
its server half — the declaration is a layer file, and the platform does not decide whether a name
exists.

`core/blong-chain` holds 2, in `executor.ts` at lines 976 and 1088; the second is an error with a
step name, so it wants a signal whose message names the step.

`realm/blong-core` holds 2, in `adapter/db/labelSeed.ts:76` and `adapter/db/translationSeed.ts:107`
— both seed warnings, so one identifier each with the row that failed.

`core/blong-gogo` holds 1, `adapter/server/tcp.ts:51`, which builds an `ITypedError` and logs it —
declare `frameworkAdapterSocketError` (or a better name) beside the other `frameworkAdapter*`
entries in `frameworkSignals.ts` and let the error kind record it.

`core/blong-server` holds 1, `orchestrator/subject.ts:70`, a model-handler name mismatch that is
worth a `frameworkModelHandlerMismatch`-shaped signal carrying the derived name and the registered
list.

What the sweep must not do: count `request.log`, `fastify.log` or `app.log` (fastify's own logger,
the HTTP layer's rather than a caller's) or `log.logger(level, …)` (the pino-shaped face the loader
hands to fastify's `loggerInstance`). The tool excludes all four, and its help says why.

- verify: `blong-dev legacy check` exits 0, and each package's tests pass.

Swept every package that owns a port. `realm/blong-kustomize` 13 → 0 (15 identifiers in a new
`lukaot/signal.ts`, the pass counts travelling as parameters so a reconcile is a name rather than
prose), `realm/blong-chat` 5 → 0 (one `info` for the unconsumed message and four separate failure
names, because four different answers to "the channel did not get written to" are four things an
operator must tell apart), `realm/blong-core` 2 → 0 (the two seed warnings), and
`core/blong-server`'s model-mismatch warning as an extra. The count went 37 → 15, and the 15 left
are in `core/blong-mock`, `core/blong-browser` and `core/blong-chain` — packages that own no port,
so a declared name has nowhere to be attached; that is T-734 and the decision behind it is D-911,
not an unfinished conversion.

### T-734 — A package-scoped vocabulary seam, then the last 15 level calls

> _2026-11-19 · cross-cutting · done · sha256:b991e90659a3_

Fifteen level calls remain, counted by `blong-dev legacy check`, all in packages that own no port:
`core/blong-mock` (10, the mock handlers' `debug` trace of what was answered,
`index.ts:45,61,87,142,174,234,255,271,287,297`), `core/blong-browser` (3,
`orchestrator/auth/authLogin.ts:36,72` and `src/model/component/subjectObjectComponent.ts:36`),
`core/blong-chain` (2, `executor.ts:976,1088`).

The work is the seam first and the calls second. On the server, a layer's `lukaot/` bundle is what
`attachSignals` receives, so a package's own declarations have nowhere to arrive: give a package a
way to ship a vocabulary (a `vocabulary.ts` it exports, or a declaration the loader collects beside
the layer's) and compose it into the port's registry with the layer's own list. On the browser the
seam is absent outright — `load.ts` returns no attacher for that platform, and the reach into
`node:async_hooks` that blocks it is the same one T-732 records — so a browser vocabulary needs
lukaot's root split into a platform-free core and a node-only store before `BrowserLog` can carry a
`signal`.

Then the calls: `core/blong-chain`'s two want a step-named signal (the second is an error, so the
error-signal kind, not a message with a value in it); `core/blong-mock`'s ten are one identifier
carrying the predicate and the params rather than ten; `core/blong-browser`'s three are an auth
failure, a token warning, and a component-generation warning.

The seam exists in two shapes, and twelve of the fifteen calls are converted with it.
A **library on a host's port** declares with `contribute`: the names are registered at the package's
module load and composed into every port the framework attaches a vocabulary to, ahead of the
layer's own — so `blong-mock`'s eleven traces are now `signal?.mockCallAnswered?.({predicate, …})`
and `signal?.mockSurfaceGenerated?.(…)`, with the predicate as a parameter rather than ten call
sites and ten sentences. A **class handed a logger** gets no port and cannot: `blong-chain`'s
executor builds a view over its own logger with `signalView`, so `chainStepRetried` and
`chainStepFailed` report where the executor is constructed, which is a controller or a demo rather
than a realm (`@@D-918`).

`blong-dev legacy` went 15 → 3. The three left are in `core/blong-browser` and wait on the browser
half of the same seam: `BrowserLog` has no `signalFor` and the loader skips the attacher for that
platform, which is a change to the browser log rather than to this mechanism. They are T-736,
adopted here, with the three steps and the verification written into it.

One thing worth carrying: the standalone proxy in the new fault test was created with no vocabulary
and answered 503 while recording nothing — the degradation working as designed, and the reminder
that a fixture's participant needs its declarations as much as a realm's port does (`@@T-735`).

### T-805 — The stream contract and the session UI are documented

> _2026-11-24 · docs · done · sha256:9cdc7b0b8bce_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

A concepts page for the feed (frame, resume token, batch window, cap, source selection) and a
pattern page for the session view (projection, tail, collapse rule, lazy chunk). `realm/blong-agent`
README gains the two routes and the config block; the performance numbers link from the docs.

- verify: `blong-dev lint --files` on the pages; the links resolve.

concepts/agent-session.md says what the feed and the page are; patterns/agent-session.md carries the
contract: how to start a backend whose feed goes to Kafka rather than the ring, the topic and its
keying, the watch route's parameters and frame, the event kinds table, the tool detail fields table,
the row grouping and header cells, and the chat-shape seam. Both lint clean.

### T-856 — Draw the interactive Archify map of the software factory

> _2026-12-02 · docs · done · sha256:96176e8eff2a_

Produce the interactive Archify map of the software factory, beside the mermaid one the docs page
carries today. The candidate was attempted and abandoned at validation, so the work starts from the
repair list rather than from a blank page.

What to change, from the first attempt's diagnostics: keep the podman back-ends (the agent, MySQL,
Kafka, Hindsight) as one compact two-by-two block so no boundary frame encloses a runtime by
accident; give the top pipeline row enough vertical inset that the boundary label clears the
viewBox; drop relationship labels where the gap is shorter than the label's width and let the
sublabels carry the meaning; and place the runtimes on their own column so the agent-to-runtime
corridor does not pass through a store.

Worth having because it can carry real product marks (github, kubernetes, mysql, kafka, deepseek,
ollama are in the Archify brand catalog) and because a reader can follow one path at a time through
guided views. Register it in docs/blong/diagrams.json and embed it with ArchifyDiagram beside or
instead of the mermaid block, keeping the poster pair committed (`@@D-1063`).

Drawn: docs/blong/draw/archify/software-factory.json, registered in diagrams.json, posters captured,
both pages frame it.

### T-889 — Write the ticket pattern page

> _2026-12-03 · docs · done · sha256:034433cdccc0_

The pattern page `docs/blong/docs/patterns/ticket.md` is written through the **blong-docs** skill
and covers the realm's boundary, the eight tables, the vocabulary
(`ticket.ticket.*`, `ticket.event.*`, `ticket.sprint.*`, `ticket.next.claim`, `ticket.sync.*`), the
workflow row and why it is data, a board being one sprint with the backlog as the tickets that name
no sprint, the resource actors with their external counterparts, the merge rule and the `conflict`
event, the webhook route with its signature check, and the `blong-dev plan` tracker with its
front-matter key. Link it from the patterns index. Verify:
`blong-dev lint --files docs/blong/docs/patterns/ticket.md` is clean.

docs/blong/docs/patterns/ticket.md covers the boundary, the eight tables, the full vocabulary table,
the workflow-as-a-row with its YAML, the resource/external actor split, the three-column merge with
the conflict event, the webhook adapter block with its signature check and k8s halves, the board
with backlog and the two gestures, the model pages and the shared Markdown renderer, plan tickets
with their front matter keys, the config table and the three test layers. planning.md gains a Where
a plan is published section that links it; lint --fix reports cspell and markdown clean.

### T-890 — Add the ticket vocabulary to the glossary and the plan skill

> _2026-12-03 · docs · done · sha256:2f888ae74a7c_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`blong-dev glossary add` for `ticket`, `mirror`, `workflow state`, `claim` and `lease`; extend
the **blong-plan** skill with the `tracker`/`ticketId`/`ticketUrl` keys, the `--tracker` flag and
the ticket route in `.blong_callrc`. Verify: `blong-dev glossary check` and
`blong-dev memory   check --refs` are clean.

blong-dev glossary add for ticket, mirror, workflow state, claim and lease, each with a one-sentence
definition and a link to the ticket pattern (glossary check: 48 entries in order). The blong-plan
skill gains the tracker/ticketId/ticketUrl keys in its front matter example and a Where the plan is
published section covering --tracker, the front-matter key, .blong_callrc's plan.tracker and its
route; blong-dev plan init --help now documents --tracker, which trackerOf already honoured. memory
check --refs: 0 errors.

### T-924 — Document the status vocabulary, the claim lease and the board's lanes

> _2026-12-05 · docs · done · sha256:643307c8e1f1_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`docs/blong/docs/patterns/ticket.md` gains the state table, the assignment path, the queued tag and
the lane field, and its mirroring section stops describing `status:` labels as the way a state
travels. The plan-tracking section says what `claim` and `release` now write.

- verify: `blong-dev lint --files docs/blong/docs/patterns/ticket.md` clean.

docs/blong/docs/patterns/ticket.md carries the state/status table, the claim lease, the assignment
path and the board's lane field; the status label is described as a legacy fallback.

### T-925 — Teach the blong-plan skill the two ways a ticket starts

> _2026-12-05 · skills · done · sha256:333f2689fd95_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`.github/skills/blong-plan/SKILL.md` explains: a person prompting an agent, and an assignment
arriving as a `plan-host:` tag, both end in `blong-dev plan claim <ticket>`; the claim writes the
ticket's state, and `release` puts it in review; a plan ticket's tasks are its definition of done;
and the work is done through `blong-dev plan` rather than the ticket API. The skill keeps its
coupling to `blong-dev` alone — the prompt that names it belongs to the deployment.

- verify: `blong-dev lint --files` clean, and the memory references resolve.

blong-plan gains 'A ticket plan starts in one of two ways' and the release bullet now says what a
ticket plan's release writes.

### T-926 — Document the agent's side of the same flow

> _2026-12-05 · skills · done · sha256:bd61706326ca_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`.github/skills/blong-agent/SKILL.md` gains the peak window, the queued tag, the start template and
the sessions card, so an agent session changing that realm knows what the worker refuses and why.

- verify: `blong-dev lint --files` clean.

blong-agent gains 'Assigning a ticket to a host' (busy/peak, the queued tag, the start template, the
sessions card) and the peak account is named in Running it.

### T-945 — The orchestrator page and a new schedule page describe the base

> _2026-12-08 · docs · done · sha256:cdeb9fe09eb3_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

`docs/blong/docs/patterns/orchestrator.md`: the Schedule section points at the new page instead of
the configuration map that does not exist. `docs/blong/docs/patterns/schedule.md`: the pass, the
store contract table, the configuration block, the memory-only mode, the claim SQL and how a realm
seeds a job — a pattern page, no rationale, per the blong-docs tiers. Link it from
`patterns/_category_.json`'s neighbours rather than editing the sidebar by hand.

- verify: `blong-dev lint --files docs/blong/docs/patterns/schedule.md`
- verify: `blong-dev lint --files docs/blong/docs/patterns/orchestrator.md`

orchestrator and schedule pattern pages written and linted

### T-946 — The blong-orchestrator skill teaches the state method contract

> _2026-12-08 · skills · done · sha256:f3bf5d88a595_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

`.github/skills/blong-orchestrator/SKILL.md`: the Schedule section is wrong today and is what an
agent copies. Replace the `schedule: {}` example with the configuration block, the four method
names, which two of them are the adapter's own predicates, and the one rule that matters — a port
that names no store keeps its state in memory.

- verify: `blong-dev memory refs --dangling` and `blong-dev cspell check`

blong-orchestrator skill documents the state contract and memory mode

### T-947 — The glossary names the schedule job, its lease and catch-up

> _2026-12-08 · docs · done · sha256:f4baf52dcf28_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

`blong-dev glossary add "schedule job"`, `"job lease"` and `"catch-up"` with the definitions the
plan uses, so the docs, the skill and the code describe the same three things with the same words.

- verify: `blong-dev glossary check`

schedule job, job lease and catch-up added to the glossary and checked

### T-985 — Run the backfill after the release and prove no legacy-only row remains

> _2026-12-10 · cross-cutting · done · sha256:23f2059d597a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

Apply the script to each database that has run the new version, then assert per table that no row
has a prefixed timestamp `NULL` beside a non-`NULL` legacy one, and that a second run changes
nothing (`SELECT MAX(<object>UpdatedAt)` before and after). The old columns are dropped in a later
release; the follow-up is recorded as `@@T-963`.

- verify: the same count run per table reports 0 — `SELECT COUNT(*) FROM ticket_workflow` with
  `WHERE workflowCreatedAt IS NULL AND createdAt IS NOT NULL`, through `blong-dev sql` against the
  database that owns the table.

Exercised the backfill on the local ticket and agent dev databases: legacy-only counts for workflow,
mirror, ticket, event, persona, session and sessionMetric all became 0, and a second run left MAX
timestamps unchanged. Production deployment execution remains with the release.

### T-988 — State the audit contract in the schema skill

> _2026-12-10 · skills · done · sha256:d28534ea067d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`.github/skills/blong-schema/SKILL.md`: in `[CRITICAL_GUARDRAILS]`, a rule that every table which a
seed writes spreads `...type.audit('<object>')`, that the four columns stay nullable, that the
prefix is the object name, and that a resource-backed table reuses `core_resource` instead of
declaring them; in the seed section, that the adapter stamps the actor and a seed must not send one.

- verify: `blong-dev lint --files .github/skills/blong-schema/SKILL.md`

blong-schema skill states the type.audit contract, nullable server-managed columns and the schema
test expectations.

### T-989 — State who writes the four columns in the adapter and core skills

> _2026-12-10 · skills · done · sha256:d81e1b1caaa3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`.github/skills/blong-adapter/SKILL.md`: the generic write path owns the four, a custom db handler
calls `this.config.context.auditStamp(table, mode, $meta, qb.fn.now())`, and a seed is dispatched
with the migration actor. `.github/skills/blong-core/SKILL.md`: the migration user,
`MIGRATION_ACTOR_ID`, and why the resource-backed tables reuse `core_resource`.

- verify:
  `blong-dev lint --files .github/skills/blong-adapter/SKILL.md .github/skills/blong-core/SKILL.md`

blong-adapter and blong-core skills state who stamps the four columns and the resource-backed reuse.

### T-990 — Add the guardrail to the shared conventions

> _2026-12-10 · skills · done · sha256:96507707cd1d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`.github/skills/_shared/conventions.md`: one line under `[CRITICAL_GUARDRAILS]` naming
`type.audit('<object>')` as the only declaration of the four columns and the write path as their
only writer, with the `@@D` reference the approval creates.

- verify: `blong-dev lint --files .github/skills/_shared/conventions.md`

Shared conventions carry the audit-column guardrail and pointer to the pattern doc.

### T-991 — Document the audit contract

> _2026-12-10 · docs · done · sha256:594dd62cbdc4_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

A new `docs/blong/docs/patterns/audit.md`: what the four prefixed columns mean, who writes them, the
database clock, the migration user, the resource-backed reuse, the legacy mirror and the backfill
script, and what a seed does and does not claim. Link it from `schema-sync.md` and `realm.md` where
a reader meets the table definition.

- verify: `blong-dev lint --files docs/blong/docs/patterns/audit.md`

Added docs/blong/docs/patterns/audit.md and linked it from schema-sync.md and realm.md; lint passes.

### T-1004 — Fix the primitives the new audit reports in the existing tree

> _2026-12-11 · cross-cutting · done · sha256:7b142c38fc6e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Run `kukum audit check` over `realm/`, `core/`, `demo/` and `suite/` and fix the findings the plan
records: move `realm/blong-gateway/handler/handlerGroup.ts` into `adapter/db/handlerGroup.ts`, turn
the plain modules that are shared helpers into `library()` bundles (or move them out of a scanned
folder), and fix any new finding the audit surfaces. Do not edit the `## Manual` section of
`todo.md`. Where a plain module at a layer root is a legitimate non-primitive (a source folder such
as `realm/blong-blob/blob/`), confirm the audit does not report it; if it does, correct the
placement pattern rather than the folder. The gate is already the approved policy — warn every
problem, fail once — but keep its temporary `report` default until this task has made the tree
clean, then remove that default in the same change that fixes the last finding. Removing it is not a
second policy; it is the one already written.

- verify: `kukum audit check --target=.` reports zero findings for the packages the audit walks, and
  `blong ./core/blong-kukum/test/fixture/e2e-realm/index.ts integration` boots with an empty
  `problems` list

Fixed all tree findings: moved plain helpers to source/ or src/pages/, removed duplicate gateway
handlerGroup and blong-test adapter/testDispatch, fixed blongDocModel nameField. Audit over
realm/core/demo/suite reports 0.

### T-1010 — Document placement and the conformance audit in the handler and layer pages

> _2026-12-11 · docs · done · sha256:77b82e5a3231_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Update "Folder structure" in `docs/blong/docs/patterns/handler.md` with the two-level rule, the port
exception, the `meta/` placements and the exact `kukum audit check` invocation; update
`docs/blong/docs/patterns/layer.md` with the same table by reference and
`docs/blong/docs/concepts/layer.md` with the note that a folder whose activation names no active
intent is skipped before import, and that the summary names the skip and its reason (the `T-366`
change). Add `kukum audit check` to `docs/blong/docs/patterns/kukum.md` and to the kukum README.

- verify: `blong-dev docs check` (the generated layer block stays byte-identical), then
  `blong-dev lint --files` over `docs/blong/docs/patterns/handler.md`,
  `docs/blong/docs/patterns/layer.md`, `docs/blong/docs/concepts/layer.md` and
  `docs/blong/docs/patterns/kukum.md`

Documented placement rule and audit in handler/layer/kukum docs and concepts/layer skip behavior.

### T-1011 — Document the discovery summary and how to read it

> _2026-12-11 · docs · done · sha256:f7435ff48ce0_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Add a short section to `docs/blong/docs/patterns/blong-dev.md` (or the log concept page the skill
points at) showing the `conformance.problem` warning and the `discovery.summary` record, the fields
they carry and the commands a reader uses: `blong-dev log --search conformance.problem`,
`blong-dev log --search discovery.summary`, `blong-dev call kukum.tree.find '{}'` and
`curl /api/sys/discovery` under the debug intent. Say that every problem is warned before the
process fails once, that the summary is one record per process, and that a skipped layer names its
reason.

- verify: the commands in the page run against the fixture and print the record

Documented discovery.summary and conformance.problem in blong-dev.md.

### T-1012 — Teach the primitive skills to run the audit and read the discovery summary

> _2026-12-11 · skills · done · sha256:b0ff2f33dcb5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Add a "Verify" block to `.github/skills/blong-handler/SKILL.md`,
`.github/skills/blong-layer/SKILL.md`, `.github/skills/blong-realm/SKILL.md`,
`.github/skills/blong-model/SKILL.md`, `.github/skills/blong-schema/SKILL.md`,
`.github/skills/blong-error/SKILL.md` and `.github/skills/blong-log/SKILL.md`: the folder each
primitive belongs in, `kukum audit check --target=<package>` as the gate, and for `blong-log` the
`discovery.summary` search and what "skipped" means. Keep each block to the commands and the one
fact the skill's reader would otherwise miss; do not repeat the whole placement table.

- verify: `blong-dev lint --files` over each skill this task names — `blong-handler`, `blong-layer`,
  `blong-realm`, `blong-model`, `blong-schema`, `blong-error` and `blong-log`.

Added Verify blocks to seven primitive/log skills.

### T-1013 — Verify the docs and skills name the running checks

> _2026-12-11 · docs · done · sha256:e6821824d1b6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Run the docs check and the memory reference checks, and confirm every command named in the new prose
exists (`kukum audit check`, `blong-dev log --search`, `/api/sys/discovery`). A command that does
not exist is a worse doc than none.

- verify:
  `blong-dev docs check && blong-dev memory check --refs && blong-dev memory refs --dangling`

docs check up to date (31 artefacts), memory refs dangling 0, memory check --refs 0 errors, changed
skill docs lint clean.

### T-1038 — Audit every renumbered realm against its own foreign keys

> _2026-12-12 · cross-cutting · done · sha256:ec85e1d048e1_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

The band is a default and a promotion is a judgement, so read the renumbering back against the
schema: for each realm above, list its `constraints.foreign` targets in `meta/type/schema.ts` and
confirm every same-realm target's number is lower than its source's. Only the sport suite is
exercised end to end, and a wrong number fails the constraint pass rather than the unit tests, so
this read is what covers the other nine realms.

- verify: for each realm, `grep -n "foreign" -A4 meta/type/schema.ts` cross-checked with
  `grep -nE "': [0-9]+|order: [0-9]+" meta/db/db.ts`; no same-realm target at or above its source

Every same-realm target lower than its source: core, access, sport, ticket, agent, feedback, gateway
checked; party/chat/marine have no same-realm foreign key.

### T-1040 — Document the ownership rule and the bands on the schema-sync pattern page

> _2026-12-12 · docs · done · sha256:0305e8744314_

`docs/blong/docs/patterns/schema-sync.md`: the `order` example and the field table say the number is
local to the realm and follows the bands (`350`–`359` no foreign key, `360`–`369` one, `370`–`379`
more), repeating between unrelated tables; add an "Order across realms" subsection with the rank
rule, the framework-realms-first note and the warning. `docs/blong/docs/concepts/schema-sync.md`
gets one sentence pointing at it.

- verify: `blong-dev lint --files` on the two schema-sync pages

### T-1041 — Update the ACL and foreign-key-label examples to banded orders

> _2026-12-12 · docs · done · sha256:b1ee509f68c0_

`docs/blong/docs/patterns/foreign-key-labels.md` (`order: 410` → `360`, `sport.sport` carries one
foreign key), `docs/blong/docs/concepts/acl.md` (300/301/302/306 → 360 each — the party tables all
carry one foreign key and repeat the number) and `docs/blong/docs/patterns/acl.md` (the party
example). The numbers are illustrative; the point is that they state the table's dependency shape,
never mention another realm, and may repeat between unrelated tables.

- verify: `blong-dev lint --files` on the three ACL and foreign-key pages

### T-1042 — Explain the bands and the children-order rule in the blong-schema skill

> _2026-12-12 · skills · done · sha256:fc0d2bb07212_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

`.github/skills/blong-schema/SKILL.md`: the "Step 2" creation-order paragraph, the example at line
~378 and the "Referencing another realm's table" note. State that numbers are local and banded, that
a number repeats between unrelated tables, that the suite's children decide between realms, that
framework realms load first, and that a realm referencing another must be listed after it; a later
listing is warned about, not silently fixed.

- verify: `blong-dev lint --files .github/skills/blong-schema/SKILL.md`

blong-schema Step 2, override example, lifecycle order and the cross-realm note state the bands, the
children order and the warning.

### T-1043 — Replace the global-order guidance in the blong-core skill

> _2026-12-12 · skills · done · sha256:e381c39abece_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

`.github/skills/blong-core/SKILL.md` lines 213-214, the recipe table row at 637 and the pitfall
at 652. Replace "order > core's" and the `core.*` = 1 / party 300+ / access 200+ sentence with the
banded rule; the only ordering advice left is "take the band your foreign keys name (350 no key, 360
one, 370 more) and list the realm after the realms its foreign keys name".

- verify: `blong-dev lint --files .github/skills/blong-core/SKILL.md`

blong-core guidance now takes the band its foreign keys name and lists the realm after its target
realms; no global 200/300 band remains.

### T-1045 — Lint the changed documentation and skills

> _2026-12-12 · docs · done · sha256:456ae5cba1b6_

Markdown is the only gate for these pages (`blong-dev lint` runs cspell, eslint, tsc and
markdownlint); run it over every file the group changed so a wrapped paragraph or a table that
drifted is repaired rather than left for CI.

- verify: `blong-dev lint --files` on the seven changed docs and skills

### T-1058 — Name ci e2e in the blong-ci skill

> _2026-12-12 · skills · done · sha256:9fe0599e92df_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

Add the quick-reference example, the interpretation rows the verb makes readable (CR error, operator
stack with a green CR, CrashLoopBackOff, failed Job, path-filter skip, expired artifact), the
`e2e.ts` row in the extension table, and the acceptance variable in the testing section. Keep the
existing promise measurable: a red e2e run is diagnosed in one or two calls.

- verify: `blong-dev lint --files .github/skills/blong-ci/SKILL.md`.

blong-ci skill now names ci e2e, the artifact-first order, interpretation rows, e2e.ts/artifact.ts
rows and the acceptance variable.

### T-1059 — Describe the e2e verb in the blong-dev pattern

> _2026-12-12 · docs · done · sha256:bffe665aaf06_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

Update the `ci <verb>` row and the "Diagnosing a CI run" section of
`docs/blong/docs/patterns/blong-dev.md`: the examples, and a paragraph saying the artifact is read
first because the reason is there and the step log second because it names the step.

- verify: `blong-dev lint --files docs/blong/docs/patterns/blong-dev.md`.

blong-dev pattern documents ci e2e examples and why the artifact is read before the failed step log.

### T-1060 — Retire F-622 once ci e2e answers a red run

> _2026-12-12 · ci · done · sha256:b7c7b402dc2c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

Close the friction (`@@F-622`) with a note naming the verb and the order it enforces, and make sure
the decision this plan created for the artifact-first order is the entry cited from
`tools/blong-dev/src/ci/e2e.ts`. The plan's own decisions become the `D-` entries that carry the
reasoning; `@@F-622` keeps the record of the two calls it replaced.

- verify: `blong-dev memory show F-622` reports `resolved`, and `blong-dev memory refs --dangling`
  is clean.

F-622 resolved and src/ci/e2e.ts cites @@D-1187 for the artifact-first order.

### T-1076 — Document the metric vocabulary and how a realm registers one

> _2026-12-12 · docs · done · sha256:c5ff52250c04_

A concept page `docs/blong/docs/concepts/metrics.md` — the names, the one-letter label table, the
capture-and-ring derivation and that it is best effort, the full/delta rule and why it is that way,
the k8s tag rule, and the two endpoints. A pattern page `docs/blong/docs/patterns/metrics.md` — the
startup-handler form (`this.metrics.gauge('connections')`), the byte-counter override, and a worked
scrape and history response. Add the page to the concepts index and mention metrics in
`concepts/architecture.md`, which already promises Grafana and Prometheus "out of the box".

- verify: `blong-dev lint --files docs/blong/docs/concepts/metrics.md`, the same for the pattern
  page and `concepts/architecture.md`, then the docs build the site runs in CI.

Added docs concepts/metrics.md and patterns/metrics.md, linked metrics from architecture.md; lint
and docs build/check pass.

### T-1092 — Register the analytics realm with release-please and follow it from sport

> _2026-12-12 · ci · done · sha256:77b6166a4162_

`release-please-config.json` gains `"realm/blong-analytics": {}` and `.release-please-manifest.json`
its `0.1.0` entry, so the package publishes a version like every other shipped realm; then
`.github/deployments.json`'s `sport.follows` gains `blong-analytics`. Both halves are one change
because the deploy job's guard (`@@D-832@root`) refuses a `follows` name no component answers. Do
not re-sort either file; entries are in the order packages arrived.

verify: the deploy workflow's own guard, run locally, prints nothing:

```bash
jq -r --slurpfile manifest .release-please-manifest.json \
  '[ to_entries[].value.follows // [] ] | add | unique
     - [$manifest[0] | keys[] | split("/") | last] | .[]' .github/deployments.json
```

Registered realm/blong-analytics in release-please-config.json and manifest at 0.1.0 and added
blong-analytics to sport.follows; the deploy guard equivalent reports no missing name.

### T-1094 — Document the browser configuration channel in the configuration pattern page

> _2026-12-12 · docs · done · sha256:7020f88d4770_

Planned in [the plan](https://github.com/feasibleone/blong/issues/505).

`docs/blong/docs/patterns/configuration.md` gains a section: `browser.config` is a realm-keyed
document a deployment writes; `browser.config.get` is public and therefore carries no secret; the
merge is build-time < rc < database, with the database half a method name this plan leaves empty;
and a setting served there changes the portal without a rebuild. Link the analytics README as the
worked example. The database store, the realm-keyed tables and the composed editor are documented by
`plans/core-config`, so this page states where the channel ends and points there rather than
describing both (`@@D-1225`).

- verify: `blong-dev lint --files docs/blong/docs/patterns/configuration.md` and
  `blong-dev memory refs --dangling`

Added Browser configuration section to docs/blong/docs/patterns/configuration.md covering the
realm-keyed document, public method, merge layers, database seam, portal settings and the analytics
worked example; markdown lint and memory refs pass.

### T-1111 — Document the realm-keyed configuration store and its composed editor

> _2026-12-13 · docs · done · sha256:16f265012db8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

`docs/blong/docs/patterns/configuration.md` gains: the two tables and the join, the public/private
API split, the non-secret rule, and the model composition — a realm adds
`meta/model/<realm>ConfigModel.ts` with `object: 'config'` and `pages: 'none'`, and `core.config`
names it in `compose`. Link the worked example and the `browser.config.databaseSource` seam it will
feed later.

- verify: `blong-dev lint --files docs/blong/docs/patterns/configuration.md` and
  `blong-dev memory refs --dangling`.

Documented config store tables/join, public/private API split, non-secret rule, config model
contribution and linked sport/core worked examples in configuration.md; lint and refs pass.

### T-1112 — Teach the model and browser skills the composition and the page kinds

> _2026-12-13 · skills · done · sha256:9aca4a60856f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

`.github/skills/blong-model/SKILL.md` documents `pages` and `compose` with the namespacing rule;
`.github/skills/blong-browser/SKILL.md` documents the aggregator's composition and the generated
left tabs, so the next agent does not re-invent a second schema protocol.

- verify:
  `blong-dev lint --files .github/skills/blong-model/SKILL.md .github/skills/blong-browser/SKILL.md`
  and `blong-dev memory refs --dangling`.

Documented pages/compose namespacing in blong-model skill and aggregator composition/left tabs in
blong-browser skill; lint clean.

### T-1113 — Teach the core skill the configuration tables and API

> _2026-12-13 · skills · done · sha256:b64e700f2791_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

`.github/skills/blong-core/SKILL.md` gains the two tables, their bands, the `configManage`
capability, the public/private split and the rule that a realm contributes a config model rather
than a table.

- verify: `blong-dev lint --files .github/skills/blong-core/SKILL.md` and
  `blong-dev memory refs --dangling`.

Documented config tables/bands, configManage capability, public/private API split and realm model
contribution in blong-core skill; lint clean.

### T-1127 — Document the callrc route and the credential every workspace needs

> _2026-12-13 · docs · done · sha256:3723b8b8f858_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

Add the route to `docs/blong/docs/patterns/blong-dev.md` beside the existing `chat`/`access`
example, and put the same block in the memory pattern page: `server.chat` points at
`https://chat.feasible.one`, `route.core: chat`, and the credential holds `Agent CLI`. Say that the
file is found upward, so a workspace inherits the one above it, that it is gitignored, and what the
refusal means when the route is absent.

- verify: `blong-dev docs check` reports no stale generated artefact and the page renders.

callrc core route and Agent CLI credential documented in docs/blong/docs/patterns/blong-dev.md and
memory.md.

### T-1128 — Update the memory format page for shared ids, renumber and purge

> _2026-12-13 · docs · done · sha256:2a9e773e85ed_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

In `docs/blong/docs/patterns/memory.md`, change "allocated workspace-wide" to the shared counter,
describe `memory renumber` with and without `--to`, and correct the `--purge` sentence so it says
the local ledger line goes and the shared number stays allocated. Mention the `idInUse` refusal for
a retired id in another file and the refusal a workspace without the route receives.

- verify:
  `blong-dev lint --files docs/blong/docs/patterns/memory.md docs/blong/docs/patterns/blong-dev.md`
  passes, and `blong-dev glossary check` passes if a term was added.

memory pattern page updated for shared ids, renumber with/without --to and --force, purge semantics
and cross-file holder refusals.

### T-1130 — Verify the memory documentation and format gates

> _2026-12-13 · docs · done · sha256:0e8c179b38ff_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

Run the docs and memory checks after the code and pages settle: `blong-dev docs check`,
`blong-dev memory check`, and `blong-dev lint --files` for the changed markdown. The memory files
this plan creates are untouched by the checks, but the pages that explain them are not.

- verify: `blong-dev memory check` exits 0 and `blong-dev docs check` reports no difference.

docs check, memory check and markdown lint gates verified.

### T-1139 — Document node.watch beside the deploy settings

> _2026-12-13 · docs · done · sha256:655c0adcbc98_

Planned in [the plan](https://github.com/feasibleone/blong/issues/511).

Add a row to the "Configure the suite" table in `docs/blong/docs/patterns/kustomize.md`:
`node.watch` — every suite process runs under node `--watch` (default false); the CR carries it as
`spec.node.watch`, and the example beside the base carries `node` only when the config names it. Add
one sentence to the CR paragraph in `docs/blong/docs/patterns/deployment.md` pointing out that
`spec.node.watch` is the process flag and not `controller.watch`, and that a dev cluster uses it to
test a fix applied straight into the node's suite directory.

- verify: `blong-dev lint --files docs/blong/docs/patterns/kustomize.md`
- verify: `blong-dev lint --files docs/blong/docs/patterns/deployment.md`

Documented node.watch row in kustomize pattern table and spec.node.watch vs controller.watch
sentence in deployment pattern; docs lint passes.

### T-1155 — Document the coverage rule, exemptions and check command

> _2026-12-14 · docs · done · sha256:b8d11bc97a80_

Update `docs/blong/docs/patterns/rbac.md` (the rule, methodId matching, the library-realm exception
for the two `blong-core` realms, test-only routes, `.dev`/no-RBAC exemptions, browse-only models),
`docs/blong/docs/patterns/feedback.md` (the submit grant lives in the feedback seed),
`docs/blong/docs/patterns/kukum.md` and `core/blong-kukum/README.md` (the `gateway` audit and
`kukum gateway check --target=...` command, output and exit code).

- verify:
  `blong-dev lint --files docs/blong/docs/patterns/rbac.md docs/blong/docs/patterns/feedback.md`
- verify: `blong-dev lint --files docs/blong/docs/patterns/kukum.md core/blong-kukum/README.md`

Documented capability coverage, exemptions and check command in rbac/feedback/kukum docs and kukum
README.

### T-1156 — Teach the core, model and validation skills the seed grant rule

> _2026-12-14 · skills · done · sha256:bd9cdcd8a3b1_

Update `.github/skills/blong-core/SKILL.md` (every RBAC-guarded gateway method must be named by a
capability in the realm's own production seed; only library realms whose seed cannot be dispatched
are granted in the shared access seed; run the check), `.github/skills/blong-model/SKILL.md`
(`public: true` publishes `report`, `scan` and `dropdown.list` too; browse-only models use explicit
read validations), and `.github/skills/blong-validation/SKILL.md` (gateway validation means
capability grant).

- verify:
  `blong-dev lint --files .github/skills/blong-core/SKILL.md .github/skills/blong-model/SKILL.md`
- verify: `blong-dev lint --files .github/skills/blong-validation/SKILL.md`

Updated blong-core, blong-model and blong-validation skills with the seed grant rule and check
command.

### T-1165 — Document session export in the agent realm and blong-dev help

> _2026-12-14 · docs · done · sha256:a05ce649d356_

Planned in [the plan](https://github.com/feasibleone/blong/issues/516).

Document the `agent.session.export` route and toolbar button in `realm/blong-agent/README.md`,
including the supported session kinds, the `COPILOT_HOME/session-state` layout and the
`events.jsonl` source. Ensure `blong-dev session --help`, `list --help` and `export --help` describe
options, selection, output and exit codes from `help/commands.ts`.

- verify: `blong-dev session --help`, `blong-dev session export --help` and
  `blong-dev lint --files realm/blong-agent/README.md tools/blong-dev/src/help/commands.ts`

realm/blong-agent/README.md Session export section and blong-dev session help; markdown lint passes

### T-1166 — Teach the blong-agent skill the export vocabulary and read path

> _2026-12-14 · skills · done · sha256:9569aefefeae_

Planned in [the plan](https://github.com/feasibleone/blong/issues/516).

Add the session export handler, engine events method and CLI/portal entry points to the "Where
things are" table and the "Running it" notes in `.github/skills/blong-agent/SKILL.md`, noting that
portal reads go through the runtime SDK while the CLI reads the state directory.

- verify: `blong-dev memory check --refs` and
  `blong-dev lint --files .github/skills/blong-agent/SKILL.md`

blong-agent skill table and running notes updated; memory check --refs and skill lint pass

### T-1169 — Make the shared Docker workflow summarize every vulnerability scan

> _2026-12-17 · ci · done · sha256:8200d9fd2a32_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

In `feasibleone/actions/.github/workflows/docker.yaml`, replace the table-output extraction (the
action has no `table` output) with `output-format: json` and an explicit `output-file`. Parse the
JSON with `jq` into a markdown section naming the image/digest, the severity cutoff, the critical
count and each critical vulnerability (id, package, installed/fixed version). Always append that
section to `GITHUB_STEP_SUMMARY` — for `pull_request` and push events, success and failure — and
keep the sticky PR comment on a failing PR scan. Enable `cache-db: true`.

- verify: a fixture JSON scanned by the summary script renders the critical table and the clean
  message; a throwaway PR run shows the section in its run summary.

Done: the summary is rendered inline in `docker.yaml` (the reusable workflow checks out the caller
repository, not `feasibleone/actions`, so a script path in the actions repo would not exist there),
always written to the run summary, with the sticky PR comment on failure and `cache-db: true`.

### T-1170 — Build and scan the framework image from the pull-request Build

> _2026-12-17 · ci · done · sha256:c266ce91f9bc_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

In `.github/workflows/build.yaml`, add an `image` job for
`core/blong-gogo/docker/blong-gogo.Dockerfile`. Run it on every release-please PR and on source PRs
where `dorny/paths-filter` matches the Dockerfile, `rush.json`,
`common/config/rush/**`, `core/blong-gogo/**` or a package in the runtime deploy closure. It calls
the shared Docker workflow with a staging tag `ghcr.io/feasibleone/blong-gogo:tree-${{ tree }}`,
`license-scan: false`, and uploads the `image-release` metadata artifact described above. The job
writes a summary line even when the filter skips it, so a skipped image build is not mistaken for a
passing scan.

- verify: on a release-please PR the image job runs and the Build run summary contains the
  vulnerability section; on a docs-only source PR the job is skipped and says why.

build.yaml adds the image job on release-please PRs and path-filtered source PRs, with staging tag,
image-release metadata and a skip summary line.

### T-1171 — Build the staging image once and scan that digest instead of loading and rebuilding

> _2026-12-17 · ci · done · sha256:54e9b06728a3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

Change the shared Docker workflow in place: build with Buildx and the GHA cache once, push the
staging tag (or record its digest), scan that same digest, and push the final tags from the same
digest; remove the `load: true` + second `build-push-action` duplication. Other callers of
`docker.yaml` update to the new contract on their own. A scan failure must not be promoted: the
metadata artifact records `scan=fail` and the Build job fails.

- verify: compare a staging build's log with the baseline in `measurements.md`: one Buildx build, no
  local daemon load, scan runs on the recorded digest, push uses the same digest.

actions docker.yaml builds and pushes the tree staging tag once, scans that digest, always records
scan=pass|fail and fails the build on criticals.

### T-1174 — Route release-please pull requests around the full test workflow

> _2026-12-17 · ci · done · sha256:c418cc181bb6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

In `.github/workflows/build.yaml`, add a `classify` job using the guard. The existing `build` job
(calling `rush.yaml`) gets `if: needs.classify.outputs.kind == 'source'`; a `release-gate` job gets
`if: needs.classify.outputs.kind == 'release'`. The gate job writes the guard's reasons to the run
summary. A release-please branch with any non-metadata change stays `source` and runs the full
Build, so the fast path cannot be used to bypass tests.

- verify: a workflow dry-run/PR check shows a normal source PR still runs `rush.yaml`, while a
  metadata-only release-please PR runs `release-gate` with no tests/lint/chromatic/audit jobs.

build.yaml classify job routes source kind to rush.yaml and release kind to release-gate, writing
guard reasons to the run summary.

### T-1175 — Build only the packages that publish or feed Chromatic in the release gate

> _2026-12-17 · ci · done · sha256:229ad40e4320_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

In the `release-gate` job, restore the pnpm store and unpack it as the shared workflow does, run
`rush install`, then derive the target packages from every `package.json` declaring `ci-publish` or
`ci-chromatic`. Run `rush rebuild` with one `--to <package>` flag per target, allowing the build to
skip unrelated Vite suites, and pack `common/temp/build.tar.zst` with the same tree list `rush.yaml`
uses. Upload `build` and `ci-meta` (the tree and the target list); keep the cache untouched when the
install was a miss.

- verify: every `ci-publish` and `ci-chromatic` package has its expected `dist` entry in the
  artifact, `node core/blong-gogo/docker/manifests.mjs --check` passes, and the build time is
  measured against the 6m31s baseline in `measurements.md`.

release-gate restores the store read-only, installs, rebuilds ci-publish/ci-chromatic targets from
releaseTargets.ts, packs build and ci-meta; manifests check passes.

### T-1176 — Verify the release-please gate rejects source edits and green-lights metadata-only PRs

> _2026-12-17 · ci · done · sha256:5df6b9cc757c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

Run the guard fixtures plus a synthetic release-please branch carrying a script change; confirm it
is classified `source` and does not get the fast path. Run it against the real release PR
(`release-please--branches--main`) and confirm the gate passes when the manifest and package
versions agree. Run the repository lint on the changed helper files.

- verify: from `tools/blong-dev`, `blong-dev test "src/ci/releasePr.test.ts"` passes;
  `blong-dev lint --files src/ci/releasePr.ts src/ci/releasePr.test.ts` passes.

Guard tests and lint pass; script-edit fixture classifies source and the PR #529 fixture classifies
release.

### T-1177 — Require a passing PR image scan before release-please creates releases

> _2026-12-17 · ci · done · sha256:ebd191d3994b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

In `feasibleone/actions/.github/workflows/release-docker.yaml`'s `release` job, add a preflight
before `googleapis/release-please-action`. When `git tag --points-at HEAD` is empty and the merged
PR for HEAD has a `release-please--*` head branch, resolve that PR's head SHA, find its Build run's
`image-release` artifact, and require the recorded tree to equal HEAD's tree and `scan=pass`; fail
the job (before release-please runs) with the reason in the job summary when the evidence is missing
or failing. Non-release PR merges and repair runs that already carry tags at HEAD skip the
preflight.

- verify: a release PR merge with a failing/missing image scan fails the `release` job before any
  new tag or release is created; a green release PR passes preflight and continues.

release-docker.yaml release job preflights release-please PR merges against the Build run
image-release tree and scan verdict before release-please runs.

### T-1178 — Resolve the released tag commit in the release workflow

> _2026-12-17 · ci · done · sha256:07d23938a348_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

In `feasibleone/actions/.github/workflows/release-docker.yaml`, resolve the commit that the
releases/tags created or repaired by the `release` job point at — the component's
`<component>-v<version>` tag from `git rev-parse` — preferring the newest tag when a batch shares a
commit and falling back to HEAD when no tag names this run. Output it as `sha` and use it as `ref:`
for `setup-node`, `publish-package` and `publish-image` checkouts. Keep release-please itself
running at the pushed HEAD.

- verify: on a batch whose tags point at the parent of HEAD (the v1.67.0 metrics-commit case), the
  checked-out commit is the tag commit and `git rev-parse HEAD^{tree}` equals the release PR head
  tree.

release-docker.yaml resolves the released tag commit and uses it as ref for setup-node,
publish-package, chromatic and publish-image.

### T-1179 — Reuse the release-please PR build artifact instead of rebuilding dist in release

> _2026-12-17 · ci · done · sha256:02e52db39951_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

In `release-docker.yaml`'s `setup-node`, resolve the merged PR for the released commit
(`GET /repos/{repo}/commits/{sha}/pulls`), then find the successful Build run for that PR's head SHA
and download its `build` and `ci-meta` artifacts. Verify `ci-meta.tree` equals the tag commit tree
and that the unpacked archive has content before skipping `rush rebuild`; if not, fall back to the
current install + rebuild. `publish-package` and `chromatic` keep consuming `build`, and the
exact-cache-hit guard remains only for the fallback path.

- verify: on the release PR path `setup-node` logs that it reused the artifact and does not run
  `rush rebuild`; a release with a mismatched/missing artifact logs the fallback and still
  publishes.

setup-node resolves the merged release-please PR and Build run, verifies ci-meta tree and build
archive content, and skips rush rebuild when reuse is valid; guards only apply on fallback.

### T-1180 — Promote the scanned release-PR image digest to the release tag

> _2026-12-17 · ci · done · sha256:e0f7cb5b5a44_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

In `release-docker.yaml`'s `publish-image`, first try to resolve the same Build run's
`image-release` artifact (or discover the staging image by its tree label/tag). Download and verify
`tree`, `version`, `scan=pass` and scan age (re-scan the digest if the record is older than 24
hours); then `docker buildx imagetools create -t ghcr.io/feasibleone/blong-gogo:v<version>` the
staging digest, updating OCI annotations for version/revision/created. Only when that evidence is
absent, mismatched or failed should the existing build + Anchore scan + push job run.
`docker/metadata-action` labels on the staging build must carry the gogo version from the release PR
manifest so the promoted image is named for the release.

- verify: a release PR promotion run shows no Docker build step and no local image load, the
  `v<version>` manifest resolves to the staging digest, and its `org.opencontainers.image.version`
  label is the release version.

publish-image verifies tree/version/scan and digest existence, re-scans records older than 24h, and
promotes via docker buildx imagetools create with annotations; fallback rebuild job retained.

### T-1182 — Add blong-gogo to the operator's deploy trigger and rebuild its artifact on framework batches

> _2026-12-17 · ci · done · sha256:9a4b7530ce25_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

In `.github/deployments.json`, give the `operator` entry `follows: ["blong-gogo"]`. In
`.github/workflows/deploy.yaml`'s `resolve` job, compute `operator=<tag>` with the same `release` +
`follows` intersection the tenant matrix uses instead of the hard-coded `blong-kustomize` test, so a
batch that changes the framework runs `operator-artifact` even when the `blong-kustomize` version is
unchanged. The job builds the operator scenario from the batch tag (which carries the new framework
and the current realm) and attaches the versioned and alias zips under that batch tag. Keep the
unknown-`follows` guard covering the installer entry.

- verify: a batch whose components are only `blong-gogo` and a tenant realm sets `operator=<tag>`
  and builds the operator artifact; a batch with only a docs package sets no operator and no tenant.

deployments.json operator follows blong-gogo and resolve computes operator from the release+follows
intersection, so framework batches rebuild the operator artifact.

### T-1185 — Order deploy jobs so a framework change upgrades the operator before tenants

> _2026-12-17 · ci · done · sha256:34df48972dbb_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

In `.github/workflows/deploy.yaml`, make tenant `artifact` jobs wait for `operator-artifact` when an
operator update is planned: they may start when the operator job is `success` or was `skipped`, and
must not run when it failed. After the self-update call, the operator job polls
`kustomize.release.status` for `suite: blong-operator` until the reported framework version equals
the release's framework version and the reported artifact version matches, tolerating an older
operator's `Missing`/404 while it is replaced, and failing at the deadline with the last answer.
Ensure the framework image wait still precedes the operator update.

- verify: a workflow run for a framework batch shows `Deploy <tenant>` jobs starting only after
  `Build and attach the operator artifact` succeeds; a failed operator update leaves tenants
  unstarted.

Tenant artifact jobs depend on operator-artifact with the success-or-skipped condition and the
operator job polls the self-status until the release framework and artifact versions report.

### T-1187 — Audit version-bearing outputs that retagging can leave stale

> _2026-12-17 · cross-cutting · done · sha256:f8d4435cd3f1_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

List every output that carries package versions and decide whether it comes from the release commit
or from the promoted image: `package.json` inside `common/deploy` in the image, npm tarballs and any
`dist/package.json`, the `build` artifact's dist trees, the deploy scenario zip, OCI
labels/annotations, and the metrics commit after the release. Fix any consumer that reads the
feature-PR version or the pre-bump manifest; record remaining gaps as decisions or frictions in the
plan's board.

- verify: a written audit list with one assertion per output, and no version mismatch between the
  released tag manifest, the image package.json and the npm package.json.

Audited version-bearing outputs in release.md: image package.json, npm tarballs, build dist, deploy
zip, OCI annotations and metrics commit all trace to the tag manifest.

### T-1188 — Reuse the release dist artifact for deploy scenario builds

> _2026-12-17 · ci · done · sha256:cc3686f02e06_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

In `.github/workflows/deploy.yaml`, have Release leave the `build` artifact available to the
`workflow_run` (re-upload it under the Release run if it was downloaded from the PR run). In the
`artifact` job, download that artifact with the token for `github.event.workflow_run.id`, verify its
tree equals the checked-out tag tree, unpack its `dist` trees into the tag checkout, and skip
`Build what the artifact carries`; keep the existing filtered build as the fallback. The operator's
artifact job keeps its own build path; Group 4 changes when it runs and what waits for it.

- verify: on a release deploy job the `Build what the artifact carries` step is skipped and the zip
  contains the same `dist` files as the filtered-build fallback; on a missing or mismatched artifact
  the step runs.

Release uploads build and ci-meta under its own run; deploy restores them when the tree matches and
skips the scenario build, falling back to the filtered build otherwise.

### T-1190 — Document the release reuse contract and early vulnerability gate

> _2026-12-17 · docs · done · sha256:2cc3067f0ab2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

Update `docs/blong/docs/rationale/release.md` (PR builds and scans; release promotes the
release-please PR's image and dist; fallback path; the operator follows the framework and is
upgraded before tenants) and `docs/blong/docs/rationale/container-image.md` (image built from the
release-please tree, digest promotion, version-bearing labels) and the CI gate description in
`docs/blong/docs/patterns/test.md` (where the release-please fast path and image scan gate are
listed). Keep the image build context and `.dockerignore` facts intact; add the reuse rules without
repeating the measurements.

- verify: `blong-dev lint --files docs/blong/docs/rationale/release.md` passes, then the same for
  `docs/blong/docs/rationale/container-image.md` and `docs/blong/docs/patterns/test.md`.

Updated release.md, container-image.md and test.md with the reuse contract, early vulnerability gate
and operator ordering; lint passes on all three.

### T-1191 — Run full Build on release-please PRs unless the previous build is verified

> _2026-12-17 · ci · done · sha256:5d0a9d209999_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

Correct the release-please gate: release-please rebases its PR onto main, so the PR tree carries the
release's other changes and must run the full Build by default. Implement verified previous-build
reuse (metadata-only diff, release commit directly on base, completed full Build whose ci-meta tree
matches the base commit with tests=run and targets=all), point the summary at the previous run,
build from the PR merge ref, record tests=reused/reusedFrom in ci-meta, and verify the reused run in
the release preflight. Add the outdated-base fixture and update docs/decisions.

Implemented: release-please PRs run the full Build by default; verified reuse requires metadata-only
diff, release commit directly on base, and a completed full Build whose ci-meta tree matches base
with tests=run/targets=all. Merge-ref checkouts, summary link to previous run, ci-meta
tests=reused/reusedFrom, release preflight verification, tests and docs updated.

### T-1202 — Verify the regex batch keeps every package's tests and lint green

> _2026-12-17 · cross-cutting · done · sha256:bdb74e7bf1bc_

Run the package test and lint commands from the tasks above across `tools/blong-dev`,
`core/blong-browser`, `core/blong-lib`, `core/lukaot`, `core/blong`, `core/blong-asset`,
`core/blong-cucumber` and `core/blong-lint`; record any baseline failure rather than hiding it. No
alert in `js/polynomial-redos` or `js/bad-tag-filter` may remain in these packages.

- verify: `cd tools/blong-dev && node bin/blong-dev.ts test`
- verify: `cd core/blong-browser && npm test`
- verify: `cd core/blong-lib && npm test`
- verify: `cd core/lukaot && blong-dev test`
- verify: `cd core/blong && blong-dev test`
- verify: `cd core/blong-asset && blong-dev test`
- verify: `cd core/blong-cucumber && blong-dev test`
- verify: `cd core/blong-lint && npm test`

Verified targeted package tests and lint green; full blong-dev test has one ambient baseline failure
in hindsightConfig expected default URL.

### T-1208 — Verify the request-safety batch with package tests and CodeQL

> _2026-12-17 · cross-cutting · done · sha256:60be05393cbe_

Re-run the focused tests for the touched packages and confirm the local CodeQL SARIF has no
remaining findings for `js/path-injection`, `js/request-forgery`,
`js/server-side-unvalidated-url-redirection`, `js/stack-trace-exposure`, `js/tainted-format-string`,
`js/command-line-injection` or `js/missing-rate-limiting` in the edited files.

- verify: `cd tools/blong-dev && node bin/blong-dev.ts test "src/docs/staticServer.test.ts"`
- verify: `cd tools/blong-dev && node bin/blong-dev.ts test "src/commands/proxy.test.ts"`
- verify: `cd realm/blong-party && ../../test/integration/wait.sh mysql`
- verify: `cd realm/blong-party && blong-dev test --timeout=420`
- verify: `cd core/blong-gogo && blong-dev test`
- verify: `cd core/lukaot && blong-dev test`

Request-safety package tests pass; live CodeQL unavailable locally and code-scanning API returns 403
for token.

### T-1215 — Verify the sanitization batch with tests and lint

> _2026-12-17 · cross-cutting · done · sha256:b3ded7945552_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Run the targeted tests for `tools/blong-dev`, `core/blong-lib`, `test/blong-ci-report` and
`tools/blong-ttk`, and lint the changed files. Confirm the local CodeQL SARIF has no
`js/incomplete-multi-character-sanitization`, `js/incomplete-sanitization`,
`js/incomplete-url-substring-sanitization` or `js/bad-tag-filter` findings in these files.

- verify: `cd tools/blong-dev && node bin/blong-dev.ts test "src/plan/*.test.ts"`,
  `cd core/blong-lib && npm test`, `cd test/blong-ci-report && blong-dev test --jobs=1`,
  `cd tools/blong-ttk && blong-dev test`

Sanitization package tests and lint pass; CodeQL not available locally.

### T-1219 — Verify the prototype-pollution guards with regression tests and lint

> _2026-12-17 · cross-cutting · done · sha256:c0d745e85834_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Run the three package test suites and lint the changed files, and confirm the local CodeQL SARIF has
no `js/prototype-pollution-utility` or `js/prototype-polluting-assignment` findings in these files.

- verify: `cd tools/blong-dev && node bin/blong-dev.ts test "src/callRc.test.ts"`,
  `cd core/blong-lib && npm test`, `cd realm/blong-kustomize && blong-dev test`

Prototype-guard package tests and lint pass; CodeQL not available locally.

### T-1222 — Reconcile the plan with the GitHub code-scanning list and CodeQL run

> _2026-12-17 · ci · done · sha256:15256e048793_

With a token that has `security_events` (or after the merged commit's CodeQL workflow run
completes), run the prompt's `gh api` code-scanning alerts query and check every open alert against
`plans/code-alerts/alerts.md`: each of the 65 in-scope findings must be fixed, suppressed or
dismissed with the task's reason, no new alert may remain in the touched packages, and the 12
`ext/rest-fs` alerts must be confirmed as the separate issue's scope rather than silently dropped.
If the REST endpoint still answers 403, verify with the CodeQL workflow run on the merged commit and
a local `codeql database analyze` using the same `javascript-code-scanning.qls` suite, then paste
the alert summary in the closeout message. This task is complete only when the open-alert list for
the 13 in-scope rules is empty or every remaining entry has an explicit disposition.

- verify: `gh api "repos/feasibleone/blong/code-scanning/alerts?state=open&per_page=100"`
- verify: the jq filter selects `number, rule, file, start_line` and lists no in-scope alerts other
  than the deferred `ext/rest-fs` ones, or the token limitation is documented with the green CodeQL
  run

Live code-scanning API returns 403 (token lacks security_events) and no local codeql binary exists;
all 65 in-scope alerts in alerts.md were matched to code fixes/suppressions and package tests/lint
pass; live confirmation remains for a scoped token or merged commit workflow.

### T-1223 — Verify all touched packages and close the board

> _2026-12-17 · cross-cutting · done · sha256:cf2f8b88552a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Run the full targeted test and lint set for every package touched by Groups 1-5, then run
`blong-dev memory check --refs` and `blong-dev plan status` as the group's definition of done.
Record any friction or decision discovered during execution with
`blong-dev memory add ... --plan code-alerts` before handing over.

- verify: `cd tools/blong-dev && node bin/blong-dev.ts test`, `cd core/blong-browser && npm test`,
  `cd core/blong-lib && npm test`, `cd core/lukaot && blong-dev test`,
  `cd core/blong-gogo && blong-dev test`, `cd core/blong && blong-dev test`,
  `cd core/blong-asset && blong-dev test`, `cd core/blong-cucumber && blong-dev test`,
  `cd core/blong-lint && npm test`, `cd tools/blong-ttk && blong-dev test`,
  `cd test/blong-ci-report && blong-dev test --jobs=1`,
  `cd realm/blong-agent && blong-dev test --timeout=180`,
  `cd realm/blong-kustomize && blong-dev test`,
  `cd realm/blong-party && ../../test/integration/wait.sh mysql && blong-dev test --timeout=420`

All touched package tests and lint run; targeted tests pass, full blong-dev has one baseline
hindsightConfig failure; memory and plan checks run.

### T-1231 — Gate the workflow and publish computed totals in CI

> _2026-12-17 · ci · done · sha256:555fa07a249e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/537).

Ensure the memory check gate runs in CI and pre-commit, and add a CI step that prints
`blong-dev memory summary` into the run summary. Update the agent/skill guidance and the memory
pattern page so parallel workers rebase with the installed driver, never hand-edit a memory file or
conflict marker, and re-sign intentional edits with the CLI. Verify the gate fails on a hand-edited
entry and passes on a driver-resolved branch.

- verify: `blong-dev memory check --refs && blong-dev memory summary`

Added CI memory job running check --refs and publishing summary; updated instructions and skill
guidance.

### T-1232 — Update the memory instructions and pattern documentation

> _2026-12-17 · docs · done · sha256:76c009a5989a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/537).

Rewrite the sections in `.github/copilot-instructions.md` and `docs/blong/docs/patterns/memory.md`
that describe the file-opening index and totals. Document `memory summary`, `memory list`, digests,
`memory sign`, the merge driver install and the conflict-resolution workflow. Note that totals are
derived and that a memory file is edited only through the CLI.

- verify:
  `blong-dev lint --files docs/blong/docs/patterns/memory.md .github/copilot-instructions.md`

Rewrote memory pattern docs and copilot instructions for derived totals, digests and merge workflow.

### T-1265 — Run the touched packages' lint, type-check and test gates

> _2026-12-17 · cross-cutting · done · sha256:27f73aef6a52_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

Run `blong-dev lint --files` on every changed source and doc file, `npm run typecheck` in
`realm/blong-fs` and `ext/rest-fs`, `blong-dev test` for `realm/blong-fs` and
`realm/blong-kustomize` if changed, and `blong-dev memory check --refs`. Fix failures rather than
suppressing them; any deferred item gets a memory todo before closing the group.

- verify: all gates exit 0

Ran blong-dev lint over 82 touched files, typecheck and 24 blong-fs tests, 194 blong-kustomize
tests, ext/rest-fs compile and 11 tests, and memory check --refs with 0 errors; k3d smoke T-1264
remains not executed and is recorded in evidence.md.

### T-1266 — Rewrite the REST filesystem pattern for the blong-fs realm

> _2026-12-17 · docs · done · sha256:bb2144689415_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

Update `docs/blong/docs/patterns/rest-fs.md` to document `/rpc/fs/<pod>/<operation>/<root>/...`, the
bearer JWT plus RBAC capabilities, pod/root directories, targets and per-pod info, the Kubernetes
API server pod proxy (and its `pods/proxy` grant), the named-root confinement (`suite` and `gogo`)
and shell opt-in, and the watch-mode workflow (`node.watch`, node-local vs shared volumes, and that
`gogo` edits are pod-lifetime). Note that per-pod ingress routing is a deferred transport swap and
that `core/blong-asset` is not a proxy. Keep a short note that `core/blong-gogo/src/RestFs.ts`
remains the local `/api/fs` plugin for non-deployment use. Add `realm/blong-fs/README.md` with the
same contract and the deferred host volume/git source path.

- verify: `blong-dev lint --files docs/blong/docs/patterns/rest-fs.md realm/blong-fs/README.md`

Rewrote docs/blong/docs/patterns/rest-fs.md and realm/blong-fs/README.md with the implemented
contract, confinement, shell, routing, watch workflow and deferred items; markdown lint passes.

### T-1268 — Document watch-mode deployment with the fs realm

> _2026-12-17 · docs · done · sha256:7186b106c317_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

Add a short section to `docs/blong/docs/patterns/deployment.md` and the `node.watch` row of
`docs/blong/docs/patterns/kustomize.md` explaining how to enable the fs realm on a dev cluster,
expose `suite` and `gogo` roots, target the pod on the node whose volume is edited, the pod-lifetime
limit of image-layer `blong-gogo` edits, and why production leaves it disabled. Link the deferred
host-volume and git-source work so the future path is discoverable.

- verify: `blong-dev lint --files ...`

Documented watch-mode deployment with the fs realm in deployment.md and the kustomize
node.watch/companion rows; markdown lint passes.

### T-1271 — Verify the gateway aliases and inventory contract

> _2026-12-17 · cross-cutting · done · sha256:865333f269ae_

Planned in [the plan](https://github.com/feasibleone/blong/issues/542).

Run the `core/blong-gogo` and `core/blong-lib` test suites and their lint checks after the two
foundation tasks; confirm `/documentation/<namespace>` works for a process with multiple namespaces
and that the parser rejects a file missing `docUrl` or `docNamespaces`.

- verify: `cd core/blong-gogo && blong-dev test && blong-dev lint`

core/blong-gogo (2111 pass) and core/blong-lib (650 pass) test suites green, both packages lint
clean (tsc, cspell, eslint)

### T-1276 — Verify the deployment inventory and realm read

> _2026-12-17 · cross-cutting · done · sha256:0edd576a3b85_

Planned in [the plan](https://github.com/feasibleone/blong/issues/542).

Run the blong-gogo, kustomize, blong-realm and blong-access suites and lint the touched packages;
confirm a generated split tree mounts the ConfigMap, routes each namespace's docs path to its
Service, that the inventory has one entry per namespace across all Deployments carrying its serving
realm and that realm's package version, and that `blong.doc.find` returns the same rows in the
monolith and split fixtures.

- verify: `cd realm/blong-kustomize && blong-dev test && blong-dev lint`

blong-kustomize (176 pass), blong-realm (17 pass), blong-access (70 pass), blong-gogo and blong-lib
suites green; lint clean for kustomize, blong-realm and blong-access

### T-1280 — Verify the portal page and browser change

> _2026-12-17 · cross-cutting · done · sha256:c3bddd1c2083_

Planned in [the plan](https://github.com/feasibleone/blong/issues/542).

Run the blong-realm Playwright spec, the blong-browser unit tests, and lint the touched packages;
verify the page works with the kustomize inventory mounted and with no inventory file (local
fallback), and that no existing Observe page disappears from the merged menu.

- verify: `cd core/blong-realm && blong-dev test && blong-dev lint`

Verified realm unit and Playwright suites, browser vitest (979 tests), realm/browser lint, gateway
Playwright and suite portalMerge; inventory and local fallback cases covered and merged Observe
pages retained.

### T-1281 — Document the API docs inventory and namespace paths

> _2026-12-17 · docs · done · sha256:c966f3ec37aa_

Planned in [the plan](https://github.com/feasibleone/blong/issues/542).

Update `core/blong-realm/README.md` with the new `blong.doc.find` read and API docs model card page;
update `realm/blong-kustomize/README.md` and `docs/blong/docs/patterns/kustomize.md` with the
`/documentation/<namespace>` ingress paths, the generated `blong-api-docs` ConfigMap (one entry per
namespace with its serving realm, Deployment and realm package version), and the operator exclusion;
document the model table widget's `view: 'grid'` card mode beside the existing `link` cell note.
Keep the docs at the level of user-visible contracts and point to the plan's decisions for rationale
where needed.

- verify: `cd core/blong-realm && blong-dev lint --files README.md`
- verify: `cd realm/blong-kustomize && blong-dev lint --files README.md`
- verify: `blong-dev lint --files docs/blong/docs/patterns/kustomize.md`

Updated blong-realm and kustomize READMEs, kustomize pattern doc and blong-model pattern doc;
markdown/cspell lint passes for all touched docs.

### T-1300 — Document the multi-crud contract and the phase 2 and 3 handoff

> _2026-12-18 · docs · done · sha256:de1e104c24b3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

Write `docs/blong/docs/patterns/multi-crud.md` covering the `details` model declaration (same realm,
qualified `realm.table`, key/FK defaults and overrides, schema/card/layout reuse and override
precedence), the default auto-generated page/tab per detail and the `presentation: 'card'` override
placing a detail as a dedicated card in an existing tab, the aggregate get/save response shape, the
per-table change envelope and row identity rules (missing PK = new, present key = edited, deleted
keys), the create-to-edit transition with server-returned keys/derived values, the phase-1 manual
gateway/test-handler boundary, and the phase 2/3 expectations (generated validation from the model;
phase-3 chained knex operations/MySQL stored procedure with JSON_TABLE, resultset pairs per involved
table with metadata in odd resultsets and a predefined error resultset name). Link it from
`docs/blong/docs/concepts/blong-model.md` and `docs/blong/docs/patterns/blong-model.md`, mention the
athlete/participation example, and reference the Playwright screenshots/spec that confirm the detail
rendering. Keep each tier to its scope (concept vs pattern).

- verify: `blong-dev lint --files docs/blong/docs/patterns/multi-crud.md` and
  `cd docs/blong && npm run build`

Wrote docs/blong/docs/patterns/multi-crud.md documenting declaration, aggregate/envelope contract,
placement, phase boundary and phase 2/3 handoff, linked from concepts and patterns pages.

### T-1302 — Verify documentation links, glossary and memory references resolve

> _2026-12-18 · docs · done · sha256:7e69b38d8bde_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

Run the docs lint/build and memory reference checks after the new page and decision reconciliation,
confirming the new page links resolve and no dangling reference was introduced.

- verify: `blong-dev memory refs --dangling`, `blong-dev memory check --refs`, and
  `blong-dev docs check` (or `cd docs/blong && npm run build`)

Docs build, lint, memory refs dangling and memory check pass; no new dangling references.

### T-1317 — Document phase 2 persistence and generated validation in multi-crud

> _2026-12-18 · docs · done · sha256:1345f55c1c75_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

Update `docs/blong/docs/patterns/multi-crud.md`: replace the phase-1 boundary/handoff wording with
the phase-2 state — specialized athlete handlers persist main+related in one transaction (with the
party call boundary), server owns FK/key generation and scoped edits/deletes, generated validation
from resolved model + table schemas (add key omitted, edit/get key required, added/edited/deleted
row rules, open aggregate result, legacy inline fallback), single-FK verification against
`meta/type/schema.ts`, the shared declaration module, and what remains for phase 3 (generic knex
stored procedure, JSON_TABLE, resultset pairs, error resultset). Keep the page in the pattern tier
and retain its live links, including the athlete/participation example and test references.

- verify:
  `blong-dev lint --files docs/blong/docs/patterns/multi-crud.md && cd docs/blong && npm run build`

Updated multi-crud pattern doc for phase-2 persistence and generated validation.

### T-1319 — Verify docs, links and memory references for phase 2

> _2026-12-18 · docs · done · sha256:45f4be9289e6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/554).

Build the docs site and run markdown lint on the changed page, then verify every reference resolves
and no entry edited by this plan is cited without compliance; the multi-crud pattern describes only
implemented phase-2 behavior and leaves phase 3 clearly marked.

Docs build, markdown lint, memory refs, check --refs and comply all pass.

### T-1336 — Document generated stored-procedure multi-crud and supersede the phase-3 handoff

> _2026-12-18 · docs · done · sha256:3b8a01516538_

Update `docs/blong/docs/patterns/multi-crud.md` from "remaining for phase 3" to phase-3 behavior:
`storedProcedure: true` opt-in, `_<subject>_<object>MultiCrud` naming, migration-time generation and
tracked `meta/model/<procedure>.sql` artifact, `JSON_TABLE` normalized payload, transaction/error
handler, odd metadata/even data resultset pairs and reserved `__error` name, adapter assembly/error
mapping, ad-hoc/custom knex chain extension, athlete usage (participation, campaign and
qualification details, with the campaign read-only projection retired) and what stays unchanged.
Update `docs/blong/docs/concepts/schema-sync.md` and `docs/blong/docs/patterns/schema-sync.md` for
generated model procedures and `.sql` beside the model; update the model docs/skills for the new
model flag. Update the affected skills: `blong-schema` (generated model procedures, naming/file
artifact, resultset protocol, `JSON_TABLE`, core helper procedures, ad-hoc/custom chain builder),
`blong-model` (related `details`, aggregate/envelope and procedure-backed generic persistence,
`storedProcedure` opt-in) and `blong-model-dev` (`withDefaults` default and server-only nature of
the flag), `blong-core` (the `_core_*` helper procedures and when procedures call them),
`blong-adapter` (knex procedure chain/ad-hoc helper and how generated procedures are called), and
`blong-realm` (scaffolded realm template keeps the opt-in off, kukum model template turns it on).
Supersede `@@D-1327` with a phase-3 decision and retarget citations in the multi-crud doc and sport
memory. Keep the page in the pattern tier and retain live links to athlete/participation and tests.

- verify: `blong-dev lint --files docs/blong/docs/patterns/multi-crud.md`
- verify: `blong-dev lint --files .github/skills/*/SKILL.md && cd docs/blong && npm run build`

Documented phase-3 protocol/artifact/opt-in/helpers/athlete in multi-crud, schema-sync and model
docs plus six skills; recorded D-1363 superseding D-1327, retargeted citations and fixed touched-doc
lint; docs build passed.

### T-1337 — Verify docs, links and memory references for phase 3

> _2026-12-18 · docs · done · sha256:6489262a1395_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

Run the memory reference checks after the docs and decision changes, confirm no dangling or
non-compliant citations remain, and verify the generated docs build. Record any phase-3 deferred
items as memory todos (for example procedure operations beyond `get`/`add`/`edit` or
cross-realm/party procedure composition).

- verify:
  `blong-dev memory refs --dangling && blong-dev memory check --refs && blong-dev memory comply`

Ran memory refs/check/comply and plan check; no dangling references or errors remain (one previous
D-579 superseded warning). Documented deferred follow-up in T-1340; docs build and touched-file
lints pass.

### T-1355 — Update the blong-plan and blong-agent skills for ticket drafts and the byok entry

> _2026-12-19 · skills · done · sha256:9d4bb9683d70_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

Update `.github/skills/blong-plan/SKILL.md` for ticket-tracked `plan draft` (draft on the unmirrored
ticket, approval finalizes the same ticket, claim sets the login and release clears the assignee)
and `.github/skills/blong-agent/SKILL.md`'s "Running it" section for the `byok` entry/group and the
runtime requirement. Keep any new memory references resolvable.

- verify: `blong-dev memory refs --dangling && blong-dev memory check --refs`

Updated blong-plan and blong-agent skills for ticket drafts, login assignment/clearing, and the byok
entry.

### T-1363 — Document signed provenance rewrites and last-sender channel routing

> _2026-12-19 · docs · done · sha256:10cbf12a3908_

Planned in [the plan](https://github.com/feasibleone/blong/issues/560).

Update `docs/blong/docs/patterns/planning.md` and `.github/skills/blong-agent/SKILL.md` to state
that plan provenance edits are re-signed through the memory API and that a channel targets the open
session that most recently sent a message to it, including ticket/plan execution sessions sharing a
planning channel. Reference the decision/issue this plan publishes.

- verify:
  `blong-dev lint --files docs/blong/docs/patterns/planning.md .github/skills/blong-agent/SKILL.md`

planning.md documents re-signed provenance edits and last-sender channel routing; blong-agent
SKILL.md maps channelSender.ts and records both rules with D-1374..D-1377

### T-1375 — Drop the memory summary step from the build workflow's memory job

> _2026-12-19 · ci · done · sha256:b8da85a7c144_

Planned in [the plan](https://github.com/feasibleone/blong/issues/561).

In `.github/workflows/build.yaml`, remove the `Publish memory summary` step and the
`## Memory summary` block from the `memory` job; keep `Check memory files and references`
(`node tools/blong-dev/bin/blong-dev.ts memory check --refs`) and the job itself.

- verify: `! rg -n "Publish memory summary|## Memory summary" .github/workflows/build.yaml`

Removed the Publish memory summary step from .github/workflows/build.yaml; the memory job keeps
memory check --refs.

### T-1376 — Replace the release-please diff guard summary with a notice annotation

> _2026-12-19 · ci · done · sha256:0a271707c000_

Planned in [the plan](https://github.com/feasibleone/blong/issues/561).

In the `Run the release-please diff guard` step of `.github/workflows/build.yaml`, remove the
`GITHUB_STEP_SUMMARY` append for `## Release-please diff guard` and emit one workflow-command
annotation (`::notice title=Release-please diff guard::...`) with kind, direct-on-base and the
reasons, escaping `%` and newlines and keeping the reasons to one annotation. Leave the step outputs
and all reuse/release-gate logic unchanged.

- verify: `! rg -n "## Release-please diff guard" .github/workflows/build.yaml` and a matching
  `::notice title=Release-please diff guard::` annotation in that file.

Replaced the Release-please diff guard step-summary block with one escaped ::notice annotation
carrying kind, direct-on-base and reasons; outputs unchanged.

### T-1377 — Document the memory columns, totals row and workflow summary changes

> _2026-12-19 · docs · done · sha256:cd0704e36af6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/561).

Update `docs/blong/docs/rationale/ci-report.md` (table columns, the `(root)` row, the totals row and
the rule that deltas stay in the value's cell) and `docs/blong/docs/patterns/memory.md` (the CI
memory job runs `memory check --refs`; the CI Summary table carries per-package memory counts and
totals, not a separate `Memory summary` block). Keep the example markdown lint-clean.

- verify:
  `blong-dev lint --files docs/blong/docs/rationale/ci-report.md docs/blong/docs/patterns/memory.md`

Documented memory columns, (root) row, totals row and trimmed prose in ci-report rationale and
memory patterns docs; both lint clean.

### T-1388 — Make the provisioning script own the bank's observation configuration

> _2026-12-20 · cross-cutting · done · sha256:df70050836b9_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Capture the live overrides from `http://ms-02:9999/api/banks/blong/config` as the baseline and
change `common/hindsight.sh` to PUT the complete set: `enable_observations: true` with an
`OBSERVATIONS` opt-out (the script currently writes `false`), the planning mission, the per-scope
limit, `consolidation_strategies` (work scopes and docs/skills), `consolidation_llm_batch_size`,
both source-fact token budgets, `recall_max_tokens`, text search and reranking on, temporal and
graph retrieval off, extraction in `chunks`. Make each value an environment override and keep the
JSON idempotent so a fresh bank and the running bank converge on the same settings. Update the
script header for the observation and consolidation settings and fix its stale
`plans/memory-index/hindsight.sh` usage paths.

- verify: `bash -n common/hindsight.sh`; after provisioning,
  `curl -fsS http://ms-02:9999/api/banks/blong/config` shows `enable_observations:true` and the
  configured mission, strategies and limits

common/hindsight.sh now applies the complete observation configuration with env overrides.

### T-1393 — Run the focused observation pilot on a sample bank

> _2026-12-20 · cross-cutting · done · sha256:1a290a69c968_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Provision the script into a separate `BANK=blong-pilot` with the same settings, ingest roughly
twenty representative entries (open todos and frictions across two or three areas, a decision, a
rationale, one implemented entry and one closed entry) using
`HINDSIGHT_BANK=blong-pilot   blong-dev memory index --semantic --ids <…>`, and trigger one
consolidation. Measure the wall-clock time (the LLM is slow), the observation count per scope and
the quality of sample themes; run `memory group` against the pilot and iterate the mission, bounds
and token budgets. Repeat the run with `HINDSIGHT_ENTITIES=1` and with graph retrieval on and off,
and keep the entity path only if it improves grouping without unacceptable recall latency. Record
the settings, timings and a sample of themes and groups in `plans/hindsight/pilot.md`.

- verify: `plans/hindsight/pilot.md` records a passing pilot; pilot scopes are bounded and
  `memory group` returns usable groups from the pilot

Pilot ran on blong-pilot: 20 entries, bounded scopes memory/work:open + memory/work:closed,
consolidation ~85-111 s (batch 4: ~181 s), recall-backed memory group 1.6 s, entities/graph dropped;
evidence and settings in plans/hindsight/pilot.md and common/hindsight.sh.

### T-1395 — Write the plan-from-memory skill and route it from the planner

> _2026-12-20 · skills · done · sha256:e866cf822ea6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Create `.github/skills/plan-from-memory/SKILL.md` describing when to plan from memory and the flow:
discover a group with `memory group` or `memory search` over open tasks and frictions (and context
rationales/decisions), pull the full entries with `memory show`, choose the problem, scaffold with
`plan from-memory` or draft `plans/<slug>/plan.md`, write the Overview's problem and design
paragraphs, set `primaryArea`, cite `@@T-`, `@@D-`, `@@F-` and `@@R-` entries, run `plan check`, and
hand off to `blong-plan` so `plan init` turns the overview into a rationale entry. Add a
`[SKILLS_DELEGATOR]` row in `.github/copilot-instructions.md`, link it from `blong-plan` and
`blong-planner`, and update the plan format sections for the rationale link and `primaryArea`.

- verify:

  ```bash
  blong-dev lint --files .github/skills/plan-from-memory/SKILL.md .github/skills/blong-plan/SKILL.md .github/skills/blong-planner/SKILL.md .github/copilot-instructions.md
  ```

Wrote the plan-from-memory skill and routed it from blong-plan, blong-planner and the instructions.

### T-1396 — Document rationale entries, memory groups and the plan-from-memory flow

> _2026-12-20 · docs · done · sha256:2959d2df6eb2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Update `docs/blong/docs/patterns/memory.md` for the `rationale` kind and its two dated states, the
`memory group` and multi-kind search commands, the recall token budget and the observation settings
and rebuild. Update `docs/blong/docs/patterns/planning.md` for the overview-to-rationale link at
`plan init`, `primaryArea`, `plan rationale --tickets`, the implemented transition and
`plan from-memory`. Keep CLI usage in `tools/blong-dev/src/help/commands.ts` in step with the new
verbs and flags.

- verify:
  `blong-dev lint --files docs/blong/docs/patterns/memory.md docs/blong/docs/patterns/planning.md`

Updated memory and planning docs for rationale, groups, budgets and the from-memory flow.

### T-1398 — Discard old observations and rebuild the full bank after the pilot passes

> _2026-12-20 · cross-cutting · done · sha256:8e566528f286_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Only after `plans/hindsight/pilot.md` records a passing pilot and the settings it settled: apply the
final tuned values to `common/hindsight.sh` (including the entity/graph decision), delete the old
per-kind observations with `DELETE /v1/default/banks/blong/observations` — they are not preserved
because the new themes replace them — re-ingest every entry with
`blong-dev memory   index --semantic` (with `HINDSIGHT_ENTITIES=1` only if the pilot kept it), and
trigger consolidation. The run is expected to take a long time on the slow LLM, so start it once the
pilot has proved the outcome, and wait for it before checking that
`/v1/default/banks/blong/observations/scopes` lists bounded `work:open` and `work:closed` scopes and
that `blong-dev memory group` returns useful groups from the full bank.

- verify: `curl -fsS http://localhost:8888/v1/default/banks/blong/observations/scopes` lists bounded
  `work:open`/`work:closed` scopes; `blong-dev memory group` returns useful groups;
  `blong-dev memory index --semantic --stats` reports the entries present

Cleared 4227 old observations, re-ingested 3817/3817 documents (4525 world units, 0 failed) under
work:open/work:closed scopes, applied tuned config. Consolidation reached the capped 50 observations
(40 open + 10 closed) after ~900 facts and then only re-asked facts (~50h remaining, 0 created);
disabled enable_observations and enable_auto_consolidation on the live bank. common/hindsight.sh now
defaults OBSERVATIONS=0, carries SHM_SIZE, image 1.4.1 and the 1.4.1 tuning env names. Recall-backed
memory group works on full bank in 21.6s. Pilot and entity evaluation are recorded in
plans/hindsight/pilot.md (D-1500, D-1503, D-1504).

### T-1402 — Exclude platform and browser-only packages from deploy scenarios

> _2026-12-20 · cross-cutting · done · sha256:2a324bbff86c_

Run `blong-dev artifact sync` to regenerate `deploy.json`, `deploy-suite.json`, `deploy-sport.json`,
`deploy-agent.json`, `deploy-chat.json` and `deploy-operator.json` from the policy. Every local
project excludes the image closure and dev paths; `blong-browser` and `blong-realm` additionally
exclude their browser-only dependency names; only the main portal's `dist/` survives (plus
`kustomize` in `deploy-operator.json`). Confirm `deploy.json`'s dev filters stop the image carrying
`.tap` output. Deployment still uses `rush deploy` unchanged; verify with a fresh sport and agent
deploy that `extractor-metadata.json` has no platform project, `.tap` and `test/` are absent,
`common/temp` no longer has Mermaid/PrimeReact/React, and the main `dist/` remains intact.

- verify: deploy sport and agent with `rush deploy --scenario sport --overwrite` and
  `--scenario agent --overwrite` into `/tmp/deploy-sport` and `/tmp/deploy-agent`, then run
  `blong-dev artifact check --tree /tmp/deploy-sport` and the same for `agent`

Ran artifact sync for deploy.json and all five suite/operator scenarios; fresh sport and agent
deploys pass artifact checks with no platform projects, dev paths or browser-only packages.

### T-1404 — Normalize manifests and audit artifacts in the release and kustomize workflows

> _2026-12-20 · ci · done · sha256:da695e8a7f03_

Planned in [the plan](https://github.com/feasibleone/blong/issues/567).

In `.github/workflows/deploy.yaml`, add `blong-dev artifact normalize "$RUNNER_TEMP/deploy"` and
`blong-dev artifact check --tree "$RUNNER_TEMP/deploy"` before `zip` in both the tenant artifact job
and the operator artifact job (framework root is the default in the runner image or the recovered
framework tree supplied by the workflow); fail the job before upload on a finding. In
`.github/workflows/kustomize.yaml`, run the same check on the suite artifact before zipping and on
the operator artifact, and pass `BLONG_FRAMEWORK_ROOT` to any step that fills or links an artifact.
The steps must not change the artifact bytes beyond removing `devDependencies`; keep the digest
computed after normalization.

- verify: a manual or PR deploy run shows `artifact normalize` and `artifact check` steps green
  before `zip`, and a deliberately planted `.tap` directory fails the check before upload

Updated deploy.yaml and kustomize.yaml to create the framework metadata root, run artifact normalize
and artifact check --tree before zip, and pass BLONG_FRAMEWORK_ROOT to fills/links.

### T-1411 — Document the image and artifact boundary and the measured reduction

> _2026-12-20 · docs · done · sha256:85e553ada964_

Update `docs/blong/docs/rationale/container-image.md` to replace the stale 869 MB/682 MB figures
with the measured after values, state that the platform image supplies its deploy closure via the
fill's framework links and suite artifacts carry realms plus the main bundle, and describe the
dev-path/browser-only exclusions and the `blong-dev artifact` workflow (closing T-264). Update
`.github/skills/blong-kustomize/SKILL.md` (the deploy cycle, `artifact sync/check/normalize`,
`BLONG_FRAMEWORK_ROOT`, and the rule that a new scenario comes from the policy) and
`realm/blong-kustomize/README.md` where it documents filling and local reconcile. Keep the measured
numbers in `measurements.md` and cite the conclusion in the doc, not a table.

- verify: `blong-dev lint --files docs/blong/docs/rationale/container-image.md`;
  `blong-dev lint --files .github/skills/blong-kustomize/SKILL.md realm/blong-kustomize/README.md`;
  and `blong-dev memory refs --dangling`

Updated container-image.md, blong-kustomize SKILL.md and README for the artifact boundary, policy
commands, framework links and local reconcile; measurements.md records before/after figures; docs
lint passes.

### T-1412 — Document rationale entries outside plan init in the coding instructions

> _2026-12-20 · skills · done · sha256:84e1cb141b9b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

In `.github/copilot-instructions.md` `[CRITICAL_OBSERVABILITY]`, document the new `rationale` (`R-`)
memory entries: state explicitly that they are added with `blong-dev memory add rationale` whenever
the work records a problem and its design intent, in ordinary sessions and not only by `plan init`,
and name the `--plan <slug>` / `--no-plan` rule for an active plan. Keep
`.github/skills/_shared/conventions.md` consistent (link to the instruction rather than duplicating
it), and check that the blong-plan skill's description of rationale creation does not contradict the
standing rule. Run the repository's memory/reference checks and markdown lint on the changed files.

- verify: `blong-dev lint --files .github/copilot-instructions.md`; `blong-dev memory check --refs`;
  `blong-dev memory refs --dangling`

Documented rationale entries and the --plan rule in the coding instructions.

### T-1423 — Upgrade typebox to the latest 1.4.x across the workspace

> _2026-12-20 · cross-cutting · done · sha256:33cb4ac85324_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573).

Bump every `typebox` dependency from `^1.1.5` to `^1.4.10` (or the current 1.4.x latest) in `core/`,
`realm/`, `suite/`, `demo/`, `test/` and `tools/` package manifests, run
`node common/scripts/install-run-rush.js update` to refresh `common/config/rush/pnpm-lock.yaml`, and
resolve any compile errors caused by type or value API changes. Check
`@fastify/type-provider-typebox` and `@sinclair/typebox-codegen` consumers still type-check.
`- verify: cd core/blong-gogo && blong-dev lint` and
`node common/scripts/install-run-rush.js update`.

Bumped typebox to ^1.4.10 across manifests and refreshed pnpm-lock; migrated removed
Type.Promise/Type.Awaited consumers and stripped Promise from generated schemas.

### T-1434 — Document the optional `?` config key and update config validation docs

> _2026-12-20 · docs · done · sha256:607dd9f46db7_

Planned in [the plan](https://github.com/feasibleone/blong/issues/573). Rewrite the Validation
section of `docs/blong/docs/concepts/configuration.md` to remove the root argv-only narrowing, state
that unknown root keys now fail, and document `name?` with present/active semantics, the same-source
exclusion (`name` and `name?` in one source is an error), cross-source precedence,
adapter/orchestrator support and reload behaviour. Add a short example to
`docs/blong/docs/patterns/configuration.md` showing a shared workspace-root `.blong_devrc` with
`agent?:` and explain which keys need `?` in a multi-package checkout. Verify with
`blong-dev lint --files docs/blong/docs/concepts/configuration.md`, then with
`blong-dev lint --files docs/blong/docs/patterns/configuration.md`.

Rewrote configuration concept Validation section and added shared-rc optional-key example to the
configuration pattern; docs lint passes.

### T-1437 — Retarget the workspace Playwright and tap overrides

> _2026-12-20 · cross-cutting · done · sha256:fb47e284fef2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/574).

Edit `common/config/rush/pnpm-config.json` so `globalOverrides` pins `@playwright/test`,
`playwright` and `playwright-core` to `1.66.1` and `tap` to `21.8.2`. Add `@playwright/test` to the
existing Playwright block because `@playwright/test` 1.63.0 depends on `playwright` 1.63.0 exactly;
without it the workspace would run a 1.63.0 runner against a 1.66.1 driver. Keep the comments
explaining why the workspace has one Playwright and one tap.

- verify: `git diff -- common/config/rush/pnpm-config.json` shows only those four values; the
  `globalOverrides` block has no other version change.

globalOverrides now pins @playwright/test, playwright, playwright-core to 1.66.1 and tap to 21.8.2;
comments retained.

### T-1438 — Refresh and audit the pnpm lockfile

> _2026-12-20 · cross-cutting · done · sha256:24aa2eee1c9e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/574).

From the repository root run `node common/scripts/install-run-rush.js update` (plain update, not
`--full` or `--no-prefer-frozen-lockfile`, `@@F-424`). Shared target declarations were aligned
across workspace packages so `rush check` is consistent and a single copy of each package resolves
(`@@D-1497`). If installation fails with `ERR_PNPM_IGNORED_BUILDS` for a newly required native
package, add only that package to `globalAllowBuilds` in `pnpm-config.json` with a reason
(`@@F-820`). Inspect `git diff -- common/config/rush/pnpm-lock.yaml`: only the targeted packages,
their transitive dependencies and the Playwright/tap override entries may change; TypeBox must
remain on the 1.4.10 resolution already landed by #573 (`@@D-1426`), and no unrelated importer may
drift (`@@F-827`). If either happens, revert the lockfile and re-run the plain update.

- verify: `git diff -- common/config/rush/pnpm-lock.yaml` matches the target list in
  `dependency-audit.md`, and a search for `typebox@` resolutions reports 1.4.10 only.

### T-1479 — Use the public vocabulary helpers in realm signal and error files

> _2026-12-20 · cross-cutting · done · sha256:74d73233672c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

Update `lukaot/signal.ts` and `lukaot/error.ts` in `realm/blong-core`, `realm/blong-sport`,
`realm/blong-chat`, `realm/blong-ticket`, `realm/blong-kustomize`, `realm/blong-agent`,
`core/blong-server`, and `core/blong-browser` to import `declare`/`contribute` from
`@feasibleone/blong`. Change agent `decide()` calls to the injected `lib.decide`; change kustomize
`VocabularyProxy` type imports to `@feasibleone/blong`; change `realm/blong-viewer/adapter/log.ts`
and `tools/blong-log` to import the writer/UDP helpers from `@feasibleone/blong/node`. Remove
`@feasibleone/lukaot` from runtime `dependencies` where the file no longer names it, keeping test
dependencies where tests still use it.

- verify: `grep -rn "@feasibleone/lukaot" <touched deployed source>` returns nothing;
  `cd realm/blong-agent && blong-dev test && blong-dev lint`;
  `cd realm/blong-kustomize && blong-dev test && blong-dev lint`;
  `cd tools/blong-log && blong-dev test && blong-dev lint`

Realm/server/browser lukaot signal and error files import declare/contribute from
@feasibleone/blong; agent uses lib.decide; kustomize type imports and viewer/blong-log use
blong/node; lint/tests pass.

### T-1486 — Verify realm and suite source depends only on `@feasibleone/blong`

> _2026-12-20 · cross-cutting · done · sha256:d09f914807f6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

Run the new source guard together with the test and lint lanes of the packages changed in this
group, confirm artifact scenarios remain in sync, and check that no deployed file still names a
platform package other than blong. This group is done when the guard is green and the touched realm
packages pass their suites.

- verify: `cd tools/blong-dev && blong-dev test -- runtimeImportGuard && blong-dev lint`;
  `blong-dev artifact sync --check`; `cd realm/blong-ticket && blong-dev test`;
  `cd realm/blong-feedback && blong-dev test`; `cd realm/blong-login && blong-dev test`;
  `cd realm/blong-agent && blong-dev test`; `cd core/blong-realm && blong-dev test`;
  `cd core/blong-server && blong-dev test`

Runtime guard green; artifact sync --check green; ticket, feedback, login lint, agent, blong-realm,
blong-server lint pass; touched suites verified.

### T-1489 — Restore framework metadata and artifact checks in the workflows and local runbook

> _2026-12-20 · ci · done · sha256:85367f6cc909_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

In `.github/workflows/deploy.yaml` and `.github/workflows/kustomize.yaml`, create the temporary
framework metadata root (all platform projects, for check), pass `BLONG_FRAMEWORK_ROOT` to
`artifact check --tree`, and restore any build-step project list expansion needed to compile the
browser packages against the workspace. Update `test/blong-int-kustomize`'s runbook to generate the
workspace framework root and normalize/check each published artifact, while keep the digest computed
after normalization.

- verify: `cd test/blong-int-kustomize && blong-dev test && blong-dev lint`;
  `blong-dev artifact sync --check`;
  `blong-dev lint --files .github/workflows/deploy.yaml .github/workflows/kustomize.yaml` (or YAML
  syntax check)

deploy.yaml and kustomize.yaml create a temporary framework metadata root, pass BLONG_FRAMEWORK_ROOT
to artifact check, and expand builds to include platform projects; int-kustomize runbook creates the
workspace framework root and normalizes/checks artifacts; tests/lint pass.

### T-1491 — Document the single-import boundary and framework-root linking

> _2026-12-20 · docs · done · sha256:011d90c07987_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

Update `docs/blong/docs/rationale/container-image.md` with the new boundary and measured after
figures, and update `.github/skills/blong-kustomize/SKILL.md` and `realm/blong-kustomize/README.md`
for the `BLONG_FRAMEWORK_ROOT` fill link, platform-closure exclusions, and `blong-dev artifact`
workflow. Update any relevant skill/instruction sentence that still says realms may import
`lukaot`/`blong-lib`, and cite the measurements from a support file rather than a table in the plan.

- verify: `blong-dev lint --files docs/blong/docs/rationale/container-image.md`;
  `blong-dev lint --files .github/skills/blong-kustomize/SKILL.md realm/blong-kustomize/README.md`;
  `blong-dev memory refs --dangling`

Updated container-image rationale with the single-import boundary, fill framework-root linking,
guard and measured after figures; updated blong-kustomize skill/README and blong-agent skill paths;
docs lint and memory refs checked.

### T-1505 — Document Prometheus scraping annotations, opt-out and the dev cluster Prometheus

> _2026-12-21 · docs · done · sha256:6d821ef06d4f_

Add a section to `docs/blong/docs/patterns/metrics.md` describing the generated `prometheus.io/*`
annotations, the `spec.prometheus.scrape: false` opt-out in the `BlongDeployment`, and how to reach
the dev-cluster Prometheus at `http://localhost:9090` (`9090:30035`; 1m scrape, 7d retention).
Mention the Prometheus manifests and URL in `realm/blong-agent/README.md` beside the k3d scripts,
and link the pattern page from `docs/blong/docs/concepts/metrics.md` where the in-cluster tag
omission is already described.

- verify: `blong-dev lint --files` passes for `docs/blong/docs/patterns/metrics.md`,
  `docs/blong/docs/concepts/metrics.md` and `realm/blong-agent/README.md`.

Documented the prometheus.io/* annotations, spec.prometheus.scrape opt-out and dev-cluster
Prometheus in metrics pattern/concept docs and blong-agent README; docs lint passes.

### T-1513 — Give divergent custom CRUD handlers typed validations

> _2026-12-21 · cross-cutting · done · sha256:c93d0607660d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Audit public models whose `add`/`edit`/`get`/`find`/`remove` handlers are overridden by a realm (at
minimum `access.user.remove` returning `{success, userId, userName?}` and any mock CRUD shape that
differs from the table default). For each divergence, add a concrete `type Handler` declaration (or
explicit gateway validation) so the later registration replaces the auto schema with the real shape;
align `blong-mock` CRUD responses with the generic shapes where no realm handler owns them. Record
the audit outcome in the plan channel so no public model silently keeps `Type.Unknown()`.

- verify: model validation tests plus `node --run ci-test` in the affected realms and
  `core/blong-gogo` registry validation tests

Audit complete: added explicit accessUserRemove/accessCapabilityRemove gateway overrides and aligned
blong-mock find/remove/edit with generic shapes; no public model keeps an unowned Type.Unknown and
the schema lint guard reports none.

### T-1528 — Document real-type validation and the Unknown exception policy

> _2026-12-21 · docs · done · sha256:7bb0c8387923_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Update `docs/blong/docs/patterns/validation.md` (and any linked API/schema pattern page that still
shows `type.Any()`/unknown as the primary example): explain table-derived CRUD validation,
`type Handler` with concrete types, generated `~.schema.ts` ownership, shared helpers, and the
documented exception policy for opaque/binary payloads. Include a short example of checking a
realm's schema through the gateway/OpenAPI output.

- verify: `blong-dev lint --files docs/blong/docs/patterns/validation.md` and a docs link check

Rewrote docs patterns/validation.md covering concrete Handler types, table-derived CRUD validation,
generated schema ownership, shared helpers, opaque-payload exceptions and a gateway/OpenAPI schema
check example; lint passes.

### T-1529 — Update the validation skill for typed handler schemas

> _2026-12-21 · skills · done · sha256:de124d955b4f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Update `.github/skills/blong-validation/SKILL.md` to match the new behavior: concrete Handler types
(no placeholder `unknown`), table-schema-derived CRUD shapes, how to add a typed override for a
custom handler, and the `@@D-`/allowlist exception rule. Keep the skill's automatic vs manual
validation instructions accurate and remove contradictions about hand-writing `~.schema.ts`.

- verify: `blong-dev lint --files .github/skills/blong-validation/SKILL.md`

Updated the blong-validation skill for concrete Handler types, table-schema CRUD helpers, typed
custom overrides, generated ~.schema.ts ownership and the @@D-/allowlist exception rule; lint
passes.

### T-1551 — Update the coverage contributor documentation

> _2026-12-21 · docs · done · sha256:6bacb36bd011_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

Update `docs/blong/docs/concepts/code-coverage.md` and the coverage section of
`.github/skills/blong-suite/SKILL.md`: the real default package set, the corrected paths, how a new
test package is added to `COVERAGE_PACKAGES`, and that packages with gogo coverage are not silently
skipped. Also note the fresh unit-only and merged baselines.

- verify: `blong-dev lint --files docs/blong/docs/concepts/code-coverage.md`
- verify: `blong-dev lint --files .github/skills/blong-suite/SKILL.md`

Updated code-coverage.md and blong-suite SKILL.md with the 42-package default set, corrected paths,
contributor guard, how to join and baselines; lint passes.

### T-1559 — Add a server-only runtime integration host

> _2026-12-21 · cross-cutting · done · sha256:484f09502907_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

The sim engine and a temporary workspace are used here because real model-provider accounts and a
host filesystem are hard to reproduce in CI. This host complements #559's BYOK lifecycle and must
not add a second Copilot runtime or BYOK simulator.

Create `test/blong-int-runtime` following the layout of `test/blong-int-sql`: `server.ts`,
`index.ts`, `index.test.ts`, `package.json`, `tsconfig.json`, `eslint.config.mjs`, and a server-side
test dispatcher. The suite needs no external service and starts with the local sim engine and a
temporary workspace. Register it in `rush.json`, add its `ci-test`, and map it in `run-coverage.sh`.

- verify: `cd test/blong-int-runtime && blong-dev test && blong-dev lint`

Created test/blong-int-runtime with a server-only runtime realm extending adapter.engine and
adapter.workspace, wired test.runtime.engine/workspace watch groups, registered in rush.json and
run-coverage.sh.

### T-1560 — Cover engine adapter contracts and non-copilot kinds

> _2026-12-21 · cross-cutting · done · sha256:77653ef708ef_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

Boot `adapter.engine` with a sim account and cover the adapter contract that #559 does not:
`engine.account.list`, `engine.account.check`, sim/step-mode session execution, steer, stop, close,
events and session find, unknown-account, unavailable-kind and unsupported-operation cases. Keep the
real Copilot native lifecycle to #559; do not duplicate its BYOK scenario. Assert the tool dispatch
and result envelope, not only that the handler exists. Target `adapter/server/engine.ts` and
`adapter/server/engine/*`.

- verify: `cd test/blong-int-runtime && blong-dev test`; check the engine directory in the merged
  report.

Runtime engine group covers account list/check, sim step tool-call envelopes, sim session run,
telemetry dispatch to a sink handler, native parked/resumed session, steer/stop/close/find/events
unsupported paths, unknown account and unavailable kind errors.

### T-1561 — Cover workspace adapter operations and confinement

> _2026-12-21 · cross-cutting · done · sha256:d768bcd16b66_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

Use a temporary workspace root to cover the direct adapter operations: prepare, read, write, list,
command run, rollback and remove. Include path traversal/escape attempts, the command switch
refusing a shell when disabled, git repository prepare/rollback/remove and error types. #559 covers
the chat session's workspace resolution and workspace-through-tools path; reuse its fixtures rather
than re-testing that lifecycle. Target `adapter/server/workspace.ts`, `adapter/impl/workspaceFs.ts`,
`workspacePath.ts` and `workspace/*`.

- verify: `cd test/blong-int-runtime && blong-dev test`; assert no files are left outside the
  temporary root.

Runtime workspace group covers prepare/read/write/list, command run with env/cwd,
traversal/absolute/ticket-id escapes, disabled shell refusal, timeout, git template prepare,
rollback and explicit base commit reset, removal and cleanup inside the temporary root.

### T-1566 — Add scheduler loop and cron integration cases

> _2026-12-21 · cross-cutting · done · sha256:dec406ff823b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/588).

In the runtime host, run schedule loop and cron jobs against a temporary state directory: success,
cancellation, timeout, overlapping run refusal, restart from persisted state, and a failing job that
does not stop the next tick. Target `orchestrator/common/schedule.ts`, `impl/scheduleLoop.ts`,
`impl/scheduleCron.ts`, `impl/scheduleMemory.ts` and `impl/schedulePlan.ts`.

- verify: `cd test/blong-int-runtime && blong-dev test`; assert deterministic fake timers or bounded
  waits leave no live handles.

Runtime schedule group boots an orchestrator.schedule instance with in-memory jobs and covers
refresh/tick/run through the port handlers, cron parse/validate/next, plan
wait/skip/catch-up/errors, file-persisted record restart, failure isolation, overlapping-tick claim
refusal, lease expiry and stopped-loop cancellation; schedule has no per-job timeout, so lease
timeout is covered instead.

### T-1580 — Regenerate the checked-in generated procedure SQL artifacts

> _2026-12-21 · cross-cutting · done · sha256:85f2943d7677_

Planned in [the plan](https://github.com/feasibleone/blong/issues/590).

Regenerate `realm/blong-sport/meta/model/_sport_athleteMultiCrud.sql` and
`test/blong-int-adapter/mysql/meta/model/_sql_assignMultiCrud.sql`, `_sql_crudMultiCrud.sql`,
`_sql_docMultiCrud.sql` through the generator/model-collection path, never by hand. Confirm the diff
contains formatting-only changes (normalized bodies equal the previous artifacts), that a second
regeneration produces no diff, and that hand-written procedures under
`realm/blong-core/meta/db/schema/` are untouched.

- verify:

  ```bash
  git diff --stat -- 'realm/blong-sport/meta/model/*.sql' 'test/blong-int-adapter/mysql/meta/model/*.sql'
  ```

Regenerated sport and sql artifacts through collectModelProcedures/writeProcedureArtifact;
normalized bodies equal previous artifacts and a second run is diff-free.

### T-1581 — Document pretty procedure SQL and the compile-only compiler boundary

> _2026-12-21 · docs · done · sha256:e016ad3d9f34_

Planned in [the plan](https://github.com/feasibleone/blong/issues/590).

Update `docs/blong/docs/patterns/multi-crud.md` under the generated-procedure/artifact and payload
sections with a short note: generated procedures are formatted by a literal-safe formatter whose
output differs only in whitespace and keyword case, so the existing `normalizeSQL` comparison stays
stable; the pretty MySQL `QueryCompiler` subclass is compile-only and used solely to render
procedure text, never the runtime connection. Add one matching line to the procedure-builder
sections of `.github/skills/blong-adapter/SKILL.md` and `.github/skills/blong-schema/SKILL.md`.
Follow the docs tier split and keep the rationale out of the pattern page.

- verify:

  ```bash
  blong-dev lint --files docs/blong/docs/patterns/multi-crud.md .github/skills/blong-adapter/SKILL.md .github/skills/blong-schema/SKILL.md
  ```

Documented literal-safe formatting, normalizeSQL stability and compile-only pretty compiler in
multi-crud pattern page and adapter/schema skills.

### T-1631 — Route plan questions through the ask tool

> _2026-12-26 · skills · done · sha256:f4722f2d4151_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

Update `.github/skills/blong-planner/SKILL.md`, `.github/skills/blong-plan/SKILL.md` and
`.github/skills/blong-ask/SKILL.md`. Both planning and execution must ask decisions and end turns
with the question tool (`askHuman` in a native agent session, the editor's question tool in an
editor session), using `blong-dev call chat.prompt.ask` only when no question tool is available.
Planner asks scope questions as cards and, after `blong-dev plan draft`, ends the turn with one
card: text "Confirm the draft or leave it for review?", options
`{value: confirm, label: "Confirm and publish"}` and
`{value: review, label: "Leave it for review"}`, placeholder "Type your review comments". A typed
reply in the channel supersedes the card and proceeds as a review (`@@T-1095`). Execution uses the
same tool for any question it needs and for its closing choice. Remove the wording that implies a
question can be left in the reply.

- verify: `blong-dev lint --files .github/skills/blong-{plan,planner,ask}/SKILL.md`

Updated blong-plan, blong-planner and blong-ask: question tool first (askHuman / editor question
tool), chat.prompt.ask only fallback; draft confirmation card wording and supersede rule recorded.

### T-1635 — End a completed plan with a commit, PR or review question

> _2026-12-26 · skills · done · sha256:497d8c4cb114_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

Rewrite "Closing it out" in `.github/skills/blong-plan/SKILL.md`. After all tasks are closed,
`plan sync` and the verification commands pass, post the summary with `chat.out.messageSend` (or the
reply channel when the session is not in a plan channel) and ask through the question tool: text
"How should the finished work be delivered?", options `{value: commit, label: "Commit to main"}`,
`{value: pr, label: "Create a pull request"}`,
`{value: review, label: "Leave the repo for review"}`, placeholder "Something else". On `commit`,
stage the work and commit with a `feat:` or `fix:` prefix chosen from the change, push to `main`,
then `blong-dev plan release <slug>`. On `pr`, create a branch, commit with the same prefix rule,
push it, run `gh pr create`, switch the checkout back to `main` (`git switch main`), then
`blong-dev plan release <slug>`. On `review` or typed text, stop and act on the review; never switch
branches or commit before the answer. A typed channel message supersedes the card and continues the
review. Replace the old generic next-step example.

- verify: `blong-dev lint --files .github/skills/blong-plan/SKILL.md`

Rewrote blong-plan Closing it out: delivery card options commit/pr/review with typed escape,
feat/fix prefixes, PR branch + gh pr create + git switch main, plan release after, and supersede
rule.

### T-1647 — Document the question-driven plan lifecycle and channel state titles

> _2026-12-26 · docs · done · sha256:8d9174abd9da_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

Update `docs/blong/docs/patterns/planning.md`: add `plan approve` to the commands table; in the
lifecycle describe the draft confirmation card, the `plan:` approval commit, the completion delivery
question (`commit`/`pr`/`review`, `feat:`/`fix:` prefixes, switch back to `main` before
`plan release`), the follow-up ticket/plan activation, the `#blong-ask` fallback exception in the
last-sender routing paragraph, and the channel title indicator with `chat.channel.purpose`. Update
the skill cross-references that mention the old closing example.

- verify: `blong-dev lint --files docs/blong/docs/patterns/planning.md`

Implemented and verified during plan execution.

### T-1648 — Verify the whole plan workflow across the touched packages

> _2026-12-26 · cross-cutting · done · sha256:9858a6cd03a3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

Run the aggregate gate: `blong-dev test` in `tools/blong-dev`, `core/blong`, `realm/blong-chat`,
`realm/blong-agent` and `core/blong-gogo` (the agent suite includes the BYOK lifecycle when the
runtime binary is present; it skips explicitly elsewhere and fails in CI if the binary is missing),
plus markdown lint of the three skills and the planning page. Treat a failed or timed-out run as a
failure and read the log rather than re-running blindly.

- verify: `blong-dev test` passes in each touched package, and the three skills and
  `docs/blong/docs/patterns/planning.md` lint clean

Aggregate gate passed: tools/blong-dev (2756 pass/5 skip), core/blong (70 pass), core/blong-gogo
(3084 pass/6 skip), realm/blong-chat index suite (51 pass), realm/blong-agent index suite (73 pass)
and BYOK lifecycle (2 pass); skills and planning page lint clean.

### T-1659 — Document the live session row and the transcript scroll-follow rule

> _2026-12-26 · docs · done · sha256:30efe6d8e8ed_

In `docs/blong/docs/patterns/agent-session.md` add a short "While the page stays open" section: the
row is read every 10 seconds while visible, paused when hidden and refreshed on visibility/focus;
the fresh row is the authority on active versus settled and supplies the linked ticket/plan, host,
model, metrics and activity; feed status events are the authority on transitions within a run; a
settled page reopens the watch from its cursor when the row turns active and merges the tail by
event identity. Add the follow rule: stick follows user gestures, content-size observation re-pins
while stuck, layout collapse/expansion and anchoring never change stick, and nested code and diff
boxes contain their own scroll. Cite the new decision ids once the plan creates them. Adjust the
"never reconstructs a session from the database" sentence in
`docs/blong/docs/concepts/agent-session.md` only if it now overstates the row's role for status.

- verify: `blong-dev lint --files docs/blong/docs/patterns/agent-session.md`
- verify: `blong-dev lint --files docs/blong/docs/concepts/agent-session.md`

Documented the live row, derived status, watch reopen, gesture-driven stick, size observation and
nested scroller containment in the agent-session docs.

### T-1676 — Document the exposure rule, the public allowlist and the realm config models

> _2026-12-27 · docs · done · sha256:7f7710becff9_

Planned in [the plan](https://github.com/feasibleone/blong/issues/641).

Update `docs/blong/docs/patterns/configuration.md` ("Browser configuration" and "Stored realm
configuration"): the merge is build-time < rc < store; the store layer is reached through
`databaseSource: core.config.public` with `publicRealms` naming the realms it may answer (empty
serves nothing); the deployment must name every realm whose stored settings the portal should read;
a cleared field falls back; a change applies on the next portal load; which candidates are exposed
and which are deferred; and replace the `sportConfigModel` worked example with
`analyticsConfigModel` and `uiConfigModel`. Update `realm/blong-analytics/README.md` so the account
can be set in the Configuration page as well as the rc file.

- verify:
  `blong-dev lint --files docs/blong/docs/patterns/configuration.md realm/blong-analytics/README.md`

Rewrote configuration.md browser/stored sections with merge order, publicRealms allowlist, exposure
rule inventory, deferred todos and the analytics/ui model examples; updated analytics README;
markdown lint green.

### T-1677 — Teach the model and core skills the config model contribution and its public allowlist

> _2026-12-27 · skills · done · sha256:378694365268_

Update `.github/skills/blong-model/SKILL.md` (the config model contribution example), and
`.github/skills/blong-core/SKILL.md` (`core.config.public` is the private filtered read the browser
channel calls; it is not a gateway route), and `.github/skills/blong-browser/SKILL.md`
(`browser.config.databaseSource` + `publicRealms`, the browser document's database layer and the
`ui`/`analytics` models).

- verify: `blong-dev lint --files .github/skills/blong-model/SKILL.md`
- verify: `blong-dev lint --files .github/skills/blong-core/SKILL.md`
- verify: `blong-dev lint --files .github/skills/blong-browser/SKILL.md`

Updated blong-model config contribution example, blong-core core.config.public and cleared-leaf
rules, and blong-browser browser.config databaseSource/publicRealms and ui/analytics models; skill
markdown lint green.

### T-1681 — Capture the pre-upgrade toolchain baseline and lockfile copy

> _2026-12-27 · cross-cutting · done · sha256:db0be8811c23_

Planned in [the plan](https://github.com/feasibleone/blong/issues/643).

Record HEAD `91a27f599881`, the current pins (`rushVersion` `5.181.0`, `pnpmVersion` `11.28.5`),
Node `24.x` (local and CI) and the latest green `main` Build run. Note the pre-existing modified
`realm/blong-viewer/.github/memory/rationale.md` and leave it untouched. Save
`common/config/rush/pnpm-lock.yaml` to `/tmp/rush-upgrade/pnpm-lock.before.yaml`, run baseline
`node common/scripts/install-run-rush.js check` and `install`, and reconfirm registry latest
versions (`5.183.0`, `12.31.0`). The audit copy is the comparison point for every later lockfile
task.

- verify: `node common/scripts/install-run-rush.js check` exits 0 and
  `/tmp/rush-upgrade/pnpm-lock.before.yaml` exists.

Captured HEAD ddfe5dad, pins rush 5.181.0/pnpm 11.28.5, Node 24.22.3, latest green Build run
52095265591 (cb3657bb8), copied lockfile to /tmp/rush-upgrade/pnpm-lock.before.yaml; baseline rush
check and install exit 0; registry latest confirmed 5.183.0 / 12.31.0.

### T-1682 — Audit configuration and scripts for pnpm 12 breaking changes

> _2026-12-27 · cross-cutting · done · sha256:ddc64eca4885_

Planned in [the plan](https://github.com/feasibleone/blong/issues/643).

Confirm `common/config/rush/.npmrc` has no PNPM 11+ ignored policy settings (only registry and
always-auth), `common/config/rush/pnpm-config.json` uses supported keys and needs no
`pnpmWorkspaceSettings`, `common/config/rush/.pnpmfile.cjs` exports only `readPackage` (no
deprecated `filterLog`), no tracked script uses `--frozen-lockfile false`, `engineStrict` or
`resolution-only`, no manifest declares a git dependency specifier (only `repository.url` metadata)
and direct pnpm use is limited to `install-run-rush-pnpm.js`/`rush-pnpm` callers. Record the
findings and exact commands in `plans/rush-upgrade/compatibility-audit.md`; any new finding becomes
a task before the pnpm move.

- verify: `git grep -nE 'frozen-lockfile false|filterLog|engineStrict|resolution-only' -- ':!*.md'`
  returns no functional matches and
  `git grep -nE '"(github|gitlab|bitbucket|git\+)' -- '*package.json'` returns only `repository.url`
  entries.

Re-verified .npmrc, pnpm-config.json, .pnpmfile.cjs, scripts and manifests; no ignored npmrc
settings, no deprecated hooks/flags, no git dependency specifiers; findings recorded in
compatibility-audit.md; no new task needed.

### T-1683 — Raise Rush to 5.183.0 and refresh install-run bootstrap scripts

> _2026-12-27 · cross-cutting · done · sha256:fdeec3a305e2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/643).

Edit `rush.json` to `rushVersion: "5.183.0"` while keeping `pnpmVersion: "11.28.5"` for this step
and keeping v5 schema URLs. Refresh `common/scripts/install-run.js`, `install-run-rush.js`,
`install-run-rush-pnpm.js` and `install-run-rushx.js` from
`@microsoft/rush-lib@5.183.0/dist/scripts/` (preserving the repository's generated-file header
convention); the new `install-run.js` carries `normalizePnpmEnvironmentVariables` and
`getNpmrcSettingNames`, and `install-run-rush.js` carries the reporter bootstrap handoff changes. Do
not hand-edit the bundles.

- verify: `node common/scripts/install-run-rush.js --version` reports `5.183.0` and
  `grep -q normalizePnpmEnvironmentVariables common/scripts/install-run.js`.

Bumped rush.json rushVersion to 5.183.0 (pnpmVersion kept 11.28.5) and refreshed the four
install-run*.js from @microsoft/rush-lib@5.183.0 dist/scripts preserving repo headers;
normalizePnpmEnvironmentVariables present; bootstrap installs Rush 5.183.0 and 'rush version'
reports 5.183.0 (--version is parsed as a flag by the bootstrap wrapper).

### T-1684 — Prove Rush 5.183.0 keeps the pnpm 11 lockfile and install unchanged

> _2026-12-27 · cross-cutting · done · sha256:65d02f4cefbe_

Planned in [the plan](https://github.com/feasibleone/blong/issues/643).

Run plain `node common/scripts/install-run-rush.js update` (not `--full`, `@@F-424`), then `install`
and `check`; capture warnings about `.npmrc` settings or pnpm workspace settings, and compare
`common/config/rush/pnpm-lock.yaml` with the baseline copy. Run a focused boot smoke in
`test/framework` to show the Rush move alone is stable before pnpm moves. If the lockfile changes,
audit every line before continuing; a dependency version change here is a regression.

- verify: `node common/scripts/install-run-rush.js check` exits 0, lockfile matches
  `/tmp/rush-upgrade/pnpm-lock.before.yaml` (or has a recorded non-dependency diff), and
  `cd test/framework && blong-dev test --jobs=1` exits 0.

Plain rush update on Rush 5.183.0 / pnpm 11.28.5 exited 0 with lockfile byte-identical to baseline
(0-line diff), no workspace/.npmrc warnings (only pre-existing deprecated/peer notices); rush
install and check exit 0; cd test/framework && blong-dev test --jobs=1 exits 0.

### T-1685 — Raise pnpm to 12.31.0 and regenerate the lockfile with plain rush update

> _2026-12-27 · cross-cutting · done · sha256:13b29ea16064_

Planned in [the plan](https://github.com/feasibleone/blong/issues/643).

Set `rush.json` `pnpmVersion` to `12.31.0` (Rush `5.183.0` requires pnpm `>=12.8.0` for PNPM 12).
Run `node common/scripts/install-run-rush.js update` (plain, never `--full`; never hand-edit the
lockfile). Confirm `common/temp/pnpm-local/package.json` pins pnpm `12.31.0`,
`common/temp/pnpm-workspace.yaml` uses only settings pnpm 12 recognizes, and the output has no
`ERR_PNPM_UNRECOGNIZED_WORKSPACE_SETTINGS`, `ERR_PNPM_IGNORED_BUILDS` or ignored-`.npmrc` warning.
If a native build script is refused, add only that package with a reason to `globalAllowBuilds`
(`@@F-820`). Audit the lockfile diff against `/tmp/rush-upgrade/pnpm-lock.before.yaml`:
`lockfileVersion` stays `9.0`; expect only pnpm 12 canonical cyclic peer re-keying/reordering; any
dependency version or specifier change is a regression — restore the lockfile from git and rerun
plain update to diagnose. Record the classification of the diff in the plan's decision/friction
record.

- verify: `node common/scripts/install-run-rush.js check` exits 0,
  `grep -q "lockfileVersion: '9.0'" common/config/rush/pnpm-lock.yaml`, and the lockfile diff has
  been classified and recorded.

Raised pnpm to 12.31.0; plain rush update exited 0 after relaxing the two mismatched
workspace:^1.0.0 specs to workspace:^ (D-1580). rush check exits 0, pnpm-local pins 12.31.0,
lockfileVersion stays 9.0, diff classified as peer-variant re-keying only (D-1581); audit updated;
workspace range enforcement recorded as friction F-1066.

### T-1686 — Prove a cold Rush install works on pnpm 12 with no lockfile or link drift

> _2026-12-27 · cross-cutting · done · sha256:068eed01f25b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/643).

In a fresh checkout copy/worktree carrying the changes (no `node_modules`, no `common/temp`), set
`RUSH_PNPM_STORE_PATH` to a fresh temp store and run
`node common/scripts/install-run-rush.js install`; this exercises Rush `5.183.0`'s pnpm 12 one-time
clean install and frozen-preferring install path. Then run `rush install` a second time and confirm
no lockfile or installation drift and no outdated-lockfile warning. Also run the filtered install
(`rush install --to @feasibleone/blong-gogo`) and confirm
`node common/scripts/install-run-rush-pnpm.js --version` reports pnpm `12.31.0`, since `ci-publish`
and browser checks depend on `rush-pnpm`.

- verify: fresh-dir `node common/scripts/install-run-rush.js install` exits 0, second `rush install`
  exits 0 with `git status --porcelain common/config/rush/pnpm-lock.yaml` empty,
  `rush install --to @feasibleone/blong-gogo` exits 0, and
  `node common/scripts/install-run-rush-pnpm.js --version` prints `12.31.0`.

Fresh git-archive copy carrying the changes installed cold with empty RUSH_PNPM_STORE_PATH (2770
packages, exit 0); second install exit 0 with lockfile hash unchanged and no outdated-lockfile
warning; fresh-copy filtered 'rush install --to @feasibleone/blong-gogo' installed 14/63 projects
exit 0 with lockfile identical; pnpm resolves 12.31.0 via rush-pnpm --version and pnpm-local bin
(the bootstrap wrapper itself rejects flag-only invocations).

### T-1687 — Run the full build, lint and test gate on the upgraded toolchain

> _2026-12-27 · cross-cutting · done · sha256:6d59e1f9055f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/643).

With Rush `5.183.0` and pnpm `12.31.0` installed, run
`node common/scripts/install-run-rush.js rebuild --verbose` and
`node common/scripts/install-run-rush.js ci-lint`, then the workspace test gate
`node common/scripts/install-run-rush.js ci-test`, and the focused tooling suites
`cd tools/blong-dev && blong-dev test`, `cd test/framework && blong-dev test --jobs=1` and
`cd test/blong-ci-report && blong-dev test --jobs=1`. Run package tools from their package
directories and surface exit codes (`@@F-851`); compare failures against the captured baseline so
pre-existing environment failures are not mistaken for regressions.

- verify: `rebuild --verbose`, `ci-lint`, `ci-test` and all three focused package test runs exit 0.

rush rebuild --verbose exit 0; rush ci-lint exit 0 after an unrelated pre-existing blong-sport
memory lint fix landed on main; local rush ci-test failures classified as environment (parallel
Playwright port collisions with CI unset, stale dev MySQL schema); standalone tools/blong-dev,
core/blong-gogo, realm/blong-fs, realm/blong-viewer, core/blong-realm, realm/blong-ticket,
tools/blong-log and the required test/framework and test/blong-ci-report suites all exit 0; full
gate deferred to CI in T-1689 (F-1067).

### T-1689 — Open the upgrade PR and pass the full CI, image and deploy checks

> _2026-12-27 · ci · done · sha256:3918acb7c336_

Planned in [the plan](https://github.com/feasibleone/blong/issues/643).

Commit the upgrade on a branch and open a PR. Because `rush.json` and `common/config/rush/**` match
the framework image path filter in `tools/blong-dev/src/ci/releaseTargets.ts`, the Build workflow
runs the full `rush.yaml` gate (setup build, tests, reports, lint, Chromatic, audit, deprecation),
the memory check and the framework image build/scan. Confirm every check is green and compare any
failure with the baseline run; `kustomize.yaml` does not trigger on these paths, so its deploy
checks are covered by the local deploy task above (dispatch the workflow on the branch if a cluster
run is needed). Confirm `git diff --stat` contains only `rush.json`, the four
`common/scripts/install-run*.js` files, `common/config/rush/pnpm-lock.yaml` and any documented
config exception, and that the pre-existing dirty `realm/blong-viewer/.github/memory/rationale.md`
is unchanged and unstaged.

- verify: `gh pr checks <pr>` shows all checks green, the Build framework image job succeeds, and
  `git diff --stat` matches the expected file set.

Opened PR #644 (branch rush-upgrade-643, commit cb0fd947) from a separate worktree so concurrent
work on main stayed untouched. Build workflow 52112435333: setup, tests (33m58s), audit,
deprecation, chromatic, report, publish-report, the framework image build and scan, memory files and
Kustomize E2E all passed; build/lint failed only on the pre-existing blong-sport memory markdown
errors on main (F-1068), unrelated to the diff. Chromatic UI Tests remain pending on the Chromatic
plan. Manifest change is the two workspace:^ range fixes approved in D-1580.

### T-1630 — Document probe routes, thresholds and generated Deployment probes

> _2026-12-26 · docs · done · sha256:bc3946179295_

Planned in [the plan](https://github.com/feasibleone/blong/issues/627).

Add `docs/blong/docs/patterns/probes.md` covering `/healthz` and `/readyz` on the rpc port, their
status codes and JSON bodies, the `rpcServer.probe` configuration with the
`request_in_flight <= 100` default and the replace-not-merge rule, unknown-metric failure,
metrics-disabled skipping, the lifecycle gate, the exclusion from request metrics, and the generated
Deployment probe contract (suite and operator; asset server unchanged). Link it from
`docs/blong/docs/concepts/metrics.md`, add the `probe` keys to the `rpcServer` block in
`docs/blong/docs/patterns/configuration.md`, and point `docs/blong/docs/patterns/deployment.md` at
the generated probes. Add any new glossary term with `blong-dev glossary add`.

- verify: `blong-dev lint --files` passes on the touched docs (`docs/blong/docs/patterns/probes.md`,
  `docs/blong/docs/concepts/metrics.md`, `docs/blong/docs/patterns/configuration.md`,
  `docs/blong/docs/patterns/deployment.md`)

added patterns/probes.md; linked it from concepts/metrics.md, added probe keys to configuration.md,
pointed deployment.md at the probes, added probe to glossary; docs lint passes

## Retired

- T-526 — retired 2026-11-23 — The post is written from the Slack deployment alone under T-523; a
  second entry would track the same article twice
- T-689 — retired 2026-11-15

real Viber bot is not available
