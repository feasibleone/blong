# Frictions — core/blong-kukum

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `core/blong-kukum`; anything cross-cutting belongs in the repository-root
memory.

## Open

### F-133 — The generated fixture is destroyed while the test runner may read it

> _2026-09-12 · core/blong-kukum · open · sha256:91018829f8e2_

`e2e.test.ts` regenerates `test/fixture/e2e-realm/` by deleting the tree first, and tap also
collects that fixture's own `index.test.ts` as part of the package suite, so the fixture is rebuilt
while the runner may be reading it. A `SIGTERM` part-way through left it empty and produced three
cascading failures: `Cannot find module '…/test/fixture/e2e-realm/index.test.ts'`, plus failures in
`e2e.test.ts` itself (`time=410262ms`) and in `index.test.ts`.

The same race appears without a kill, because `blong-dev test` runs tap in parallel: one run
reported `Cannot find module '.../browser-test.ts'` and 'no tests found' while the file was present
on disk, and the next run was green. When a fixture test fails, re-run it before investigating, and
`ls` before believing the message.

This is a latent race in the fixture design, not just redundancy. Generate into a sibling directory
and swap it into place, so a reader only ever sees a complete tree.

### F-211 — A package that hosts a generated fixture must declare what the fixture imports

> _2026-09-20 · core/blong-kukum · open · sha256:22f999d66805_

core/blong-kukum/test/fixture/e2e-realm has no node_modules by design - its package.json is
generated, the files are gitignored, and resolution walks up into blong-kukum's tree (the runFixture
helper only puts bins on PATH). When the realm scaffolding template gained an import of
@feasibleone/blong-realm/browser.ts, the template's own package.json gained the dependency and the
fixture's copy declares it too, but the host package did not - so Vite answered the fixture's
index.browser.ts with a 500 'Failed to resolve import @feasibleone/blong-realm/browser.ts', the
login form never rendered, and the failure surfaced as eight 5s timeouts in a browser this suite
never got to. Lesson: a fixture without node_modules makes its host the dependency root, so a
template that names a new package is a change in the host's package.json too.

### F-571 — Template comment closed by a glob token

> _2026-10-18 · core/blong-kukum · open · sha256:a2b592b6f696_

A generated browser.ts comment names the fixture folder with a glob whose star-slash sequence closes
the block comment, leaving the rest of the pattern as code. Node then fails with
ERR_INVALID_TYPESCRIPT_SYNTAX when the scaffolded realm boots, after the scaffold checks have
passed. Reword the comment so a glob never contains a closing-comment sequence.

### F-635 — The seed primitive lost the RBAC grant when the template moved it

> _2026-10-29 · core/blong-kukum · open · sha256:50aa5f9217ec_

When the kopi template's RBAC seed moved from meta/dbTest to meta/db, the kukum seed primitive kept
composing meta/dbTest/accessAuthorizationMerge.yaml. readPlainSource returned undefined, the compose
hook then returned its file list unchanged and said nothing, so the new entity's actions were never
granted and the failure surfaced three legs away: five tap failures in e2e.test.ts, the browser
group refused with gateway.notAllowed, the artifact matrix throwing ENOENT on the old path, and the
Playwright page stuck in a 403 dialog. A compose hook that cannot find the file it extends must
report a notice — silence made a one-line path change cost a full three-minute suite run to
attribute. The grant also belongs to the production seed, because the roles it edits are production.

### F-637 — tree find ignores the target it is given

> _2026-10-29 · core/blong-kukum · open · sha256:4778d0d6080c_

Running kukum tree find --target=realm/blong-chat from the repository root, or from the realm folder
itself, lists the realms the kukum suite loads rather than the files of the target, so it cannot be
used to check a slimmed realm's layout. Verified the tree with git status and the boot log instead;
the command's help says it reports the layer/group/file layout on disk, which is what made the
result look plausible.

### F-1043 — A workspace-wide @types/node bump broke kukum test host adapters

> _2026-12-23 · core/blong-kukum · open · sha256:cc6bd3ce700b_

Bumping `@types/node` to ^24.19.5 workspace-wide made `blong-gogo` lint green after two local fixes,
but `blong-kukum` still had 10 `tsc` errors: `PrimitiveHost` test hosts assign
`node:fs.readFileSync` directly (or cast `options` to an optional object), which the new overloads
reject. The same errors also failed `index.test.ts`'s `engine.ts has no lint errors` check via
`kukum.source.check`, so the lint job and the tests job went red together in run #848. Each host
adapter now calls `readFileSync(path, {encoding: options.encoding})` only when options are present.
With `ensureConsistentVersions`, a shared dev-dependency move reaches every package, so run
workspace-wide lint (`rush ci-lint`) before pushing a bump.

