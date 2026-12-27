# Frictions — tools/blong-dev

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `tools/blong-dev`; anything cross-cutting belongs in the repository-root
memory.

## Open

### F-001 — Rewriting a whole file is only safe when fences are tracked

> _2026-09-15 · tools/blong-dev · open · sha256:2f72a92e660c_

The first version of the blank-line handling collapsed runs inside fenced code blocks, which
silently changes a sample that contains a blank line. The wrapper now tracks fences, and leaves
tables, headings, the meta line and HTML comments alone. Lesson: a formatter that rewrites a file
has to model the syntax it must preserve, not only the syntax it changes.

### F-002 — A move between two root areas deleted the entry

> _2026-09-15 · tools/blong-dev · open · sha256:e176e78726ec_

move read the target file, inserted the entry, then removed it from the source read taken earlier.
When both areas live in the same file (cross-cutting to ci) those were the same document: the entry
was written twice and then removed once, so it vanished. Found by smoke testing the verbs in a
scratch workspace rather than by the unit tests, which each covered one operation in isolation. The
fix edits the meta line in place when the target is the same file.

### F-003 — A second write to the same file overwrote the first batch

> _2026-09-15 · tools/blong-dev · open · sha256:dd270b5190f0_

migrate grouped work by area, but every root area (cross-cutting, ci, docs) lives in the same root
document: the second area rebuilt the document from the skeleton and wrote it over the first batch,
silently dropping 18 entries. Group by target file, keep one document per file, write once.

### F-004 — A stale line range spliced items into the index block

> _2026-09-15 · tools/blong-dev · open · sha256:6391f1fe9ae0_

ensureManualSection returned the section parsed before refreshIndex moved the file, so
addManualItems spliced the 32 migrated manual items inside the index block; the next refresh
replaced that range and the items were gone, with no error. Re-read the structure after the refresh:
any line range from parseDoc is invalidated by a refresh.

### F-081 — The blong-dev package has no ci-test script and no eslint config

> _2026-09-12 · tools/blong-dev · open · sha256:c4b4ce7b401a_

`tools/blong-dev` has no `ci-test` script, so `npm run ci-test` there errors, and it has no eslint
config either, so `blong-dev lint` prints two check marks instead of three. Both are normal for this
package: neither is a failure, and neither should be "fixed" as part of an unrelated change.

### F-130 — `tap`'s positional globs bypass its own `exclude` rules

> _2026-09-12 · tools/blong-dev · open · sha256:49105b829575_

`blong-dev test` passes `'*.test.ts' '**/*.test.ts'` as positional test files, and tap then ignores
both its default excludes (folders named `dist`, `fixture`, `fixtures`) and an explicit
`--exclude=…`, so a package's generated fixture directory runs as part of the package suite.

Four things were tried before accepting that: `--exclude` after the globs, `--exclude` before them,
a negated glob (`'!test/fixture/**'`), and dropping the globs entirely. Dropping them works, but
tap's default `include` then also picks up Playwright specs and layer files that merely live under
`test/`.

Fixing it properly means `blong-dev test` honoring a package-level tap config instead of hard-coding
globs — a shared-tool change with repo-wide blast radius.

### F-201 — A comma in a memory title is silently rejected

> _2026-09-19 · tools/blong-dev · open · sha256:162e2e8427e0_

blong-dev memory add decision --title with a comma in it prints the command usage instead of an
error naming the bad value, so the entry is simply not written and nothing says why. Cost two
attempts here; the body may contain commas, the title may not. A title with a comma should either be
taken literally or refused with a message that names it.

### F-217 — memory add rejects a colon in the title, and says nothing useful about it

> _2026-09-21 · tools/blong-dev · open · sha256:3dad9f5637f8_

A title containing a colon - "A condition that had always been an object: fixing it..." - makes
`blong-dev memory add` print the whole memory usage block instead of an error, so the entry is
simply not written and the reason is not stated. It cost two attempts to spot, because the same body
text with a colon-free title is accepted and the `add` verb takes no `--body-file`, so the first fix
attempt was invalid for a second reason. Worth either quoting the offending argument or rejecting it
by name.

### F-263 — tap cannot write its raw stream to /dev/stdout through a pipe

> _2026-09-26 · tools/blong-dev · open · sha256:b07e852f6fc6_

Telling tap to write its raw TAP stream to `/dev/stdout` and relaying that stream works only when
the stdout of the process that spawned tap is a regular file. As the child of a Node process it is a
pipe, and tap opens the output path for truncation, which fails with a no-such-device error. The
same invocation succeeds from a shell with a redirect, which is what makes the trap easy to walk
into: the experiment passes and the code does not.

What works instead is the follower now in the runner: tap writes the stream to `tap.raw.tap` and
`blong-dev` reads whatever is new from that file on a short interval, echoing it in a watched run
and stopping when the run does. Nothing is buffered, a file that does not exist yet is not an error,
and a tap that buffers its own output is simply echoed at the end.

### F-266 — A tap run has one reporter, which cost four attempts to work around

> _2026-09-26 · tools/blong-dev · open · sha256:f9406d863803_

Wanting both a live run and a machine report from one `tap` invocation cost several attempts, and
each one failed for a different reason worth remembering.

`TAP=1` does give the raw TAP on stdout while a reporter is configured, but it also overrides the
reporter: the json file is never written, so it cannot be combined with `--reporter-file`.

`--output-file` makes tap echo the child's stream twice on stdout, once as the reporter renders it
and once as the raw TAP it writes, so a watched run cannot keep that artifact that way.

`tap replay` does render a stream back into a report, and it reads that stream on stdin, which makes
it the one way to have both — but only if the stream handed to it is the run that just happened.
Replaying what tap recorded instead replayed whatever recording was newest, which included entries
whose files were already gone and turned a green run red with an error about a missing `.tap` file.

The shape that survived is the simple one: a run is either watched or captured, and the report
belongs to the captured run.

### F-267 — Two Allure producers cannot share one results directory

> _2026-09-26 · tools/blong-dev · open · sha256:812ccc1778ba_

An Allure session clears the results directory it writes to, which is fine for one producer and
quietly wrong for two. Pointing the handler-test runner at the directory the browser reporter
already uses would have made the published report depend on which of them ran last:
`realm/blong-access` runs `blong-dev test` and then `blong-dev playwright` in one test script, so
the browser results would have won every time and the handler tests would have vanished from the
report without an error.

Worth remembering for the next producer: the name of that directory is now the only thing separating
two reports, and it belongs in `ALLURE_RESULTS_DIRS` beside the merge.

### F-273 — Joining a report failure to the history by name

> _2026-09-26 · tools/blong-dev · open · sha256:d2dae9dedbc3_

Attributing each failing test to the base branch needed a join between two files that share no key:
the report entry has a name and the history record has a fullName, Allure's result id turned out to
change between runs of the same test, and the two producers do not share a separator (the browser
leg writes file › suite › title, the handler leg realm.collection.group.step). The effort went into
discovering all of that by hand, and the lesson is to measure the data before designing the key: two
throw-away scripts over .github/history.jsonl showed that only 10 of 302 tests are unreachable by
bare name and that id is useless as an identity, which turned a speculative plan to plumb historyId
through every runner into the small normalisation that shipped. The second lesson is that the
harness fixture is the only place the rendered report is asserted, so a new stat cannot be asserted
until the fixture carries data for it — the fixture is written first, and its expectations are
copied from a real report:local run rather than guessed.

### F-280 — CI=1 locally stops at a sudo prompt from playwright install --with-deps

> _2026-09-26 · tools/blong-dev · open · sha256:de454e9a7b66_

Running the suite with `CI=1` locally makes `blong-dev playwright` run
`playwright install --with-deps`, which shells out to the system package manager and stops the run
at a `[sudo] password` prompt that nothing in an agent session can answer. The flag that disables it
already exists — `PLAYWRIGHT_SKIP_INSTALL=1`, which the CI workflow sets for the same reason
(parallel package-manager lock contention) — so a local run that has to look like CI should start as
`CI=1 PLAYWRIGHT_SKIP_INSTALL=1 <command>`. Cost: two runs of `blong-dev test` in a package whose
e2e leg runs a fixture's playwright command, both abandoned at the prompt before any evidence was
collected, plus a detour looking for the sudo in the package's own scripts, where it does not
appear.

### F-314 — A timed-out suite leaves its dev server holding the port

> _2026-09-29 · tools/blong-dev · open · sha256:64829dde6ae3_

