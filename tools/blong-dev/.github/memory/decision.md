# Decisions — tools/blong-dev

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`tools/blong-dev`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-001 — Memory files are written through blong-dev memory

> _2026-09-15 · tools/blong-dev · active · sha256:aa6959a4e748_

The three root memory files (about 3050 lines) were slow to search and referenced each other by line
number. Every entry now has a stable id (one per kind, numbered in writing order), a
`date · area · status` meta line, a section that matches its status and a place in a generated index
at the top of the file, so an agent reads about 40 lines instead of a whole file. Package-specific
entries move to the package's `.github/memory/`; the root keeps cross-cutting, ci, docs and skills.

### D-002 — A legacy memory file is refused until it is migrated

> _2026-09-15 · tools/blong-dev · active · sha256:f9a709f91301_

add, close, move, index and format refuse a file that has no generated index block, because an
inserted entry would land next to prose the parser cannot describe. check stays permissive so it can
report what a legacy file still needs.

### D-003 — Package memory files must stay tracked by git

> _2026-09-15 · tools/blong-dev · active · sha256:93cbf2e4f558_

The repository .gitignore ignores a bare todo.md, which also matched the package memory todo files:
migrated package todos were untracked and would never have been committed. The memory paths are
negated explicitly; keep that negation when the ignore rules change.

### D-066 — blong-dev sql falls back to the shared adapter's dev defaults

> _2026-08-21 · tools/blong-dev · active · sha256:77fac19a49aa_

`blong-dev sql` failed with `Access denied for user ''@'...'` when `.blong_devrc` did not configure
a `srv.db` connection (the repo-root file only has `db.sql` for a remote ut-microservice database
and `_srv.db._google`), which forced `kubectl exec` into the MySQL pod: `readConnection` resolved to
`{}` and mysql2 connected as an anonymous user. `readConnection` now starts from the shared `srv.db`
adapter's dev defaults (`blong-admin`/`password` at `localhost:3306`) when resolving the default
`srv.db` key and layers `.blong_devrc` plus CLI overrides on top, with missing fields keeping the
defaults; custom `--config` keys stay empty when unconfigured, which preserves the
`--config mysql.sql` test. An `ensureDatabase` helper and a `derived` flag auto-create the derived
dev database (`${suite}-${user}`) when it is missing, mirroring the dev intent's
`createDatabase: true`. The `srv.db`-only fallback was chosen over applying defaults to every key
(which would break the custom-key contract), and auto-create applies only to the DERIVED database,
never to an explicit `--database`. Verified: 44/44 tap tests (13 sql tests including four new),
`tsc --noEmit` green, and a live run that auto-created `blong-access-kalin`.

### D-067 — blong-dev sql always allows multiple statements

> _2026-08-21 · tools/blong-dev · active · sha256:abcd5cf1a75c_

Asked to run several `;`-separated statements in one query and return all their results, the command
now always enables mysql2's `multipleStatements: true`. With it, a single statement's result comes
back as-is (a rows array or a `ResultSetHeader`) while multiple statements are collected into an
ARRAY of result sets; `isMultiResult` detects the shape (an array whose every element is an array or
a `fieldCount`-bearing header) and `formatResultSet` renders it. JSON output emits a single result
set unchanged, keeping it backward compatible, or the array of result sets for multi; pretty output
labels each set `— result N`. Verified: 84/84 tap tests, `tsc --noEmit` green, and live runs showing
`[[rows],[rows]]` for two selects and `[header, header, [rows]]` for create/insert/select.

### D-195 — blong-dev log reads the record shape, payloads behind a flag

> _2026-09-17 · tools/blong-dev · active · sha256:f945e066eb1f_

`blong-dev log` reads the store in the record shape the semantic logger writes, and hides payload
blobs unless `--payloads` is given, rather than trying to read both shapes. Records are located
through `service` and `context` (which the condensed line prints as the component), `operation`
(printed as the method) and `refs.trace` (printed as the trace id), so its `--name`, `--method` and
`--trace-id` filters work against what the logger actually writes. The existing cache was deleted
when this landed, because its entries were written in the pino shape and nothing reads them any
more.

### D-247 — blong-dev test gives tap 180 seconds, not 30

> _2026-09-21 · tools/blong-dev · active · sha256:d886d000dec3_

`blong-dev test` passes `--timeout=180` to tap unless the invocation sets `--timeout` itself,
because tap's 30s default is smaller than the fixed startup of an integration entry point (13.5s of
`load()` in a 26s file).

The narrower alternative — setting the timeout in each realm's `ci-test` script — was rejected: the
cost is the runtime's `load()`, which every package's tap entry point pays, so the budget is a
property of the runner rather than of a package. It is also the same place the runner already adds
`--allow-incomplete-coverage` and `--coverage-report=none`.

180s rather than 60s because tap hands the same number to the child as its per-test timeout, so this
is a ceiling for a genuine hang rather than a budget a suite approaches; the measured need is 26s,
and CI runs two packages in parallel.

### D-273 — A run is either watched or captured, and the report is the captured one

> _2026-09-26 · tools/blong-dev · active · sha256:4f4e94d09fe4_

A tap run has one reporter, so `blong-dev test` cannot print live output and write the structured
JSON report at the same time. The split is therefore a choice made per run, not a layer on top.

A watched run (a dev run, unless `--report` is passed) keeps tap's own reporter and relays it as it
arrives. That is what tells a person something is happening: a step is visible while it runs instead
of appearing at the end with its duration, which is exactly when a step that waited too long for
something is noticeable. The relayed stream is written to `tap.raw.tap`, which is the machine
readable artifact of a watched run, and no `report.json` is written — the note the run prints says
so.

A captured run (CI, or `--report` in dev) asks tap for the structured report with `--reporter-file`,
so the tool never holds it, keeps the raw stream as an artifact with `--output-file`, and prints
only the failure view. `report.json` and `summary.md` are a captured run's contract.

This supersedes the earlier idea of echoing a buffered artifact after a json run: the json report
does not contain the test process's own records, and an echo at the end is exactly the "nothing
seems to be happening" a long run was complained about for.

### D-274 — Allure producers write their own results and blong-dev merges them

> _2026-09-26 · tools/blong-dev · active · sha256:0a71f27ec492_

A package can report to Allure from more than one producer — a realm's browser tests and its handler
tests — so the question was to merge them or to keep two reports. Merging won, because the CI report
links one report per package and Allure's trend history is kept per package: two reports would have
meant two links, two history slices and two trend lines to keep in step.

The producers do not share a results directory. Each one clears the directory it writes to before a
run, so sharing would make the published report depend on the order the producers ran in, with the
earlier one's results erased. `allure-results` is the browser reporter's and `allure-results-tap` is
the handler tests'.

The merge is one function, `publishAllureReport` in `tools/blong-dev/src/report/allurePublish.ts`,
called by both commands that can be a package's last producer: the tap runner and the browser one.
It stages every results directory that holds anything, moves the trace archives out of the
single-file report into the published `traces/`, hands Allure the package's history slice, and
copies the generated `index.html` and `summary.json` into `.ci-report/publish/` — copying rather
than replacing the directory, so a later producer's run merges instead of deleting what is already
published.

Each result says which producer wrote it (`source: handler-test` from this side), which is what a
reader filters on inside the one document. The framework config no longer asks for a generated
report in CI: the publisher owns generation, and generating inside the test process would have
written a report nobody uploads.

### D-275 — Allure publish is gated on fresh results, not on results

> _2026-09-26 · tools/blong-dev · active · sha256:422b31bf6803_

The Allure publish step is gated on a producer having written results _since_ the published report,
rather than on results merely being present.

Without the gate, every `blong-dev test` in a package that had ever run a browser suite regenerated
a full Allure report: `allure-results` is left behind by whichever browser run happened last, and it
is non-empty, so the merge had something to render every time. In this repository that is every
realm, demo and suite, which turned a zero-cost step into seconds of Allure per handler-test run —
and published a stale run as if it were the current one.

What triggers the regeneration is any producer being newer than the published `index.html`; what is
merged is every producer that has results, because the producers of one cycle do not write at the
same moment: the handler-test run publishes first and the browser run that follows has to merge what
is already there.

### D-285 — report.json is a package's report, not a runner's

> _2026-09-26 · tools/blong-dev · active · sha256:576615465d5a_

A package's .ci-report/report.json describes the package, so it is written one runner's slice at a
time: a producer that is going to report clears its own slice before its run starts (clearRun) and
writes it when the run finishes (writeRun), where IRunReport is one runner's results, IReport.runs
holds every runner of the cycle and IReport.counts is their sum with the status being the worst run.
The clear happens before the run rather than after it so a run that dies mid-way cannot leave the
previous report of that runner to be aggregated as the current one, and only a run that will report
clears anything: a watched dev run writes no report, so it must not clear the slice of the last
captured cycle, and a caller that supplies its own tap reporter owns reporting entirely. Clearing is
runner-scoped because the directory also holds the published Allure report and the browser leg's
trend history, which the blanket .ci-report wipe in blong-dev test deleted — that wipe was the
second half of the bug and is gone. Everything read from the report follows the same rule: a
two-runner package gets a runner table and a Runner-column problem list in summary.md, its failing
tests are attributed to the runner that produced them in the aggregate report, and ci-summary.json
and failures.json carry runners per package plus runner per failure but no singular package runner,
because that field could only ever describe one of the legs.

### D-286 — The CI report prints only what it can prove

> _2026-09-26 · tools/blong-dev · active · sha256:2479f60bf2f5_

The report gained five stats, each derived from data the runners were already writing: the runner
split (per package in its row, summed in a line above the table), test time (per package, per run
and the five slowest tests), skipped and todo tests, coverage movers against the baseline, and where
each failure stands in the base branch's history. Nothing is invented: a runner that reported no
duration contributes zero and stays out of the slowest lists, a package the baseline never measured
gets no mover row, and a section with nothing to say is not rendered at all. Failure provenance is
deliberately a hint, not a verdict, because only a name joins a report entry to a history record:
Allure's result id changes between runs of the same test, so fullName is the only stable identity,
and the two producers do not even share a separator (the browser leg writes file › suite › title,
the handler leg realm.collection.group.step). The index normalises both into one segment list,
matches suffixes with an exact full name first, and drops a name that two tests of one package claim
in one run rather than guessing, which is why ITestEntry now carries the producer's fullName.
Durations are summed per package rather than overlapped, because a package's legs run one after the
other, so the number is test time and not the wall clock of a CI job. Declined: a run-health streak
from the baseline history, and a duration trend in the committed metrics.json — the duration numbers
live in report.json and ci-summary.json instead, so the committed baseline schema stays as it is.

### D-287 — A number and its delta share one cell

> _2026-09-26 · tools/blong-dev · active · sha256:8dcc5e24e4ef_

The CI report's stats live in the cell of the measurement they belong to, rather than in columns or
tables of their own: the Total cell carries the test delta, the Duration cell carries the time delta
and, when the package owns one of the run's five slowest tests, a ⏱️ mark with that test and its
time, and the Coverage cell carries the percentage-point delta plus a direction mark — 🟢 for any
gain, 🔴 for a loss of more than a point, 🟡 for a smaller loss, and no mark when coverage did not
move or there is no baseline to compare against, since a mark that says which way cannot be drawn
for a number that stayed put. The separate Δ Tests column, the Slowest tests table and the Coverage
movers table are gone; the ranked data they held is still in ci-summary.json as coverageMovers and
per-package durationMs, so nothing was lost for an agent. The slowest test is marked in the duration
cell because the timeout budget is per test, and the row that has the time is where a reader looks
for the reason; a test name in a cell is cut at 48 characters so a long generated name cannot
stretch the table. The prose above the table keeps only what no row can say: the package count and
the run's total test time (with its own delta, which needs metrics.json to carry tests.durationMs),
the split by runner, and the comparison with the last merged main. That durationMs field is the one
schema addition this needed: it is optional, so a baseline committed before it simply has no
duration delta and the report states the time alone rather than inventing a comparison.

### D-299 — Fixed the trace chunk bug rather than documenting it

