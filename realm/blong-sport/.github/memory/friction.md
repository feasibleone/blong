# Frictions — realm/blong-sport

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `realm/blong-sport`; anything cross-cutting belongs in the repository-root
memory.

## Open

### F-579 — sport: model.md and rules.md disagree

> _2026-10-23 · realm/blong-sport · open · sha256:3b039f39e4bf_

The two source documents for the sport realm were written independently. model.md has no sports
category object although rules.md requires categories to come from a classifier, and rules.md
requires three separate records for qualification, quota and right of participation where model.md
describes one object with a quota field. Both cost a clarification round before the schema could be
planned; treat any future model.md change as a candidate for the same comparison.

### F-580 — sport: teams and rosters are deferred

> _2026-10-23 · realm/blong-sport · open · sha256:0b674f7b9183_

Team participation is not modelled in this POC. participation.teamName and
qualification.quotaRecipientKind carry the individual, partner and team cases, and rules.md VII.5
asks for a link to the team and its composition. The follow-up is a sport.team resource plus a
roster table with from and to dates; do not add team members ad hoc to a participation row in the
meantime.

### F-581 — sport: party test seeds require the gateway realm

> _2026-10-23 · realm/blong-sport · open · sha256:f8e6af4273b7_

Attaching blong-party brings its meta/dbTest ACL-matrix seeds, and those grant a gateway application
its scope. In a suite without the gateway realm the merge handler is missing, the call falls through
to a generic merge, and the boot dies with rows.map is not a function on the bundle object. Attach
gateway wherever party is attached.

### F-583 — sport: custom CRUD must encode binary ids

> _2026-10-23 · realm/blong-sport · open · sha256:6f8dedc25474_

A hand-written find or get returns raw knex rows, so binary(16) columns reach the client as Buffer
objects and match nothing; the generic CRUD runs prepareResultRows for exactly this reason. Every
value crossing a binary column must also be decoded from base64 on the way in. Both directions live
in adapter/db/profile.ts.

### F-584 — sport: seed names, exit flag and uuid marker

> _2026-10-23 · realm/blong-sport · open · sha256:849eb926274d_

A seed asset is dispatched by its file name, so 0-sportTypeMerge.yaml asks for a sport.type table
and fails; it must be 0-coreTypeMerge.yaml. The blong exit flag does not stop the watch process, so
a boot check needs timeout plus a grep of the log. kukum is not on PATH here; run node
core/blong-kukum/bin/kukum.ts. partyPersonAdd inserts no id unless the payload carries the literal
uuid marker.

### F-586 — A custom get must answer the object root, and delete needs refresh

> _2026-10-23 · realm/blong-sport · open · sha256:c52475b40776_

Three traps cost a full Playwright cycle each. A hand-written get that returns a bare row leaves the
edit form empty and the helper dies on waitForFormData, because the editor loadAction reads the
object root; the payload is {object: row} with each detail list as a sibling, which is what the
generic get builds. A capability names the dotted method, never the handler name, or every call
answers 403 and the seed reads as if it were ignored. A delete toolbar entry without refresh deletes
the row in the database and leaves it on the screen, so cleanup waits ten seconds for a count that
never drops; the generic remove also reads its key at the top level of the payload, so a nested
{person: {personId}} call is refused as a missing key.

### F-587 — A shared test marker and duplicate titles both stop the suite

> _2026-10-23 · realm/blong-sport · open · sha256:54bbc071c382_

Two spec-level traps cost a full suite cycle each. A cleanup that searches a short marker such as
ENT-PLAY also matches the rows another spec created in the same run, and deleting their athlete is
then refused by the participation foreign key; each spec needs its own prefix, and the cleanups must
run dependents first. Playwright also rejects a duplicated test title outright, so registering the
same cleanupModel twice in one describe fails the whole file before any test runs. A screenshot
baseline that a spec has not written yet fails that spec, so the first pass over a new spec has to
run with update-snapshots.

### F-612 — The migration job cannot create the database it must connect to

> _2026-10-27 · realm/blong-sport · open · sha256:0d02ca1163b3_