When a Playwright or tap run is cut off by a timeout, the dev server it started keeps listening: the
next run that needs the same port fails with an address-already-in-use error, and in this session
that showed up as three failures in core/blong-gogo's graceful-shutdown spawn test rather than as a
port problem — the spawned CLI could not bind 8080 because a blong dev server from an earlier
aborted run still had it. Check the port before reading a spawn-test failure as a code failure, and
prefer a suite that owns its ports over one that competes for the defaults.

The spawn test in `core/blong-gogo` no longer serves on a fixed port (it asks the OS for one and
waits for the readiness line before sending SIGTERM), so this trap can no longer show up as a failed
graceful shutdown — which is what it looked like in builds 618 and 619 (@@F-528). The trap itself
stands for every other suite: an aborted run leaves its server holding the default port.

### F-317 — The format pass re-wrapped the user's own Manual list

> _2026-09-29 · tools/blong-dev · open · sha256:420a9750366e_

The format pass re-wrapped the user's own ## Manual list in the root todo.md into one run-on
paragraph. The checker exempts that section, because it is the user's and not the tool's, but the
formatter re-rendered the whole document and knew nothing about sections - so the one command
documented as safe to run anywhere tidied the one thing the house rules say agents never touch, and
the damage is silent (it reads as prose and passes check). formatLines now treats ## Manual as
verbatim to the next heading, with a test. The lesson is wider than this section: a re-render must
carry every exemption the checker applies, or the gate and the writer disagree about what is owned -
the same shape as the format rules, where the wrapper produced what the checker rejected.

### F-324 — Node type stripping rejects TS parameter properties

> _2026-09-30 · tools/blong-dev · open · sha256:1d1e8cd7fdb9_

`constructor(readonly url: string)` type-checks under `tsc --noEmit` and runs under tap, which
compiles with swc, but the CLI died with `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX` the first time the new
module was loaded: Node runs these sources in strip-only mode, where a parameter property is
unsupported syntax rather than something it can erase. Declare the fields and assign them in the
constructor body instead — and run the binary once after adding a module, because a green test suite
does not prove the module loads.

### F-325 — A cached stats read made a finished ingest look stuck

> _2026-09-30 · tools/blong-dev · open · sha256:829678adee73_

`GET /v1/default/banks/{bank}/stats` is cached for 60 seconds, and it reported
`pending_operations: 2` with `total_documents: 0` for half a minute after the worker log had already
printed STREAMING RETAIN COMPLETE — so a working ingest read as a hang, and the first instinct was
to debug the CLI. Add `?refresh=true` before concluding an operation is stuck, and check the
operations list, which is not cached. The same trap applies to the rendered output: the similarity
the CLI prints comes from `scores.semantic`, because `scores.final` is not comparable between
queries and a clearly relevant match ranks first at `0.0006`.

### F-326 — A bank can hold a fraction of the tree and still read as healthy

> _2026-09-30 · tools/blong-dev · open · sha256:61af45f10628_

While building the embedding benchmark the bank reported 54 documents, 0 pending and 0 failed
operations — a state that reads as a working index. The tree holds 591 entries, and only 4 of the
benchmark's 36 targets were in it. Nothing compares the two: `blong-dev memory index --semantic`
reports on what it sent ("591 of 591 entries ingested"), never on what the bank holds, and
`memory search` answers out of whatever is there. The first benchmark pass was therefore a read of a
partial corpus that looked like a complete one, and only an intersection against
`memory list --json` exposed it. Printing the bank's own document count next to the backfill's total
would have made the gap visible in the first line of output.

### F-336 — A markdownlint rule id with three segments was read as no diagnostic

> _2026-10-01 · tools/blong-dev · open · sha256:452d44f4cb09_

Probing that fix with a file whose first line was prose printed a green tick and exited 1:
parseMarkdownlint matched `MD\d+/[\w-]+`, which expects exactly two segments, while markdownlint
reports MD041/first-line-heading/first-line-h1. The diagnostic was dropped while the tool's exit
code still failed the run, which is the worst combination — a pass that is not one, and one that had
been hiding real findings for as long as the tool has emitted multi-segment ids. Lesson: when a
parser reads a third-party tool's output, feed it a line the tool actually printed rather than a
hand-written one, and treat a non-zero exit with no parsed diagnostics as a parser bug.

### F-337 — The bank listing lagged the queued backfill

> _2026-10-01 · tools/blong-dev · open · sha256:a02f7e6beff3_

The first live index --semantic --sources docs,skill --stats reported "bank holds 0 document(s) of
this source, tree holds 128" immediately after ingesting 128, because the write hook queues
ingestion (async: true) and the listing ran before the server had stored anything. The repair path
now waits, through retain(..., {wait: true}), which is what makes the coverage line a fact rather
than a guess. A second defect fell out of the same probe: the listing loop advanced by the page size
it asked for rather than the size it received, so a server that caps a page below the limit would be
asked for offsets it can never reach. Lesson: a check that reads a store right after writing it has
to know whether the write was queued, and a paging loop must advance by what came back.

### F-383 — memory show --json gives the body as lines, and printing them writes a list

> _2026-10-05 · tools/blong-dev · open · sha256:b32465c582c6_

Piping the JSON body of an entry into python3 -c print writes a Python list literal into the
markdown file, and the damage is quiet: memory check reports zero errors, because the shape it
validates is a wrapped paragraph with a stray quote in it, while the package's own lint fails on the
line with markdown/no-missing-label-refs pointing at a label that is the whole body. Use the CLI's
own flags for a body (a heredoc into memory edit --body-file), never a round trip through the JSON,
and lint the package whose memory file was touched rather than the repository root alone.

### F-386 — docs check needs a broker and fails without one

> _2026-10-06 · tools/blong-dev · open · sha256:4b00b3a395e9_

blong-dev docs check runs each generated artefact's generator, and realm.observed-flows failed with
broker transport failure (code -195) because the log/broker server is not running, so the check
exits non-zero before it reaches a verdict on anything else. Nothing in the message names the
missing dependency, so the failure reads like a documentation problem: say which service the
generator needs, and do not treat a failure on that artefact as a docs regression.

### F-401 — A todo's premise can be stale; the code is the premise

> _2026-10-06 · tools/blong-dev · open · sha256:fa9f2df70da9_

The todo was written when the id counter ran per memory file, so a bare id could name two entries.
By the time it was implemented, highestId already scans every file and nextId allocates one number
across the workspace, so the collision the todo described no longer happens from ordinary adds. The
first version of the fixtures was written to the todo rather than to the code - two adds in two
packages, expecting two `T-001`s - and the tests failed, not because the resolution was wrong but
because the setup produced `T-001` and `T-002`. A duplicate now only arrives from a pinned --id, a
batch import, or a migration, and the fixtures had to build that state explicitly. Lesson: read the
allocation code before writing a fixture that assumes a collision, and check a todo's premise
against the source before implementing it.

### F-408 — glossary export collides with memory removeEntry

> _2026-10-07 · tools/blong-dev · open · sha256:60320f244e5f_

Re-exporting the new glossary module with `export * from ./glossary/glossaryDoc.ts` in
`tools/blong-dev/src/index.ts` failed tsc with TS2308: `removeEntry` is already exported by
`memory/memoryEdit.ts`. Renamed the glossary functions to `addTerm`, `removeTerm`, `findTerm`,
`renderTerm` and `sortTerms` (clearer anyway, the glossary unit is a term) with the rename-symbol
tool, which updated the command and both test files. Lesson: with many `export *` from one index,
check the exported names of a new module against the existing ones before wiring it in, and give
domain functions a domain word to avoid the collision.

### F-510 — Positional regex groups silently mis-mapped the @@ grammar

> _2026-10-13 · tools/blong-dev · open · sha256:d25a26691325_

The @@ token grammar had six capture groups — id, doc tier, doc name, doc anchor, skill name, skill
anchor — but targetOf destructured five by position, so the page name landed in the anchor slot and
the skill name was dropped. The CLI unit test failed three assertions and the editor showed "No such
doc" and no skill link; the failing test output was briefly mistaken for coverage noise. Named
groups remove the counting: the names are the contract, and a mismatch is a compile error rather
than a runtime swap. Count positional groups only against the regex in front of you, never from
memory.

### F-512 — A link rewrite refused in silence: the column pointed at the bracket

> _2026-10-13 · tools/blong-dev · open · sha256:a3b900ba04d4_

`refs --fix-anchors` rewrote nothing for a markdown link and reported it only as "0 anchor(s)
rewritten". Two causes, both worth knowing before the next attempt. A link site's column came from
the regex match, which starts at the closing bracket, so the guard that verifies the text at line
and column before writing always refused — the guard was right to refuse, and it is what kept a
half-matched write off the line. And `refs` reads links only when the citing file is in one of the
three corpora, so a probe placed outside docs, skills or memory is invisible to the command, which
makes a working feature look broken. Fixed by pointing the column at the href. Related: a pluralised
heading is an edit distance of three, not one, so a renamed heading is reported rather than guessed
at — keep fixtures typo-shaped when testing `nearestAnchor`.