## Resolved

### F-122 — A record-driven route map collapsed onto one empty key

> _2026-09-12 · core/blong-kukum · resolved · sha256:ab2799e86018_

`blong-kukum` builds its ~70 validations programmatically and returns them from a `validation()`
export. `Registry._validations()` takes the route key from the function's `.name` and not from the
object key, because that is how `blong-mock.validation(models)` works. JavaScript's
`SetFunctionName` only fires for a function literal assigned directly to a property, so building the
map with `result[method] = entry(method)` leaves `.name === ''`: every route collapsed onto one
empty key and the gateway served a bogus `/rpc//` route that answered 401.

Setting the name explicitly with `Object.defineProperty(fn, 'name', {value: method})` fixed it. The
map was found by temporarily logging the validations inside `Gateway.route`. When a record-driven
API surface 'exists but is unreachable', check the function names before anything else.

### F-123 — `realm add` needs a single-word realm name

> _2026-09-12 · core/blong-kukum · resolved · sha256:c07e2323479c_

The `blong-kopi` template substitutes `$subject` into identifiers — `browser-test.ts` carries a
`$subject:` object key — and derives seed method names from `<subject><Object>Merge`. `demo-realm`
produced a syntax error, and `demoRealm` produced a realm whose test seed dispatched to the
non-existent `demo.realm.thingMerge`; `demo` works. `blong realm <name>` has the same constraint but
failed later and less clearly, so the `realm` primitive now rejects multi-word names up front.

### F-124 — Nested `${...}` in a generator template literal fails only downstream

> _2026-09-12 · core/blong-kukum · resolved · sha256:8955b7bc8444_

Emitting a literal `${current}` from inside a template literal needs an escaped `${`, and
`${${object}Id}` needs both escaped. Getting the backslash count wrong does not fail loudly: the
outer generator still parses, and the error surfaces only when the generated artifact is read
(`Unexpected token '{'`, pointing at the generator rather than at the artifact). Node's
type-stripper reports the whole generator module as unparseable, which reads like a syntax error in
code that is fine.

Do not escape nested placeholders. Build them at runtime instead (`'$' + '{' + ctx.object + 'Id}'`)
and interpolate the result: that removes the escaping entirely, and the generated text is verifiable
in one command.

### F-125 — A failing test can encode the behavior you are replacing

> _2026-09-12 · core/blong-kukum · resolved · sha256:6d478bede097_

Renaming the shared-file overwrite to a merge left `operations.test.ts`'s test 'add warns when a
shared file is replaced' failing. The test was not wrong when it was written — it pinned the old
contract.

When a failing test describes exactly the behavior being changed, rewrite it to the new contract
plus a case for the old one under `--replace`, rather than deleting it.

### F-126 — A generator bug that only running the artifact can find

> _2026-09-12 · core/blong-kukum · resolved · sha256:47a0ce6aa88e_

The `schema`/`table` template emitted `constraints: {primaryKey: ['xId'], index: [['xName']]}` —
array shapes the framework does not accept. It fails at none of the earlier gates: generation,
typecheck and import are all clean, and the failure appears only at table creation, as an index over
a column named `0`:

```sql
alter table `shop_gadget` add index `shop_gadget_idx_0`(`0`)
```

The canonical shape is object-keyed (`unique: {name: {}}`, `index: {column: {}}`), as `blong-kopi`'s
own `meta/type/schema.ts` shows.

### F-131 — Regenerating a template over an extended realm reverts the additions

> _2026-09-12 · core/blong-kukum · resolved · sha256:25c64b99689d_

`planTemplate` rewrites every template file, so regenerating the fixture in place reverted the
composed additions (`index.ts`, `browser-test.ts`, `meta/db/db.ts` and the Playwright spec) before
re-applying them. The property worth asserting is therefore reproducibility of a fresh generation,
not in-place idempotency. Two further gaps surfaced the same way: the generated test seed never
granted the entity's actions in the realm's RBAC seed, so the browser leg was denied 403 through the
gateway, and non-code artifacts (`.yaml`, `.sql`) counted as hand-written because the generated
marker is a TypeScript sentinel, which left a seed permanently unrefreshable.