The plan said the seed or migration job creates the blong-sport database, so the MySQL init script
created only the user and grant. The first deploy proved the opposite: the deployed process and the
migration Job connect with database: blong-sport, and MySQL answers ER_BAD_DB_ERROR Unknown database
before the upgrade code can run. The database has to exist first. The fix is CREATE DATABASE IF NOT
EXISTS in the init script and once on the running MySQL; a suite that wants the seed job to create
its schema has to name a database that already exists or the adapter would have to connect without
one.

### F-634 — A child namespace is not a config key, and excess checking hides it

> _2026-10-29 · realm/blong-sport · open · sha256:187b1076cd24_

Config typed itself from the entry validation schema, so ui — a namespace the entry only names as a
child — was an unknown property, and the integration block that reaches into ui.portal.testHook
would not compile. The default block had the same key and no error, because a block that names at
least one declared key (sport) escapes the excess property check entirely, so the file looked
half-valid and the failure appeared wherever a block was new. Declaring ui and feedback in the
validation schema fixes both and follows blong-gateway, which does exactly that; the sibling idiom
of casting the block as never hides a misspelt key instead of typing it.

### F-692 — Baselines depend on the account's stored language

> _2026-11-06 · realm/blong-sport · open · sha256:074eb9382874_

Re-capturing the sport baselines with a plain --update-snapshots=all produced a mixed-language set:
the people, records and relationships pictures came out Bulgarian while portal and others stayed
English, and a later verification run then failed 29 specs on a one-percent pixel diff. The cause is
not a spec but the database: the UI language comes from the signed-in account's stored
preferredLanguage, so every baseline depends on what the dev database holds for testAdmin. Files run
in parallel by default, and the Bulgarian spec activates bg while other files are capturing on the
same account, so whichever file is mid-flight can be captured in the other language. Two lessons:
capture baselines with --workers=1, and treat a mass screenshot failure that differs by about one
percent as a language or font change rather than a layout change - the diff image shows every label
doubled, which is the signature.

### F-693 — Baseline recapture after a cleanup change takes two capture passes

> _2026-11-06 · realm/blong-sport · open · sha256:f80459fac212_

A `cleanupModel` change cannot be validated and captured in one run. The confirmation picture is
taken on the first delete of the cleanup test, which runs before any create — so on the run that
first applies a new cleanup, the picture shows every leftover the previous runs accumulated, and
`--update-snapshots=all` writes that count into the baseline. The next run then has one row and
fails, which is how the extra rows reached CI from a green local run.

The procedure that works is two capture runs and a third that verifies: the first applies the new
cleanups and empties the table, the second captures each confirmation with a single row (the one the
first run created), and the third runs without `--update-snapshots` to prove neither the leftovers
nor the sweeps move a pixel. Each pass is about four minutes with `--workers=1`.

A second trap sits under the first: a realm whose remove handler leaves the party or resource row
behind produces leftovers that no cleanup can see, so the counts grow while every cleanup test stays
green — see the todo beside this entry.

### F-701 — A seed cannot bind a binary foreign key as base64

> _2026-11-07 · realm/blong-sport · open · sha256:0373f918d927_

A production seed cannot bind a foreign key as the base64 text a browser sends. The generic merge
converts a string for a binary(16) column only through the adapter's binary-column map, and that map
is discovered by discoverBinaryColumns in the same ready() block but after the seed phase runs, so
on a fresh connection the value is bound as text and MySQL answers ER_DATA_TOO_LONG for sportId. A
seed that resolves a name to an id must pass the id as a Buffer — seedReference returns Buffers for
exactly this reason. The failure is loud but points at the column, not at the referencing row, and
the whole bulk insert rolls back, so the first symptom is a boot that dies with no rows written.

### F-702 — A spec that assumed an empty table broke when a seed filled it

> _2026-11-07 · realm/blong-sport · open · sha256:6ef06dd1a9f9_