### F-515 — A prune wrote a ledger heading the file's own check rejects

> _2026-10-13 · tools/blong-dev · open · sha256:4699cae45de2_

`memory prune` created the `## Retired` section and put the ledger line directly under the heading,
so the file it wrote failed `memory check` with MD022 and MD032: an empty section ends at its
heading, and the item was spliced at `end + 1`. Fixed by `spaceSectionHeadings`, called from
`retireEntry` so the shape is no longer written and from `canonicalise` so `memory format` repairs a
file already written. The sweep found it while doing its own work, which is the lesson: a tool that
fails its own gate is the first thing that gate should be pointed at.

### F-516 — An untracked file is invisible to the reference linter

> _2026-10-13 · tools/blong-dev · open · sha256:41f1ec77ba61_

The default scan reads git ls-files, so a new file is not checked until it is staged, and its errors
then appear in a change that did not touch it: three fixtures in memoryReference.test.ts were
reported as unresolvable references the moment the file reached the index, long after they were
written. The sanctioned fix is the opt-out marker, but it only counts within the first eight lines,
so a marker written into a longer header fails in silence — the first attempt put it on line twelve
and the linter went on complaining. Two improvements would remove the trap: the scan could say how
many untracked files it skipped, and test files could be excluded the way cspell already excludes
them, because a test that exercises the linter necessarily carries ids that cannot resolve.

### F-533 — A full local run can lose one test file

> _2026-10-15 · tools/blong-dev · open · sha256:95b3bb36f940_

A full local run of the package's suite reported 989 passed and 1 failed out of 990, the failure
being `src/report/reportTypes.test.ts` with tap's message "test process exited with code unknown"
and no line. The count is the clue: 1016 is the suite's size, the dead file holds 27 tests, and 990
is what is left when exactly one file's worth is missing — so the file did not fail, its child
process was killed before it could emit TAP, which is what that message means and why no assertion
is named. The file passed 27/27 on its own and the next full run passed 1016/1016, so the loss is
resource pressure in a parallel run rather than a defect in the file. The latest CI failures bundle
holds no occurrence of the message. Read the total before believing a single-file failure in a
parallel run, and re-run once: a reproducible one keeps the count, a flake loses a file's worth of
tests.

### F-536 — blong-dev lint --files checked spelling only

> _2026-10-15 · tools/blong-dev · open · sha256:f88478719abe_

`blong-dev lint --files <paths>` reported only cspell for the TypeScript files this change touched,
and a real type error in the new module (TS2345, a readdirSync overload returning buffers) surfaced
only when the owning package's own type check was run (`./node_modules/.bin/tsc --noEmit` in
tools/blong-dev). Whatever the reason the other tools do not report for those paths, the lesson is
cheap: run the owning package's ci-lint too, and never read a lint run that mentions one tool as a
clean bill of health.

### F-547 — A suite-wide run can show silentProjects failing

> _2026-10-16 · tools/blong-dev · open · sha256:f09cb2b5262d_

One full run of the tools/blong-dev suite showed src/report/silentProjects.test.ts failing, and it
passed alone and on both re-runs of the whole suite. The test reads the real repository — every
project in rush.json and its .ci-report — so it sees whatever else in the same parallel run is
writing, and a suite that spawns a child process writing report files is exactly the neighbour that
can do it. Recorded because the failure lands on an unrelated file and reads as a regression of
whatever changed last: re-run the file alone before looking for a cause, and if it repeats under
parallelism, look at what the suite writes into the repository rather than at that file.

### F-548 — A published summary written before the last leg lags one leg

> _2026-10-16 · tools/blong-dev · open · sha256:049da9c2a477_

Run 624 was green and published every artifact the change promised: `package-summary.json` beside
the page for all 34 packages, written by both producers, with Allure's own `summary.json` intact
beside it for the packages whose report is an Allure one, and `coverage/Build/624/` alongside them.
Checking one of those summaries against the report in the run's artifact showed it lagging:
`realm/blong-access` holds two legs (tap 62, playwright 29) while the published summary holds `tap`
alone.

The cause is an ordering inversion in `commands/playwright.ts`: `publishAllureReport` ran before
`writeRun` inside the same block, and the summary is rendered from `report.json` as it stands, so it
was written a moment before the browser leg's slice landed. Every package with a browser leg was
affected — eight of them in that run — while `tools/blong-log` was correct, because its Storybook
leg reports through `blong-dev report jest`, which writes its slice before publishing.

The lesson is that an artifact derived from a mutable file must be written after the last writer of
that file, and that this is what the check _after_ a push is for: the invariant is subtle, it is
invisible to the unit tests (the ordering lives in a command that spawns a browser), and the two
other commands that had it right only show that the convention existed rather than that it was
enforced.

### F-551 — A test inherited the shared-bundle variables the workflow sets

> _2026-10-17 · tools/blong-dev · open · sha256:4d854326da9a_

Build 627 failed in the two assertions of `allurePublish.test.ts` that describe the self-contained
layout, because the workflow now exports `BLONG_ALLURE_MAIN_URL` and `BLONG_ALLURE_MAIN_DIR` for the
whole tests job and the test inherited them; the page under test was written into the shared
directory instead, so the page referenced `../../../_assets/allure/...`. The lesson is that a test
asserting a generated layout must state the environment it is about and clear the variables CI sets,
in the same change that adds them to the workflow, because `ci-test` runs with them and a local run
without them proves nothing. It reproduced locally in one command by prefixing the same two
variables, which is the check to make before pushing a workflow change that reaches a test.

### F-682 — report.json's playwright durationMs is half its own test sum

> _2026-11-03 · tools/blong-dev · open · sha256:4aed3f4b62ea_

The CI report's playwright run reports `durationMs` 1,230,947 ms (20m 31s) while the per-test
durations of its 166 tests sum to 2,282 s (38m 02s) — exactly the number the build step reports — so
the field does not describe the run it summarizes and a reader who trusts it halves the cost. Either
the run was serial and the aggregate is a subset (two shards, a last-writer), or the aggregate is a
max across shards that never was the wall.

The lesson: check an aggregate against the sum of the rows it aggregates before quoting it, and a
build's own reported step time against both. Fixing it needs the shard structure recorded per run,
so the field can say whether it is the wall or a worker's share.

### F-689 — blong-dev lint --files skipped tsc and eslint

> _2026-11-06 · tools/blong-dev · open · sha256:d0cf74f0d810_

`blong-dev lint --files <paths>` printed only `cspell: N file(s)` and `markdown: N file(s)` for a
list of `.ts`/`.tsx` files and reported success, while `tsc --noEmit` in `core/blong-browser`
immediately showed four type errors in those files. On this machine a bare `npx eslint` also failed
to resolve `common/temp/node_modules/.pnpm/eslint@10.2.1/.../bin/eslint.js`, so the eslint step may
be skipped when it cannot be resolved rather than failing loudly. The gate that actually covers a
TypeScript change is the package's own `node --run ci-lint`, which reports cspell, tsc and eslint as
three separate lines; run that before believing a `--files` pass.

### F-710 — A route served without auth does not decode MLE params

> _2026-11-10 · tools/blong-dev · open · sha256:2afc46fe8d63_

A gateway decodes MLE params only on a route that requires auth: the hook skips a route whose `auth`
is false, so an encrypted body reaches the handler as an opaque string, the framework casts it, and
validation then reports the required properties the caller did send — "must have required properties
platform, conversationId, text, kind" for a payload that carried every one of them. This read as an
MLE client bug for an afternoon, and it is the route's own `auth` flag. The lesson: when a gateway
validation denies properties the request carries, read the route's `auth` first, and try the call
with plain JSON params before touching the crypto.

### F-714 — a plan request was answered with an intention, not a file

> _2026-11-11 · tools/blong-dev · open · sha256:d3a9d1ce1c12_

The instructions described the plan but not the act of writing it, and the first drill answered "Now
I'll draft the plan." and stopped: no file, no command run, and nothing in the answer that said so.
The same request, phrased imperatively ("do this now, only then answer"), completed the whole drill
— research, the file, `plan check`, a decision with `--plan`, `sync` and `status`.

The lesson is that an agent instruction has to say where the work lands. "Draft the plan" was read
as a conversational turn because the file was never named as the deliverable of the turn, so the
lifecycle now opens with the sentence: a request for a plan is a file to write, not an intention.