> _2026-09-27 · tools/blong-dev · active · sha256:f8e9be0fd195_

The blong-dev pattern page had to describe trace, and the command only read 0-trace.trace: on a real
failing run from this repository chunk zero held 333 bytes and the run itself sat in 1-trace.trace,
so the command printed an empty timeline. Documenting that as a limitation would have enshrined a
defect in a page whose purpose is to tell a reader what the tool does, so the fix was made instead -
every numbered chunk in order, a message when there are none, and a test - and the post tells the
story because the mistake is more instructive than the feature. Recorded as a todo and then closed.

### D-335 — The memory index stores entries verbatim, with no LLM ingest

> _2026-09-30 · tools/blong-dev · active · sha256:b0752a036264_

The bank runs `retain_extraction_mode: chunks` with observations off, so ingesting an entry costs
one embedding call and no model call, and a search returns the entry as its author wrote it rather
than a paraphrase produced by whichever model happened to be configured. That is why `llama3.2:3b`
is adequate here even though Hindsight documents a 65k-output-token target for fact extraction: that
path is not used. A bank switched to `concise` extraction would need a stronger model and would
return rewritten text, which is the opposite of what an agent citing a memory entry wants.

### D-337 — Reranking stays on, and it is where the search latency goes

> _2026-09-30 · tools/blong-dev · active · sha256:bf2f58a9facf_

Comparing the embedding models showed the cross-encoder, not the embedding model, decides the
result: with reranking on all three candidates rank every benchmark query identically (92% hit@1,
MRR .929) and with it off they differ only by noise (39-44% hit@1). It is also the entire latency
budget — 7.5 s per query at 591 entries against 66 ms with it off. Reranking was left enabled
because 42% hit@1 is a poor answer to finding an entry by meaning, and the corpus is still small
enough for seven seconds to be tolerable. Nothing in the code or the bank says this, which is the
reason for the entry. Revisit when the tree outgrows the waiting, and prefer a per-call escape hatch
in `memory search` over a bank-level change: the setting is per bank, so flipping it would silently
slow — or speed up — every other caller.

### D-342 — Docs and skills are knowledge pages in the same bank, keyed by path

> _2026-10-01 · tools/blong-dev · active · sha256:15376192e3dd_

Documentation pages and skill files are knowledge pages in the same bank as the entries, told apart
by a tag rather than by a second bank, so one query can span them and one repair path can reconcile
each stream against its own slice of the tree. The plan these came from carried a page_id beside a
nested tags: {type, stability}; here the page id is Hindsight's document_id, which is the upsert
key, and the tags are flat: kind:documentation, stability:stable and tier: for a page,
kind:agent-skill, scope:behavioral-instruction and execution:procedural for a skill. The id is
derived from the path, so doc-patterns-memory and skill-blong-handler replace their own document
instead of leaving a fragment behind, and no page carries the memory tag, which is what keeps the
committed benchmark and the default search unchanged.

### D-345 — The cspell dictionary is sorted case-insensitively, by code unit

> _2026-10-01 · tools/blong-dev · active · sha256:86b3ba067630_

The file was already in that order in 383 of its 384 words, so that is the collation
`blong-dev cspell` implements: lowercased values compared by code unit, which leaves `Béziers` after
`bullnose` instead of moving it next to `bge`. A locale-aware collation was rejected even though it
is the more usual choice for a word list: it would have reordered about ninety entries and buried
the handful of placements the sort exists to fix. Two entries differing only in case compare equal
and the stable sort leaves them as they were — `semlog` and `Semlog` are one word to cspell, and
there is no order a reader could call the correct one.

### D-426 — Glossary managed in a marker-delimited region

> _2026-10-07 · tools/blong-dev · active · sha256:15cb56552c6c_

The glossary is a concept document (`docs/blong/docs/concepts/glossary.md`) managed by
`blong-dev glossary` inside a region delimited by an HTML comment marker pair, with one entry per
paragraph: a bold term, an em dash, and a one-sentence definition that links to the page explaining
it. Entries sort case-insensitively by code unit. A markdown table was rejected because a definition
wrapped at the 100-column width does not fit a cell and a table reviews worse in a diff. `add`
inserts a new term or replaces the definition of one already present, because the term is the key of
a map and refining a definition is the common edit. `check` enforces order, a forty-word ceiling and
that every relative link resolves.

### D-480 — One test keeps the legacy type tag on purpose

> _2026-10-10 · tools/blong-dev · active · sha256:bdc61e89473c_

`describeHit` reads a kind as `tagValue(tags, "kind") ?? tagValue(tags, "type") ?? hit.type`, so a
`type:` tag is the backward-compatible fallback for documents ingested before the rename.
`hindsightOutput.test.ts` is the only test carrying a `type:documentation` fixture, and renaming it
to `kind:` would leave that branch uncovered, so it stayed while every other test and the docs table
moved to `kind:`.

### D-484 — The hook skips what no tool reads, visibly

> _2026-10-10 · tools/blong-dev · active · sha256:1cddabe0bd94_

The pre-commit hook filters the staged paths with `checkable` (the predicate `core/blong-lint` grew
for F-327) and passes only the ones a tool reads: a Dockerfile or a `package.json` is not a lint
argument, and asking the linter about them made the hook refuse a legitimate commit. A package whose
staged set is entirely unreadable reports "nothing to lint" and does not fail; a mixed one names the
paths it left out, so a skip is visible, never silent, and the file counts a tool prints now match
what it actually read. `blong-dev lint --files` still refuses a path no tool reads when a caller
names it, which is F-327 lesson and a different question from what git staged. Paths owned by no
Rush project (the skills, `cspell.config.yaml`) are named as not linted by this hook.

### D-538 — Prose: summary comment plus @@ reference, markdown as source of truth

> _2026-10-13 · tools/blong-dev · active · sha256:3ccdf6f11001_

The reasoning around code lives in one place: a memory entry. A source comment carries a summary and
cites its target with `@@` — a memory id (`@@D-476`), a doc page and section
(`@@doc:patterns/memory#anchor`), or a skill and section (`@@skill:blong-realm#layers`). One
grammar, one resolver, one linter: greppable as plain text, validated by
`blong-dev memory refs --dangling` and `blong-dev memory check --refs`. In a markdown file the link
is the reference — a doc page, a skill and a memory entry point at a page or a skill with a normal
relative markdown link, and the `@@doc:`/`@@skill:` spelling exists only for files that cannot carry
a link: source, YAML, shell, code comments. Markdown stays the source of truth; hover, links and
go-to-definition in VS Code come from the existing `undertree.rest-fs` extension reading a derived
index (`blong-dev memory export`), never the reverse, so there is no second writer and no move away
from the readable files. Ids are monotonic and an entry leaves the file only through `retire` or
`prune`, which leave a retired-ledger line, so an old reference resolves to a warning that names its
successor instead of dangling or silently pointing at a new entry. The entry meta line keeps its
shape — "changed" is answered by git, not a new field — so the format and `check` do not change. The
full rationale, the command surface and the sequencing are in `plans/memory-prose/PLAN.md`.

### D-550 — close keeps the entry; retire removes it and leaves the ledger line

> _2026-10-14 · tools/blong-dev · active · sha256:b5c2feb2ba61_

Closing an entry and retiring one are two verbs, and the difference is the record rather than a
flag. `close` keeps the entry and gives it its terminal status - a friction `resolved`, a todo
`done`, a decision `superseded` by the `--by`/`--reason` it names - appending `--note` for the
outcome; the body is never dropped, whatever the kind. `retire` is for an entry that should not be
in the files at all (a duplicate, a mis-filing, work that was cancelled): it removes the entry and
leaves its id in the `## Retired` ledger line, recording `--reason` in the fate, with `--purge` to
drop the line as well - the only thing that frees a number.

This replaces the `--keep` flag and the special case that made a bare `close` on a todo behave
differently from the other two kinds (D-343, D-549). A body that a close could drop, and only for
one of the three kinds, was the trap that lost T-341 and T-217: the caller had to know the kind
before knowing whether the details would survive. `prune` stays as the checked batch form - a
mandatory reason, and a refusal while any file still cites the id.

### D-563 — Allure's application bundle is externalized by blong-dev

> _2026-10-17 · tools/blong-dev · active · sha256:fe40c7a19984_