A Playwright spec that reads a table with no seed behind it passes in dev and breaks the day the
table gets seeded. clubFilter.play.ts asserted its created club was on the first page of the club
browse, which held only the rows earlier specs had made; the register seed then added 99 real
Bulgarian clubs, the created Latin name fell to a later page, and the spec failed on its
precondition rather than on the filter it tests. The fix is to have the spec find its row through
the filter it is exercising, and to assert the table is not empty instead of asserting one
particular row is visible. Recapturing baselines is the moment to look for these: the update run
reported the failure beside 134 passes, and it is easy to read a mostly-green run as green.

### F-705 — Driving this realm's UI needs the microservice intent and a gateway port

> _2026-11-07 · realm/blong-sport · open · sha256:c81d3c56b447_

Driving the realm's UI by hand needs two processes, and the documented half is not obvious. The
browser script alone (`npm run dev`, vite on 5173) is not enough: it proxies `/rpc` to
`http://localhost:8080`, or to `PLAYWRIGHT_BACKEND_PORT`, and `blong ./index.ts dev` does not listen
there. The dev intent alone leaves the gateway on a random port, so every login answers 404 and it
reads as a broken app rather than a missing flag. What works is the pair the Playwright config
starts: the blong entry with the microservice, integration, dev and playwright intents plus a fixed
`--gateway.port` and the matching `--resolution.portGateway`, beside `npm run dev`. The login form
also animates, so Playwright's `click()` waits for stability forever; `click({force: true})` is what
gets past it.

### F-741 — menuClick is silently tolerant, and a single-test spec sees an empty portal menu

> _2026-11-14 · realm/blong-sport · open · sha256:6481e2112ea3_

`Portal.menuClick` swallows a missing menu item (`#guard` around the click, tolerant waits), so a
page that never opens is not reported where it happens: the test continues to an assertion half a
minute later and fails as `.blong-asset__current` or `getByTestId('browse-search')` never appearing.
In the sport suite a single-test spec file saw **zero** `[data-testid^="portal-menu-"]` nodes even
after the `data-portal-config="merged"` marker, while the same `menuClick('sport.document.browse')`
works in `records.play.ts` — sixteen tests sharing one page. The unresolved difference is
file-level, not per-assertion, and it is where the next attempt at T-683 should start: count the
menu testids in a one-test file and compare with the same count inside `records.play.ts`, before
writing any spec that depends on `menuClick`.

### F-743 — A carried-over editor tab and a find that answers an array

> _2026-11-15 · realm/blong-sport · open · sha256:41210f7ae543_

Two traps cost a long afternoon on the sport document spec. First, a spec that creates a record and
then opens it again drives a page holding **two editors**: the create tab stays mounted behind the
browse tab, so `portal.save()` and every `getByTestId` on the form hit a strict-mode violation or
the stale instance — `tabsCloseAll()` between the steps is what makes one record have one editor.
Second, `sport.document.find` answers a **plain array**, not `{document: [...]}` as `blob.blob.find`
does, so a purge written from the other realms' shape iterated nothing and reported success; the
leftovers then made every screenshot of the register differ. Both were found by reading the actual
screenshot rather than the error text: the mismatch said "screenshot differs", and the picture
showed two rows where the baseline had one.

### F-993 — A shared declaration in meta/model logs a watch error

> _2026-12-18 · realm/blong-sport · open · sha256:0e083e36f042_

A named-export declaration module placed beside the model handlers in
`realm/blong-sport/meta/model/` (`sportAthleteDetails.ts`) is ignored on initial load as a shared
module, but the watch loader logs
`error loading ... probably a generic source code was put in a handler group folder` because every
file in a handler group is expected to default-export a framework primitive. The error is benign
while the module stays a named import; moving shared declarations out of a scanned handler group
folder would silence it.

### F-1008 — The athlete edit procedure error surfaces as a startup error from the tap negative test

> _2026-12-20 · realm/blong-sport · open · sha256:23fd0657bdeb_

Starting the sport server runs the watch test groups, so test.multi.crud's negative cases ran on
boot. The added participation row missing sportId reached the generated procedure and MySQL answered
Column 'sportId' cannot be null, which showed up as a startup error even though the test asserted
the rejection. The generated gateway validation rejects the same payload, but the tap test calls
handlers in-process and the profile helper had its own envelope normaliser with no required-column
check. The profile helper also threw procedure failure rows as plain Error instead of the typed
knex.procedure error the generic adapter uses, so the rejection could not be declared expected.
Fixed by checking added rows against the table schema required columns in profile.ts, typing the
envelope errors as sport.invalidDetail, mapping procedure failure rows to knex.procedure, and
passing expect in the test's negative calls.