Treat template regeneration as a rewrite rather than a merge. The package now keeps generated files
out of version control and locks the generators with the committed Playwright baselines.

### F-132 — A screenshot baseline captured live data and would fail the next run

> _2026-09-12 · core/blong-kukum · resolved · sha256:73cc63cde851_

The generated Playwright spec called `browseModel` without `searchText`, so the browse screenshot
showed the whole table, including the `ENT-TEST-<timestamp>` rows the tap suites had just created.
The test passed when the baseline was written and would have failed on the next run, which is the
worst shape a visual test can have.

A generated `browseModel` call must pin a seeded marker — the realm template uses
`searchText: 'Sample $Object One'` — because a baseline with anything time-dependent in it is not a
baseline. The seed row name now comes from one shared helper, so the seed and the spec cannot drift
apart.

### F-134 — A generated test paged an unbounded table and failed once it grew

> _2026-09-12 · core/blong-kukum · resolved · sha256:57f0c8899348_

The fixture's `widget find` failure had nothing to do with master-detail entities, PK types or the
framework. The generated test did `find({paging: {pageNumber: 1, pageSize: 100}})` and asserted that
the row it had just added was in the result; rows come back in ascending PK order and the table is
never cleaned up, so once it passed 100 rows the new row moved to page 2 and the assertion failed.
`gadget` passed only because its table still held 96 rows — it was racing the same bug.

Two things made this hard to see: the failure is data-dependent, so it reads as flakiness, and the
first database queried was `e2e-realm-kalin`, a stale name from an older scheme, where the real one
is `blong-e2e-kalin`, derived from the suite name passed to `load()`.

A generated test that asserts membership in a `find` result must filter by the unique value it just
created (`filterBy: {name}`), never page an unbounded table.

### F-135 — Moving a module one folder deeper changed its `import.meta.url` depth

> _2026-09-12 · core/blong-kukum · resolved · sha256:38eee092ac2e_

`REALM_TEMPLATE_ROOT` is `../blong-kopi` resolved from the package root, but had to become
`../../blong-kopi` once the module moved into `operations/`. A relative URL built from
`import.meta.url` is depth-sensitive, so every move of the file that computes it has to be checked.

### F-136 — Renaming a binding to `find` collided with a local of the same name

> _2026-09-12 · core/blong-kukum · resolved · sha256:beffcfd40c75_

Renaming a binding to `find`, `get` or `tree` collides with local variables of the same name in
tests: `const find = build(find)` is a self-reference. The local was renamed instead.

### F-184 — component add refuses an existing folder and emits a stray import

> _2026-09-17 · core/blong-kukum · resolved · sha256:248d087fe21d_

Two defects hit while scaffolding the five pages. First, the second component add for a realm fails
because the component folder already exists, so only the first surface scaffolds and the rest
silently do not; worked around by scaffolding each one into its own scratch target and copying the
file. Second, every emitted handler file starts with a line reading import unchanged from the
package, which is not a real import and fails type checking; worked around by deleting the line
after copying. Both are worth fixing in the scaffolder, since the natural way to try it is a second
call.

the stray import is UNCHANGED_MARKER, a deliberate generated marker asserted by engine, scaffold and
operations tests, and scaffold.test.ts scaffolds every primitive kind into one realm with no
failures

### F-294 — The kukum CLI needs a database named after its own realm

> _2026-09-27 · core/blong-kukum · resolved · sha256:3a721228ec52_

kukum is a generator whose CLI is meant to need no server, but bin/kukum.ts loads cliSuite, which
pulls in blong-server's knex adapter, and the dev configuration derives the database name from the
suite: running it from a fresh checkout fails with Unknown database kukum before any primitive is
reached. Creating that database once (blong-dev sql "CREATE DATABASE IF NOT EXISTS kukum") makes the
CLI work and the reported primitives are correct, so the defect is the dependency rather than the
generator. Either the cli intent should not activate the db adapter, or the kukum suite should not
depend on blong-server; demo/blong-cli already declares no blong-server dependency, which is the
shape to copy. The same failure mode is described in the load.ts comment about demo/blong-cli
exiting 1 with Unknown database and test/framework/nscfg failing with ER_BAD_DB_ERROR.

### F-300 — Two generated templates were wrong in ways only the runtime could show

> _2026-09-28 · core/blong-kukum · resolved · sha256:9c1096bb479e_