Allure inlines its whole web application into every single-file report as a base64 data URL,
about 3.5 MB of a 4.8 MB page, while the bundle is byte-for-byte identical across reports built by
one Allure version. The upstream change that would write it as a separate file was declined
(allure-framework/allure3#353), so blong-dev patches the generated page: every base64 JavaScript
data URL is decoded into `allure-main-<sha256-16>.js` and the tag is pointed at it. Content
addressing makes the file shared rather than merely external. The CI workflow sets
`BLONG_ALLURE_MAIN_URL=../../../_assets/allure` and `BLONG_ALLURE_MAIN_DIR=_assets/allure`, so every
package writes the one file into a per-run directory and every page of every tool and run loads the
same URL from the site root; deploy-report copies that directory to `docs/_assets` through its
`assets` input. A browser therefore downloads and caches the bundle once, and the reports repository
stores one blob instead of one 4.8 MB page per package. Without those variables the bundle stays
beside the page, referenced as `./allure-main-<hash>.js`, which keeps a locally opened report
self-contained. The step runs after the report is copied into the published directory, in
`publishAllureReport` and in `buildFailuresBundle`, and removes bundle files the patched page no
longer references when the bundle is not shared.

### D-564 — Allure's analytics ID is configurable, off is explicit

> _2026-10-17 · tools/blong-dev · active · sha256:fbedbffc6227_

Allure 3.17's report template hardcodes both `analyticsEnable: true` and its own Google Analytics
property (`G-xxx`), with no plugin option to change either, so the generated page is patched after
Allure writes it. `BLONG_ALLURE_GA_ID=<G-...>` replaces the measurement ID in the script URL and in
the `gtag('config', ...)` call; `off`, `none` or `false` removes the analytics scripts entirely;
unset leaves Allure's own tag in place, because what a run collects is the operator's choice rather
than a default this tool should change. The replacement is textual on the ID the page already
carries, so a template change that renames or moves the tag leaves the page untouched instead of
corrupting it, and an invalid ID is refused with a warning rather than injected into the page.

### D-565 — Docs analytics is opt-in per build, from its own variable

> _2026-10-17 · tools/blong-dev · active · sha256:f4ed7ea062ac_

Docusaurus builds the site once and serves it statically, so the measurement ID has to be baked in
at build time. `docusaurus.config.js` therefore adds the `gtag` plugin only when `BLONG_DOCS_GA_ID`
is set, which keeps a local build and `yarn start` silent and stops a property from receiving
developers' traffic; `anonymizeIP` is on. The variable is deliberately not `BLONG_ALLURE_GA_ID`: the
documentation site and the CI reports are separate properties that may have different owners, and
tying them together would make one run's setting silently change the other. A deploy passes it once,
as `BLONG_DOCS_GA_ID=G-... yarn deploy`. Verified both ways by building with the variable (the tag
appears in `index.html`) and without it (no `gtag` reference at all).

### D-607 — memory: areas may predate their package

> _2026-10-23 · tools/blong-dev · active · sha256:5cb709096fc3_

packageAreas now unions the rush.json projects with every folder that already holds a .github/memory
directory, so an area is valid before its package exists: a realm is planned, and its decisions
recorded, before the scaffold writes the folder. The scan is one level under each root folder and
skips common, dev, dist and node_modules; listMemoryFiles and listScopes discover those files too,
and memoryPaths.test.ts covers the case.

### D-647 — blong-dev user add writes the access rows, not the API

> _2026-10-27 · tools/blong-dev · active · sha256:8e4a341f1174_

blong-dev user add writes the access rows itself (core_resource, access_user, access_credential, the
hasRole triples and the access_pathRefresh call) instead of calling access.user.add over the
gateway. The point of the command is to bootstrap the first login, and at that moment there is no
session to call the API with and often no reachable gateway at all, while the database is reachable
with the same configuration blong-dev sql already resolves. The cost is that a framework change to
the write sequence must be mirrored here; the mitigation is that the command copies the handler's
exact semantics (the PBKDF2 parameters it stores beside the digest, the edge rebuild inside the same
transaction) and verifies the outcome by reading back whether the granted roles reach the
accessLogin action, so a drift shows up as a wrong answer from the command rather than a user who
cannot log in. In the same spirit, --password is the NEW user's login secret and the database's own
password is --db-password: the natural meaning of the flag was the former, and the connection
options keep the names blong-dev sql uses.

### D-650 — blong-dev user passwd rotates the credential and warns on a weak secret

> _2026-10-27 · tools/blong-dev · active · sha256:5706661c7fad_

blong-dev user passwd rotates the credential instead of replacing it: the stored password rows are
deactivated and a new active one is inserted, which is what access.profile.password.change does for
a self-service change, so the login that reads the active row stops accepting the old secret
immediately and the previous hashes stay visible. The active access_policy supplies both the digest
parameters and minLength, so a credential the CLI writes is hashed the way the realm would hash it.
A secret shorter than minLength only warns by default, --strict refuses it and --force silences the
warning: the policy governs the page that changes a password rather than the row, a short bootstrap
secret authenticates perfectly well, and a deployment with no password page is exactly the situation
where a refusal would leave no route in at all.

### D-719 — A reference nothing resolves is an error, in every command that checks one

> _2026-10-31 · tools/blong-dev · active · sha256:ac1325a3e23b_

check --refs, refs --dangling and audit now all fail on an id a memory body cites and nothing holds,
and they fail on an id two files hold as well, because a citation is a promise: the entry it names
was renamed, pruned or never written, and a reader who follows it learns nothing. Inline code and
fenced blocks are exempt, the same exemption the source scanner makes, because a body that shows the
form of a reference is illustrating it rather than pointing at an entry. The three commands share
one implementation, so they cannot drift into the disagreement that let 89 broken citations
accumulate while the gate reported none. The verdict is a failure rather than a warning because a
warning is what accumulated: nothing read it, and the count grew from 57 to 89 unnoticed.

### D-779 — db backup dumps through mysql2 into a hand-written zip

> _2026-11-06 · tools/blong-dev · active · sha256:fe3d7ac25d4a_

A development database that a person edited or a deployment seeded cannot be recreated from the
repository, and the dev cluster holds one (blong-sport) that must survive every experiment, so
blong-dev gained db backup. It dumps through mysql2 over the same .blong_devrc connection blong-dev
sql uses, because the machines the CLI runs on have no mysql client tools and the dev stack
publishes MySQL's port and nothing else; kubectl exec into a pod would bind the command to one
cluster. The archive is a zip because a dump is one file an operator copies off the host, and the
zip container is written by hand (store or deflate, UTF-8 names, CRC-32) rather than pulled in as a
dependency for one format. The default folder is dev/backup beside rush.json: predefined, git
ignored, discoverable by the next session, and mountable into a k3d node as the backing of a
local-path volume. The dump is tables, views and rows with AUTO_INCREMENT counters stripped; it
deliberately omits routines, triggers and events, and the command fails loudly rather than writing a
truncated file it cannot finish.

### D-801 — One config file, .blong_callrc, shared by call and proxy

> _2026-11-10 · tools/blong-dev · active · sha256:f59c8b7b961a_

`blong-dev call` and `blong-dev proxy` read one file, `.blong_callrc`. The name was chosen by the
user, who answered a Slack question that `blong-dev call` itself asked on the deployed chat realm —
the question was the command's live test, so the answer arrived through the feature it named. The
file holds servers by alias, a route from method prefix to server, default payloads by method or
prefix, and the prefixes whose routes the gateway serves without auth, whose params therefore travel
as plain JSON.

### D-807 — A plan task is a checkbox, a title and an area

> _2026-11-11 · tools/blong-dev · active · sha256:5b9af247480f_

A plan's work breakdown is a contract a command parses, so the task line is stricter than the prose
around it. It is `- [ ] <title> · area: <area>`, and everything below it that is indented or blank
is the task's detail.

The title becomes a memory entry's title, which is what fixes it at the title budget — 100
characters since `@@D-863`, which raised it from 80 so a title can name its subject and its verb
without being abbreviated into something generic. The area is a package folder or a reserved root
area, because it decides which `todo.md` the entry lands in. The detail may hold paragraphs, lists,
fenced snippets and a `verify:` line, but never a heading: a memory entry holds prose, and a heading
inside its body would be parsed as the next entry's structure.

A checkbox inside a fenced block is not a task, and neither is a checkbox outside the work
breakdown, so a plan can still show a question's options as a checklist. After creation the line
gains the entry's id and reads `- [ ] @@T-531 <title>`; nobody writes that token by hand, because a
token that points at no entry is worse than no token.

### D-808 — A plan keeps titles after approval; the memory keeps the detail

> _2026-11-11 · tools/blong-dev · active · sha256:26109656a273_

A plan holds the detail while it is being written and stops holding it once it is approved. The
reason is that the two records drifted: a task edited in the plan was not the one the executing
agent read, and a closed memory entry did not move the plan's checkboxes.

So approval moves the detail — `blong-dev plan tasks --apply` writes each task's body into a memory
todo and trims the plan line to its checkbox, its title and the new reference. From then on the
reasoning is maintained with `memory edit`, and the plan is the board: what is left, what is done,
and what each task is called. `blong-dev plan sync` is the repair pass, which re-reads the entries,
ticks the boxes, and renames a plan line whose title changed in memory.

The cost is one extra lookup per task while executing. The benefit is that a reader of the plan and
an agent executing it can never disagree about what the work is.

### D-809 — memory close ticks the plan through the @@T- token

> _2026-11-11 · tools/blong-dev · active · sha256:7f6f5941ec0f_

Closing a memory entry ticks the plan task that names it, and reopening unticks it. The link needs
no new metadata: the `@@T-531` token in the plan already is the link, so the close scans the small
`plans/` tree for a task line carrying the id and flips only that character.

Only a line whose checkbox opens a task is touched; prose that mentions the id is left alone. A task
adopted into more than one plan ticks in every plan that names it, because that is what each plan's
reader expects. `--plan <file>` narrows the scan to one plan and `--no-plan` skips it, for the case
where an entry is mentioned without being owned.

A scan on every close was chosen over storing a plan path on the entry: the memory format has three
meta fields, adding a fourth would touch the parser, the checker and every file, and the token a
reader already follows is the better index. The scan reads only files whose names make them plans,
and a checkout has a few dozen.

### D-810 — A plan's front matter carries its issue and channel

> _2026-11-11 · tools/blong-dev · active · sha256:f2ea44bd7c99_

A plan records what the tooling needs to find it again in YAML front matter: the slug, the title,
the status, the repository, the issue number and URL, and the Slack channel's platform, account,
name and conversation id. Front matter is what a parser reads without guessing at prose, and GitHub
renders it as a metadata table at the top of the issue.

`blong-dev plan init` writes it; nobody hand-edits the generated keys. The issue body is generated
from the plan without the front matter, under a line that names the local file, and is regenerated
on every `plan sync` — so the issue is a mirror and never a second source. A plan longer than
GitHub's 65 536-character limit is cut at the limit with a note saying so, because refusing to
publish leaves the team with no record at all.

The issue is found again by its exact title when the front matter does not already hold a number, so
a plan whose file lost its metadata still updates the issue rather than creating a second one. The
label is `plan` by default and is created when missing.

### D-811 — a plan task line links to its memory entry

> _2026-11-11 · tools/blong-dev · active · sha256:6e1f842a28ca_

A plan's task line names its memory entry as a markdown link, not as a bare `@@T-531` token. The
token is what `memory close` flips the checkbox through, but a reader of the plan is the other
audience, and a token they have to search for is a poor table of contents: the link opens the entry
in the editor, and the issue published from the same plan rewrites it to a github.com URL, so the
shared copy is navigable too.

The target is relative to the plan's own folder, because `plans/<slug>/plan.md` is what a reader
opens; two levels up reaches the repository root, and the anchor is GitHub's slug of the entry's
heading (`### T-531 — Scaffold the realm` becomes `t-531--scaffold-the-realm`, the em dash dropped
and its two spaces leaving two hyphens). GitHub resolves a relative link in an issue body from the
repository root instead, so `plan sync` rewrites every relative target to
`<repo>/blob/HEAD/<path>#<anchor>` on the way out; the two destinations cannot share one string.

A bare token is still parsed, because a plan written before the link form, and an entry with no file
layout to point at, must not stop working. `plan check` reports the drift and `plan sync` writes the
link, which is also how a plan converted earlier gains links without being recreated.

### D-812 — a plan channel's topic leads with the issue link

> _2026-11-11 · tools/blong-dev · active · sha256:43b9d0a3e105_

The topic of a plan's channel leads with the GitHub issue URL, and the plan repairs it through
`chat.channel.topic` rather than by opening the channel again. Slack shows a topic in the channel
header and cuts it off, so a link written after the plan title is a link nobody sees; first, it is
the first thing a person landing in the channel can click, and a bare URL in a topic is rendered as
a link.

The channel is created once and its id stored, so a second create cannot update it — the name
answers `name_taken` — and the topic is not fixed anyway: a plan may be approved before its issue
exists, and a plan may be retitled after it. The realm therefore has the one primitive the repair
needs, an authenticated route that sets the topic of a conversation the caller names, and
`plan sync --topic` is what calls it. Without that route the only way to fix a topic was to delete
the channel and open another, which throws away the conversation the plan's questions are answered
in. The flag is `--topic` and not `--channel` because `--channel` takes an id on `init` and `draft`,
and the boolean guard turned the valued form into `--channel=true` (`@@F-941`).

### D-813 — the plan front matter records where its channel opens

> _2026-11-11 · tools/blong-dev · active · sha256:286b72c83610_

A plan's front matter records where its channel opens (`channelUrl`) beside the conversation id,
because the two answer different questions: the id is what `chat.prompt.ask` addresses, and the URL
is what a person clicks. The URL is Slack's own deep link,
`https://slack.com/app_redirect?channel=<id>`, which opens the channel in the client or the browser
from the id alone — no workspace id in the string, so the plan stores one link whatever team the bot
belongs to, and a plan that is moved to another workspace still points at its channel.

`plan init` writes it with the rest of the channel facts, and `plan sync` backfills it on a plan
approved before the key existed, so the front matter answers the question without a second approval
run. `plan status` prints it, falling back to the same computation when a plan names only the id.

### D-815 — a plan lists its decisions and frictions from the memory

> _2026-11-11 · tools/blong-dev · active · sha256:f47229cf21bd_

A plan is where the decisions and frictions taken while it executes become visible: `memory add`
with `--plan` writes a line into a `## Decisions and frictions` section, and the tool keeps it
current. Without it the record exists only in the memory files, and a reader of the plan — or of the
issue it is published as — sees a plan that never seems to have taken a decision or hit a problem.

The line is the same markdown link a task carries, plus the status, so the board says what was
decided and whether it still holds without a second lookup. The section is tool-owned: the first
entry creates the heading, a repeated id replaces its line rather than repeating, `memory close`
rewrites the status as it closes the entry, `plan sync` re-reads every line against the memory and
re-anchors a retitled entry, and `plan adopt @@D-…` puts an existing decision there rather than in
the work breakdown. Only lines that name an entry are rewritten, because a plan is prose and a
hand-written bullet in that section is the author's.

A todo is refused: the work breakdown is where work goes, `plan tasks` and `plan adopt` write it,
and a todo listed beside the decisions would be work the board never ticks. An id the memory no
longer holds is reported by `plan sync` and its line left in place — deleting it would lose the
record of a decision that was retired, and `plan check` is where a dangling reference is the error.

### D-825 — An FAQ entry is recorded by search and merged by hand

> _2026-11-12 · tools/blong-dev · active · sha256:cf93cdaaf2a4_

The FAQ is a memory kind of its own (faq.md, Q ids, open/answered) rather than a tag on an existing
one: a question has its own lifecycle, its own body shape and its own maintenance, and folding it
into decision.md would make close and the section rules ambiguous.

memory search records the question, because a search is the only place a question is actually asked;
memory answer writes the answer and its certainty, and refuses an answer that cites no @@ reference
while the entry has evidence, so the record points at the entry or page that holds the reasoning
instead of restating it.

An answer is a lead, never the result: it records what a result set pointed at, not a fact anything
checked, so it must not be reported as settled. Every answered question therefore carries a
Confirmed: line, written as no by memory answer and flipped by memory confirm with the note saying
what did the checking, or by answer --confirmed when the check happened while writing. A search
never promotes an unconfirmed answer into a result to rely on, and audit keeps listing the ones
still unconfirmed; when a question cannot be confirmed the note says what would settle it.

Duplicates are merged deliberately with memory merge, not automatically at the audit threshold: the
similarity is a heuristic over word endings and a short list of ignored words, good enough to name a
pair for a person, not good enough to discard one entry without a look. A merge never confirms a
question — a confirmation belongs to the conclusion, not to the wording.

The Evidence line holds @@ references, so the existing refs --dangling gate already covers a
question whose evidence was pruned or renumbered.

### D-826 — blong-dev help is one registry rendered at three levels

> _2026-11-12 · tools/blong-dev · active · sha256:9f840af821b1_

The CLI's help is a registry rather than text per command. `tools/blong-dev/src/help/commands.ts`
describes every command, verb, option and example once, and `src/help/render.ts` renders it at the
three levels the CLI answers: the command list, a command with its verbs, and a verb with its
parameters. `cli.ts` resolves the level before dispatch (so `--help` is never swallowed by a
command's own parser), `usage.ts` is the published face, and each command prints from the registry
instead of carrying a usage block. The reason is progressive disclosure: the instructions and the
skills carry the invariants, and the parameters are discovered from the tool at the moment they are
needed. A new verb or option is added in the registry, and every level that mentions it follows. A
usage error ends with `usageHint(command, verb)`, so an incomplete call teaches the caller where the
parameters are documented. Memory keeps its full usage text in `src/commands/memory.ts`, because the
memory format is used in every session and an agent should not have to call the tool to learn it.

### D-867 — The root ignore file names paths, and a gate checks the source tree

> _2026-11-15 · tools/blong-dev · active · sha256:5eb37a048576_

`.gitignore` listed `temp` on its own, which git matches as a _name_ at any depth: it was written
for Rush's `common/temp`, and it also matched `realm/blong-blob/gateway/temp/` and
`orchestrator/temp/`. An ignored directory is not cloned, so the blob realm's sweep handler and its
route existed in every working copy — `blob.temp.cleanup` worked here — and did not exist in CI,
where the same call answered `undefined` for three runs. The tests were right and the repository was
wrong; nothing in the tree could see it, because the files are there until you clone.

Two changes. The root file now names what it means — `/common/temp` and `**/temp/*.api.{json,md}`
for API Extractor's reports — so a folder named after what it does is never mistaken for a build
artefact by accident. And `tools/blong-dev/src/repo/ignoredSourceGuard.test.ts` is the gate: it asks
git what it is ignoring under every package `rush.json` declares and fails on anything that is
source.

The guard keeps two exclusions, both decided by _whose_ rule it is rather than by a path pattern. A
package's own `.gitignore` is the package's decision — `core/blong-kukum` ignores the fixture realm
its end-to-end test generates — so a rule that comes from a file inside the package is left alone,
while a rule from the root `.gitignore` applies to folders it has never heard of and is reported.
Build output, API reports and lockfiles are exempt by name. The first run of the gate found the two
`temp` files and nothing else, which is what a gate that works looks like on a tree that does not.

### D-916 — A decision or friction must say whether it belongs to the active plan

> _2026-11-19 · tools/blong-dev · active · sha256:52ebd0f29b44_

A decision or a friction taken while a plan is being executed belonged on that plan's board only if
whoever wrote it remembered `--plan`. Nothing checked, and the failure is silent in the worst way:
the entry is written, the board never mentions it, and a reader of the plan cannot tell "nothing was
decided" from "nobody remembered the flag". That is how ten decisions and frictions landed in the
lukaot plan's own history without ever appearing on its board.

So the question is asked by the tooling rather than by the habit. `plan init` and `plan sync` record
the plan being executed in `plans/active.json` — inside the gitignored folder, beside the plans it
names, so a checkout with no plans has no pointer either. `memory add` for a decision or a friction
then refuses to guess: with an active plan and neither `--plan <slug>` nor `--no-plan` it fails,
naming the plan and both flags. A draft is not active, because nothing is being executed yet; when
the pointer is missing or stale the newest approved plan is the answer, so a checkout that predates
the pointer still gets the protection.

`--no-plan` is the escape hatch and it is deliberate: an entry about the tooling itself, or one that
belongs to no plan, must be recordable without being filed against a plan it has nothing to do with.
The other kinds are untouched — a todo is never listed on a plan, and a question is not work at all.

### D-917 — A created task is its link, under a formatter guard

> _2026-11-19 · tools/blong-dev · active · sha256:ba0919cc307c_

A created task is one line and the title is inside the link:
`- [ ] [@@T-531 Scaffold the realm](…/todo.md#t-531--scaffold)`. A created decision is the same
shape without the checkbox. The two-line form this replaces — the link, then the title indented
under it — failed twice: the title beside the link wrapped wherever the markdown formatter decided,
and every later render then had to guess whether the line below was the rest of the title or a
leftover from a previous one, which is the guess that produced the repeated titles (`@@F-768`).
Moving the title inside the link removes both: there is no second line to wrap onto and no second
line to mistake for a leftover.

A long title still makes a long line, and a formatter would re-wrap it — a wrapped line breaks the
link text across lines, which is what the board reads as two tasks. So every run of item lines is
preceded by one `<!-- prettier-ignore -->`, written by `spaceOutPlan` and not by hand: the guard is
attached to the first item of the list and covers the whole list, prose and headings stay the
formatter's, and `plan sync` reads a plan with the guard in it as already rendered (`@@D-919`).

`blockIsRendered` compares the block line by line, not by content: the wrapped shape says the same
words but is not the shape the tooling writes, and tolerating it would leave the board reading one
task as two. The whole block is replaced, never only its first line, which is what makes one
`plan sync` enough to heal a file that already carries the damage.

A task that has no link yet — a plan that has not been published — keeps the one-line draft form
with the `· area:` suffix, because that is the shape a person edits and `plan tasks` still reads it.

### D-919 — A plan's item lists carry a formatter guard; the rest of the page is formatted

> _2026-11-19 · tools/blong-dev · active · sha256:118ba6aebeaa_

The work-breakdown lines of a plan are records, not prose: the tooling writes them, `plan check`
compares them and the GitHub issue is published from them. A markdown formatter that re-wraps a long
task title changes how the board reads — a wrapped link splits into what a reader sees as two tasks
— so the lists are exempted from formatting while the rest of the page stays the formatter's:
headings, prose and tables are still wrapped and spaced by prettier, and a badly wrapped paragraph
in a plan is still repaired by it.

The exemption is a `<!-- prettier-ignore -->` above each run of item lines, emitted by
`spaceOutPlan` and never written by hand. The comment attaches to the first item and covers the
whole list, so one is enough for any number of tasks; a blank line does not end the guarded run but
any other non-indented line does, so two lists separated by prose each get their own. `plan sync`
reads a guarded plan as already rendered, which is what makes it idempotent.

The alternative — keeping the lines short enough not to wrap — was rejected because a task title and
an `@@T-` link cannot be made short: the anchor repeats the title slug. The guard also lets the
renderer keep the title inside the link, so there is no second line to wrap onto at all (`@@D-917`).

### D-921 — A plan closes by its front matter, and the pointer is cleared

> _2026-11-19 · tools/blong-dev · active · sha256:65bc932d27d6_

A plan is closed by its own front matter: `status: closed`, with a `closed:` date beside
`approved:`, and `plans/active.json` cleared. `approvedPlans` only considers `status: approved`, so
a closed plan disappears from the pointer, from the fallback and from the `--plan` enforcement that
`memory add` applies; `plan sync` reads the same key, so it publishes a closed plan without
re-activating it. What a close does not do is close anything on the board: the entries stay in their
own packages with their own statuses, and the plan keeps listing them as the record of what was
decided while it ran.

The tooling has no `plan close` verb, so the close is three manual steps — sync, edit the status,
clear the pointer — recorded as a todo rather than papered over, because a status a person typed is
one `plan sync` away from disagreeing with what the tool decided. The order matters: a sync while
the plan still says `approved` writes the pointer, so the clear has to come last.

Clearing the pointer used to be a no-op: the read fell back to the newest remaining `approved` plan,
so closing lukaot and then blob left the answer on `plans/plan-workflow/plan.md`, a board whose only
unticked line was a draft nobody had turned into an entry. An empty pointer now means no plan is
active, and the fallback is only for a pointer that is absent (`@@D-922`). A reader who sees
`--plan <slug>` in a refusal can still be looking at a plan that finished and was never closed — the
`plan close` verb is what would stop that, by refusing to close a board with open boxes rather than
by guessing on the reading side.

### D-922 — An empty pointer means no plan is active, not the newest approved one

> _2026-11-19 · tools/blong-dev · active · sha256:654ebbbbb66f_

An empty `plans/active.json` means no plan is active. The file is written in two shapes and they
were read as one: absent meant "a checkout that predates the pointer, so fall back to the newest
approved plan", and `{}` — what `writeActivePlan(root, undefined)` writes to forget a plan — also
fell through to the same fallback, which made forgetting a no-op. So `readActivePlan` now decides on
the file's content, not only its existence: a pointer naming a plan still approved is that plan, a
pointer naming nothing at all answers `undefined`, and only an absent or unusable pointer keeps the
fallback D-916 relies on.

The cost of the old reading was visible in this repository: closing the lukaot and blob plans
cleared the pointer, and the very next read answered with `plans/plan-workflow/plan.md` every time —
a plan whose remaining work was a draft line nobody ever turned into an entry. The enforcement that
keeps a decision on the live board was therefore pointing at a board no one was executing, which is
worse than naming none: it trains a reader to pass `--no-plan` without reading the question.

What this does not decide is whether a plan may be closed while boxes are open — that refusal
belongs to the `plan close` verb the todo asks for (`@@T-737`). This entry only makes the pointer
mean what it says, so work done with no plan live is recorded as such rather than attached to
somebody else's finished board.

### D-967 — A plan is claimed by the host that works it

> _2026-11-23 · tools/blong-dev · active · sha256:105b94537d89_

A plan is a local folder and a board at once: the work breakdown, the front matter and the memory
entries the tasks link to are all on the disk of the machine that created it, because `plans/` is
gitignored. Two hosts working one plan therefore edit two memory trees that only agree by accident —
one closes a task the other still lists, and neither can see the other's board.

With no folder on the second machine the claim alone only protects a plan where both hosts have a
copy, so a plan has **two handles**: the folder, and the published issue. `plan claim` takes either
— the file, or an issue URL or number, which it rebuilds into `plans/<slug>/plan.md` from the body
the tool published, stripping the header and marker it wrote, and claims in the same step. The slug
comes from the title unless `--slug` names the folder, because a title guesses badly for a name a
command has to type. `plan release` takes the same two handles, and after a claim from an issue the
number is the one a person still has at hand. What does not travel from the issue is the folder's
support files (`plan.prompt.md`, a backup beside the plan): a host that claimed from the board gets
the board, and needs nothing else to claim and work the tasks, whose detail is in the memory.

So a plan is claimed by the host that works it, and the claim has to be visible where both hosts can
read it. The front matter holds `claimed`, `claimedAt` and `claimedBy`, and the published issue
carries the same fact twice: a sentence a person reads ("claimed by `ms-02` (kalin) on 2026-11-23")
and an HTML marker the tool parses (`<!-- plan-claim host="ms-02" at="…" -->`). The issue also
carries two labels — `plan-claimed` and `plan-host:<name>` — so the issue list answers who holds a
plan without opening anything, and a takeover replaces the host label rather than adding a second
one. The issue is the authority: `claim` reads its marker first, so a stale checkout cannot take a
plan another host is working, and every verb that writes — `plan tasks --apply`, `plan sync`,
`plan adopt`, `plan init`, `plan claim`, `plan release` — refuses a foreign claim unless `--force`
says the operator means it. `plan check` and `plan status` report the claim without refusing, and
`readActivePlan` now counts only the plan this host claimed, so an approved plan nobody holds no
longer makes `memory add` demand a `--plan`.

The provenance sentence an entry opens with follows the same rule: it names the issue from the
moment the plan is published, because the issue is what any reader can open and what says whether a
local copy exists. `plan tasks` writes the folder while there is no issue yet, `plan init` rewrites
what it just created once the issue exists, and `plan sync` catches plans published before the rule.

The other half is release. A finished or suspended plan belongs to nobody, so `plan release` clears
the claim and the active pointer, and `release --remove` deletes `plans/<slug>/plan.md` — keeping
the folder and its support files — and rewrites every entry whose provenance sentence named that
file to link the issue instead. That is the answer to the mirrored sentence: it is true while a host
works the plan, and once the file is gone the issue says it is the source of record.

### D-968 — A bulk release is done, the removal it implies is left to its owner

> _2026-11-23 · tools/blong-dev · active · sha256:6a7f6e78b692_

Asked to "release all 9 local plans", the request splits into one step that is unambiguous and one
that is not. Releasing is what was asked: `plan release` clears the claim and the active pointer and
republishes the issue, and on these nine — none claimed — it leaves every file byte-identical and
every issue unchanged, verified by diffing snapshots taken before the run. What makes the release
mean something is `--remove`, which deletes `plans/<slug>/plan.md`; that deletes nine files the user
never named, so it is not a step the wording of the request carries.

The decision was to do the release and leave the removal to its owner. The person was asked in the
editor and answered that they were away (the harness answers for them), and this repository's rule
is that away is not consent to decide alone (@@D-820 @@D-823), so the question went to `#blong-ask`
as a yes/no card naming all nine, the reversibility (`plan claim <issue>` rebuilds a board from the
published body, proved on #296) and the one command that finishes the job. Until an answer arrives
the nine sit released with their files present, which is a valid state — a plan nobody holds, ready
to be claimed — and not the stale-copy state the removal was meant to end.

If the answer is yes, the finishing command is `plan release <slug> --remove` for each of agent,
blob, chat, feedback, i18n, lukaot, plan-workflow, sport and test-ui; the folder and its support
files stay, and each issue header is rewritten to say it is the source of record.

The answer came back in `#blong-ask`: yes, delete them. The nine were then released with `--remove`
— the file gone, the folder and its support files kept (agent keeps its blueprint and persona, sport
its model and rules, lukaot its captures) — and every issue now opens with "The local
`plans/<slug>/plan.md` was removed on 2026-11-23, when the plan was released. This issue is the
source of record". The lesson the split carried: a release of unclaimed plans is a no-op on the
files, so a request to release a batch is really a request to decide their removal, and asking cost
one round trip instead of nine deletions nobody reviewed.

### D-1012 — A paraphrase is folded on the bank's ranking, and shown with its answer when it is not

> _2026-11-25 · tools/blong-dev · active · sha256:e8b280d010e7_

A search records the question it asked, so a question asked twice used to be recorded twice unless
the two spellings shared a word key. Three signals were measured on this repository's bank before a
rule was chosen. The title comparison is deterministic but blind: Jaccard over stemmed words
gives 0.20 for "what highlighter library do we use for code blocks" against the entry that answers
it, and 0.50 for "code colouring dependency" against the same title, because a terse title and a
wordy question share little vocabulary even when they mean one thing. The bank does understand the
paraphrase, but its similarity measures shared words: with the tree's entries alone, three
paraphrases scored 0.73, 0.75 and 0.76 against the answered question while four unrelated questions
peaked at 0.55–0.64; a fresh, unanswered duplicate of the same words scores 0.83, higher than the
answered original. So the fold is: the word key first, which is exact and cannot be wrong; then the
bank's best question when it clears 0.7, which catches a rephrasing the words miss; and below that
the question is recorded and the question it resembles is printed with the answer it already has and
the one command that folds the pair. Two consequences are part of the rule. The fold is decided on a
recall of the questions alone rather than on the search's own hits, because the search returns a
fixed number of results and prose fills them — a fold that depends on whether a question survived
the cut works one day and not the next. And the answer is printed where the question was asked, not
left behind `memory show`, because a search is a question and a pointer is an invitation to ask
again. A wrong fold is visible rather than silent: it appends an `Asked:` line carrying the new
wording and the entry's total count, and one `memory merge` reverses the alternative. None of these
numbers could be trusted until the bank held only the tree's entries (`@@F-841`): a test fixture
ranked above the answered question and made the similarity look meaningless.

### D-1042 — The backtick-means-example rule is markdown only

> _2026-11-28 · tools/blong-dev · active · sha256:dec506ae1333_

The code-span rule that makes a token in backticks an illustration is now decided per file: a
markdown file keeps it, because that is how a doc page or a skill shows the syntax, and a code file
drops it, because a backtick there is a comment-writing habit rather than markdown. The escape hatch
for a deliberate example in code is a comment block carrying `memory-refs: example`, which the scan
honours in every file; the block is the unit rather than the line, because a paragraph explaining
the token writes it more than once. Skipping the rule for code is what lets the linter see the 1813
references the tree already held and the editor link them, so the two readers agree on what a
reference is again. The editor is deliberately the more generous of the two: a quoted token that
actually resolves is still linked in a markdown page, because a page that writes a real id in
backticks means that entry, while the linter — which would have to resolve every example to tell the
two apart — skips them all.

### D-1073 — A plan names its tracker in the front matter, and `github` stays the default

> _2026-12-03 · tools/blong-dev · active · sha256:f00c76998283_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`tracker: blong-ticket` selects the ticket path; an absent key keeps today's `gh` behaviour, so no
existing plan changes meaning. The ticket call goes through `executeCall`, the same seam `planSlack`
uses, and resolves its server from `.blong_callrc` — so pointing the tool at the deployed ingress is
a configuration edit, not a code change.

### D-1074 — The plan ticket carries the plan body as its description

> _2026-12-03 · tools/blong-dev · active · sha256:7eff9b87ea4b_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

The mirrored issue therefore reads like the issue `gh` publishes today, and the tasks stay in memory
as they do now. One document, two surfaces; no third copy of the plan.

### D-1077 — The callrc cannot import blong-config without a build cycle

> _2026-12-03 · tools/blong-dev · active · sha256:cc7e44c90272_

`.blong_callrc` has to honour `BLONG_MASTER_KEY` the way the loader does, and the obvious route —
import `@feasibleone/blong-config` and reuse its render — is impossible: blong-config and
blong-template both keep `@feasibleone/blong-dev` in devDependencies for their `ci-lint`/`ci-test`
scripts, so blong-dev depending on either closes a cycle that `rush build` rejects. The deprecated
`cyclicDependencyProjects` escape is not worth a repository-wide exception, and removing the
devDependency from those packages would break the convention for one caller.

The CLI therefore opens the one form a sealed value actually takes: a string matching
`${decrypt('<hex>')}` is decrypted with `ut-function.cbc` (a 64 hex-character key; the ciphertext
validated as hex with a length that is a multiple of 16), walking plain objects and arrays and
leaving every other string alone so a payload template that is not a credential keeps its meaning. A
missing key, a wrong-size key or non-hex ciphertext is an error naming the file and the path,
because the alternative is what happened here: `plan init` reported `MLE login failed` while the
real cause was a password that was still a template.

### D-1090 — comply errors on a site citing a todo this change closed

> _2026-12-03 · tools/blong-dev · active · sha256:819cdc802ab1_

Closing a plan's tasks failed the commit hook for every comment that cited one: this change closed
all 25 realm/blong-ticket todos and `memory comply` reported 98 sites, because a status change to
`done` was an error beside `superseded` and `resolved`. The instruction text and the pattern page
say the opposite — a done todo is the record of the work behind the code and stays the citation,
since the code still does what that task says it does.

Decided: `done` is a warning, like an `edit`. A retired entry and a superseded or resolved one stay
errors, because those cite reasoning that moved or no longer holds. `comply` names a done citation
with ⚠ and the commit passes; `commands/memory.test.ts` pins both halves — a done todo does not fail
it, and a superseded decision still does.

Left open deliberately: `resolved` sits with `superseded` while the pattern page says a resolved
friction stays the citation, and the same argument applies to it. Changing that was outside what was
approved, so it is recorded here rather than acted on.

### D-1113 — `plan claim` and `plan release` are the agent path's only state writers

> _2026-12-05 · tools/blong-dev · active · sha256:9ded18f87d06_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`blong-dev plan claim <ticket>` reads the ticket, writes `plans/<slug>/plan.md` from it, tags the
ticket `plan-host:<host>` and moves it to `inProgress`; `plan release` moves it to `review`. The
realm's own claim does not touch `stateId`, so there is one place to look when a ticket moved. A
ticket already carrying this host's tag is claimable — that is what makes an assignment made in the
portal the same act as one made on GitHub.

### D-1161 — A plan started from its own channel names itself

> _2026-12-10 · tools/blong-dev · active · sha256:1f2d3039a8e8_

A plan started from its own channel names itself. The channel is `plan-<slug>` and the folder under
`plans/` is that name without the prefix, so `blong-dev plan init` takes no argument when the run
answers in a channel: the tool derives the slug from `BLONG_CHANNEL_NAME` (or from the socket the
session serves, `@@D-1160`) and finds `plans/<slug>/plan.md` itself. The argument stays as the
override, for the plan the channel does not name — an older plan being republished, or a second plan
in one channel.

The alternative was to require the slug and document it in the skill, which makes the model repeat a
fact the runtime already gave it, and a wrong repetition is a plan published under a folder nobody
looks in. The derive is the inverse of `planChannelName`, so the two cannot disagree about what a
channel's plan is called.

An agent also cannot be relied on to know whether it is in a channel at all, so the run says what
happened instead of staying silent: its first line is `# plan: <slug> — named by the channel <name>`
when the channel named it, `# plan: <slug> — the only plan under plans/, no channel named it` when a
single plan was taken, and a refusal that says this run is in no chat channel when there are none or
several. The channel's address line follows once it is recorded. The blong-plan skill documents the
three answers as the check to make before naming a plan, and a `plan` workflow channel's instruction
block tells the session the same thing, so neither route depends on the other.

Verified by `plan.test.ts` (`plan init names the plan its channel carries` and
`plan init says so when no channel named the plan`).

### D-1162 — A plan ticket is published into the backlog unless the plan is claimed

> _2026-12-10 · tools/blong-dev · active · sha256:5950f11c7d46_

A plan published as a `blong-ticket` ticket follows the claim the plan file carries. A plan with no
claim is created in `backlog`, named in the create call rather than taken from the workflow row: the
worker pool draws a candidate when `stateId = 'todo'` (or when a lease has expired), and the pool's
filter is the `plan` tag alone, so a plan created in `todo` would be work the host that just wrote
it can claim on its next free pass, without a person deciding anything. `plan init --no-claim` is
that publication, and the run says the ticket waits in the backlog.

A plan that `plan init` claims by default is published claimed: the ticket is created in `backlog`,
then `ticketClaim` moves it to `todo` and adds `plan-host:<host>` and the `claimedBy` assignee, the
login the session runs as. The front matter and the board say the same thing, which the old
behaviour did not: it recorded a claim locally and published a ticket labelled `plan` alone, so a
reader of the board saw unclaimed work in a folder a host had taken. Creating the ticket out of the
pool and moving it in with the claim keeps a failed claim in the backlog, where a re-run's edit path
claims it, instead of leaving a `todo` ticket no host tag names. The guarantee the earlier rule
protected survives for a publication without a claim, and a claimed `todo` ticket is not automatic —
approving the plan is the decision to execute it.

The alternative for the state was the `plan` workflow's `initialStateId`, which is `backlog` today.
That holds only while the row says so: the state is data an editor can change, and a deployment
whose workflow row starts at `todo` would silently claim a plan published without one. Naming the
state in the create call makes the rule a property of `plan init`.

The edit path claims only a ticket still in `backlog` — the way a `--no-claim` publication converges
when the plan is approved again — and leaves a ticket past it where it is, because that is
somebody's work in flight. The issue tracker already published claimed labels plus `--add-assignee`;
the read that decides whether to add them now includes the assignees, so a claim whose login a
release removed is repaired on the next publication instead of being skipped because its labels
still hold.

The host tag is the assignment, and since `@@D-1236` the worker enforces it without being told: its
own claim filters on `plan-host:<engine account>` unless the deployment names another `tagName`, and
the account alias is also the `host` this verb writes, because the realm exports it as `BLONG_HOST`
into the session's commands. A tag written from a checkout outside a session still falls back to
`os.hostname()`, so a plan published by hand names the machine it was published from.

Verified by `plan.test.ts`: a `--no-claim` init asserts `stateId: 'backlog'` and the backlog line; a
default init asserts the ticket is created in `backlog`, claimed into `todo`, with the
`plan-host:<host>` tag, the `claimedBy` assignee and the queued line; an existing issue whose labels
hold but whose assignee was taken off is assigned again without the labels being rewritten.

### D-1163 — A plan is reviewed as a draft issue, reused between plans

> _2026-12-11 · tools/blong-dev · active · sha256:de06a67ecb3a_

A plan written in a chat channel is reviewed before it is approved, and the reviewer has no access
to the host that wrote it, so `blong-dev plan draft` copies the plan into a GitHub issue and the
review happens in its comments. The body is the whole plan — every section and the detail under each
task — because `plan init` is what later moves that detail into memory entries and leaves titles
behind; a reviewer shown the trimmed form would be approving a list of headings.

The draft is an issue rather than a ticket: it carries the `draft` label
and **no status label at all**, because a draft is a document and not work — the `status:backlog` it
used to carry put it in the same column as planned work, and a reviewer of the deployed run asked
why a plan under review wore a backlog badge. It is claimed with the same labels a plan is —
`plan-claimed` and `plan-host:<host>`, plus the body marker — so the claim is the one mechanism both
readers already understand. The plan keeps `draft` and `draftUrl` in its front matter, which is the
handle used to release it.

Drafts are reused rather than accumulated: the command rewrites the draft the plan already records,
else takes over the newest released `draft` issue nobody holds, else creates one. `plan init`
releases the draft when the plan is approved and `plan release` releases it when a plan is dropped,
and releasing **closes** the issue: a read draft is a document nobody is reading any more, so an
open one sits in every list as work nobody started. Reuse therefore expects a closed draft and
reopens it, which keeps one free draft in the repository and makes the link in a conversation stable
across rounds.

The command publishes nothing when the run has no chat channel, and prints nothing either: the
person is at this machine, the plan file is the review, and a link that does not exist must not be
offered. The line a caller needs is `# draft <url>`, printed last, and the skill says to put it in
the message that asks for the review and in every message that asks for the next round.

Verified by `plan.test.ts`: creation with the `draft` label and the claim, reuse of a released
(closed) draft with no create and a reopen, silence in a run with no channel, and the release —
claim labels off plus a close with reason `completed` — when a plan is approved.

### D-1185 — The verb is named `e2e`

> _2026-12-12 · tools/blong-dev · active · sha256:dd5a3574c0d4_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

The owner chose it over `kustomize`. The workflow's job is called `e2e`, people say "the e2e run is
red", and the workflow's name (`Kustomize E2E`) is printed in the verb's header, so the shorter name
does not hide which workflow it reads. A second e2e workflow later would need a qualifier rather
than a rename.

### D-1186 — `e2e` is its own verb, not a `--workflow` on `ci failures`

> _2026-12-12 · tools/blong-dev · active · sha256:6c3b7d9de921_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

`failures` is built around the reports site's bundle, the operation summary and the `reports`
artifact. A Kustomize E2E run has none of the three, and the order in which its evidence is read is
the opposite (artifact first). Teaching `failures` a second data model would make every branch of it
conditional; a second verb keeps the `failures` path untouched.

### D-1187 — The artifact is read before the failed step's log

> _2026-12-12 · tools/blong-dev · active · sha256:9625827972f0_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

The reason lives in `cluster-state.txt` (the operator's throw, the CR's `lastResult`, a pod's
termination message) and in `ci-diagnostics.txt` (backend and workload logs). The step log only
names the command that timed out. Printing the step first sends the reader back to the artifact,
which is the call F-622 exists to remove.

### D-1188 — `e2e` defaults to the newest completed run of the workflow, not the release-please PR

> _2026-12-12 · tools/blong-dev · active · sha256:c264771d0d48_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

The workflow is path-filtered and runs on pull requests that touch the listed packages. The
release-please PR usually touches version files, so it often has no e2e run; scoping the default to
it would answer "no run" most of the time. An explicit `--pr`, `--sha`, `--branch` or `--run` still
scopes as it does for `failures`.

### D-1189 — The artifact is downloaded into `dev/ci/e2e/<run>` and reused

> _2026-12-12 · tools/blong-dev · active · sha256:078b7b7d3a69_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

`gh run download` refuses to write over files it has already written, so the existing `reports` path
either reuses the unpacked directory or clears it first. The e2e path uses the same rule under its
own directory, which keeps the two artifact caches from deleting each other and makes a second look
offline.

### D-1190 — The answer is a list of signals with provenance, never one invented verdict

> _2026-12-12 · tools/blong-dev · active · sha256:7219b0c5da31_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

The artifact can hold several independent reasons (a CR error, a CrashLoopBackOff pod, a failed
migration Job, an operator stack). Choosing one and calling it the cause would be a guess that reads
as a finding. Each signal names the file and the heading it came from, ordered by how close it is to
the failure; when none is found the answer says so and prints the orientation sections it did see.

### D-1191 — `gh` is required, and there is no reports-site fallback

> _2026-12-12 · tools/blong-dev · active · sha256:2a91a0c59ed2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

The reports site publishes `Build` bundles only. A missing or unauthenticated `gh` means the
artifact and the step log are both unreachable, so the verb must say that and exit non-zero rather
than fall back to a site that will never have the run.

### D-1197 — A published plan names itself in the channel, the session and the assignee

> _2026-12-12 · tools/blong-dev · active · sha256:3caefee02ece_

A plan published from a chat has three things to say outside the plan file, and each of them was
missing: the channel said nothing about it, the transcript it was published in had no way back to
it, and the issue was assigned to whoever owned the `gh` token rather than to the account the
session runs as.

The channel's topic now names the plan from the moment there is something to read —
`<draft url> · Draft: <title>` while it is under review, `<issue or ticket url> · Plan: <title>`
once it is approved — because a person arriving from Slack looks at the header first, and a topic
that names only the plan sends them looking for the link. `plan init` and `plan draft` both make
that call; `plan sync --topic` is the repair for a title that changed later.

The session row now records the plan itself: `agent.session.link` writes `planSlug`, `planTicketId`
and `planUrl`, and the transcript's status bar renders them as a button to the ticket or a link to
the issue. A chat session's row carries its channel in `ticketId`, so without this the work it
creates has nowhere to sit and the bar had nothing to open — while a ticket session's bar has always
shown its ticket. The session id reaches the command in the same channel context as the channel and
the login (`BLONG_SESSION_ID`), because the command is the only thing that knows both halves.

The assignee is the account's own login. The deployment names it on the engine account
(`githubLogin`), the realm resolves it once and exports it as `BLONG_GITHUB_LOGIN`, and the plan
verbs prefer `--login`, then the channel context, then the `gh` token's owner. A plan meant for the
bot was being assigned to a person's account, and the list said so to everyone who did not open the
issue.

### D-1211 — A plan draft refuses a checkout that is dirty, off the base branch or behind it

> _2026-12-12 · tools/blong-dev · active · sha256:40b90a5c69d6_

A plan describes the tree it was written from, so `blong-dev plan draft` now refuses a checkout that
cannot be described: uncommitted changes (work nobody has explained), a branch other than `main` (a
plan written from a feature branch describes that branch, and its `T-` numbers come from a memory
tree the base branch does not have — which is how two plans collide), and a checkout behind `main`
(the plan is about to describe a tree that already moved).

Only one of the three can be fixed without asking anybody: a pull when nothing is uncommitted
changes no work of the caller's, so the message says to pull and rerun. The other two are questions
for the person — proceed as it is, or clean up or switch first — and `--force` is the answer they
give. The check is the command's, not the instructions': a skill that asks an agent to look at
`git status` is advice, and the deployed run showed the agent proceeding anyway.

The plan records what it was written against: a `baseCommit` (twelve characters) lands in the front
matter on the draft, so a reader comparing the plan with the tree needs no fetch to know which tree.
The fetch the check itself makes is bounded at ten seconds and runs with `GIT_TERMINAL_PROMPT=0`, so
a private remote cannot turn a draft into a prompt nobody can answer.

### D-1240 — Every memory write requires the route; an unresolvable workspace refuses

> _2026-12-13 · tools/blong-dev · active · sha256:dc86baa91bca_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

The owner chose refusal over a silent local fallback, because a fallback would reproduce exactly the
collision `F-945` records. The client therefore distinguishes one failure: it cannot resolve
`core.counter.next` to a server (no `.blong_callrc` above the workspace, or no route, or no server
the file can name). That is a refusal naming the route and the file it looked for. A call that
resolves and then fails is an error carrying the gateway's message, which is the same rule. Tests
supply an injected counter, so the suite never needs a backend and never pretends to have one. The
consequence is deliberate: a checkout with no route can no longer add, import, migrate or publish a
plan, and the fix is the configuration, not a flag.

### D-1242 — `renumber` reserves its target and refuses a below-mark number

> _2026-12-13 · tools/blong-dev · active · sha256:b288707db8b7_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

A number below the shared mark may already be allocated in another workspace, and the mark cannot
tell allocated from free. The default repair becomes `memory renumber <id>` with no `--to`: allocate
the next shared id. A supplied `--to` is claimed by calling
`next({counterName, atLeast: number - 1})`; if the answer is not that number the target is at or
below the mark and is refused, unless `--force`, which writes the target anyway and prints what it
accepted. The old id is retired in the ledger as today, so it stays out of local allocation too.

### D-1243 — `--purge` stops freeing a number globally

> _2026-12-13 · tools/blong-dev · active · sha256:4e73dca82cb8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

The shared mark never goes down, so a purged id remains allocated across workspaces. The local
ledger line can still be removed, and `highestId` still counts entries and ledger lines, but the
documentation's "the only thing that frees a number" is no longer true and must say what is.

### D-1244 — Cross-file id checks cover entries and retired ledger lines

> _2026-12-13 · tools/blong-dev · active · sha256:c3c22d0af714_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

`renumber` today validates only with `findEntry`, which sees entries across files but not retired
lines; `memory check` compares an entry with the ledger only inside one file (`T-845`). A target
that is a retired id in another file is accepted. The helper reads every memory file of the kind and
reports the entries and ledger lines that hold the id. `renumber` refuses any holder; `add --id` may
still take back a retired line in the target document, which is what `clearRetired` already does,
and refuses every other holder. `import` and `migrate` use the allocated range and call it only for
an id a caller pinned.

### D-1245 — Allocation precedes the write, and a failed write leaves a gap

> _2026-12-13 · tools/blong-dev · active · sha256:1f6865d4d849_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

Title, area, status and kind are validated first so an ordinary usage error never consumes an id.
The range is reserved before the first file is touched, because a write that fails after the mark
advanced is harmless (the numbers are simply unused), while a write that succeeds before the mark
advanced is a collision waiting for the next workspace.

### D-1294 — The docs static server resolves its root once and guards with `path.relative`

> _2026-12-17 · tools/blong-dev · active · sha256:2157ef82c19e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

`tools/blong-dev/src/docs/staticServer.ts` checks
`candidate !== root && !candidate.startsWith(root + sep)`; CodeQL's path-injection sanitizer does
not accept that multi-argument `resolve` + `startsWith` shape, and the check also depends on `root`
being absolute. Normalize `root` with `resolve` at entry and reject candidates whose
`path.relative(root, candidate)` is `..`, starts with `..` + separator, or is absolute, then keep
the `index.html`/`.html` fallbacks inside that root. Dismissing path injection is rejected because
traversal containment must be provable.

### D-1298 — Derived totals and the index leave the tracked files; totals are computed views

> _2026-12-17 · tools/blong-dev · active · sha256:4f768bc5772e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/537).

A stored total must change whenever any entry changes, so it is a guaranteed merge conflict on every
parallel write. The entries already are the rows being summed; `memory summary` and the CI job
summary provide the visible rows without keeping a second copy of the truth.

### D-1299 — Each entry carries its own digest instead of a shared checksum row

> _2026-12-17 · tools/blong-dev · active · sha256:a7294d344aaf_

Planned in [the plan](https://github.com/feasibleone/blong/issues/537).

A shared count catches a hand edit only by being updated with every edit, which is the conflict
being removed. A digest in the entry's meta line travels with that entry, merges cleanly beside
other entries, and still makes an accidental hand edit fail `memory check`.

### D-1300 — The merge unit is the entry id, not its line position

> _2026-12-17 · tools/blong-dev · active · sha256:4a9f79cf3520_

Planned in [the plan](https://github.com/feasibleone/blong/issues/537).

Appending and moving blocks makes two independent branches overlap in git's line diff. Merging
parsed entries by id lets both sides contribute and keeps conflict reporting for the case that
genuinely needs a person: one entry changed two ways.

### D-1301 — Entry order is canonical by numeric id inside each status section

> _2026-12-17 · tools/blong-dev · active · sha256:a91de50641f5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/537).

A stable order makes appends independent of branch history, keeps diffs small, and lets the merge
result be reproducible. The one-time reorder is part of the migration.

### D-1302 — The driver is installed per checkout, with a command path for hosted merges

> _2026-12-17 · tools/blong-dev · active · sha256:ef161ef96049_

Planned in [the plan](https://github.com/feasibleone/blong/issues/537).

Git only runs custom drivers where they are configured, and GitHub's merge does not run a local
driver. `blong-dev git merge-driver install` configures the checkout; when a PR still reports a
conflict, the agent resolves it locally with the installed driver or `blong-dev memory merge`, then
pushes. The workflow and skills say this explicitly.

### D-1367 — A ticket-tracked plan is drafted on its unmirrored ticket

> _2026-12-19 · tools/blong-dev · active · sha256:30f734461aa3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

`plan draft` currently always publishes a GitHub draft issue; the requirement is a ticket that is
not mirrored and a draft synced to it. With tracker `blong-ticket`, `plan draft` creates or updates
one local ticket in `backlog` carrying the whole plan (type/workflow/tag `plan`, channel fields) and
records `ticketId`/channel in the front matter; `plan init` later finalizes that same ticket and
creates the memory entries. A `plan.mirror: false` (or `--no-mirror`) on the ticket publication
keeps `mirrorId` null so no mirror runs; the GitHub draft path remains for tracker `github`.

### D-1368 — The claim records the login so release can clear the assignee

> _2026-12-19 · tools/blong-dev · active · sha256:79ab7f87e404_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

`claim()` today computes `claimedBy` only for an issue number, so a ticket-only plan's claim writes
the ticket assignee but leaves the front matter without the login; `release()` then passes no login
to `ticketRelease`, which keeps every assignee. Recording the login whenever a ticket or issue is
claimed, and passing it to the ticket release, makes the assignee assertion real and the ticket
hand-off complete. The ticket release already moves the state to `review` and removes `plan-host:`
tags; the test asserts the assignee is gone with them.

### D-1374 — Provenance edits go through the memory API so every entry is re-signed

> _2026-12-19 · tools/blong-dev · active · sha256:51b9be005b86_

Planned in [the plan](https://github.com/feasibleone/blong/issues/560).

The checksum covers the canonical entry body (`memoryDigest.ts`). Replacing the sentence with raw
file IO leaves the old digest in the meta line and makes `memory check` fail; editing through a
memory module function that renders with `entryLines`/`signMeta` keeps the checksum valid and
preserves the rest of the entry.

### D-1384 — Memory counts ride the CI Summary table as one column per memory kind

> _2026-12-19 · tools/blong-dev · active · sha256:223d5fffd8b6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/561).

Each package row gets `Todo`, `Friction`, `Decision` and `FAQ` cells so a reader compares packages
vertically, which a fenced list of files and status rows cannot do. A single opaque `Memory` cell
would hide which kind changed; separate columns match the memory files. Columns appear only when
memory data exists, the same rule the `Not run` and `Coverage` columns follow.

### D-1385 — Memory cells read `open/total` with the actionable status as the numerator

> _2026-12-19 · tools/blong-dev · active · sha256:170f1d794a46_

Planned in [the plan](https://github.com/feasibleone/blong/issues/561).

For `Todo` the numerator is `open`, for `Friction` it is `open`, and for `Decision` it is `active`;
`FAQ` shows its answered count. The total keeps the resolved/done/superseded half visible as
`total - open` without a second column or a second table. Unparsed entries are counted and surfaced
by `memory check`, not rendered as a fake status. The header labels the format so no legend table is
needed.

### D-1386 — Repository-level memory is a `(root)` row in the same table and is included in the totals

> _2026-12-19 · tools/blong-dev · active · sha256:cbc3c64e8ae8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/561).

`.github/memory/` is the largest scope (101 open todos, 84 open frictions and 146 active decisions
today) and has no package row of its own. Showing it as a `(root)` row with `—` in the test columns
keeps it visible; summing it into the totals keeps the totals true to `blong-dev memory summary`'s
overall totals. Placing the row after the package rows keeps the package list alphabetically
ordered.

### D-1387 — The totals row sits at the top of the table and the prose keeps only values without a cell

> _2026-12-19 · tools/blong-dev · active · sha256:abb14f8f35ab_

Planned in [the plan](https://github.com/feasibleone/blong/issues/561).

A totals row directly under the header is where a reader looks for the run's numbers and it keeps
each delta in the same cell as the value it changes (`@@D-170`). Removing the duplicated counts,
test time and baseline comparison from the prose takes the second copy away rather than moving it;
package count, build number, runner split, missing/silent package warnings, skipped/todo and failure
attribution remain because the table has no column for them. `outside the tests` moves into the
totals Duration cell beside the test time, matching the per-package cell format.

### D-1388 — `ci-report` reads memory counts from the checkout, not from an artifact or the memory job

> _2026-12-19 · tools/blong-dev · active · sha256:7a5836715ff8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/561).

The report is rendered once from the repository tree and must also render locally; reading the
memory files in `ciReport` keeps one renderer and no job-order dependency on the parallel `memory`
job. Counts remain derived from entries and are never stored (`@@D-1298`). The memory job's only job
becomes the `memory check --refs` gate.

### D-1396 — Rationale is an R- memory kind whose body is the plan's problem and design

> _2026-12-20 · tools/blong-dev · active · sha256:9fcb7fdc0465_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

A rationale outlives the plan folder and the ticket it was born in. Making it an `R-` entry gives it
an id, a lifecycle status, a package scope, reference resolution and a place in the semantic index;
storing it in plan front matter or the ticket description leaves it out of all of those.

### D-1397 — A rationale records its planned date in the meta line and its implemented date in the body

> _2026-12-20 · tools/blong-dev · active · sha256:84235b906d10_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

The meta date of a memory entry is the day it was written, which is when a rationale is `planned`;
the transition to `implemented` adds one `Implemented: YYYY-MM-DD` line at the top of the body and
keeps the original date. Both state dates stay visible without changing the meta-line grammar every
existing file and parser relies on.

### D-1398 — The plan's primaryArea names the package that owns its rationale

> _2026-12-20 · tools/blong-dev · active · sha256:d5982d3a129b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

A plan changes several packages, but its rationale belongs in the package that carries the work, not
in the root `cross-cutting` scope. `primaryArea` is reviewable in the draft; `plan init` derives it
from the first non-reserved task or decision area when the draft omits it and writes it back; the
backfill has the same explicit override for old tickets.

### D-1399 — Hindsight groups open work through observations scoped by lifecycle, not by kind

> _2026-12-20 · tools/blong-dev · active · sha256:1683313a8a84_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

The live bank already enables observations, but with per-kind/area/status scopes,
`observations_mission: null` and `max_observations_per_scope: -1`; the result is hundreds of
unthemed observations and no grouping across kinds. An entry is retained under a scope that includes
`memory` and `work:open` or `work:closed` (derived from status) instead of kind, area and status,
and the consolidation strategy names a bounded mission for those scopes. That lets a todo, a
friction and a decision consolidate into one theme while kind, area and status stay as recall tags.
Seeded budgeted recall is the fallback when observations are unavailable or empty, so the command is
useful before consolidation catches up.

### D-1400 — Memory grouping is a read command with JSON output; the skill makes the plan

> _2026-12-20 · tools/blong-dev · active · sha256:992db40b8260_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

`memory group` discovers candidate groups and prints ids, titles, statuses and areas; it does not
decide what work to do or write a plan. The `plan-from-memory` skill reads the entries, chooses the
group and drafts the plan; `plan from-memory` only scaffolds front matter and links to existing
entries. Separating discovery from judgement keeps the CLI predictable and the plan reviewable.

### D-1401 — The ticket backfill reads and rewrites through the plan ticket client, not SQL

> _2026-12-20 · tools/blong-dev · active · sha256:eae78fcb56f6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

The tickets live in the blong-agent deployment's database. `planTicket.ts` already reaches the
ticket realm through `blong-dev call` and `.blong_callrc`, so the backfill adds find, mirror and
event reads there and edits descriptions through `ticket.ticket.edit`. It filters to plan tickets
whose mirror row has kind `github` and an external id, includes every state and skips a ticket whose
description already links an `R-` entry.

### D-1404 — Explicit entities are attached to retained entries only when the pilot shows they aid grouping

> _2026-12-20 · tools/blong-dev · active · sha256:33f81944d44e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

With `retain_extraction_mode: chunks` Hindsight extracts no entities and the bank currently has
none, and `entity_labels` is a vocabulary for LLM extraction rather than a source of entities. The
meaningful lever is explicit `entities` on the retain item, derived from the entry's area package
and the memory ids it cites; the pilot compares grouping with and without them and with graph
retrieval on and off, and the path stays disabled unless it earns its latency.

### D-1408 — One artifact policy generates every deploy scenario's filters

> _2026-12-20 · tools/blong-dev · active · sha256:5b27738b272d_

The dev path globs, browser-only dependency names, dist rule and platform closure live in one policy
module in `tools/blong-dev`; a `sync` verb recomputes the `projectSettings` of `deploy.json`,
`deploy-suite.json`, `deploy-sport.json`, `deploy-agent.json`, `deploy-chat.json` and
`deploy-operator.json`, and a `check` verb fails when a scenario drifts or when a project in a
closure has no filters. Rush's deploy schema has no inheritance or include, so each scenario file is
still self-contained; the generator keeps them in step and `artifactPolicy.test.ts` fails when one
drifts. `artifact sync --check` runs in the pre-commit hook (`lint-staged`), in the `blong-dev` test
suite (so the Build's pull-request test run gates it) and is an explicit step in deploy.yaml (both
the tenant and operator artifact jobs) and kustomize.yaml before an artifact is deployed. A
project's `dependenciesToExclude` names only entries its own manifest declares, because Rush filters
declared direct dependencies only and listing the rest was dead repetition. This mirrors the
generated Dockerfile manifest block (`manifests.mjs --write/--check`). Rejected: hand-editing lists
in six scenarios (stale as soon as a realm or platform package is added), generating files only at
deploy time (raw `rush deploy` would silently run unfiltered), and pruning a completed deploy tree
(has to rewrite Rush's `create-links.js` and metadata).

### D-1410 — Deployed manifests carry runtime dependencies only

> _2026-12-20 · tools/blong-dev · active · sha256:964005206078_

Planned in [the plan](https://github.com/feasibleone/blong/issues/567).

`blong-dev artifact normalize <dir>` strips `devDependencies` from each project's deployed
`package.json` before the zip is written. The loader reads all three dependency maps to discover
framework realms (D-1183), so a dev-only realm name left in the manifest is a silent promise the
artifact cannot keep. Rejected: teaching the loader to distinguish artifact and workspace manifests
(two rules in one code path) and leaving the field (the leak the plan removes).

### D-1442 — Browser-only framework packages are build inputs, not server artifact contents

> _2026-12-20 · tools/blong-dev · active · sha256:a9d593679b33_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

`blong-chain`, `blong-template`, `blong-mle`, and `blong-mock` remain available to workspace portal
and Storybook builds but are excluded from the server artifact dependency walk (through
package-manifest devDependency placement where only tests/build use them and the browser-only
exclusion map where the same package also publishes for browser consumers). They are never linked
from the image and never appear in a server artifact. Rejected: moving them into the artifact or
making them runtime platform dependencies.

### D-1443 — A source guard is the executable statement of the boundary

> _2026-12-20 · tools/blong-dev · active · sha256:e6ab9fe4b91d_

The existing runtime-import guard is extended to reject deployed source imports of any
`@feasibleone/*` package other than `@feasibleone/blong` and `@feasibleone/blong-fn` (including
their published subpaths), and to catch `require.resolve`/`import.meta.resolve` spellings as well as
static and dynamic imports. Build and test entries (`index.html.ts`, `bin/`, tests, Storybook) stay
exempt, as does a type-only import erased before runtime. The scan covers the carried core and tool
packages a suite artifact deploys (`core/blong-browser`, `core/blong-server`, `core/blong-realm`,
`tools/blong-log`) as well as `realm/`, `suite/` and `demo/`; `src/components` and `src/widgets` of
`blong-browser` stay exempt because they are Vite client inputs bundled at build time, not modules
resolved from the artifact. Rejected: relying on review alone; the missing module only shows in a
deployed pod.

### D-1494 — A trimmed plan is re-parsed after spacing inserts guard comments

> _2026-12-23 · tools/blong-dev · active · sha256:d63da613c744_

trimItems renders each touched list under a prettier-ignore guard, which shifts every line below the
first list. Keeping the original parse offsets made trimDecisionsToLines splice the decision line at
the pre-guard index and leave its reasoning in place. Re-parsing the spaced lines after the splice
keeps tasks and decisions pointing at their current lines.

### D-1499 — The ticket backfill falls back to the ticket mirror id when ticket.mirror.find is absent

> _2026-12-23 · tools/blong-dev · active · sha256:9f8db4df95f5_

The running ticket gateway does not expose ticket.mirror.find, so the backfill still calls it and
falls back to reading a github mirrorId from the ticket row when the route is missing. That keeps
the backfill usable against the deployed blong-agent database while the route remains the primary
source when present.

### D-1505 — Explicit entities materialise on a clean retain in chunks mode and can group related entries

> _2026-12-24 · tools/blong-dev · active · sha256:19672d05720f_

Explicit entities supplied on the retain item are materialised in `chunks` mode: a clean retain of
the pilot sample with `HINDSIGHT_ENTITIES=1` created 10 entities (`core/blong-gogo` on 10 of 20
documents, `tools/blong-dev` on 8), and the entity endpoints (`/entities`, `/entities/graph`,
`/memories/list?entity_id=`) answer with the linked memories. The earlier empty `/entities` came
from re-retaining unchanged documents: the delta path skips unchanged chunks, so caller entities
were never written; entities require a fresh retain — delete and re-ingest, or changed content.
Graph retrieval on and off returned the same pilot hits and the same ~1.3 s latency, so entities are
kept as an LLM-free grouping key (package references and cited entries) rather than for the recall
graph arm.

### D-1507 — Observation pages group by inherited entities; pages and skills now carry explicit page entities

> _2026-12-24 · tools/blong-dev · active · sha256:d4d6f70353ff_

Hindsight's observation pages (`GET /v1/default/banks/{bank}/observations/tree`, the UI's Pages →
Observations tab) lay observations out as an Open Knowledge Format folder tree, but they group only
by the entities observations inherit from their source memories — never by tags or text. The live
`blong` bank has no entities (`HINDSIGHT_ENTITIES=0`), so all 50 observations fall into `misc.md`;
Hindsight also ignores an entity on more than a third of observations, keeps only entities on at
least two, and renders a single topic file until the entity-bearing set passes LEAF_MAX (120), after
which it splits by folder. Explicit page entities were added to the page and skill documents
(`PAGE:<path>`, `SKILL:<name>`, plus package paths and cited entry ids extracted from the text by
the same `textEntities` helper entries use), on the same `HINDSIGHT_ENTITIES=1` fresh-retain path as
entry entities; the delta retain still skips unchanged chunks, so attaching them means deleting and
re-ingesting the documents. On the pilot, a clean page-entity ingest followed by consolidated chunks
produced observation entities like `concepts/glossary`, and the tree moved those observations out of
`misc.md` into an entity-named topic file; the full folder split still needs more than 120
entity-bearing observations.

### D-1543 — Draft confirmation is one `plan approve` verb that also commits memory

> _2026-12-26 · tools/blong-dev · active · sha256:b8430329afe1_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

`plan init` does the domain work, but staging and committing were left to the model and have
produced mixed commits and uncommitted entries. `plan approve` snapshots memory files around the
init flow, stages only what the plan wrote (and `cspell.config.yaml` when words were added), and
commits `plan: <slug> #<ticket or issue>`. A channel plan still publishes with `--no-claim` because
the channel is the reviewer; a plan with no channel publishes as claimed. `--dry-run` and
`--no-commit` remain for a person who wants to inspect first.

### D-1549 — `plan check` reports an uncreated draft entry as a note, not a problem

> _2026-12-26 · tools/blong-dev · active · sha256:89b7ddb14241_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

A draft's tasks and decisions are plain lines by design because `plan init` creates them on
confirmation; calling them problems made the documented pre-approval gate fail on every draft (seen
in the dependabot and f-1032 planning sessions). For `status: draft`, uncreated tasks and decisions
become notes; approved plans keep requiring ids and links, and missing areas, tracker errors and
drifted or unlinked entries remain problems in both states.

### D-1577 — Treat deploy artifacts, the framework image and the full CI gate as part of the upgrade

> _2026-12-27 · tools/blong-dev · active · sha256:f29034b732bf_

Planned in [the plan](https://github.com/feasibleone/blong/issues/643).

pnpm 12 and Rush `5.183.0` change install layout, filtered install, peer resolution and deploy
injection; the repository's deploy protocol is enforced by `tools/blong-dev`'s artifact policy tests
and `blong-dev artifact check`, while the framework Dockerfile runs filtered install, build and
deploy. The upgrade is not done until the deploy test, suite/operator deploy trees, runtime boot,
Build workflow and framework image job pass, not merely `rush install`.

## Superseded

### D-270 — A watched test run echoes tap, a captured one does not

> _2026-09-26 · tools/blong-dev · superseded · sha256:987ff337a6d6_

A run of `blong-dev test` prints two different things depending on whether its output is watched or
captured, and the reporter is not what decides it.

tap is always asked for its structured report and told to write it straight to `tap.json` with
`--reporter-file`, so the tool never holds the report in memory. The raw TAP stream goes to
`tap.raw.tap` with `--output-file`. That stream is the only artifact carrying the test process's own
records — the framework logs a suite prints — because tap's JSON report does not include them, which
was the real cause of the "CI got quieter, and so did dev" report: the tool was reading stdout into
a string and forwarding nothing but stderr.

A captured run (CI) keeps both artifacts and prints only the failure view. A watched run echoes the
raw stream as the file grows, so a dev terminal shows the framework's records and tap's own view
again. The echo is driven by `CI`, in `shouldEchoRawTap`, so a pipeline or an agent still gets the
failure view and the artifacts without a wall of TAP.

Superseded: the echoed-artifact design is gone. A watched run now keeps tap's own live reporter and
writes its stream to tap.raw.tap; the structured report belongs to a captured run.

### D-343 — Closing a todo removes it, while a friction or a decision is kept

> _2026-10-01 · tools/blong-dev · superseded · sha256:21d766c2bcb1_

Closing treats the three kinds differently, deliberately. A friction and a decision keep their entry
under Resolved or Superseded, because the lesson outlives the status and the id is never reused; a
todo is removed from the file and forgotten from the bank, unless --keep writes it to the Done
section, because the record of finished work is the commit. reopen() now drops the machine-written
"Superseded by ..." line, since an active entry claiming a successor is a claim nothing supports;
the free-text --note and --reason paragraphs stay, because deleting prose an author wrote would lose
more than it fixes. A superseded decision still names its successor only in prose, so the link is
one-directional.

close keeps every kind; removal is retire now

Superseded by `D-550`.

### D-539 — Cross-references are never qualified; a collision is renumbered

> _2026-10-13 · tools/blong-dev · superseded · sha256:8548e6173636_

A memory reference in a comment is `@@F-014` and nothing else — no `@scope` qualifier. Ambiguity
(the same id held by two files) is a different failure from the dangling reference that retirement
fixes: retirement answers an id that no longer exists (55 such references exist in the tree today),
while ambiguity follows from ids being allocated per file. Allocation stays per file, so two
branches adding notes in different packages do not fight over one counter; a genuine collision is
reported as an error by `blong-dev memory refs --dangling` and repaired with
`memory renumber <id>@<scope> --to <new-id>`, which retires the old number in the ledger and points
it at the new entry. The qualified form stays where it already lives: the CLI's own addressing
(`memory show F-014@root`, which has always taken `id@scope`). See `plans/memory-prose/PLAN.md`.

allocation moved from the local file to the shared core.counter.next route

Superseded by `D-1238`.

### D-549 — A closed todo keeps its id; --keep keeps its body

> _2026-10-14 · tools/blong-dev · superseded · sha256:731191fa8dde_

Closing a todo keeps its ledger line but drops its body, and that is what happened to T-341 and
T-217: both were closed without --keep while their ids were cited in code, so the entries became
one-line Retired records and the detail was unrecoverable through the CLI. Two fixes.

First, closing never frees an id and the id is never handed out again: D-538's ledger already
guaranteed this, and a stale note claiming otherwise is what led to the mistake. What closing drops
is the body, not the number.

Second, a body dropped without --keep should be recoverable, so `add` now clears a retired id's
ledger line when the id is given explicitly (memoryEdit.clearRetired). `memory check` rejects an id
that is both an entry and a ledger line, so an explicit re-add has to take the line with it;
`add --id T-341 --body-file <recovered>` is therefore the recovery path, and it reports the fate the
line recorded. The same pass fixed where a missing section lands: insertEntry appended a section
created on demand, so the first restored entry wrote `## Done` below `## Retired`, and `format` now
reorders sections to the kind's canonical order (orderSections) instead of leaving it.

the --keep flag is gone; retire is the removing verb

Superseded by `D-550`.

### D-1504 — Explicit entities do not materialise in chunks mode; entity path and graph retrieval stay off

> _2026-12-24 · tools/blong-dev · superseded · sha256:621eea80943a_

The pilot ran the retain with `HINDSIGHT_ENTITIES=1`: the explicit package and entry entities
reached the documents' `retain_params.entities` with `resolve_entities: false`, but in `chunks` mode
the bank's `/entities` endpoint stayed empty and memory rows kept `entities: ""`. Turning
`enable_graph_retrieval` on or off returned the same group with the same 1.6 s latency, because the
graph had no entities. The explicit entity path stays disabled (`HINDSIGHT_ENTITIES=0`) and graph
retrieval stays off; the entity code remains behind the flag for a bank whose extraction mode can
materialise it.

Superseded: entities do materialise on a clean retain; the empty /entities was a delta no-op.

Superseded by `D-1505`.