## Resolved

### F-582 — sport: table order is dependency order

> _2026-10-23 · realm/blong-sport · resolved · sha256:583bca116688_

The constraint pass walks schema.tables in order, so a table listed before the table its foreign key
names fails with Missing index for constraint in the referenced table and no primary key is applied.
Listing the classifiers first and the profiles after them fixed it; the dev database had to be
dropped because the partial sync left tables without keys.

The schema sync now orders by the declaring realm's rank in the suite's children and then by the
realm-local number, so a suite order that lists a dependency late warns instead of failing the
constraint pass.

### F-585 — An overridden CRUD handler cannot delegate to the generic one

> _2026-10-23 · realm/blong-sport · resolved · sha256:478eab9dc337_

Overriding sport.conferral.add to stamp recipientKind from core_resource is impossible: the override
replaces the method it would call, and there is no way to reach the generic implementation under the
same name. The model therefore keeps recipientKind as an operator select. A pre-write hook (or a
distinct method name for the generic path) would let the derivation live in code as the model asked.

Resolved: an override reaches the generic CRUD through super.exec on the prototype chain, as
blong-access does for its ACL handlers. The kind is derived in sportConferralAdd/Edit.

### F-616 — A JSON import attribute is lost by tap's TypeScript loader

> _2026-10-27 · realm/blong-sport · resolved · sha256:88d21988f09b_

A JSON import attribute does not survive tap's TypeScript loader.
`import pkg from './package.json' with {type: 'json'}` at the top of a suite entry is green under
plain `node` (type stripping honours it) and kills the tap child with `ERR_IMPORT_ATTRIBUTE_MISSING`
— the report says only `1..0 # no tests found`, `test process exited with code 1`, and the child's
stderr is not in the artifact. `realm/blong-sport/index.ts` gained that import for
`kustomize.deploy.suite.version`, and the package's tap leg went from 172 passing tests to none
while every other package stayed green, because no other package's `index.test.ts` statically
imports an entry that reads its package.json. Use
`createRequire(import.meta.url)('./package.json')`, which is what the loader itself does for the
same file; to see the real error, run
`npx tap <file> --coverage-report=none --allow-incomplete-coverage` in the package, because the
runner's record keeps the exit code and drops the reason.

Resolved by removing the read: the sport entry no longer imports package.json at all, because the
suite version now comes from the manifest through describe().pkg (D-646). The trap is still real for
any entry that does import one under tap.

### F-681 — An empty table is not proof the filter ran

> _2026-11-03 · realm/blong-sport · resolved · sha256:6991bc02dd49_

`clubFilter.play.ts` asserted `No rows.` after filtering by a name no club can have, and then that
the list came back. On a fresh database the first half passes because the table is empty before the
filter is even typed, and the second half fails — there is no club to come back. It passed in dev
only because `organisations.play.ts` (`ENT-PLAY-CL-01 Club`) and `relationships.play.ts`
(`ENT-PLAY-RL Club`) had run in the same database, and CI starts one that nothing seeds: the realm
carries no club seed, and `meta/dbTest` seeds a document and nothing else.

The spec now owns its row: `cleanupModel` for its `ENT-PLAY-CF` marker, then `createAndEditModel`
with `quiet` because the create is a prerequisite rather than a page to picture, then the filter
assertion — beginning with the created row being visible, which turns an empty table into a failed
precondition instead of a pass. `quiet` belongs on the cleanup as well: its default capture policy
pictures the first delete confirmation, so a spec that takes no screenshots still wrote a baseline
into a directory nothing compared. Verified against a scratch database
(`--srv.db.knex.connection.database=blong-sport-citest`) that has no clubs: cleanup, create and
filter pass, twice in a row, the row lands in the scratch database, and no snapshot directory is
created.