The second run was otherwise clean: the plan checked with zero problems on the first attempt, all
six tasks carried an area and a `- verify:` command, every path it named existed, and the decision
it added appeared in the plan's section with a working link. The one thing the drill confirmed about
the tooling is that `plan check` refuses an invented area and an over-long title before the plan is
approved, which is what keeps a draft honest.

### F-716 — a waiting call died at undici's five-minute header deadline

> _2026-11-11 · tools/blong-dev · open · sha256:96c2a275e34b_

A free-text question posted through `blong-dev call` failed after exactly five minutes with a bare
`fetch failed`, and the message it was waiting on was still unanswered in Slack; the gateway had
kept the promise open, so an answer arriving later would have settled something nobody was reading.
The cause is that Node's `fetch` is undici, whose `headersTimeout` is 300 seconds, and
`chat.prompt.ask` sends no headers until a person answers. Nothing in the tool's own options said a
limit existed, so `timeoutMs: 900000` looked like a fifteen-minute question.

The fix is a `node:http`/`node:https` request in `tools/blong-dev` injected as the MLE session's
`fetchImpl`, which has no header or body deadline; the server's `timeoutMs` is then the only limit.
The lesson is that a client which waits on a human is not a client with a timeout — a request whose
response is written by a person needs the deadline removed deliberately, not extended.

### F-727 — Publishing a plan failed on three marks the linter rejects

> _2026-11-14 · tools/blong-dev · open · sha256:32e42dee667d_

Publishing `plans/blob/plan.md` failed twice before the channel opened, and each failure was a tool
that writes markdown which the linter then rejects. `planSlack` sent `name` where
`chat.channel.create` requires `channelName`, so the call was refused with "must have required
properties channelName". `plan tasks` removed the blank line that separated a task from the next
group heading, which is MD022 and MD032 in the plan the owner reads. `memory add` had the same gap
for a body whose last line is a list: the `- verify:` line every plan task carries arrived glued to
its paragraph, and `memory format` then had to repair eight files. Each fix is a few lines. The
lesson is that a tool that generates markdown has to satisfy the lint that reads it, and neither
`plan tasks` nor `memory add` had a test whose body ended in a list.

### F-729 — Prettier wraps a plan's task lines and breaks the board

> _2026-11-14 · tools/blong-dev · open · sha256:e6cec731a0bf_

Running prettier over `plans/blob/plan.md` broke the board. A trimmed task is one long line —
`- [ ] [@@T-655](link) Title` — and prettier's `proseWrap: always` at 100 columns wraps it, so the
title continues at the margin and the parser reads the rest as prose: `plan sync` then refused the
plan with "names no area" and "repeats the title", while `plan check` had passed before the format.
The repair was to rejoin every `- [ ]` line with its six-space continuations. Nothing in
`blong-dev plan` warns about this, and the plan's own lint exception (MD013) exists because those
lines are long by nature. Either the plan writer should mark the file `prettier-ignore`, or the
plan's lint exception should be stated where the formatter runs, because "format the markdown you
touched" is the instruction that did it.

### F-749 — ci --full downloads 106 MB in silence and times out

> _2026-11-15 · tools/blong-dev · open · sha256:23bec9e37ec6_

`blong-dev ci failures --run 685 --full` was started twice and killed at 900 seconds both times,
having written nothing at all: the output file was zero bytes and `dev/ci/` still held only the
older run `667`. The reason is the size of the artifact it fetches — the run's `reports` artifact
is 106.7 MB — and the way the command waits for it: no line is printed before the download, no
progress while it runs, and the cache directory is created only once the unpack succeeds, so a slow
network looks exactly like a hang and a second attempt starts from zero.

The diagnosis was not blocked, because the bundle and the job log answer most of it, but the one
question the artifact exists to answer — the raw stream beside a failure the bundle could only name
— stayed unanswered for half an hour of waiting. Two changes would make it usable: say what is being
fetched and how large it is before starting (a 106 MB download is a decision, not an implementation
detail), and write into `dev/ci/<run>/` as it downloads so the next run resumes instead of
repeating.

### F-750 — A realm importing the runtime is invisible until a cluster loads it

> _2026-11-15 · tools/blong-dev · open · sha256:07c61e8da1c8_

The e2e failed 31 minutes in with Cannot find package '@feasibleone/blong-gogo' imported from
/opt/deploy/suite/realm/blong-blob/orchestrator/upload/blobUploadWrite.ts, and every pod carrying
the realm went to CrashLoopBackOff with it. The import was limitBytes from
'@feasibleone/blong-gogo/rawBody', which is valid TypeScript, resolves in every checkout, passes
type-check, lint and the realm's 256 tests, and is exactly what the framework forbids: the runtime
ships as an image or a CLI and is never a dependency of realm code. Nothing in the tree could see
it, because the file is only missing where the deploy tree is the only node_modules there is. The
answer was to move the helper to the package a realm may import (a new @feasibleone/blong/stream
entry, re-exported from rawBody.ts so the runtime keeps one implementation), and to add the static
gate beside ignoredSourceGuard: realm, suite and demo sources are scanned for both the static and
the dynamic import form, exempting only what a deployment never loads. Two smaller lessons. A
package that declares a Playwright leg with no specs fails the run with No tests found and publishes
no leg, which the report then calls a leg-gap: blong-blob had copied ci-test from a package that has
browser tests. And the ci command reported the run correctly as a leg-gap with an unknown reason,
which is the shape a failure takes when the operation dies before it can write a report — the raw
job log answered in one grep what the bundle could not.

### F-768 — A created task carried its own title two or three times

> _2026-11-19 · tools/blong-dev · open · sha256:5d3951489554_

Every created task in `plans/lukaot/plan.md` carried its own title twice, and the older ones three
times: the link line, then the title again as a small paragraph under it. The cause is the
interaction between the renderer and the parser. `plan tasks` rewrote the single line
`- [ ] [@@T-x](…link…) Title` and left whatever followed it alone; a link is long enough that the
title wraps, so the wrap survived as a continuation line, and the next render wrote the title again
under a line that already carried it. Each sync could add one more, which is why the count varied
from one to three.

The cost was not only cosmetic: the plan is published as a GitHub issue and the issue is what the
owner reads, so a board where every task is the same sentence two or three times is a board nobody
scans — and `plan check` stayed green throughout, because it compares the parsed title with the
entry's and both were right.

The fix is the shape that neither step can get wrong: a created task is the link line and then the
title on its own line (`@@D-917`), the whole block is replaced rather than its first line, and the
comparison is by content, so a short link that prettier joins back into one line is left alone
rather than being "repaired" on every save.

### F-818 — An id attached to a wrapped plan bullet shifts every id after it

> _2026-11-23 · tools/blong-dev · open · sha256:bbec9124b8d1_

Reformatting eight plans written before the plan tooling, `plan tasks --apply` prefixed the decision
bullets with ids by position: the script matched every bullet that carried the area marker, but one
bullet's area had wrapped onto the next line in a different shape, so only ten of eleven matched and
every later id shifted by one. The run then saw an uncreated eleventh bullet and created a duplicate
decision entry for it. The lesson: id-assignment by position is unsafe on a list the formatter has
already wrapped — attach the ids by title, then read `plan check` before the first `--apply`. The
damage is repairable (`memory retire` the duplicate, re-point the ids, run `plan tasks --apply`
again), but it silently produces entries whose bodies are another decision's.

### F-819 — lint --fix repairs nothing under plans/, which prettier ignores

> _2026-11-23 · tools/blong-dev · open · sha256:686123e867dd_

`blong-dev lint --fix --files plans/<slug>/plan.md` reports what it would repair and repairs
nothing, because prettier takes `.gitignore` as an ignore path and `plans/` is gitignored, so it
matches zero files and markdownlint then has nothing new to fix. The fix that works is the pinned
formatter with the ignore path disabled —
`common/autoinstallers/rush-prettier/node_modules/.bin/prettier --ignore-path /dev/null --write …` —
which aligns the tables and re-wraps the prose as the house rules want and leaves the item lists
alone, because the tooling guards each list with `<!-- prettier-ignore -->`. A plan edited by hand
needs this before `plan sync`, or the published issue carries the ragged version.

### F-839 — An answer written through the body helper became one paragraph per wrapped line

> _2026-11-25 · tools/blong-dev · open · sha256:a8902e189c46_

Answering a recorded question with a paragraph of prose produced an entry that was one sentence
fragment per line, each separated by a blank line: `memory answer` passed the text through the body
helper, which wraps to lines, and the FAQ writer treats each element it is given as a paragraph — so
the wrapped lines read back as paragraphs and were wrapped again. `memory format` did not repair it
and `memory check` did not report it, because a run of one-line paragraphs is legal markdown; the
damage is only visible to a reader. The fix is a paragraph splitter for the three prose fields
(answer, the confirmation note, the rationale note), with a test that rewrites a long answer and
asserts it reads back as one paragraph. The lesson: a writer and a reader that agree on a unit —
lines for a body, paragraphs for an answer — must be handed that unit, and a round-trip test through
both is what notices when they are not.