The storybook descriptor and the model fixture descriptor each emitted code that cannot work.
preview.tsx imported withBlong from storyHelper, which exports page and portal and has no withBlong
(the decorator is the default export of storybook.tsx); main.ts passed a stories option the factory
does not accept, so the option was silently ignored; the story imported a component under
src/components that no generator produces; and the fixture kind used the fixture factory, which is
typed for mock OpenAPI documents and rejects the sample-rows object. All four were invisible because
kukum skips tsc when the target has no node_modules. engine.test.ts now asserts the two-factory
contract on the generated text. Lesson: a generated template needs a content assertion, not just a
file-exists assertion, and the owning skill is the only place that records which import is the real
one.

Fixed: storybook.ts generates the correct main/preview/story, model.ts generates a handler()
fixture, and engine.test.ts asserts both contracts on the generated text.

### F-301 — An end-to-end assertion passed off a stale artifact

> _2026-09-28 · core/blong-kukum · resolved · sha256:e7bb35fcaf2c_

e2e.test.ts read the fixture realm report.json to prove the added entity ran, and that file only
existed because the kopi template shipped its own .ci-report folder, which the scaffolder copied. A
dev blong-dev test run deliberately writes no report, so the assertion was satisfied by another
package artifacts. Excluding .ci-report from the template exposed it; the suite now runs the realm
leg with --report so the tap slice is written by the run being asserted.

Fixed: the realm leg runs blong-dev test --report, so the tap slice is written by the run the
assertions read; the .ci-report and coverage exclusions stay.

### F-552 — The kukum CLI still needs a database named kukum

> _2026-10-17 · core/blong-kukum · resolved · sha256:12e6be75ad60_

F-294 is marked resolved, but running bin/kukum.ts now fails at startup with Unknown database kukum
before any primitive is reached, because the cli suite still pulls in the srv.db knex adapter.
Creating that database locally (CREATE DATABASE IF NOT EXISTS kukum) makes every command work, which
is how this session drove library find and library check. The remaining fix is the one F-294
described: a suite that does not depend on blong-server, or a cli intent that does not activate the
db adapter.

Resolved before this session's check: cli.ts disables the framework realm by its real name
(framework.realms.srv = false), not server. The kukum database was dropped and every command still
runs (primitive find lists the catalogue, library check audits a realm), so the CLI needs no schema
of its own.

### F-596 — A stale fixture baseline reads as four failures and hid its own cause

> _2026-10-25 · core/blong-kukum · resolved · sha256:180c7f465fed_

CI run 634 failed the e2e suite on "the Playwright suite exits 0" and nothing else: the tap test
asserts the nested suite's exit status and keeps its output to itself, so the reason existed only in
a local re-run. Reproduced locally in the same shape. The nested create tests failed on a screenshot
(`e2e-gadget-new-filled.png`, a small layout shift left over from the UI work that never refreshed
these baselines), and because the create test captures before it saves, no record was created — so
the edit tests then found "No rows.", the toolbar's Edit button stayed disabled and they timed out
waiting for `.blong-editor`. One stale baseline reads as four unrelated failures, two of them
timeouts, and the status-only assertion said nothing about any of them.

The baselines were refreshed with the documented `node --run kukum:fixture:update`. A single update
run deletes `*-cleanup-confirm-linux.png`: the cleanup test captures the confirmation only when it
finds a row to delete, and a run that starts from a swept table captures nothing, so Playwright
prunes the baseline as obsolete. Restore those two files and run the update a second time — by then
the first run has created the rows — and the captures land. The edit-test screenshots are stable
across two runs byte for byte, which is what makes them safe to commit.

The test now prints the tail of the nested output when the exit status is non-zero, so the next
failure of this shape names its own cause.

Baselines refreshed with kukum:fixture:update and the nested output is now printed when the exit
status is non-zero.

### F-1040 — Gateway coverage audit collided with conformance fixtures

> _2026-12-23 · core/blong-kukum · resolved · sha256:b2ff05850f67_

The new gateway audit hook runs inside the existing conformance audit loop, so applying capability
coverage to demo packages and the broken/fixture realms made the pre-existing audit tests fail for
methods no seed owns. Fixtures are now skipped by the gateway audit and the conformance walk applies
coverage only to the repository scope (`realm/*` and `core/blong-realm`). The seed grant also had to
special-case `${subject}.dropdown.list` because it is already a dotted action and must not pass
through `tripleName`.

Fixtures are skipped by the gateway audit and the conformance loop applies coverage only to the
realm and core/blong-realm scope; seed dropdown token special-case added.