The first attempt at that verification was wrong in a way worth remembering: port 8080 was still
held by a leftover watcher, so the override backend died with `EADDRINUSE` _after_ seeding its own
database, and the runs silently spoke to the old server and the dev database — the result looked
green for the wrong reason. Confirm the port is your process (`ss -tlnp | grep ':8080'`) and check
where the row landed before believing a run used the database it was given.

### F-732 — The sport nomenclature test fails on a database a previous run wrote

> _2026-11-14 · realm/blong-sport · resolved · sha256:dc30988d1933_

`blong-dev test` in `realm/blong-sport` fails `test.nomenclature` → `seedRegister` with "the sport
`SEED<stamp> Sport` was resolved" even on a tree without the change under test — verified by moving
the new handler and test group aside and re-running. The cause is the test database: every run
leaves a sport behind, all of them carrying the code `SDS`, and the register merge does not resolve
`sport: <name>` to the row the same test just wrote. A run therefore passes on a fresh database and
fails on the second one, which makes an unrelated change look like a regression. What would settle
it: teach `sportRegisterMerge` to resolve a classifier by name (the name is unique per run and the
code is not), or give the nomenclature test a code of its own per run.

The resolver was never at fault: `seedReference` matches `core_resource.resourceName`, which is the
unique per-run name. The test was: it found the athlete by surname alone (`Спортист`), and every run
of the group leaves one behind, so a reused database made it compare an older athlete's
`primarySportId` with the sport just seeded. It now filters by the run's own `middleName` stamp as
well, and the suite is 17/17 twice in a row on the same database.

### F-742 — The shared fixture's page is not the portal's page

> _2026-11-14 · realm/blong-sport · resolved · sha256:0d3f9b3ca518_

`@feasibleone/blong-browser/playwright/shared` keeps one signed-in page per worker and hands the
test only `portal`; it does **not** override Playwright's `page` fixture, which stays a blank tab of
its own. A spec that imports the shared object and then drives `page` therefore asserts against an
empty document: `expect(portal.page.locator('.blong-portal-menubar')).toBeVisible()` passes, and
every later `page.getByTestId(…)` waits out the whole test timeout for an element the _real_ page is
showing. The per-test fixture from `@feasibleone/blong-browser/playwright` has no such gap, because
there `portal` wraps the test's own page — so the same spec body works with one import and hangs
with the other. Write `const page = portal.page` after importing `shared`, or address `portal.page`
throughout; the sport document spec spent three runs on this.

The diagnosis was right: the spec had been driving Playwright's blank page. With portal.page the
menu, the form and the upload all worked, and the remaining block is the model's UI delete (recorded
in T-683).

### F-972 — A disabled Save is either an unchanged value or an unblurred number field

> _2026-12-15 · realm/blong-sport · resolved · sha256:9ad6418bc15b_

The Playwright spec first read 7 already left in the dev sport config from an earlier partial run,
so filling 7 again never made the form dirty and editor-save stayed disabled. After reloading,
filling the field also needed a blur via press Tab because PrimeReact InputNumber commits on blur
and clicking a disabled Save does not blur it. The spec now picks a target different from the loaded
value and blurs after both edits.

Spec now chooses a target different from the loaded value and blurs both edits; cd realm/blong-sport
&& blong-dev playwright test/config.play.ts passes.

### F-987 — The sport tests need the k3d database port started

> _2026-12-18 · realm/blong-sport · resolved · sha256:d9dcbda3912d_

The first sport blong-dev test and dev start died with ECONNREFUSED 127.0.0.1:3306 because the k3d
cluster was stopped. k3d cluster start dev-cluster exposed the integration MySQL port, after which
sport blong-dev test passed and a dev run answered browser.config.get with the expected deployment
document.

Resolved by starting the k3d dev cluster; sport tests and dev server then ran and passed.

### F-989 — Manual gateway validation must accept null detail fields

> _2026-12-18 · realm/blong-sport · resolved · sha256:6f34749b463e_

TypeBox optional strings reject null, and real participation rows carry null for optional fields
such as disciplineId, partnerName and participationNote. The manual phase-1 athlete validations use
optional nullable unions so edited rows validated by the gateway pass through.

Manual athlete gateway validations allow optional null fields in participation rows.