### F-840 — A paraphrase of an answered question was recorded as a second question

> _2026-11-25 · tools/blong-dev · open · sha256:0356b8f6fd7d_

Asking the same question in other words made a second FAQ entry, and the search that made it printed
only the identifiers it had matched — not the question already on file with the answer it already
had. Both halves were visible in one run: "what highlighter library do we use for code blocks"
scored 0.20 against the entry that answers it, so the title comparison missed it, and nothing else
was consulted; the new entry then sat beside the answered one until a person noticed. What made the
fix possible was measuring before choosing a rule: the word overlap is useless for a terse title
against a wordy question, the bank's similarity understands the paraphrase but compresses unrelated
questions into the same band, and only the two together separate them. The lesson is the one the
repository already applies to answers: a signal that cannot decide by itself is a lead — record the
question, show the one it resembles with its answer, and give the single command that folds them.

### F-841 — The unit suite wrote its fixtures into the developer's semantic bank

> _2026-11-25 · tools/blong-dev · open · sha256:8f0105d9f146_

A `memory search` answered with text from a unit-test fixture — the title of an entry that only ever
existed in a throwaway repository — because the test suite had written it into the developer's real
Hindsight bank. The write path ingests every entry it touches, and a case that did not install a
store of its own got the real one: the command suite had a `beforeEach` that restored the _default_
factory, so "no store installed" meant "talk to localhost:8888". Nothing failed, because an
unreachable index is reported and ignored, and a reachable one is silently believed. Two things
fixed it: the test process is now offline by default (`TAP=1` builds no store unless a case installs
a fake), and the drift is visible — `memory index --semantic --prune` removes documents the tree no
longer holds, which is what cleared the forty-nine stale documents and the fixture entry. The
lesson: a test that writes through a path with an external side effect needs the side effect off by
default, not off in the tests that remember; and an index that is derived must have a command that
proves it still equals its source.

### F-888 — A plan file cannot lint clean and a draft cannot pass plan check

> _2026-12-03 · tools/blong-dev · open · sha256:6c25c5a7ff15_

Two gates reject a plan file by construction, and both cost a verification cycle if read as a
mistake in the draft. First, `blong-dev plan check` reports a problem for every decision under
`### Decisions this plan takes` until `plan init` has created its `@@D-` entry ("decision … has no
@@D- id — run plan init"), so a draft with decisions can never report zero problems even though the
planner guidance says to run check until it does; the same check treats tasks without ids as
uncreated state rather than problems, which is the inconsistency. Expect exactly one problem per
decision before approval and none after it.

Second, `markdownlint` reports MD025 (multiple top-level headings) on every plan, because the front
matter carries `title:` and the document opens with an H1 for the same title;
`plans/agent-session-ui` and the other published plans carry the identical finding, so it is the
format's shape and not a defect to chase. A line the formatter leaves over 100 columns in `plans/`
cannot be repaired by `blong-dev lint --fix` either: prettier ignores that path, so the fix run
reports the working tree changed while the long line is still there and the repair has to be done by
hand.

### F-889 — The ci verdict said timeout when the evidence was an assertion

> _2026-12-03 · tools/blong-dev · open · sha256:97465c27d67b_

`blong-dev ci --pr 335 --full` labelled a hard assertion as `timeout-under-load`, because the
package passed in #734 and its budget expired here, so the runner was read as slower rather than the
code as broken. The failure it described was `expected [ …(109) ] to deeply equal []` in
blong-browser's browserBundle test. The verdict was drawn from the comparison with the prior run,
and the prior run was green because the branch had just added the file that broke it: there is no
earlier failure to compare with, so the only evidence in hand was the assertion. The reason line was
right and the label was wrong, and a reader who stops at the label re-runs a build that will fail
again.

What settled it was reading the job log for the assertion's context, where the 109 offenders turned
out to be tap — a test file colocated with a codec adapter, swept into the browser graph by the
loader's `import.meta.glob` (`@@D-1065`). A verdict of `new-failure` with the assertion as the cause
would have said that; `timeout-under-load` sent the reading in the wrong direction first.

### F-914 — An ambient types file inside src is invisible to a consumer

> _2026-12-03 · tools/blong-dev · open · sha256:d597b0a599bf_

The Build workflow's lint job failed with `TS7016` on `tools/blong-dev/src/callRc.ts:40` — the
module `ut-function.cbc` has no declaration file — reported under `@feasibleone/blong-ci-report`
rather than under `blong-dev`, because that package imports blong-dev's sources directly: its
TypeScript program compiles them and resolves the module's types from the folder it reaches. The
declaration existed, as `tools/blong-dev/src/types.d.ts`, and blong-dev's own `tsc --noEmit` passed,
since an ambient declaration inside the package is invisible to a program that includes only the
consumer's files. Emulating the failure locally is easy to miss: piping tsc into `head` reports
`head`'s exit status, so the run looks clean.

The durable shape is the one `realm/blong-login` already uses: a `types/<module>/index.d.ts` beside
a second `package.json` named `@types/<module>`, declared as a `file:` devDependency, so pnpm links
it into the package's `node_modules/@types` and every consumer resolves it. `src/types.d.ts` is
deleted in favour of it; `rush update` writes the lockfile entry.

### F-932 — A skipped index write was repaired only by re-indexing a whole file

> _2026-12-08 · tools/blong-dev · open · sha256:f96b8da1d60e_

Observed 2026-12-08: a host restart took the Hindsight server down, and every memory write of a plan
publish printed "hindsight index skipped" and moved on. The entries were in the files and absent
from the bank, so a search could not find what had just been decided, and nothing reported it later.

The only repair `memory index --semantic` offered selected files, and re-indexing a file re-embeds
every entry in it and queues a consolidation for each — the cure was more expensive than the
disease. The command now takes `--ids` and `--plan <slug>`, and `--missing` restricts the run to
what the bank does not already hold.

Lesson: an index repair has to be expressible per entry, never per file. A batch job whose cost
scales with what you send must be able to send one document.

### F-940 — plan init copies a long code span the memory gate rejects

> _2026-12-10 · tools/blong-dev · open · sha256:b544238506d2_

plan init copies each task detail verbatim into a memory todo. A detail whose inline code span is
longer than the 100-column limit — a SQL command, a list of test paths — arrives as one long line,
and memory check then fails on an entry the publish itself wrote. Rewrapping by hand does not help:
memory edit joins a code span split across lines back into one, so the next check fails again. The
workaround is to keep every code span short and put the explanation in prose. Hit on 2026-12-10 when
publishing the seed-audit plan (T-985, T-964, T-969).

### F-941 — plan init recorded true for a channel id passed as a separate argument

> _2026-12-11 · tools/blong-dev · open · sha256:7c620d86643e_

Two verbs shared the flag name. `plan sync` read a bare `--channel` as a boolean that re-applies the
channel topic, while `plan init` documents `--channel <conversationId>`. The guard that rewrites a
bare boolean as `--flag=true` before the shared parser sees it therefore turned the valued form into
`--channel=true`, the id became a stray positional, and the plan recorded `conversationId: "true"`
beside a `channelUrl` pointing at `channel=true`. The only clue was the run's line,
`# channel plan-primitive-conformance (true) recorded`; the equals form `--channel=C0…` worked,
which is why nothing noticed until a plan was started from its own channel.

The fix is the rename and not a smarter guard: `plan sync` takes `--topic`, and `channel` is off the
boolean list, because a flag whose value a caller must supply is never a boolean. A list of "flags
that may stand alone" is maintained per flag, and adding a valued one to it fails silently — the
parse succeeds and only the stored value is wrong. Hit on the deployed agent run of 2026-12-11; the
test that pins the valued form is `plan init records the channel --channel names, not the word true`
in `plan.test.ts`.

The rename is in the working tree, with two consequences worth copying: the sync branch now passes
`dryRun`, so a dry run composes the topic and prints it instead of spending a Slack call — and
`plan sync --topic composes the channel topic without calling Slack` is what proves the branch still
reads its flag. This entry stays open until the change is committed, because a site citing a
resolved entry blocks that commit (`memory comply`).

### F-942 — Publishing a plan leaves its support-file links pointing at the checkout

> _2026-12-11 · tools/blong-dev · open · sha256:9ce4efbf3a2c_

`issueBody` rewrites a relative link against the repository root, so a plan's
`[findings.md](./findings.md)` became `https://github.com/feasibleone/blong/blob/HEAD/findings.md`,
a file that does not exist because support files live under the gitignored `plans/<slug>/`. And
`createPlanTasks` copies a detail's `](#anchor)` unchanged into the memory entry, where the anchor
belongs to a document the repository does not hold. Neither `memory check` nor `plan check` reports
either. Fix: resolve links against `plans/<slug>/` when publishing (or drop them with a warning) and
rewrite an in-plan anchor to the issue URL once the issue exists.

### F-960 — A per-file lint passes while the package type-check fails

> _2026-12-12 · tools/blong-dev · open · sha256:12472b8adc8e_

`blong-dev lint --files <paths>` reported tsc clean on the changed files while the pre-commit hook's
own run of the same command reported eight errors in them. The lint passes the files it is given to
tsc in isolation, so an error that depends on a _project-wide_ inference survives it: a ternary
whose branches widened a `IChatChannel | undefined` into an anonymous object type, a
`PortHandlerBound` where a plain function type was expected, and a destructured `unknown` from a
port handler. Each was reported only when the package's `tsconfig.json` was compiled whole.

The workaround is to type-check the package, not the files:
`cd <package> && npx tsc --noEmit -p tsconfig.json`, once per package the change touched, before
committing. It costs a few seconds and it is the same check the hook runs, so a green run there is a
green commit; a green `lint --files` is not.

### F-967 — Re-adding a retired id leaves the old ledger line's wrapped remainder behind

> _2026-12-13 · tools/blong-dev · open · sha256:0d05709d8a4b_

Re-adding a retired id with `memory add --id` takes the id back from the ledger but leaves the
wrapped remainder of the old ledger line behind: the first line went, the continuation stayed as two
indented lines under `## Retired`, and `memory check` then failed MD033 on the angle brackets in it.
`memory format` reformats the file and does not remove the orphan, and no verb rewrites a ledger
line, so the only repair was a hand edit of the memory file — the thing the tool exists to prevent.
The ledger entry is written from `--reason`, which the retire path does not escape for markdown, so
a reason with angle brackets fails the gate later either way.

### F-995 — Plan claim from a ticket guesses a slug that differs from the existing plan folder

> _2026-12-19 · tools/blong-dev · open · sha256:8a2ea11b2c80_

Claiming the plan from its ticket with blong-dev plan claim rebuilt the plan under
plans/code-scanning-alerts because the title-derived slug differed from the existing
plans/code-alerts folder; the correct plan had to be claimed by path and the duplicate folder
removed. Check for an existing plans folder whose front matter carries the ticketId before
rebuilding from the title.

### F-998 — Plan init invalidates memory entry digests when it rewrites provenance

> _2026-12-19 · tools/blong-dev · open · sha256:548c0ce953aa_

Approving a plan with blong-dev plan init failed memory check on all 23 entries it created: after
plan tasks and plan decisions write signed entries, init's provenance rewrite edits the provenance
sentence in each memory file directly and does not re-sign the entry, so every new digest
mismatches. Signing each entry again repaired the plan, but a publish should keep its entries
signed. The rewrite helper should re-sign the entries it edits.

### F-1000 — GitHub run steps label ##[group] with the command, not the step name

> _2026-12-19 · tools/blong-dev · open · sha256:a87ca2603d84_

On real e2e run 296 the failed step 'The committed trees are the trees their plans produce' was
logged under `##[group]Run failed=0`, so slicing the job log by step name found no marker and fell
back to the last 40 lines, showing artifact-upload cleanup instead of the error. The reader now
locates the step's group by the job step's `started_at` and `completed_at` timestamps when the name
is absent.

### F-1023 — Runtime import guard scans gitignored build output locally

> _2026-12-21 · tools/blong-dev · open · sha256:2ba0806c2755_

While verifying the blong-fs helper move locally, runtimeImportGuard reported six findings that CI
never sees: realm/blong-login/dev/encrypt.ts and five core/blong-browser/storybook-static
declaration files. Both folders are gitignored local build output (git check-ignore confirms), and
the guard's walk skips only node_modules, dist, .tap and .ci-report, so a developer with a storybook
build or a local dev/ folder gets a red guard that the repository does not have. The guard should
skip gitignored paths (or scan git ls-files), the way ignoredSourceGuard already asks git.

## Resolved

### F-080 — `blong-dev` CLI not built

> _2026-09-11 · tools/blong-dev · resolved · sha256:1f53160fcf94_

— `npm run ci-lint` (`blong-dev lint`) fails with
`Cannot find module .../blong-dev/bin/blong-dev.ts`, so eslint/cspell could not be run from the
package. Fell back to the VS Code `get_errors` diagnostics (clean) + file-local cspell disables.
Needs a `rush build` of `tools/blong-dev` to run the real lint locally.

### F-090 — `blong-dev` was not built, so `npm run ci-lint` could not find it

> _2026-09-12 · tools/blong-dev · resolved · sha256:025462357d39_

`npm run ci-lint` (`blong-dev lint`) failed with
`Cannot find module .../blong-dev/bin/blong-dev.ts`, so eslint and cspell could not be run from the
package. The fallback was the VS Code `get_errors` diagnostics (clean) plus file-local
`/* spell-checker: disable */` comments, which is the repo's documented convention for theme files.

Running the real lint locally needs a `rush build` of `tools/blong-dev` first.

### F-103 — `blong-dev sql` went unused because the dev DB name was unknown

> _2026-08-19 · tools/blong-dev · resolved · sha256:9fcce9b769af_

`blong-dev sql` now derives the dev DB name (`${suite}-${user}`, e.g. `blong-access-kalin`) when
none is configured — from the `.blong_devrc` `suite` key, else the `package.json` name in the cwd,
else `--suite`; the user comes from the OS user — and renders `${suite}`/`${user}` templates. It is
documented as the intended way to query the DB in the blong-schema and blong-adapter skills and in
`copilot-instructions.md`, to be used instead of a MySQL CLI or `kubectl exec`.

### F-104 — `blong-dev sql` connected as an anonymous user

> _2026-08-21 · tools/blong-dev · resolved · sha256:a72c5526f208_

`readConnection` started from `{}` and only layered `.blong_devrc`/CLI values, so with no `srv.db`
in `.blong_devrc` the connection had no user or password and MySQL answered
`Access denied for user ''@'...'`. The fix falls back to the shared `srv.db` adapter's dev defaults
(`blong-admin`/`password` at `localhost:3306`) for the default `srv.db` key only — custom `--config`
keys stay empty — and auto-creates the derived dev database (`${suite}-${user}`) when it is missing,
mirroring the dev intent's `createDatabase: true`. A dev tool should mirror the framework's own dev
connection defaults instead of requiring per-developer `.blong_devrc` setup.

### F-327 — lint --files silently checks nothing when given a list

> _2026-09-30 · tools/blong-dev · resolved · sha256:7f2ca2804a54_

`blong-dev lint --files` takes exactly one path. A comma-joined list is read as a single path that
does not exist, so nothing is checked and the command still prints `✓ cspell: 2 file(s)` and
`✓ markdown: 2 file(s)`. Probed with a file holding a deliberate misspelling: alone it reports
`Unknown word`; comma-joined with a clean file it reports success; space-separated it checks the
first path only and prints no second-file summary. Nine changed files passed in one call therefore
produced a green lint that had examined none of them, and the embedding-model comparison document
reached a review pass carrying a missing dictionary word and six misaligned table pipes. Lint one
path per call, believe the file count rather than the tick, and keep `ci-lint` (a whole-package
`tsc --noEmit`) as the check that reports honestly.

the flag is parsed in core/blong-lint and a run now refuses a path that does not exist, an unknown
option and a path no tool reads, so a green tick over nothing is no longer reachable; the guidance
to lint one path per call is withdrawn

### F-385 — A targeted lint of a skill file reports three words that predate it

> _2026-10-05 · tools/blong-dev · resolved · sha256:8a0fd1c9baaf_

frontmatter, MODELSPEC and FRONTMATTER are unknown to cspell in
.github/skills/\_shared/conventions.md, so blong-dev lint --files on that file fails with three
errors that are not caused by the edit while markdownlint and tsc pass. Either the file is excluded
when a package is linted or the three words belong in the dictionary, but a targeted lint there is
misleading for whoever touches the file next.

The three words are in the dictionary now (blong-dev cspell add frontmatter MODELSPEC FRONTMATTER),
so a targeted lint of .github/skills/\_shared/conventions.md passes: cspell and markdown both clean.

### F-442 — A closed todo's id is handed to the next entry

> _2026-10-08 · tools/blong-dev · resolved · sha256:22a748b34b17_

Migrating an item with `blong-dev memory close` removes it unless `--keep` is given, and the next
`memory add` takes the id it freed: closing the item about the CR carrying a service switch let the
item about the operator never deleting obsolete objects take T-279, so every comment that cited the
closed work — in the realm's generator, plan and tests, and in an e2e script — silently changed
meaning to point at a different, still open, unrelated defect. Nothing warns: `memory audit` reports
dangling references and duplicate ids, and this is neither, because the reference resolves. Lesson:
cite an entry that will still exist, and close with `--keep` when the id is cited anywhere in code —
the id is a name in prose, and prose is what a reader trusts.

The reuse it describes is gone: D-538's retired ledger keeps a closed id, and memory check errors on
an id that is both an entry and a ledger line, so a number is never handed to a later entry. The
lesson still stands for a different loss - a bare close drops the body - and it is now in the
workspace instructions and D-549, with add taking an explicit id back from the ledger.

close no longer drops a body, so --keep is not needed; refuse a reused id instead

### F-549 — The failure message hides the signal that killed the child

> _2026-10-16 · tools/blong-dev · resolved · sha256:d16321efd3ef_

Run 625 of Build failed on exactly one test file: the tap child for src/memory/memoryFormat.test.ts
was killed with SIGILL after 4089ms, before it emitted any TAP (`1..0 # no tests found`, `tests: 0`,
`exitCode: null`). The signal is in the very same diagnostics block as the exit code tap prints in
the raw stream and in tap.json, but tapReport.ts builds the message as
`test process exited with code unknown` and drops `diag.signal` — so `blong-dev ci failures`
reported `unknown — nothing in the evidence points at a cause` while the one field naming the cause
class was already captured. A second consequence: `--full` prints the raw block, so the signal is
visible only to a reader who knows to look for it there. Fix on the publisher side
(report/tapReport.ts): append the signal when there is one, e.g.
`test process exited with signal SIGILL`, and add the row to the interpretation table of the
blong-ci skill.

Fixed in report/tapReport.ts: exitMessage renders the signal when the exit code is null, the
exited-with stem is kept so ci/diagnose.ts still prefers the runner stderr over the stream, and the
625 shape is covered by a new case in tapReport.test.ts and a signal precedent in
ci/diagnose.test.ts. Rebuilding run 625 from its artifact now prints test process exited with signal
SIGILL instead of code unknown.

### F-629 — A subset storybook stage called every other site unknown

> _2026-10-29 · tools/blong-dev · resolved · sha256:78a146a2b9d0_

blong-dev docs storybook --only feedback aborted with 'unknown site; the register holds feedback'
for every page embedding another Storybook — the register printed in the message was the selection,
not the register. The embed check was handed the sites this run had built, so a subset stage could
never pass and the only way to stage one site was to rebuild all five (ten minutes). The check now
always reads the whole register and a site nobody staged is reported as unstaged rather than as an
unknown name; the register passed to the check is the one from the file, and stageStorybooks takes
it as an option. Cost: one failed run and reading the caller to see where the subset was threaded
in.

Fixed: stageStorybooks takes the register as an option and the docs command passes the whole file,
so a subset stage judges every embed against the register and reports an unstaged site as unstaged.
A test now pins it ('a subset stage judges every embed against the whole register'), and blong-dev
docs storybook --only feedback/sport works.

### F-661 — refs --dangling and audit disagree about which references resolve

> _2026-10-31 · tools/blong-dev · resolved · sha256:b6680839414c_

audit reports 92 references inside memory bodies that name an id nothing holds, while
refs --dangling reports none, and both are described as the check that every reference resolves. The
difference is scope: refs scans the source, the docs and the skills, and audit also reads the bodies
of the entries themselves, so a memory file that cites an id it pruned, purged or renumbered is
invisible to the gate and visible to the audit. The 92 are old enough that none names an entry this
work touched, which is how the two were told apart — count them before and after a change rather
than reading the gate as proof. The disagreement runs the other way too: T-591 is cited from four
files, and refs --sites names none of them, with or without the scope suffix and after a reindex, so
a citation can be missing from the audit view while the gate calls it resolved. Neither command can
be read as proof that a specific entry is cited.

resolved: the three commands share one implementation now (D-719) and all fail on a body reference
nothing resolves; the 92 it found are reworked and the count is zero

### F-691 — user --role split a role name on its space

> _2026-11-06 · tools/blong-dev · resolved · sha256:330219e80fdb_

blong-dev user add --role 'Sport Customer' answered unknown role Sport. parseRoleNames split the
value on whitespace as well as commas, which was harmless while every role was one word and breaks
as soon as a realm names one after itself with a space. It now splits on commas only, and the test
that asserted the whitespace form was replaced by one that keeps Sport Admin whole.

commas only; a realm role keeps its space

### F-709 — A memory file's last list cannot satisfy both linters

> _2026-11-10 · tools/blong-dev · resolved · sha256:082d44705c2c_

A memory file that ends with the Retired list has no ending that satisfies both linters. With the
file ending in the last list item and a single newline, markdownlint is content and memory check
reports MD031 (list or table needs a blank line below it); with an empty line after the item, memory
check is content and markdownlint reports MD012 (multiple consecutive blank lines) at the same line.
The two rules cannot both hold at EOF, so a close --keep that appends a Retired entry to a file
whose last section is the ledger leaves every later run red on one of the two gates. What the next
reader should decide is which rule owns the end of a memory file: either markdownlint's
blank_lines_around_block ignores a block that is last in the document, or memory check stops asking
for a line below a list nobody can follow. The state left in the tree follows markdownlint, because
lint-staged is the gate a commit actually runs, and memory check keeps reporting the other one.

checkMarkdown treats an indented continuation line as part of the list above it (CONTINUATION), and
formatLines closes a paragraph before a bullet so two items are never joined: memory check and
markdownlint now accept the same file ending, and memory format is idempotent across the tree (0 of
100 reformatted)

### F-721 — An optional field with two meanings claimed a search that never ran

> _2026-11-12 · tools/blong-dev · resolved · sha256:1fd3f3438325_

IFaqBody.evidence was typed IFaqEvidence[], so a question with no Evidence line and one whose search
found nothing were the same value. Rewriting a hand-written question on memory answer therefore
added "Evidence: none — the search matched nothing" to it, claiming a search that never ran.

The type is now IFaqEvidence[] | null: null means the line is absent, an empty array means it is
present and empty. A field that carries two meanings needs a tri-state, and only a manual run of the
whole workflow showed it — the unit tests exercised a body that already had evidence.

fixed in memoryFaq.ts: evidence is null when the line is absent and [] when it is present and empty

### F-748 — blong-dev ci says no run for the id in the URL

> _2026-11-15 · tools/blong-dev · resolved · sha256:631a31924f94_

The run was handed over as a URL — `https://github.com/feasibleone/blong/actions/runs/43716302586` —
and `43716302586` is the run's _database id_, while `blong-dev ci failures --run <n>` compares `<n>`
against the run _number_ (#685) from `gh run list`. The mismatch is not reported as a mismatch: the
tool falls back to the reports site, finds no document for that number, and answers
`no run to diagnose — pass --run <n>, --pr <n> or --sha <sha>`, which reads as "you passed nothing"
to a caller who passed exactly what the browser showed them. Two calls (`--run 43716302586`,
`--run 262`) produced the same sentence before the right number worked.

The fix is small and belongs in the resolver: match `--run` against `number` or `databaseId`, and
when neither matches say which numbers it did see and where it looked. A run id is what every GitHub
URL ends in, so it is the form a person is most likely to paste.

Fixed: runSelector accepts the run number, the database id a GitHub URL ends in, and the URL; a
selector that matches none now names the runs it saw. ci.test 24/24, and the URL the user pasted
diagnoses #685.

### F-826 — plan init published a claimed issue without the claim's labels

> _2026-11-23 · tools/blong-dev · resolved · sha256:e1484b4ef847_

The claim travels two ways: the marker in the issue body, which a host reads back, and the two
labels the issue list shows. init wrote the claim into the front matter before publishing, so the
body carried the marker, but only plan claim ever applied the labels: issue #300 read as claimed in
its header and as unlabelled in every list, which is the one state a reader checking the list cannot
see. The decision is now one pure function (claimLabelsChange) applied by publishIssue in both its
create and update paths, so a plain plan sync repairs an issue published before the fix, and label
application no longer depends on which verb happened to publish. A setGhRunner seam was added beside
the existing reader seam, because a publication path that only GitHub can exercise is a path nothing
checks, and that is how the gap survived: the command tests all ran with --no-issue.

publishIssue applies claimLabelsChange on create and on update; plan sync repaired #300 to
plan-claimed + plan-host:ms-02, and plan.test.ts now drives init through a setGhRunner stand-in and
asserts both labels and the assignee.

### F-859 — memory add hides its required --no-plan flag

> _2026-11-26 · tools/blong-dev · resolved · sha256:edc6cbdde9a4_

Adding a decision through blong-dev memory add kept printing the general usage with no complaint of
its own, so four attempts went into guessing the offending parameter: the cause was that a decision
must say whether it belongs to a plan and the flag that says it does not, --no-plan, is missing from
`memory add --help` while the usage line above it names it. The help is what an agent reads first,
and a required flag absent from it turns a one-line call into a guessing game; --no-plan belongs in
the Options list beside --plan. Two things made that worse than the missing line: the options list
also omitted --body, --status and --id, which the usage line names, so the two halves of the help
disagreed; and the command does print its own complaint before the usage, above the two or three
lines a `tail -2` shows, so the search was for a message that had already been written and then
cropped out of view. Both halves are fixed: every flag the verb accepts is listed, and the flag a
call must not leave out says so.

The add verb's help lists every flag it accepts (--body, --status, --id, --plan, --no-plan), the
usage line names --no-plan behind the pipe, and the description says a decision or friction must
choose one while a plan is active. The body also records that the failure message was printed all
along and a short tail hid it.

### F-890 — A retire reason longer than the line failed the file's own check

> _2026-12-03 · tools/blong-dev · resolved · sha256:a68550cbad8e_

Renumbering the duplicate `F-886` showed the round trip:
`memory retire F-886@tools/blong-dev --reason "renumbered to F-889 — …"` wrote a 143-character
ledger line, so the command succeeded and the very next `memory check` failed on the line it had
just written (`line is 143 characters and could be wrapped at 100`), and the repair was a separate
`memory format` run. The writer already knows the width, so it should not produce a file its own
gate rejects.

`retireEntry` now wraps the line with the formatter's own `wrapText` (marker on the first line,
two-space continuation), in both places it writes one: a new ledger entry and a line extended by a
second renumber, which grows with each successor and is where the wrap matters most. A later
`formatLines` pass is then a no-op on the line. The regression case is in
`src/commands/memory.test.ts` — a long reason over `retire`, asserting the line is inside 100
columns, the continuation is indented two spaces, and `memory check` answers nothing to repair.

### F-891 — memory close does not tick a task whose plan link wrapped

> _2026-12-03 · tools/blong-dev · resolved · sha256:e3320d5766f5_

Closing the first task of the ticket plan showed a gap between two commands that read the same plan.
`memory close T-857 --plan blong-ticket` marked the entry done and then printed
`no plan task names T-857 in blong-ticket`, because the plan line's link had been wrapped by the
formatter at a `-` inside the anchor; `plan status` still counted 1/35 done (it reads the entry), so
the box and the board disagreed until `plan sync` ticked it with `1 ticked, 0 unticked`.

The parser already joins a wrapped title, but the close path that flips the box wants the id and its
link on one line. Either the close should go through the same joined reading the parser does, or
`spaceOutPlan`/`sync` should reflow a wrapped link when it writes the line. Until then, treat the
message after a close as a signal to run `plan sync`, not as a failed close.

planTasksOf now reads the plan through the parser and flips the bullet line the task reports,
keeping a line-scan fallback for a plan the parser refuses; memory close resolves the slug with
resolvePlanFile instead of joining it as a path. New tools/blong-dev/src/plan/planLink.test.ts
covers a wrapped link, a second tick and a parser-refused plan: 338 tests, 337 pass, 1 skip via
blong-dev test.

### F-930 — The CI excerpt starts mid-stack and drops the failing step's message

> _2026-12-06 · tools/blong-dev · resolved · sha256:a30a90a1a618_

`blong-dev ci failures --run 47643372103 --full` reported the right package, the right test file and
the raw assertion (`operator: '!='`, both ids equal) — but its excerpt started in the middle of the
stack, so the failing **step's** message was cut off and the verdict came out `unknown`. The name
was one grep away in the artifact the command had already unpacked
(`dev/ci/749/realm/blong-agent/.ci-report/tap.raw.tap` holds
`step eachWorkerTakesADifferentTicket failed: …`). Two improvements: the excerpt window should keep
the line the assertion message is on (the last `Error:`/`failed:` line before the stack), and a tap
leg whose per-step failure is only in the raw stream should be quoted by the same reader that
already parses that file. Until then, when the verdict is `unknown` and the raw excerpt carries an
assertion, grep the unpacked artifact for the assertion message before concluding anything.

tapExcerpt keeps the failing step's own block above the window (the `✖` marker and the
`step:`/`reason:` lines), the same rule is applied to the captured stderr, and a bundle excerpt that
names no failure is replaced when the artifact has one; run 47643372103 now names the step, the
assertion and the file:line.

### F-945 — Concurrent pushes collide on the next memory id

> _2026-12-12 · tools/blong-dev · resolved · sha256:b5cfb4f3930f_

Publishing `plan ci-e2e` allocated T-1046 and D-1183/D-1184 from the local tree, while a branch
pushed the same numbers to `realm/blong-agent` and the root decisions in the same hour. The ids are
scoped per file, so the collision surfaced only at the rebase, as `memory check`'s "id is held by 2
files". Two follow-on traps: `memory comply` matches a reference by id alone, so renumbering an
entry whose number another file also holds reports every site citing the other entry as "removed,
re-read it" and fails the pre-commit hook; and the cheapest clean state was to drop the local
entries and let `plan tasks --apply` recreate them against the refreshed tree, which needs the
plan's task lines restored to their pre-init form first — the detail lives in memory once
`plan init` has run. Publish a plan only after fetching, and treat an id in the low edge of "next"
as contested.

Memory writes now reserve ids through core.counter.next; concurrent allocations never repeat and
workspaces share the mark.

### F-1005 — primeicons leaked into artifacts through blong-log

> _2026-12-20 · tools/blong-dev · resolved · sha256:9d673b9e6ea1_

After excluding browser-only UI packages from blong-browser and blong-realm, the sport artifact
still carried primeicons through tools/blong-log's dependency tree. blong-dev artifact check caught
it; the browser-only exclusion policy now names primeicons for blong-log as well, and the scenarios
are regenerated from the policy.

Fixed by excluding primeicons on blong-log and regenerating scenarios.

### F-1022 — Runtime import guard reads realm test helpers as deployed source

> _2026-12-21 · tools/blong-dev · resolved · sha256:8c1a9e14177a_

CI build 827 (and 826 before it) failed in tools/blong-dev src/repo/runtimeImportGuard.test.ts: the
guard returned realm/blong-fs/testSupport.ts:12:@feasibleone/blong-mle. The file is test-only
(imported by index.test.ts and server/test/test/testPod.ts), but the EXEMPT pattern in the guard
covers *.test.ts, test.ts, test/, bin/, index.html.ts and Storybook, not the test-prefixed helper
modules realms keep at the package root (testSupport.ts, testConfig.ts, testPorts.ts, testRecord.ts
exist in blong-fs, blong-chat and blong-blob). @feasibleone/blong-mle is a platform package (a
devDependency of blong-fs and a dependency of blong-gogo), so the artifact does not carry it, but no
deployment loads the helper. The fix is to widen EXEMPT (and DEV_PATH_GLOBS so the helper is not
carried) or to move the helpers under a test/ folder.

Moved realm/blong-fs/testConfig.ts and testSupport.ts into realm/blong-fs/server/test/ and updated
the importers; the guard exempts /test/ and the artifact glob excludes it, so no guard change was
needed.

### F-1062 — plan claim rebuilt a duplicate folder for an existing plan

> _2026-12-27 · tools/blong-dev · resolved · sha256:e6de48b41270_

Claiming ticket 01MAS5V3ZC58GZ74TR7MR210HE rebuilt plans/plan-agent-workflow/plan.md beside the
existing plans/agent-workflow/plan.md, so plan check and the board pointed at the rebuilt copy and
the first memory close ticked the wrong file. Releasing the duplicate with --remove and claiming the
existing folder restored the single board.

Removed the duplicate rebuilt folder and reclaimed the existing plans/agent-workflow/plan.md.

## Retired

- F-886 — retired 2026-12-03 — renumbered to F-889 — the id was also held by
  .github/memory/friction.md (docs), so no citation could resolve it
- F-963 — retired 2026-12-13 — renumbered to F-966 because realm/blong-agent holds F-963
- F-964 — retired 2026-12-13 — renumbered to F-967 because realm/blong-agent holds F-963 and the
  next free ids moved
