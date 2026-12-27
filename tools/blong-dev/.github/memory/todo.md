# Todo — tools/blong-dev

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`tools/blong-dev`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-002 — Migrate the three root memory files

> _2026-09-15 · tools/blong-dev · open · sha256:c12741630de0_

todo.md first (smallest, proves the format), then friction.md (about 110 entries, roughly 65 moving
to packages), then decision.md in a single commit after an approved dry run (the wood theme block
collapses to the five items the blong-theme skill does not already record). Then the prune pass,
then check --all must be green.

### T-038 — `bin/fixture.ts`-style maintenance commands and `tools/blong-dev` still

> _2026-09-12 · tools/blong-dev · open · sha256:0f900563784c_

hand-roll their own argv handling; `runCli` may fit them too.

### T-046 — Demote headings embedded in migrated entry bodies

> _2026-09-15 · tools/blong-dev · open · sha256:3c9451c5f236_

A migrated body can still contain a '## ' line (decision.md reports unknown section '## Resolved'),
which the parser reads as a section. The migrator should demote such lines (bold or plain) when it
captures a body, and check should keep reporting them until it does.

### T-151 — Memory bodies silently flatten bullet lists

> _2026-09-26 · tools/blong-dev · open · sha256:5c0488d608a4_

A body handed to `memory add --body-file` (and `memory edit --body-file`) loses its bullet lists:
the items are joined into one paragraph with the `-` markers left inside the text, which then fails
`memory check` with MD031 (a list needs a blank line below it). Measured on a then-recorded failure
and @@F-269. Two ways out, either is fine: teach the writer to keep a list's structure (blank line
between blocks, marker on its own line) so a body may be written as prose or as bullets, or say in
the instructions that a body is prose only, so nobody writes a list and then discovers MD031.

### T-152 — Playwright failures have no location in the report

> _2026-09-26 · tools/blong-dev · open · sha256:5750ae123671_

A browser-leg failure reaches the aggregate report and the failures bundle with no file and line, so
its Location cell reads — and the failure table cannot point a reader at the spec that failed. The
data is there: the Allure result a Playwright run leaves in allure-results carries a package label
that names the spec (@feasibleone/blong-access.profile.play.ts in the committed history) and a name
label with the test title, so parseResults should read it and set the test entry's file and line.
Two things improve once it does: the report can show where a browser failure is, and provenance can
disambiguate a test name that several specs of one package share, which today falls back to unknown.
The tap leg already has locations, because tap reports them in its own diagnostics, so this is only
the browser leg.

### T-168 — A closed todo id can be re-issued, re-pointing references at another entry

> _2026-09-28 · tools/blong-dev · open · sha256:44b0b534e67f_

Closing a todo removes the entry, and nextId in memoryEdit.ts allocates highest existing id plus one
across the workspace memory files, so closing the highest todo frees that number for the next one.
D-299 cited a todo for the trace chunk fix; that number was re-issued to the unrelated login-expire
entry added the same day, so the citation silently resolved to another entry until it was closed and
the audit reported it dangling - and this very entry was handed a recycled number when it was filed.
Frictions and decisions do not have this problem because close keeps their heading under Resolved.
Fix: allocate todo ids from a persisted high-water mark, or keep a closed todo as a Resolved heading
with its id, so an id is never re-issued; the memory pattern page already promises ids are never
reused.

### T-180 — Eleven memory entries escape emphasis markers

> _2026-09-29 · tools/blong-dev · open · sha256:03aa15f4b285_

An earlier pass wrote \_ and \* into bodies to stop markdown parsing an identifier or a glob as
emphasis (Registry.\_validations(), \_shared\_, \_.spec.ts). It renders, but it is noise the wrapper
cannot see and the house style uses backticks, and a check for it was left out of that fix because
it would fail eleven entries at once. Sweep them with blong-dev memory edit, writing the token in
backticks instead, and then add the rule to checkMarkdown so the escape cannot come back.

### T-190 — --since cannot filter a Hindsight recall by date

> _2026-10-01 · tools/blong-dev · open · sha256:9d7ad7a8dd7b_

A search cannot be filtered by date: Hindsight's recall() takes query_timestamp only as a scoring
anchor for relative expressions, and temporal_window ranks rather than filters, so --since was
skipped instead of faked. Three designs were checked against the SDK. Rank recent by passing
temporal_window and then drop the hits older than the boundary client-side, using a new date: tag as
the cheap source of a document's date. Pass only query_timestamp and accept that older material
still surfaces, weighted down. Or pre-filter with listDocuments({timeField: 'updated_at',
startDate}) and keep only those document ids, which is the one native date filter and costs an extra
call. Whichever is chosen, the result header must print the date, and changing the default filter
would invalidate the benchmark in plans/memory-index/eval.

### T-192 — Nothing runs the cspell check yet

> _2026-10-01 · tools/blong-dev · open · sha256:71c575698f6c_

`blong-dev cspell check` exists but no gate calls it: neither `lint-staged` nor the CI lint leg
notices a hand-edited `cspell.config.yaml`, so the sorted state depends on the caller choosing the
command. Wire the check in — for a staged `cspell.config.yaml`, or as its own CI step — so a word
added by hand fails rather than living on as a misplacement. The command is in
`tools/blong-dev/src/commands/cspell.ts` and exits non-zero, naming the section and the first entry
out of place.

### T-289 — Json and root files are linted by nothing

> _2026-10-10 · tools/blong-dev · open · sha256:22ed72e7aadc_

Two gaps in what the lint covers. First, `LINT_EXT` and `SPELL_EXT` exclude `.json`, while this
repository eslint config carries a `**/*.json` block, so a package lint checks a `package.json` and
a targeted `blong-dev lint --files package.json` refuses it: the extension table and the eslint
config should agree. Second, the repository root belongs to no Rush project, so `.github/skills/**`
and `cspell.config.yaml` are linted by neither the hook nor `rush ci-lint`; the hook now names them,
and something has to check them — the root can be linted per path with `blong-dev lint --files`, but
the skills carry pre-existing markdownlint debt that a hook checking them would fail on.

### T-313 — blong-dev profile: aggregate a test run's CPU profile per function and line

> _2026-10-10 · tools/blong-dev · open · sha256:3eee50d5eb05_

A CPU profile answered a question nothing else could — which function a suite's seconds actually
went to — and the throwaway probe that read it has been dropped. `blong-dev profile [glob]` should
run the package's tap suite the way `blong-dev test` does, with `--cpu-prof` added to the child's
`NODE_OPTIONS` and the profiles written to a temp directory, then aggregate the largest profile: sum
`nodes[].hitCount` per `callFrame`, keyed by `functionName @ url:line`, and print the top N as
milliseconds and as a share of the sampled CPU, with the wall time and the sample count as a header.
`--lines` should add a second table built from `nodes[].positionTicks`, one row per line with the
source text beside it — that table is what showed the cost sitting in `LineageIndex.add` rather than
in the sort inside it, and it needs no second run. `--top`, `--json` and `--keep` (leave the
`.cpuprofile` files behind for a viewer such as Speedscope) round it out. Two cautions to carry into
the implementation, both learned on `realm/blong-party`: the line numbers in the profile are the
file's at profile time, so any later source edit silently mislabels them — print the source line and
let the reader notice; and V8 writes the profile when the process exits, so a killed run leaves
nothing to read. The party suite's browser leg is the reference case: 163 s with 75% of its CPU in
`core/semantic-log` before the fix, 8.8 s after.

### T-314 — blong-dev sql should time a statement and show its plan

> _2026-10-10 · tools/blong-dev · open · sha256:a8545f193209_

The ACL investigation needed one question answered before any other: is the database the bottleneck?
A throwaway probe connected with `mysql2`, ran a statement N times and printed milliseconds per
call, then `EXPLAIN`ed it — and its answer (the whole per-request guard at 0.63 ms, a round trip
at 0.08 ms, an unindexed scan of the largest graph table at 0.07 ms, a plan already using
`access_acl_idx_target` with `Using index`) redirected the work away from indexes, which were never
the cost. `blong-dev sql` should offer that directly instead of leaving the next person to write the
probe: `--time N` runs the statement N times after a warm-up and reports milliseconds per call,
`--explain` prints the plan for the same statement, and both honour the existing connection
resolution (`--config`, `--suite`, `--database`, host and user flags). Reporting the
single-statement case as well as the repeated one matters — the first call pays connection, cache
and warm-up costs — and the pair is how a false lead gets spotted. One guard belongs with it:
`--time` must refuse a statement that is not a read unless the caller asks for it explicitly,
because repeating an `INSERT` is a different experiment from the one that motivated this.

### T-315 — blong-dev log should summarise calls by method, count and duration

> _2026-10-10 · tools/blong-dev · open · sha256:8705de7e3571_

`blong-dev log` prints the most recent entries and stops at 50, and each entry's payload is
pretty-printed across several lines, so counting what a run did meant dumping the whole cache,
stripping newlines and grouping by hand — a shape that made the second sample of a run's work cost
more than the first. What was wanted is the per-method view: the log records `call start: <method>`
and `call end: <method>` with an `id`, a `service` and a `traceId`, so `--summary` should pair them
by id and print, per method, the call count, the total duration and the average, which is the table
that answers where a run's time went. `--method`, `--service`, `--since`/`--until`, `--json`, and a
`--limit` that counts entries rather than lines and is unbounded by default belong with it. The
reference case: the party suite's browser leg makes roughly 450 gateway calls, and naming the
expensive method was guesswork until a hand-written version of this was run against eight thousand
entries; the entries also outlive the process, so this is the only way to ask the question about a
run that has finished — including the tap artifact of a CI run, which carries the same lines.

### T-351 — docs serve --dir should accept an absolute path

> _2026-10-15 · tools/blong-dev · open · sha256:6e205c0491fb_

`blong-dev docs serve --dir <path>` joins the path onto the repository root, so an absolute path
silently resolves inside the repo: `--dir /tmp/sb-suite-test` looked for `<repo>/tmp/sb-suite-test`
and reported "has no index.html". Either accept an absolute path as given (the friendlier answer for
a scratch build outside the repository) or reject it with a message that names what it did, so the
next person does not move a directory into the repo to work around it.

### T-357 — Confirm the published summary carries every leg

> _2026-10-16 · tools/blong-dev · open · sha256:fba7d377171c_

The fix for @@F-548 is a reorder in `commands/playwright.ts` (the browser leg writes its slice, then
publishes), and it cannot be verified locally: the ordering lives in a command that spawns
Playwright against a dev server, so no unit test sees it. Confirm it on the next green `Build` run
by reading a browser package's published summary at
`https://blong-ci.feasible.one/blong-access/Build/<n>/package-summary.json`, which must list two
legs (`tap` and `playwright`) whose totals add up to the package's counts, matching
`realm/blong-access/.ci-report/report.json` in the same run's `reports` artifact.
`realm/blong-kopi`, `realm/blong-realm`, `realm/blong-commander`, `realm/blong-gateway`,
`realm/blong-kustomize` and `realm/blong-party` were affected in run 624 too, so any of them answers
the same question.

A second decision belongs with this one: `ci history` reads the published summary and nothing else,
so a run whose page is an Allure report it cannot parse — every run before the summary existed — is
simply absent from the list, and run 624 is the first that lists a browser package at all. Giving
`history` the same bundle fallback the comparison already has would fill those rows with the verdict
and no counts, which is more than it shows now.

### T-362 — blong-dev ci --run does not accept a run id

> _2026-10-17 · tools/blong-dev · open · sha256:df767384d175_

`--run` is a run number, but the number a user copies out of a GitHub URL is the run id
(`/actions/runs/39035957574`), so `blong-dev ci failures --run 39035957574` answers "no run to
diagnose" and the diagnosis needs an extra `gh run view` to learn that the id is #627. Accept
either: when the value matches no recent run number, ask gh for it by id
(`gh run view <id> --json number,headSha,headBranch,status,conclusion,url,displayTitle`) and say in
the answer that an id was resolved rather than a number. The run list already carries `databaseId`,
so the lookup is cheap and the shape is the one `IRunSummary` already uses.

### T-627 — Let call load a realm or suite in-process

> _2026-11-10 · tools/blong-dev · open · sha256:161b27787b74_

`blong-dev call` should be able to load a realm or a suite in-process and call the method there,
instead of only reaching a gateway over HTTP. The likely mechanism is `runCli` in
`core/blong-gogo/src/cli.ts`, which already builds a CLI entry for a loaded suite. Placement is
undecided: the command may not belong to `blong-dev`, whose job is developer tooling rather than
running a process. Keep the logic in the orchestrators and adapters — the CLI stays a way in.

### T-632 — A user cannot be removed with the CLI

> _2026-11-10 · tools/blong-dev · open · sha256:615c27fd5b43_

blong-dev user has add, list and passwd, and no remove, so an account whose password is in git has
to be purged with SQL: sessions first, then credentials, ACL rules, feedback sessions and their
items, triples, paths, access_user, and the resource only where no party row names it, then
access_pathRefresh. That is the command that belongs beside add, and it would have made this cleanup
one line per schema.

### T-728 — Warn when a prompt carries its argument in text instead of detail

> _2026-11-18 · tools/blong-dev · open · sha256:e918a2612fbc_

The blong-ask skill says a card shortens its title: `text` must be one sentence and the argument
goes in `detail`, because Slack cuts a title at about 150 characters with an ellipsis (`@@D-864`).
Two questions were asked here with the whole argument inside `text`, so the card arrived trimmed and
the reasoning was lost — the same mistake the skill's own line 119 warns about.

A guard belongs in the tool rather than in a reader's memory: `blong-dev call chat.prompt.ask`
should warn — or refuse — when the payload carries a `text` longer than a title and no `detail`,
naming the field to move the rest into. The skill keeps the rule; the command makes it impossible to
miss.

### T-737 — Give plan a close verb

> _2026-11-19 · tools/blong-dev · open · sha256:ea9022b9b448_

`blong-dev plan` has init, tasks, sync, status and adopt, and no way to close a plan: the close is
`status: closed` written into the front matter by hand plus `plans/active.json` cleared, which D-921
records as the convention. Add a `close` verb that does the three steps in order — `plan sync` so
the board is current, the status and the `closed:` date in the front matter, then
`writeActivePlan(root, undefined)` — and refuses while a task is still unticked unless `--force`,
because a plan closed with open boxes is a board nobody can believe. The order is part of the verb:
a sync while the plan still says `approved` rewrites the pointer, so the clear has to be the last
thing it does.

The reading side is settled and does not need the verb to work: `approvedPlans` ignores anything
that is not `approved`, and an empty pointer now means no plan is active rather than "guess the
newest approved one" (`@@D-922`). What the verb still owes is the refusal — closing blob and lukaot
by hand each left a `status` a person typed, and nothing would have caught a ticked count that was
wrong.

### T-760 — A release re-serialises front matter it did not change

> _2026-11-23 · tools/blong-dev · open · sha256:06366fa2c272_

`plan release` and `plan sync` re-serialise a plan's front matter through `renderPlan`, so the YAML
comes back in a different style than it was written: a folded block scalar (`summary: >-` with its
two indented lines) becomes a double-quoted string wrapped by the serialiser, and `account: ''`
becomes `account: ""`. The documents are equivalent, but the two closed plans (blob, lukaot) gained
a diff from a release that changed no field, and a hand-wrapped `summary` loses the wrapping its
author chose. The fix is to edit the front matter in place in the parsed document and emit only the
keys that changed, or to keep the original scalar style when the value is unchanged — which needs
the parse to record the style it saw (`planParse.ts`), so a release of an unclaimed plan writes the
file byte for byte.

### T-845 — memory renumber leaves ledger lines that block memory check

> _2026-11-28 · tools/blong-dev · open · sha256:6bea3c80a2ab_

`blong-dev memory renumber` writes a `## Retired` ledger line per move, and when an id has to be
moved back — the case that produced this was a duplicate id (`F-866` was already held by another
entry in the same file) fixed by three moves — the ledger ends up naming ids that are live entries
again, and `memory check` fails with "F-866 is both an entry and a retired id". The lines cannot be
cleared with any verb: `prune` and `retire` write more of them, and `add --id` cannot take back an
id whose entry exists. Two things are needed: `renumber` should refuse a target id held by two
entries rather than picking one (it moved the pre-existing entry, not the new one, and two code
sites then cited the wrong entry), and the CLI needs a verb that clears a renumber line from the
ledger when the move is undone. Until then the file has to be corrected by hand, which is exactly
what the memory rules forbid.

### T-948 — Remember the ids a semantic-index write could not send

> _2026-12-08 · tools/blong-dev · open · sha256:a5d21bc3c935_

The write hook warns on stderr when a retain fails and forgets which ids it could not send, so a
person has to notice the warning and remember the session before repairing it with
`memory index --semantic --plan <slug> --missing`.

Record the skipped ids in a local state file and have `memory check` (or `plan status`) print them
as a warning naming the repair command; a `memory index --semantic --pending` verb would then send
exactly those and clear the file once the bank accepts them.

The file is local state rather than a record, so it belongs in a cache directory outside the tree —
the memory files stay the source of truth, and a checkout that has never written has none.

### T-1015 — Resolve a plan's links against its plans folder before publishing

> _2026-12-11 · tools/blong-dev · open · sha256:21a5cb70278b_

`issueBody` and `createPlanTasks` rewrite or copy links without knowing where the plan lives.
Resolve a relative link against `plans/<slug>/` when publishing, and warn when its target does not
travel with the issue — a support file such as `findings.md` is gitignored. Also rewrite a
`](#anchor)` into the issue URL in the memory entry once the issue exists. The evidence is
`plan init` on `plans/primitive-conformance`: issue 485 points at a repo-root `findings.md`, and the
entries kept anchors to the local plan. Add a test over a plan that has both link kinds.

- verify: from `tools/blong-dev`, `node --run test` over the plan command tests, with a fixture plan
  holding a support-file link and a section anchor

### T-1320 — Re-sign plan entries after plan init rewrites provenance

> _2026-12-18 · tools/blong-dev · open · sha256:39e7482fd830_

Running plan init rewrites every new entry's provenance line from `Planned in plans/<slug>/plan.md.`
to the issue link after addMemoryEntry already signed the digest, so memory check immediately
reports a digest mismatch for every entry the plan created. plan init should re-sign each touched
entry (and wrap over-long verify lines) before finishing. Also memory format reorders pre-existing
entries in unrelated memory files, which pollutes the change.

### T-1356 — Re-sign memory entry digests when plan init rewrites provenance

> _2026-12-19 · tools/blong-dev · open · sha256:ef1d9a5e23a8_

rebuildProvenance in tools/blong-dev/src/commands/plan.ts rewrites the provenance sentence directly
in memory files after creating them, which invalidates each entry's sha256 digest. Run memory sign
for each edited entry or recompute the digest as part of the rewrite so a freshly published plan
passes memory check without manual re-signing. Reproduced while approving the byok-sim plan on
2026-12-19.

## Done

### T-346 — Name the projects that ran no tests in the CI report

> _2026-10-15 · tools/blong-dev · done · sha256:52eeb3d9253e_

A project whose `ci-test` fails before it produces a `.ci-report/` is invisible in the CI summary:
the report counts the packages that reported, so a package whose e2e tests never ran reads exactly
like one that has no tests (blong-int-adapter did this for months — @@F-530).

Make it visible. The report tooling (`blong-dev ci-report`) should list the projects that have a
`ci-test` script and produced no report, at least when the tests step failed, and the workflow
should pass that step's outcome (`steps.test.outcome`) to the report step for it. Rush writes each
project's output to `.rush/temp/chunked-rush-logs/<project>.ci-test.chunks.jsonl` in the project
folder, which is enough to tell "the command ran and failed" from "the command never ran" — the
chunk format is one JSON object per line with `kind` and `text`. Failing the job with that list
named is the point: today the only trace of a 180-second wait that timed out is the log of the
project that failed, and the aggregated report says nothing.

Implemented in tools/blong-dev: report/silentProjects.ts with the render section and the
CI_TESTS_OUTCOME gate (the shared workflow passes steps.test.outcome), so a red run names every
package that has a ci-test and no report, distinguishing ran-and-stopped from never-ran.

### T-358 — Render the killing signal in the failure message

> _2026-10-16 · tools/blong-dev · done · sha256:787759aff243_

@@F-549 holds the diagnosis: tapReport.ts renders `test process exited with code unknown` and drops
`diag.signal`, so a child killed by SIGILL reads as an unknown exit while the field naming the cause
class sits in the same diag block. Render the signal when the exit code is null (and keep the exit
code when neither is present), then add a fixture for the 625 shape — a suite whose diag carries
`signal: SIGILL` and no tests — beside the existing synthesised-case tests. Re-measure afterwards on
the next red run of that shape: the tool should state the cause class in its first answer, which is
the half of the cost @@F-546 records as not yet dropped.

Done: buildTapRun renders the signal, five unit cases pin the wording, and the live acceptance run
still answers #622. Still unverified end to end: a new published bundle, since the 625 artifact
predates the fix.

### T-361 — Host one shared Allure bundle for every published report

> _2026-10-17 · tools/blong-dev · done · sha256:320dc21ef315_

`BLONG_ALLURE_MAIN_URL` lets every published page load one hosted copy instead of its own bundle,
but nothing publishes that copy yet. The default already takes the storage win: each page gets a
content-addressed `allure-main-<hash>.js` in its publish directory, and the reports repository
deduplicates the identical blobs across packages, runs and alias mirrors. What is missing for the
variable to be useful is a stable location written once per run (a deploy-report input that lands
the file beside the docs tree, or a step that uploads it), plus the workflow setting the variable
before the tests run so the pages reference it. Until then the relative reference is the default and
the variable is the escape hatch; verify it on one tool's report first, because a wrong URL breaks
every report at once.

Implemented as the shared directory mode of externalizeAllureMain: the workflow sets
BLONG_ALLURE_MAIN_URL and BLONG_ALLURE_MAIN_DIR, the bundle is written once and deploy-report copies
it to docs/\_assets through its new assets input.

### T-592 — memory audit's dangling references are not what refs --dangling gates on

> _2026-10-31 · tools/blong-dev · done · sha256:b104f93837e1_

92 references inside memory bodies name an id nothing holds, spread over the root todo (35),
realm/blong-kustomize, tools/blong-dev and the other packages, and refs --dangling passes because it
scans source, docs and skills rather than entries. Decide whether a memory body citing a missing id
is a gate (it would fail CI today on pre-existing debt, so the sweep comes first) or a warning audit
keeps, and record the scope of each command where a reader will look: the usage text says both check
that every reference resolves.

decided and built: a dangling body reference is an error in check --refs, refs --dangling and audit
(D-719); what stays open is the sweep of the 89 citations already in the tree, which is T-338's work

### T-638 — Trim remaining blong-dev usage from the skills

> _2026-11-12 · tools/blong-dev · done · sha256:54ed8ce056d1_

The instructions and the biggest reference blocks are trimmed, but the remaining skills still
restate command parameters that `blong-dev <command> [<verb>] --help` now answers: blong-plan and
blong-playwright carry command lines inside their workflows, and blong-schema, blong-adapter,
blong-suite and blong-test-int each name a command with its flags. Sweep them the way blong-log,
blong-ci and blong-docs were done: keep the invariant or the workflow step, and let the tool carry
the parameters. Do not touch the memory guidance in `.github/copilot-instructions.md` - the memory
commands are the deliberate exception, because every session uses them.

Trimmed blong-plan (plan init/sync flag lists), blong-playwright (proxy flags), blong-schema (sql
flags) and blong-suite (the stale --timeout=180 claim, now a pointer to --help); blong-adapter and
blong-test-int only name a command and were left as they are. The four touched skills are cspell-
and markdownlint-clean, including pre-existing fence and word findings they carried.

### T-759 — Take a plan from its issue when this host has no folder

> _2026-11-23 · tools/blong-dev · done · sha256:0c8c6b4e268d_

`plan claim` accepts a plan folder or a published issue — a URL or a bare number — and the second
form rebuilds the board: it reads the issue, strips the ownership header and marker blockquote the
tool wrote, derives the slug from the title unless `--slug` names it (a title guesses badly, so the
flag is the normal call), writes `plans/<slug>/plan.md` with front matter carrying `issue`,
`issueUrl`, `status: approved` and `recoveredAt`, and claims it in the same step, so a host with
only the issue ends up holding a working copy. `plan release` takes the same two handles: the file,
or the issue number the local plan carries in its front matter. The body keeps no front matter of
its own — the numbers are recovered from the header sentence and the `plan-claim` marker — and what
does not travel is the folder's support files (`plan.prompt.md`, a backup beside the plan), which
the host that clones the issue does not get and does not need to claim work.

### T-761 — A rebuilt plan loses the front matter the issue never had

> _2026-11-23 · tools/blong-dev · done · sha256:9a29f9152c79_

A published issue carried no front matter — `publishIssue` sends `bodyWithoutFrontMatter(plan)`
behind a header — which was harmless while a local copy always existed and wrong once a removed plan
is restored from the issue alone. `plan claim <issue>` now reads back everything the plan had: the
issue carries the front matter in an HTML comment under the header (`<!-- plan-front-matter` …
`-->`), invisible on the rendered page and present in `gh issue view --json body`, with `-->` inside
a value written as `--&gt;` so a value cannot end the comment early. The claim fields and
`localRemovedAt` are left out because the header already states both; the rest travels line for
line, so a folded `summary` keeps its shape rather than being re-serialised (@@T-760 is the same
churn on the local file). A rebuild writes those keys with the issue's coordinates, today as
`recoveredAt`, the slug it was told or guessed, and the status it found — a `closed` plan comes back
closed instead of `approved`. An issue published before the block answers nothing, the rebuild uses
defaults, and the run prints that. Proved on #250 and #261: every key came back identical and in
order, with `recoveredAt` the only addition, and #261 returned `closed: 2026-11-19`, its channel id
and its summary. All nine released plans carry the block now, republished from the pre-removal
copies kept in `dev/released-plans/`.

### T-807 — Four-digit memory ids are parsed as three, so check and show misread them

> _2026-11-24 · tools/blong-dev · done · sha256:3fb6abe795d1_

`blong-dev memory` reads a heading id with a three-digit pattern, so the first four-digit id the
repository reached is taken for `D-100`: `memory show D-1002` answers "no entry", `memory add`
reuses `D-1000` for a second entry, and `memory check` reports the same id held by three files — the
two new decisions in `realm/blong-agent` and the one in `core/blong-gogo`, all correct in the file
and all mis-read by the tool. The id pattern needs to accept any digit count, and the append should
take the highest numeric id in the file rather than the first match. Until it does, no new decision
can be recorded without the check going red.

The parser, the reference scanner, the allocator and the duplicate check all read an id as
any-length and take the largest number rather than the first match. Three tests now pin it:
`memoryCheck.test.ts` (a four-digit id is one id, and a three-digit neighbour is a different one),
`memoryEdit.test.ts` (a file holding `F-999`, `F-1000` and a retired `F-1002` allocates `F-1003`),
and `memoryReference.test.ts` (the tokens `@@D-1002` and `@@D-100` resolve as different targets).
The repository's own allocation answers `D-1012`, `F-839`, `T-816` and `Q-003`, and memory check is
green.

### T-817 — memory comply treats a FAQ's Evidence line as live citations

> _2026-11-25 · tools/blong-dev · done · sha256:a4d3b691a29d_

`blong-dev memory comply` reads every `@@` reference in the tree, so the `Evidence:` line
`memory answer` writes into a FAQ entry counts as a citation of each hit it lists. A hit that is a
done todo or a resolved friction is exactly what an evidence list should contain — the record of
what the search returned — but the next change to that entry's status turns the line into a comply
error, and the advice it prints ("re-read it") asks for something the reader cannot do, because the
line is history rather than a lead. The fix is one of two: treat a citation on an entry's
`Evidence:` line as a record and leave it out of comply's live set, or write the evidence
identifiers as plain text rather than `@@` so the scanner never sees them.
`realm/blong-agent/.github/memory/faq.md:39` is the case that surfaced it — `@@T-799` there names
the scanner the answer replaced.

scanSites marks a token on an entry's Evidence value as a record (wrapped continuations included),
comply filters records out of its live set, and refs --sites prints (record) so the audit view still
shows them. Proved over HEAD~40: 5 evidence sites in faq.md files disappeared while the one body
citation on gogo faq.md:31 stayed, and memoryReference.test.ts pins the flag.

### T-877 — Read the plan's tracker and ticket from its front matter

> _2026-12-03 · tools/blong-dev · done · sha256:a832baf4a2f4_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`IPlanMeta` gains `tracker?: string`, `ticketId?: string` and `ticketUrl?: string`. A
`planTracker(doc)` helper answers `'github'` when `tracker` is absent or names it, and
`'blong-ticket'` when it says so; an unknown value is a plan problem `check` reports. The
front-matter round-trip through `writeMeta`/`renderPlan` keeps the three keys. Verify:
`planParse.test.ts` parses and re-renders a plan with the keys, and `plan check` on a bad tracker
value reports it.

IPlanMeta carries tracker, ticketId and ticketUrl; planTracker(doc) answers github by default and
keeps an unknown value as written, which plan check reports; the front matter round-trips through
writeMeta and plan init records the tracker. plan.test.ts covers the bad tracker.

### T-878 — Call the ticket api through the plan's own call seam

> _2026-12-03 · tools/blong-dev · done · sha256:1d0107a63806_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`src/plan/planTicket.ts` wraps `executeCall` from `commands/call.ts` — no second HTTP client and no
`spawn` — with `ticketCreate`, `ticketEdit`, `ticketGet` and `ticketCommentAdd`, reading the server
from `resolveServer` (route `ticket`, overridable with `--server`/`--target`) and `plan.tracker`
from `.blong_callrc`. It returns the shapes the plan stores (`ticketId`, `ticketUrl`, `stateId`).
Verify: `planTicket.test.ts` with an injected call records the method and payload for a create, an
edit and a failed call (the error's message is surfaced, not swallowed).

src/plan/planTicket.ts wraps executeCall with ticketCreate, ticketEdit, ticketGet and
ticketCommentAdd, resolving the server from the rc route for ticket and letting --server/--target
override it; setTicketCall is the test seam. planTicket.test.ts records the method and payload and
surfaces a failure's message.

### T-879 — Publish a plan as a ticket when its tracker names blong-ticket

> _2026-12-03 · tools/blong-dev · done · sha256:f3b70aff28e9_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

`plan init` takes `--tracker` (falling back to the front matter, then the rc) and branches away from
`publishIssue`: skipped when the tracker is `blong-ticket`, replaced by `ticketCreate` with the plan
title, the plan body as its description, `ticketTypeId: 'plan'`, `workflowId: 'plan'`,
`mirrorId: 'github'` and one `plan` tag. `rewriteProvenance` and the memory entries then name the
ticket URL; the Slack topic takes the ticket URL where it took the issue URL. The body still goes
through `issueLinks` with the origin repo, because the mirror renders it on GitHub. Verify:
`plan.test.ts` with an injected call publishes a tracker-ticket plan, writes `ticketId`/`ticketUrl`,
and calls no `gh` command.

plan init takes --tracker (flag, then front matter, then .blong_callrc plan.tracker, default github)
and publishes a blong-ticket plan with ticketCreate: title, the issueLinks-rendered body as
description, type/workflow plan and the github mirror, one plan tag; the front matter records
tracker/ticketId/ticketUrl and the memory entries name the ticket. Proven with an injected call and
a gh runner that fails if reached.

### T-880 — Keep a ticket-backed plan in step through sync and status

> _2026-12-03 · tools/blong-dev · done · sha256:fdead35e9224_

plan sync calls ticketEdit with the rendered body (the mirror updates the issue), and plan status
prints the ticket line from the front matter without a network call: `# ticket: <url>`. plan check
warns when a blong-ticket plan has no ticketId, and plan claim/release keep working on the claim
marker alone — no issue is needed. Verify: plan.test.ts shows a synced plan posting one edit with
the new body, and plan status printing the ticket line.

### T-881 — Prove a plan publishes, syncs and reads back as a ticket

> _2026-12-03 · tools/blong-dev · done · sha256:ac4e514f8658_

Planned in [#343](https://github.com/feasibleone/blong/issues/343).

Run the tool's tests and linter. Verify: `node --run ci-unit` (or `node --test`) in
`tools/blong-dev` passes `plan.test.ts`, `planParse.test.ts` and `planTicket.test.ts`;
`blong-dev lint --files` is clean for the touched files.

plan.test.ts, planParse.test.ts and planTicket.test.ts pass (233 assertions, one harness skip) and
blong-dev lint is clean in tools/blong-dev.

### T-900 — blong-dev call should open the authenticated envelope

> _2026-12-04 · tools/blong-dev · done · sha256:cec583e448b6_

`blong-dev call` and `blong-dev proxy` read `.blong_callrc` with their own copy of the sealed form,
and refuse the authenticated `${open('v1.…')}` envelope that `blong-kustomize secret seal` now
writes (the refusal names the path and the command that reads it, rather than sending the expression
as a password). Teaching them to open it needs `secretDecrypt` from `@feasibleone/blong-lib`, which
cannot be declared here yet: blong-lib lists blong-dev as a devDependency, so rush update reports
the cycle `blong-dev -> blong-lib -> blong-dev`. The fix is to move the `ci-lint`/`ci-test` scripts
of core/blong-lib off blong-dev, or to let blong-dev read the envelope through a helper the two
share, and then replace the local SEALED regex in `src/callRc.ts` with the library call.

Done by the second route: src/callRc.ts now opens both forms itself — the legacy CBC reader and the
AES-256-GCM envelope, with the sealing key fingerprint checked before the tag — so the refusal is
gone and an envelope sealed with another key names both fingerprints. It stays a local copy rather
than importing @feasibleone/blong-lib, because the cycle can only be broken by taking ci-test off
blong-dev, which would cost blong-lib its .ci-report slice; see @@D-1092.

### T-917 — Teach `blong-dev plan claim` the ticket handle and the writes it owes a ticket

> _2026-12-05 · tools/blong-dev · done · sha256:b92ea1350dd7_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

The verb exists (`case 'claim'` in `commands/plan.ts`), but it accepts two handles and neither is a
ticket: a plan folder, and a GitHub issue — `claimFromIssue` reads the issue through `gh` and
refuses anything `parseIssueArgument` does not recognise, so a ticket id or a portal ticket URL
fails there, and a plan whose `tracker` is `blong-ticket` takes `claim()` with no `issue` number,
which means the front matter is written and nothing on the ticket moves.

The task adds the third handle and the ticket's own half: `src/plan/planTicket.ts` gains
`ticketClaim` (read the ticket, add the `plan-host:<host>` tag, write `stateId: 'inProgress'` and an
`external` assignee row for the account's `githubLogin`, answering the title and body), and
`commands/plan.ts` gains a `claimFromTicket` beside `claimFromIssue` — chosen when the argument
parses as a ticket id or ticket URL, or when the named plan already carries `ticketId` and
`tracker: blong-ticket`. It writes `plans/<slug>/plan.md` from the ticket's description with the
same front matter a rebuild needs (`tracker`, `ticketId`, `ticketUrl`, `recoveredAt`), and it reads
the host from the ticket's own `plan-host:` tag rather than from an issue marker: another host's tag
refuses without `--force`, and this host's tag is claimed rather than refused — which is what makes
a portal assignment and a GitHub label the same act.

One trap this plan's own publication demonstrated: `publishTicket` writes `ticketUrl` from the
ticket's `externalUrl`, so a mirrored ticket's `ticketUrl` is the GitHub issue address and a plan
published as a ticket has `ticketUrl: https://github.com/…/issues/447` beside `ticketId: 01M…`. The
ticket branch must be chosen from `tracker` and `ticketId`, never from the shape of the URL, or a
mirrored plan is claimed as an issue and rebuilt from the mirror.

claimFromTicket rebuilds plan.md from the ticket's description with tracker/ticketId/ticketUrl,
refuses another host's plan-host: tag unless --force, and claim() now writes the ticket half through
planTicket.ticketClaim: the tag union, stateId inProgress and the login (--login or the token's).
The ticket branch is chosen from the argument's shape, never from ticketUrl (which is the mirror's
issue address). Tests: planTicket.test.ts 7/7.

### T-918 — Make `blong-dev plan release` move a ticket into review

> _2026-12-05 · tools/blong-dev · done · sha256:d31c8606b723_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`release` already clears the claim and drops the host labels; the task adds the ticket half —
`stateId: 'review'` through `planTicket.ticketEdit`, the `plan-host:` tag kept so the board still
shows the host — and, being the review hand-over, refuses while the plan's tasks are open, releasing
as `inProgress` with `--force` when a session has to hand work back early. The refusal names the
tasks that are still open.

- verify: the plan tests assert the state written on release, the refusal with an open task, and
  that `--force` writes `inProgress` with the ticket still claimed.

release refuses a ticket-backed plan with open tasks unless --force, writes stateId review
(inProgress with --force) before the local file changes, and keeps the plan-host tag.
planTicket.test.ts asserts the state-only edit.

### T-922 — Prove the plan command's ticket path

> _2026-12-05 · tools/blong-dev · done · sha256:de27403b2b1a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

The plan tests drive `claim` and `release` against the injected call seam, asserting the methods and
payloads, and the file written, without a server.

- verify: the package's unit tests pass.

planTicket.test.ts asserts the claim/release methods and payloads and planParse.test.ts asserts the
rebuilt plan file round-trips; 92/92 in the two plan test files.

### T-927 — Say in `plan check` that a plan published as a ticket is published

> _2026-12-05 · tools/blong-dev · done · sha256:536bbea7965b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/447).

`check()`'s summary names `plan.meta.issueUrl` alone, so a plan whose tracker is `blong-ticket` ends
with `no issue yet` while `plan status` already prints `# ticket:` and `plan init` has just
published it. Read whichever record the front matter holds — `ticketUrl` or `issueUrl` — say which
one it is, and assert the line in the command's own tests.

- verify: `blong-dev plan check work-on-ticket` reports the ticket, and the plan tests assert the
  same line for a ticket-backed plan.

plan check says 'ticket linked' when the front matter holds a ticketUrl, 'issue linked' when it
holds an issueUrl, else 'no issue yet'.

### T-984 — Add the guarded backfill script for the legacy audit columns

> _2026-12-10 · tools/blong-dev · done · sha256:f520efbb128a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`tools/blong-dev/sql/audit-backfill.sql`, one block per table that has a bare audit column:
`marine_coral`, `marine_family`, `marine_habitat`, `marine_species`, `agent_persona`,
`agent_session`, `agent_checkpoint`, `agent_event`, `agent_sessionMetric`, `chat_workspace`,
`chat_account`, `chat_channel`, `feedback_item`, `gateway_subscription`, `ticket_workflow`,
`ticket_mirror`, `ticket_ticket`, `ticket_event`. Each block reads `information_schema.tables` and
prepares the `UPDATE` only when the table exists, because a statement naming an absent table fails
at parse time; the assignment is `COALESCE(<object>CreatedAt, createdAt)` (and the same for
`UpdatedAt`), so a rerun never overwrites a value written since the deploy. Marine's bare actor
columns are integers, not resource ids, so only its timestamps are copied. The script is idempotent
and runs after the release, never before it. The draft is `plans/seed-audit/backfill.sql`; this task
moves it to `tools/blong-dev/sql/audit-backfill.sql` unchanged.

- verify: `blong-dev lint --files tools/blong-dev/sql/audit-backfill.sql`

Added guarded tools/blong-dev/sql/audit-backfill.sql with one information_schema-guarded COALESCE
update per historical table.

### T-1014 — Let plan init take a channel id in the space-separated form

> _2026-12-11 · tools/blong-dev · done · sha256:289696c237e8_

`--channel` is a boolean flag for `plan sync` and a valued option for `plan init`, and
`guardBooleans` in `tools/blong-dev/src/commands/plan.ts` rewrites the bare form to
`--channel=true`, so the documented `--channel C0…` silently records `true`. Rename the boolean flag
(for example `--topic`) or make `guardBooleans` verb-aware so the valued form keeps its argument.
Add a test that `plan init --channel C0… --dry-run` reports the id, and that `plan sync --channel`
still re-applies the topic.

- verify: from `tools/blong-dev`, `node --run test` over the plan command tests, including the new
  space-separated channel case

Done in this change: the boolean is renamed to --topic, so --channel keeps its value on init and
draft; the space-separated form is pinned by 'plan init records the channel --channel names, not the
word true', and 'plan sync --topic composes the channel topic without calling Slack' proves the sync
branch still reads its flag and that a dry run no longer spends a Slack call (F-941).

### T-1047 — Share the CI artifact download between failures and e2e

> _2026-12-12 · tools/blong-dev · done · sha256:5302c655500d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

Move `downloadReports` out of `commands/ci.ts` into `ci/artifact.ts` as a
`downloadArtifact({repo, runId, name, dir, notes})` that keeps the reuse-if-present rule and the
note that names why an artifact could not be downloaded. The `reports` caller passes
`name: 'reports'` and its existing directory; `--full` and its notes stay unchanged. The e2e caller
passes `kustomize-diagnostics` and `dev/ci/e2e/<run>`.

- verify: `blong-dev test "src/ci/*.test.ts"` and `blong-dev ci failures --run 622 --full` reuses an
  already-unpacked `dev/ci/622` with the same note.

Moved the artifact download into src/ci/artifact.ts; failures and e2e share downloadArtifact with
their own cache markers and notes.

### T-1048 — Resolve a Kustomize E2E run without the reports site

> _2026-12-12 · tools/blong-dev · done · sha256:92c1b1f07140_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

Extend `resolveTarget` in `ci/target.ts` with an options argument carrying a default scope
(`release-please` or `newest`) and whether the site is a fallback. `ci failures` passes the current
behaviour; `ci e2e` passes `newest` and no site fallback. The workflow name is a constant in
`ci/e2e.ts` and is passed through `flags.workflow`-style, so `--run`, `--pr`, `--sha` and `--branch`
keep working. Without `gh`, return no target and a note saying `gh` is required for this workflow.

- verify: `blong-dev ci e2e --json` picks the newest completed run and its `how` says so;
  `blong-dev ci e2e --run <a run whose e2e job was skipped> --json` reports the skip.

Added defaultScope/siteFallback options and a pure selectRun to target.ts; e2e defaults to the
newest completed run with no site fallback and names gh as required.

### T-1049 — Read the failed job and its steps from the jobs API

> _2026-12-12 · tools/blong-dev · done · sha256:c42dc04780c0_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

Add to `ci/e2e.ts` a reader over `repos/{repo}/actions/runs/{runId}/jobs` that returns the failed
job and the failed steps (the API's `steps` array has `name`, `number`, `status`, `conclusion`). No
failed job is a finding of its own: report a skipped `e2e` job, a cancelled run, or a green run,
whichever the jobs say. Read the job log with `repos/{repo}/actions/jobs/{jobId}/logs` and
`--allow-escape-sequences`, as `readOperations` does.

- verify: unit fixture with a failed job and a skipped job; `--json` names the step.

Added selectE2eJob and diagnoseE2e over the jobs API document, handling failed steps, skipped e2e
jobs, cancelled and green runs.

### T-1050 — Split the diagnostics artifact into named sections

> _2026-12-12 · tools/blong-dev · done · sha256:681ba3a4f616_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

`parseDiagnostics(dir)` reads `cluster-state.txt` and `ci-diagnostics.txt`, splits on `=== … ===`
lines, and returns `{file, heading, lines}` in file order. A missing file is a note, not a crash; a
section with no heading is one unnamed section; an unknown heading is kept (the workflow's wording
may change) and selection ignores it.

- verify: a fixture built from the headings the workflow writes now; a second fixture with no
  headings.

Added parseDiagnostics splitting cluster-state.txt and ci-diagnostics.txt on === headings, keeping
unknown headings, unnamed sections and missing-file notes.

### T-1051 — Select the failure signals from the artifact

> _2026-12-12 · tools/blong-dev · done · sha256:044a6e5a6d3f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

`e2eSignals(sections)` implements the five-step selection in the artifact contract: CR errors and
conditions, not-running pods and their last state, failed Job logs, the operator's last reconcile
failure, then a capped orientation tail. Each signal carries
`{file, heading, label, kind, excerpt}`; excerpts are capped like `MAX_STDERR_LINES` in
`ci/evidence.ts`, and a signal with no excerpt is dropped rather than printed empty.

- verify: one fixture per signal, including a CR that is `Ready` beside an operator stack; an
  artifact with none of them returns the orientation list and a note.

Added e2eSignals selecting CR errors/conditions/counts, not-running pods, failed Jobs, operator
stacks, and an orientation tail in that order with capped provenance excerpts.

### T-1052 — Add the ci e2e verb with the artifact before the step log

> _2026-12-12 · tools/blong-dev · done · sha256:a0fd581e2e92_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

`commands/ci.ts` gains `e2e`: resolve the target, download the artifact, parse it, read the failed
step's tail, render. Flags: the existing selectors plus `--json`, `--write` and `--no-artifact`
(read the step log alone when the artifact has expired). Update the usage header and the
unknown-verb message. The failed step's log is read after the artifact and is printed after the
signals.

- verify: `blong-dev ci e2e --help` lists the verb; a red run's output has the artifact signal
  before the step tail (asserted by index in a fixture test).

Added ci e2e in commands/ci.ts reading the artifact before the failed job log,
parsing --no-artifact, and updating the usage/help and unknown-verb message.

### T-1053 — Render the e2e diagnosis for the console, JSON and --write

> _2026-12-12 · tools/blong-dev · done · sha256:01c4da0e3f06_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

Add `IE2eDiagnosis` to `ci/types.ts` (target, failed job, failed steps, signals, artifact presence,
notes) and `renderE2e` to `ci/render.ts` with the console view, the JSON document and the markdown
file. `--write` writes `ci-e2e-diagnosis.md`, not the `ci-diagnosis.md` the `failures` verb owns, so
the two answers do not overwrite each other.

- verify: a fixture answer prints the header, the artifact signal with its `file › heading` label,
  then the step tail; `--json` parses into `IE2eDiagnosis`.

Added IE2eDiagnosis and renderE2e/renderE2eJson/renderE2eMarkdown; --write stamps
ci-e2e-diagnosis.md without touching ci-diagnosis.md.

### T-1054 — Pin the diagnostics parser and signal selection with fixtures

> _2026-12-12 · tools/blong-dev · done · sha256:dfa2434c05e5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

`src/ci/e2e.test.ts` with inline fixtures: `status.lastResult.errors`, a thrown reconcile with no CR
status, a CrashLoopBackOff pod with a previous-container message, a failed migration Job, a missing
`cluster-state.txt`, and an artifact whose only content is node pressure. Assert the order, the
provenance and the "no signal" note.

- verify: `blong-dev test "src/ci/e2e.test.ts"`.

Added src/ci/e2e.test.ts fixtures for CR errors/conditions/counts, operator stack beside Ready CR,
CrashLoopBackOff previous log, failed Jobs, missing file, orientation-only and signal order.

### T-1055 — Pin the e2e target, skip and missing-artifact answers

> _2026-12-12 · tools/blong-dev · done · sha256:d2402dde9b56_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

Unit-test the selection with a run list and a jobs document as inputs (no `gh`), covering the
newest-completed default, an explicit `--run`, a path-filter skip and a run whose artifact expired.
Assert that the skip is not reported as green and that the missing artifact produces a note naming
the half that is missing.

- verify: `blong-dev test "src/ci/e2e.test.ts"`.

Added tests for newest-completed default, explicit --run, path-filter skip not green,
cancelled/green outcomes, missing-artifact note and timestamp-based step slicing.

### T-1056 — Accept one real red e2e run, opt-in

> _2026-12-12 · tools/blong-dev · done · sha256:a189e482fac2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

Extend `src/ci/acceptance.test.ts` with a case gated by `BLONG_CI_E2E_ACCEPTANCE=<run>`: run
`blong-dev ci e2e --run <run> --json`, assert a failed step, at least one artifact signal and that
the signal precedes the step in the rendered output. No stable red run exists in the repository, so
the number is supplied by the environment and the case skips without it.

- verify: `BLONG_CI_E2E_ACCEPTANCE=<red run> blong-dev test src/ci/acceptance.test.ts` from
  `tools/blong-dev`.

Added opt-in BLONG_CI_E2E_ACCEPTANCE acceptance case and ran it green against real red run 296.

### T-1057 — Verify the ci diagnosis suite stays green

> _2026-12-12 · tools/blong-dev · done · sha256:9c570e381831_

Planned in [the plan](https://github.com/feasibleone/blong/issues/497).

Run the whole module's tests and the package's lint over the touched files, including the `failures`
path, because the artifact download moved out of `commands/ci.ts`.

- verify: `blong-dev test "src/ci/*.test.ts"`
- verify: `blong-dev lint --files src/ci/*.ts src/commands/ci.ts`

ci test suite green (180 pass, 2 skipped) and lint clean over the touched ci files.

### T-1121 — Add a memory counter client with a callrc route and an injected seam

> _2026-12-13 · tools/blong-dev · done · sha256:73010dd5a977_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

Create `tools/blong-dev/src/memory/memoryCounter.ts` with
`allocateMemoryIds(root, kind, {count, atLeast})` returning `{first, last}`, an override for tests
(`setMemoryCounter`), and the default implementation that resolves `core.counter.next` through
`loadCallRc`/`resolveServer` and calls `executeCall` (the `planTicket.ts` pattern). It composes
`core.memory.<kind>`, refuses (it does not fall back) when the route cannot be resolved, and
surfaces a gateway failure with the gateway's message. It must not import a gateway or a realm.

- verify: a unit test injects a fake counter and asserts the name and payload; a test with no route
  asserts the refusal message names `core.counter.next` and the file search; a test whose injected
  call throws asserts the message survives.

memoryCounter.ts added with allocateMemoryIds, callrc route resolution, injected setMemoryCounter
seam and refusal on unresolvable route; unit tests added.

### T-1122 — Allocate one id range per batch writer in `tools/blong-dev`

> _2026-12-13 · tools/blong-dev · done · sha256:2f6705f8c00d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

Change `addMemoryEntry` to await the client unless an id is supplied. A reserved id must be
distinguishable from a caller-pinned `--id`, because the pinned path may take a number back from the
ledger and print the take-back line; add a `reserved` flag (or a sibling entry point) so a batch id
does not inherit that message or that policy. Make `applyEntries` and `migrate` async and update the
dispatch to `return await` so the existing `UsageError` handling still sees rejections. In
`planTasks`, validate all task and decision lines first, reserve one todo range and one decision
range, and pass the reserved ids into `addMemoryEntry`. Compute `atLeast` from
`highestId(root, kind)` once per kind.

- verify: a test reserves a range, adds N entries and asserts the ids are exactly `first … last`; a
  single `memory add` consumes one value and the next call continues.

addMemoryEntry allocates when no id is supplied (reserved flag for batches); applyEntries, migrate,
plan tasks/decisions reserve ranges; tests cover sequential and batch ranges.

### T-1123 — Renumber reserves its target and refuses an unclaimed below-mark number

> _2026-12-13 · tools/blong-dev · done · sha256:be51777c259d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

Make `--to` optional: omitted allocates the next shared id. With `--to`, reserve it with
`atLeast = number - 1`; a different answer is refused unless `--force`, which writes the target
anyway and prints what it accepted. Reserve before `removeEntry`, and keep the existing
`retireEntry` successor line. Update the usage text and the command help.

- verify: `renumber` without `--to` uses the next value; `--to` below the mark is refused; `--to`
  with `--force` succeeds and a later allocation skips that number.

renumber --to is optional, reserves the target through the counter, refuses below-mark targets
unless --force, and rejects held ids; usage and help updated.

### T-1124 — Replace the local-only id checks with one cross-file `idInUse` helper

> _2026-12-13 · tools/blong-dev · done · sha256:c6f3a7908ca6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

Add a helper that scans every memory file of the kind for an entry or a retired ledger line and
returns the holders. `renumber` refuses any holder; `add --id` may take back a retired line in the
target document, which is the existing `clearRetired` behaviour, and refuses every other holder.
Keep `findEntry`'s scope resolution intact; this helper answers "is the number taken anywhere", not
"which entry did the caller mean".

- verify: a fixture holds a retired id in one file and an entry in another; `renumber --to` the
  retired id is refused and names the file, and the current within-file `check` rule still holds.

idInUse scans every memory file of the kind for entries and retired lines; renumber refuses any
holder and add --id allows only a target-file retired take-back.

### T-1125 — Prove the memory suite allocates through the counter and refuses without one

> _2026-12-13 · tools/blong-dev · done · sha256:a1990c2efa5d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

Run the package suite with the injected fake counter, and prove the two failure paths: no resolvable
route is a refusal, and a resolved call that fails is an error carrying the gateway's message. The
first proves every write path takes its ids from the client; the others prove the refusal did not
quietly become a local mint.

- verify: `blong-dev test` in `tools/blong-dev` passes; the new tests fail if `nextId` is wired back
  into a write path or if the client falls back.

memory suite runs with injected fake counter; refusal and gateway-failure paths tested; blong-dev
changed tests pass.

### T-1129 — Update the memory command help for the new renumber contract

> _2026-12-13 · tools/blong-dev · done · sha256:698c2d5bd681_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

`tools/blong-dev/src/help/commands.ts` and the `USAGE` block in `commands/memory.ts` still say "the
next id of its file"; both must describe the shared counter, the optional `--to`, `--force` and the
refusal when no route resolves. This is a user-facing contract, not a comment.

- verify: `blong-dev memory renumber --help` shows `--to` as optional and `--force`; the help
  snapshot/typings test in `memory.test.ts` passes.

memory command help and USAGE updated for shared counters, optional --to, --force and route refusal.

### T-1162 — Export a Copilot session from the blong-dev CLI

> _2026-12-14 · tools/blong-dev · done · sha256:ed463f616e65_

Planned in [the plan](https://github.com/feasibleone/blong/issues/516).

Add a `session` command with `list` and `export` verbs. `list` scans
`--home`/`COPILOT_HOME`/`~/.copilot` under `session-state/*`, reads `workspace.yaml` and enough
events for title/model/turns, sorts by updated time, and prints id prefix, title, repository/
branch, model, updated time (and `--json` for scripting). `export` accepts a full id, unique prefix,
session directory or `events.jsonl` path, or with no id on a TTY shows a numbered selection list;
`--out <file>` writes the document, otherwise stdout; support `--latest` for scripts and fail
clearly on ambiguous/non-TTY selection or missing session. Call the shared
`@feasibleone/blong-lib/copilotSession` renderer with `workspace.yaml` metadata. Add the workspace
dependency in `tools/blong-dev/package.json` (run rush install/update so the lockfile stays
consistent), register the command in `tools/blong-dev/src/cli.ts` and its help in
`tools/blong-dev/src/help/commands.ts`, and export the command from `src/index.ts`. Test with a
temporary state directory in `src/commands/session.test.ts`: list order/fields/`--json`, prefix and
path resolution, ambiguous prefix, interactive selection via piped input, `--latest`, `--out` and
stdout, non-TTY no-id error, malformed JSONL tolerance, and exit codes.

- verify: `cd tools/blong-dev && node --run test` (or the targeted tap file) and
  `cd tools/blong-dev && node --run ci-lint`, plus a manual
  `blong-dev session list --home /var/lib/blong/copilot-state` and `export` on one session

blong-dev session list/export, stateDir, help, index and tap tests; real state-dir list/export smoke
pass

### T-1173 — Add a release-please diff guard with fixtures

> _2026-12-17 · tools/blong-dev · done · sha256:0149612564c0_

Planned in [the plan](https://github.com/feasibleone/blong/issues/532).

Add `tools/blong-dev/src/ci/releasePr.ts` and `releasePr.test.ts`. The module compares the base and
head revisions and returns `{kind: 'release'|'source', reasons}` using the allow-list and JSON
comparison in `Release metadata guard`. It must run without installed dependencies (Node 24 type
stripping) and expose a small CLI for the workflow. Fixtures cover: PR #529's file set as release; a
`package.json` scripts/dependency edit as source; a version mismatch against the manifest as source;
a CHANGELOG-only change as release; a deleted package as source; generated metrics files as release.

- verify: from `tools/blong-dev`, `blong-dev test "src/ci/releasePr.test.ts"` is green, and
  `node tools/blong-dev/src/ci/releasePr.ts --base 5755eb17 --head 60e708be` reports `release`.

Added dependency-free releasePr.ts, CLI and fixtures test; PR #529 file set classifies release and
real commit pair CLI reports release.

### T-1192 — Make blong-dev memory regexes linear and fix HTML comment end tags

> _2026-12-17 · tools/blong-dev · done · sha256:2790322d07ef_

Fix the 11 `js/polynomial-redos` and 2 `js/bad-tag-filter` findings in
`tools/blong-dev/src/memory/`. Replace trailing-quantifier expressions in `memoryFormat.ts` (lines
150, 173), `memoryFaq.ts` (`questionTitle`, line 530), `memoryIndex.ts` (`isSectionHeading`,
line 118), `memoryMarkdown.ts` (lines 88, 92, 115), `memoryParse.ts` (`META`, `SECTION_HEADING`,
`ENTRY_HEADING`, lines 29, 102, 107) and `memoryResolve.ts` (line 82) with `endsWith`/`trimEnd`
loops, one-pass indent parsing and disjoint character classes. Accept both `-->` and `--!>` in
`opensComment` (line 168) and the closer test (line 267). Keep formatted output identical on
existing fixtures and add long-repeated punctuation/tab cases plus both comment endings to
`memoryFormat.test.ts`, `memoryParse.test.ts`, `memoryMarkdown.test.ts`, `memoryFaq.test.ts` and
`memoryResolve.test.ts`.

- verify: `cd tools/blong-dev && node bin/blong-dev.ts test "src/memory/*.test.ts"`
- verify: `blong-dev lint --files src/memory/memoryFormat.ts,src/memory/memoryFaq.ts`
- verify: `blong-dev lint --files src/memory/memoryIndex.ts,src/memory/memoryMarkdown.ts`
- verify: `blong-dev lint --files src/memory/memoryParse.ts,src/memory/memoryResolve.ts`

Replaced polynomial memory regexes with linear scanners, accepted --!> comment endings, and added
long-input tests; src/memory tests pass.

### T-1193 — Make blong-dev command, glossary and report regexes linear

> _2026-12-17 · tools/blong-dev · done · sha256:3cbc5baeeaca_

Fix the 7 remaining `js/polynomial-redos` findings outside memory in `tools/blong-dev/src/`:
`callRc.ts` `plainOf` (line 460), `commands/call.ts` (line 167), `commands/plan.ts` `issueNumberOf`
(line 819) and `slugFromTitle` (line 1990), `glossary/glossaryDoc.ts` trailing newline trim
(line 184) and link scan (line 251), and `report/provenance.ts` `SEPARATORS` (line 86). Replace
suffix regexes with loops or `trimEnd`, and replace ambiguous link/slug scans with bounded linear
parsing. Preserve the existing parsing contract and add long-input cases in `callRc.test.ts`,
`commands/call.test.ts`, `commands/plan.test.ts`, `glossary/glossaryDoc.test.ts` and
`report/provenance.test.ts`.

- verify: `cd tools/blong-dev && node bin/blong-dev.ts test "src/callRc.test.ts"`
- verify: `cd tools/blong-dev && node bin/blong-dev.ts test "src/commands/*.test.ts"`
- verify: `cd tools/blong-dev && node bin/blong-dev.ts test "src/glossary/glossaryDoc.test.ts"`
- verify: `cd tools/blong-dev && node bin/blong-dev.ts test "src/report/provenance.test.ts"`

Replaced callRc/call/plan/glossary/provenance regexes with linear loops and scanners; targeted tests
pass.

### T-1203 — Guard the docs static server path with a relative containment check

> _2026-12-17 · tools/blong-dev · done · sha256:3fdc3f9fb542_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix the 3 `js/path-injection` findings in `tools/blong-dev/src/docs/staticServer.ts` (isFile at line
58 and createReadStream at line 110). Normalize `root` with `resolve(root)` once when `serveStatic`
starts, build `candidate` from the decoded path, and reject when `relative(rootPath, candidate)` is
`..`, starts with `..` + separator, or is absolute; verify the `index.html` and `.html` fallbacks
remain under `rootPath`. Add `src/docs/staticServer.test.ts` that starts the server on port 0 and
covers a valid file, extension fallback, percent-encoded traversal, absolute-path injection and a
missing file (404).

- verify: `cd tools/blong-dev && node bin/blong-dev.ts test "src/docs/staticServer.test.ts"` and
  local CodeQL `javascript-code-scanning.qls` reports no `js/path-injection` at `staticServer.ts`

Normalized root once and guarded candidate plus fallbacks with path.relative containment; new
staticServer tests pass.

### T-1204 — Make blong-dev proxy URL construction and error responses safe

> _2026-12-17 · tools/blong-dev · done · sha256:ffbc31a29990_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix `js/request-forgery`, `js/stack-trace-exposure` and `js/polynomial-redos` in
`tools/blong-dev/src/commands/proxy.ts` (lines 95, 96-114, 177-224). Validate the derived method
against dotted identifier segments before building the request URL, encode each segment, and reject
malformed methods with a 400 JSON-RPC error. In the catch block stop echoing raw
`error.message`/`String(error)` to the HTTP client; log the error and its stack to stderr and answer
a fixed JSON-RPC error message. Replace the trailing-slash regex with an `endsWith` loop. Extract
the method/URL validation into a small helper and add `src/commands/proxy.test.ts` covering valid
paths, invalid methods and that an error response contains no stack.

- verify: `cd tools/blong-dev && node bin/blong-dev.ts test "src/commands/proxy.test.ts"`

Validated and encoded method segments, fixed error response and trailing slash loop; new proxy tests
pass.

### T-1209 — Strip HTML tags completely in planLinks anchor generation

> _2026-12-17 · tools/blong-dev · done · sha256:82589c5d0837_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix `js/incomplete-multi-character-sanitization` and `js/polynomial-redos` at
`tools/blong-dev/src/plan/planLinks.ts` lines 32-39. Replace the single-pass `<[^>]*>` strip with a
linear scanner or loop that removes nested/unclosed tag text and then removes any stray `<`/`>`
before the allowed-character filter; keep GitHub anchor output for normal headings. Add nested
(`<scr<script>ipt>`), unclosed (`<script`) and long `<` cases to `src/plan/planLink.test.ts`.

- verify: `cd tools/blong-dev && node bin/blong-dev.ts test "src/plan/planLink.test.ts"`

Replaced single-pass tag strip with linear scanner; githubAnchor tests pass.

### T-1216 — Guard blong-dev payload path setting against prototype pollution

> _2026-12-17 · tools/blong-dev · done · sha256:550d985d5bbf_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix the 2 `js/prototype-polluting-assignment` findings at `tools/blong-dev/src/callRc.ts:314` and
`:318`. In `setPath`, reject path steps named `__proto__`, `constructor` or `prototype` with a clear
error before creating objects or assigning the leaf; keep normal dotted paths working. Add
regression cases to `src/callRc.test.ts` asserting `Object.prototype` stays untouched and the error
is raised.

- verify: `cd tools/blong-dev && node bin/blong-dev.ts test "src/callRc.test.ts"`

Rejected **proto**/constructor/prototype in setPath with clear error; callRc tests pass.

### T-1225 — Remove generated index blocks and stored totals from memory files

> _2026-12-17 · tools/blong-dev · done · sha256:3607be50752e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/537).

Change `memoryTypes.ts`, `memoryParse.ts`, `memoryEdit.ts`, `memoryIndex.ts` and `memoryCheck.ts` so
the authored format is entries, ledger and manual items only. Drop index insertion and index
freshness checks; keep the parser tolerant of an existing block while the migration runs.
`memory format` strips a block instead of regenerating it. Verify existing parse, edit and check
tests are updated for the new shape and no writer emits `memory:index`.

- verify: `cd tools/blong-dev && npx tap src/memory/memory{Parse,Edit,Check,Format}.test.ts`

Removed index writer and freshness checks; parser keeps legacy markers and check flags them.

### T-1226 — Add the per-entry digest to the meta line and validate it

> _2026-12-17 · tools/blong-dev · done · sha256:9d5ff350e14d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/537).

Implement `memoryDigest.ts` over the canonical entry fields, extend meta rendering/parsing with the
optional digest field, and have add, edit, format, import and migrate compute it. `memory check`
reports a missing or mismatched digest naming the id and the re-sign command; add `memory sign <id>`
for a reviewed manual edit. Exclude the digest from body parsing and semantic indexing. Tests cover
a changed title, meta, body and section, and that a clean round-trip does not rewrite the digest.

- verify: `cd tools/blong-dev && npx tap src/memory/memory{Digest,Parse,Check,Edit}.test.ts`

Added memoryDigest.ts, optional sha256 meta field, signing in every writer, check validation and
memory sign.

### T-1227 — Provide computed `memory summary` and `memory list` views

> _2026-12-17 · tools/blong-dev · done · sha256:d7b7a3ac2068_

Planned in [the plan](https://github.com/feasibleone/blong/issues/537).

Add `memorySummary.ts` that derives the status rows (`open (N)`, `done (N)`, …) from parsed entries
per file and across a scope, and route `memory list` through it. Do not write either view into
memory files. Tests use a fixture with entries in several statuses, including an unparsed entry, and
assert the rows and grouped bullets match the entries.

- verify:
  `cd tools/blong-dev && npx tap src/memory/memorySummary.test.ts src/commands/memory.test.ts`

Added memorySummary.ts, memory summary and grouped memory list views derived from entries.

### T-1228 — Migrate every memory file to the index-free, signed format

> _2026-12-17 · tools/blong-dev · done · sha256:85f15f1c6e7d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/537).

Extend `memory migrate --apply` to strip the generated block, sort entries canonically by numeric id
within each section, and sign every entry. Run it over the repository's memory files in a dedicated
change so the migration is reviewable on its own. Keep `memory check` passing after migration and
leave the old format readable for a checkout that pulls midway.

- verify: `blong-dev memory migrate --apply && blong-dev memory check --refs && git diff --stat`

memory migrate --apply strips index blocks, canonicalises order and signs all 129 memory files.

### T-1229 — Implement the three-way semantic memory merge

> _2026-12-17 · tools/blong-dev · done · sha256:a5d8e9417f2c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/537).

Add `memoryMerge.ts` with the entry/ledger/manual merge rules above, deterministic id ordering,
legacy index stripping and digest validation. It consumes parsed base/ours/theirs lines and returns
merged lines plus conflicts naming entry ids. Tests cover independent adds, add plus close in one
file, identical add on both sides, divergent edits to one entry, ledger unions, manual additions and
unparsed fallback.

- verify: `cd tools/blong-dev && npx tap src/memory/memoryMerge.test.ts`

Added memoryMerge.ts three-way semantic merge by entry id, ledger and manual items with textual
fallback.

### T-1230 — Expose `memory merge` and the git merge-driver installer

> _2026-12-17 · tools/blong-dev · done · sha256:f2f69445cdbc_

Planned in [the plan](https://github.com/feasibleone/blong/issues/537).

Add the command used by the driver (`%O %A %B %L`), writing the merged file to the ours path and
exiting non-zero on a real entry conflict. Add `blong-dev git merge-driver install` to set the local
`merge.blong-memory.driver` config and write the `.gitattributes` entries if missing. Document that
GitHub does not run the driver and conflicts there are resolved by merging the base locally with the
driver or running the command by hand. Test the driver end-to-end with a real temporary git
repository and two branches over one memory file.

- verify:
  `cd tools/blong-dev && npx tap src/memory/memoryMergeGit.test.ts src/commands/memory.test.ts`

Added memory merge file mode and blong-dev git merge-driver install; end-to-end git merge test
covers clean and conflict cases.

### T-1345 — Draft a plan onto its unmirrored ticket when the tracker is blong-ticket

> _2026-12-19 · tools/blong-dev · done · sha256:2f185c3dd66d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

In `tools/blong-dev/src/commands/plan.ts`, branch `draft()` on `trackerOf(plan, options)`: for
`blong-ticket`, use `planTicket` to create or edit one local ticket in `backlog` with
`ticketTypeId: 'plan'`, `workflowId: 'plan'`, tag `plan`, title and whole-plan description (reuse
`draftBody` with ticket-appropriate wording), channel fields from the resolved ambient channel, and
no mirror when `plan.mirror` is false or `--no-mirror` is given; write `ticketId` (and `ticketUrl`
only when the ticket has one), channel fields and `baseCommit` to the front matter; update the
channel topic with `stage: 'draft'`; link the session; make no `gh`/`repoOf` call in this branch.
Keep the GitHub draft path unchanged. Extend `plan.test.ts` with ticket draft creation/re-edit
assertions using `setTicketCall`, with `setGhRunner` throwing if called.

- verify: `cd tools/blong-dev && blong-dev test src/commands/plan.test.ts`

plan draft now branches on trackerOf: a blong-ticket plan creates or edits one unmirrored backlog
ticket with type/workflow/tag plan, draft wording, channel fields and no gh/repo lookup, records
ticketId/channel/baseCommit and updates the channel topic with the ticket id fallback; tests cover
create and re-edit.

### T-1346 — Support unmirrored ticket publication through init and sync

> _2026-12-19 · tools/blong-dev · done · sha256:c0d6750e1b0e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

`publishTicket` must accept the mirror setting (`plan.mirror`/`--no-mirror`, default unchanged) so a
ticket can be created with `mirrorId: null`; when the plan already has `ticketId`, `init` edits that
ticket rather than creating another and preserves channel fields; handle an absent `ticketUrl` in
`plan init`/`sync`/`status` output, `planChannelTopic`, `linkSession`, and the front matter (fall
back to the ticket id). Ensure `plan init` on an approved draft creates the memory tasks/decisions,
rewrites provenance to the ticket and does not attempt the GitHub draft release when the plan has no
numeric `draft`. Add tests for init/sync of an unmirrored ticket and keep the GitHub tests green.

- verify: `cd tools/blong-dev && blong-dev test src/commands/plan.test.ts`

publishTicket accepts the mirror setting (plan.mirror/--no-mirror -> mirrorId null), edits an
existing ticketId preserving channel fields, tolerates a missing ticketUrl across
init/sync/status/topic/session-link/provenance (ticket id fallback), and skips GitHub draft release
for ticket plans; tests cover unmirrored init/sync/status.

### T-1347 — Record the claiming login for ticket-backed plans and clear the assignee on release

> _2026-12-19 · tools/blong-dev · done · sha256:c7f03c5a51c8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/559).

In `claim()`, compute the claiming login (`githubLoginOf`, ambient `BLONG_GITHUB_LOGIN` before `gh`)
whenever the plan has a ticket or an issue, write `claimedBy` into the front matter, pass it to
`ticketClaim`, and pass `claim.by` to `ticketRelease` on `release()`. Verify the ticket's state
moves `inProgress` → `review`, the `plan-host:<host>` tag is removed and the account assignee is
removed (while other assignees/tags are kept). Ensure `plan claim` accepts the local plan slug (so a
host with the plan folder works) as well as the ticket rebuild path, and add tests covering claim
plus release on a ticket-backed plan with no GitHub call.

- verify: `cd tools/blong-dev && blong-dev test src/commands/plan.test.ts`

claim records claimedBy for ticket-backed plans (ambient login before gh) and assigns the login
through ticket.ticket.assign; release clears the account assignee through ticket.assignee.sync
keeping other assignees/tags and moves the ticket to review; tests cover claim and release with no
GitHub call.

### T-1357 — Rewrite plan provenance through the memory API so entries are re-signed

> _2026-12-19 · tools/blong-dev · done · sha256:3e5b6a66eb00_

Planned in [the plan](https://github.com/feasibleone/blong/issues/560).

Replace the raw `readFileSync`/`writeFileSync` replacement in `rewriteProvenance`
(`tools/blong-dev/src/commands/plan.ts`) with a memory-domain helper that parses the affected memory
document, finds entries whose body contains the exact provenance sentence, replaces only that
sentence, and writes through `entryLines`/`signMeta` so the `sha256:` digest covers the new body.
Keep the idempotent behavior and the count of rewritten files/entries printed by `plan init`,
`plan sync`, and `plan release --remove`.

- verify: `cd tools/blong-dev && blong-dev test "src/commands/plan.test.ts"`

rewriteProvenance now delegates to memoryEdit.rewriteEntryBodies, which re-renders and re-signs only
entries whose body holds the sentence; plan init/sync/release await it and plan.test.ts passes

### T-1361 — Cover plan init checksum validity and provenance re-signing in plan tests

> _2026-12-19 · tools/blong-dev · done · sha256:f7d8ed3612b8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/560).

Tighten `tools/blong-dev/src/commands/plan.test.ts` so the entry meta regex requires a `sha256:`
checksum rather than making it optional, and add a regression test that runs a plan publish path
whose provenance sentence changes (init or release --remove) and asserts the edited entry's digest
matches `computeEntryDigest`/`entryDigestMatches` and that `memory check` reports no digest
mismatch. Include a case with pre-existing entries whose body mentions the plan but does not start
with the exact provenance sentence, verifying they stay byte-for-byte unchanged.

- verify: `cd tools/blong-dev && blong-dev test "src/commands/plan.test.ts"`

plan.test.ts now requires a sha256 digest and adds a release --remove regression proving re-signed
entries match entryDigestMatches, memory check passes, and a non-provenance mention stays
byte-for-byte unchanged

### T-1371 — Expose per-scope memory status counts from the memory library

> _2026-12-19 · tools/blong-dev · done · sha256:369b33aa3a23_

Planned in [the plan](https://github.com/feasibleone/blong/issues/561).

Add a function in `tools/blong-dev/src/memory/memorySummary.ts` that walks `listMemoryFiles(root)`
and returns counts keyed by scope (`root` or package folder) and kind, with status counts and an
entry total. Keep `summaryLines`/`summaryRows` untouched for the CLI text view; make
`memory summary --json` rows carry their `scope` so script consumers get the same attribution. Add
unit tests in `tools/blong-dev/src/memory/memorySummary.test.ts` covering a root scope, a package
scope, an empty file and an unparsed entry.

- verify: `cd tools/blong-dev && blong-dev test`

Added memoryScopeCounts(root) to memorySummary.ts with status/total counts per scope and kind;
memory summary --json rows now carry scope; tests cover root, package, empty and unparsed entries.

### T-1372 — Feed memory counts from the checkout into ci-report

> _2026-12-19 · tools/blong-dev · done · sha256:f3175be5e91c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/561).

In `tools/blong-dev/src/commands/ciReport.ts`, call the new memory library function with `root` and
pass the result as a `memory` option to `renderCiReport`. No workflow artifact, environment variable
or job ordering is involved; a fixture checkout without memory files yields no memory columns.

- verify: `cd test/blong-ci-report && npm run report:local`

ciReport reads memoryScopeCounts(root) from the checkout and passes it to renderCiReport; no
workflow artifact or job ordering involved.

### T-1373 — Render memory columns, the root row and a totals row in the CI summary table

> _2026-12-19 · tools/blong-dev · done · sha256:20762c855537_

Planned in [the plan](https://github.com/feasibleone/blong/issues/561).

In `tools/blong-dev/src/report/renderReport.ts`, extend `IRenderOptions` with the memory counts, add
the four memory columns when memory data exists, attach each package's counts to its row, add the
`(root)` row after the package rows, and render the bold totals row directly under the header with
summed test counts, test time and delta, aggregate coverage and delta mark, and memory totals. Move
`outside the tests` into the totals Duration cell, remove the passed/failed/ flaky/total/test-time
values from the bold prose line, and remove the `*vs last merged main*` line now carried by the
totals row. Keep result icons, slowest-test marks, per-row deltas, silent-package warnings and
failure attribution unchanged.

- verify: `cd tools/blong-dev && blong-dev test`

renderCiReport renders Todo/Friction/Decision/FAQ columns when memory data exists, a (root) row
after packages, and a bold totals row under the header; prose trimmed and trend line removed.

### T-1378 — Add the rationale memory kind to the shared vocabulary

> _2026-12-20 · tools/blong-dev · done · sha256:4bffdf5836cc_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Add `rationale` to `MemoryKind`, with file `rationale.md`, prefix `R`, statuses `planned` and
`implemented`, sections `Planned`, `Implemented` and `Retired`, title `Rationale`, purpose prose,
default status `planned`, and the `R` entry in `KIND_BY_PREFIX`. Make `memoryPaths.ts`,
`memoryAdd.ts`, `memorySummary.ts`, `memoryEdit.ts`, `memoryMerge.ts` (`KIND_BY_TITLE` and
`inferKind`), `memoryImport.ts`, `memoryReference.ts` and `memoryTypes.ts` (`LINE_REFERENCE`) derive
from those maps; ensure `memory add rationale` (alias `r`), `memory migrate --kind rationale` and
`memory import --kind rationale` accept the kind. Update `src/commands/memory.ts` usage and
`src/help/commands.ts` kind lists.

- verify: `cd tools/blong-dev && node --run ci-test`

Added rationale to MemoryKind and the derived kind maps.

### T-1379 — Implement rationale state transitions with dated state lines

> _2026-12-20 · tools/blong-dev · done · sha256:6ba416602347_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Make `memory close R-…` move a planned rationale to `## Implemented`, set status `implemented` and
insert `Implemented: YYYY-MM-DD` as the first body line while keeping the meta date as the planned
date. `memory reopen` returns it to `## Planned` and removes that line; `memory edit --status` uses
the same transition; `memory add` rejects a rationale body that already has a date line. Extend
`memoryCheck.ts` to require exactly one correctly dated `Implemented:` line on an implemented entry,
forbid it on a planned one, and reject a date before the meta date or a malformed line.
`memory show` and `memory list` display the state normally.

- verify: `cd tools/blong-dev && node --run ci-test`

Implemented planned/implemented transitions and the Implemented date rules.

### T-1380 — Test the rationale kind through add, close, reopen, check and merge

> _2026-12-20 · tools/blong-dev · done · sha256:f03c27509168_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Add tap coverage for the skeleton and `R-001` allocation, `planned` → `implemented` and back, both
state dates in `memory check`, malformed date lines, merge and import inference of `rationale`,
summary counts, and `@@R-001` reference resolution in `memory refs`.

- verify: `blong-dev memory check` and `cd tools/blong-dev && node --run ci-test`

Added rationale tap coverage for add, close, reopen, check, merge, import, summary and refs.

### T-1381 — Parse and render the overview rationale link in plans

> _2026-12-20 · tools/blong-dev · done · sha256:7521169379dc_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Add an overview parser (in `planParse.ts` or a new `planOverview.ts`) that finds the `## Overview`
section (numbered or not), extracts the labelled paragraphs `**The problem.**` and
`**What we are building.**`, and recognises an existing `**Rationale.** [@@R-…](…)` line or bare
token. Provide a renderer that replaces the two paragraphs with that line, both for an
`IPlanDocument` and for plain markdown used by a ticket description. Report a plan whose overview
holds only one of the paragraphs, or a rationale line that is malformed. Widen plan id patterns
where citations are read to include `R`.

- verify: `cd tools/blong-dev && node --run ci-test`

Added planOverview parser/renderer and widened plan id patterns to R.

### T-1382 — Create the rationale entry from the draft during plan init

> _2026-12-20 · tools/blong-dev · done · sha256:17f6be6a0e94_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Add `src/plan/planRationale.ts` with a `createPlanRationale` modelled on `createPlanDecisions`:
validate that both overview paragraphs exist and the plan title fits the 100-character title limit,
resolve the primary area, write one `R-` entry to that package's `rationale.md` with status
`planned` and today's date, body holding the two paragraphs in order plus the usual provenance
sentence, and replace the paragraphs in the plan with a linked rationale line using `entryLink`.
Integrate it in `plan init` before publication (skippable with `--no-rationale`) and let the
existing provenance rewrite update the sentence after publication; make a second run idempotent.
Extend `plan check` to resolve the rationale link, kind and anchor, `plan sync` to re-render it,
`plan status` to report the rationale id and status, and `memory index --semantic --plan` to include
the rationale id.

- verify: `blong-dev plan check hindsight` and `cd tools/blong-dev && node --run ci-test`

plan init creates the rationale, links the overview, and check/sync/status/index track it.

### T-1383 — Resolve and record the plan's primaryArea in its front matter

> _2026-12-20 · tools/blong-dev · done · sha256:0b752c864b24_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Add `primaryArea` to `IPlanMeta`. Resolve it from the front matter, a `--rationale-area` option, or
the first task or decision whose area is not one of the reserved root areas; reject a missing area
when the plan has only reserved areas, and never silently fall back to `cross-cutting`. Have
`plan init` write the resolved value into the front matter, `plan check` validate that it is a known
package, and the backfill reuse the resolver.

- verify: `cd tools/blong-dev && node --run ci-test`

Resolved and recorded primaryArea in the front matter and validated it in check.

### T-1384 — Mark a plan's rationale implemented when the plan is released complete

> _2026-12-20 · tools/blong-dev · done · sha256:76b78bd1d4ee_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

In `plan release` with no open tasks and without `--force`, transition the linked `R-` entry to
`implemented` through the memory API with the release date; `plan status` prints when an approved
plan has all tasks done but its rationale is still planned. Keep `memory close R-…` as the direct
route and document `memory reopen R-…` for a plan sent back to in progress.

- verify: `cd tools/blong-dev && node --run ci-test`

plan release marks the linked rationale implemented; status warns when it is still planned.

### T-1385 — Read plan tickets, mirrors and events through the plan ticket client

> _2026-12-20 · tools/blong-dev · done · sha256:ef3e0dfd9269_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Extend `src/plan/planTicket.ts` with paged `ticketFind` (filtering `ticketTypeId: 'plan'`),
`ticketMirrorFind` and `ticketEventFind`, all through the existing `ticketCall`/`blong-dev call`
seam, and normalise the fields the backfill reads (`ticketId`, `ticketTitle`, `ticketDescription`,
`stateId`, `mirrorId`, `externalId`, `externalUrl`, `createdAt`, `updatedAt`). Test with
`setTicketCall`.

- verify: `cd tools/blong-dev && node --run ci-test`

Added paged ticketFind, ticketMirrorFind and ticketEventFind to the plan ticket client.

### T-1386 — Backfill rationale from GitHub-mirrored plan tickets

> _2026-12-20 · tools/blong-dev · done · sha256:80253ca66cbf_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Add `blong-dev plan rationale --tickets [--apply] [--area <area>] [--server <alias>]`. List plan
tickets, resolve mirror rows and keep only tickets whose mirror has kind `github` and an external id
or URL; include every state. Parse each description, skip one already linked or missing the two
paragraphs, resolve the primary area from the matching local plan, linked entry areas or `--area`,
and create the `R-` entry: `planned` with the local plan's `created` or ticket `createdAt` date, or
`implemented` for a `done` ticket with the transition-to-done event date (falling back to
`updatedAt`) recorded in `Implemented:`. Rewrite the description's overview with the GitHub link and
send `ticket.ticket.edit`; also update a matching local `plans/<slug>/plan.md` with the relative
link and `primaryArea`. Default to a dry-run report and make a rerun create nothing.

- verify: `blong-dev plan rationale --tickets --dry-run`

Added plan rationale --tickets with dry-run, apply and idempotent rewrite.

### T-1387 — Backfill the mirrored plan tickets in the blong-agent ticket database

> _2026-12-20 · tools/blong-dev · done · sha256:22a94a04f000_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Run `blong-dev plan rationale --tickets --dry-run` against the `ticket` route in `.blong_callrc`,
review the reported plans, areas, states and dates, then run with `--apply`. Rerun to confirm zero
creations and inspect the updated ticket descriptions and mirrored issues for a sample of planned
and done plans.

- verify: `blong-dev plan rationale --tickets --apply` then rerun prints no created entries

Applied the backfill to the mirrored plan tickets; rerun created zero.

### T-1389 — Scope observation consolidation by work lifecycle

> _2026-12-20 · tools/blong-dev · done · sha256:9126fea047a0_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

In `hindsightDocument.ts` add the derived `work:open` tag for `open`, `planned` and `active`
statuses and `work:closed` for the rest, and set `observationScopes` to `[[memory, work:open]]` or
`[[memory, work:closed]]` instead of kind/area/status while keeping the existing tags for recall
filters. Match the new scopes in `consolidation_strategies` so the open and closed work strategies
apply to them instead of the old `kind:*`/`area:*`/`status:*` scope, and keep the docs/skill
strategies. Update `hindsightDocument.test.ts` and the current-scope expectations.

- verify: `cd tools/blong-dev && node --run ci-test`

Scoped entries as work:open/work:closed and switched observationScopes to lifecycle scopes.

### T-1390 — Derive optional explicit entities for retained entries

> _2026-12-20 · tools/blong-dev · done · sha256:6a9314e42fcd_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

In `hindsightDocument.ts` and `retainItem` add an opt-in entity list (`HINDSIGHT_ENTITIES=1`) built
from the entry metadata: the `area` package as a `PACKAGE` entity, package and realm paths mentioned
in the body, and cited memory ids as `ENTRY` entities, sent with `resolve_entities: false` so names
stay literal. Keep it off by default and document why a controlled `entity_labels` vocabulary is not
used in `chunks` mode. Test that the entity list is built predictably and is omitted when the flag
is off.

- verify: `cd tools/blong-dev && node --run ci-test`

Added HINDSIGHT_ENTITIES opt-in package/entry entities with resolve_entities false.

### T-1391 — Give recall a token budget and multi-kind filters

> _2026-12-20 · tools/blong-dev · done · sha256:7895c817f624_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Add `maxTokens`, `types` and `tagsMatch` to `IRecallOptions` and pass them to the client's `recall`.
Add a default budget to `IHindsightConfig` (~2400 tokens) resolved from
`HINDSIGHT_RECALL_MAX_TOKENS` then `.hindsight_rc` `hindsight.maxTokens`. In `memory search`, accept
comma-separated or repeated `--kind` and `--status`, combine them with OR tag groups, add
`--max-tokens` and `--budget`, and keep the existing single-dimension forms unchanged. Cover the
options in `hindsightStore.test.ts`, `hindsightConfig.test.ts` and `commands/memory.test.ts`.

- verify: `cd tools/blong-dev && node --run ci-test`

Added recall budget, types and match mode; search accepts multi-kind/status and --max-tokens.

### T-1392 — Add the memory group command over observations and budgeted recall

> _2026-12-20 · tools/blong-dev · done · sha256:ddbaed7af0ae_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Add

```bash
blong-dev memory group [<query>] [--kind todo,friction,…] [--status open,planned] [--area <area>] [--max-tokens <n>] [--size <10-20>] [--from-observations] [--json].
```

With a query or seed ids, run budgeted recall with an OR filter across the selected kinds and
statuses and return a group of 10–20 entries; with `--from-observations` (or no query), read
observation scopes and observation nodes from Hindsight, map them to entry ids through the returned
sources and print each theme with its supporting entries. Fall back to the recall form and a clear
message when the bank holds no observations. Default kinds are open `todo` and `friction`;
`--kind decision,rationale` adds context. Support `--json`, do not record an FAQ, and test with a
fake store client.

- verify: `cd tools/blong-dev && node --run ci-test`

Added memory group over observations and budgeted recall with JSON output.

### T-1394 — Scaffold a draft plan from memory entries with plan from-memory

> _2026-12-20 · tools/blong-dev · done · sha256:48e0a1c45c79_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Add `blong-dev plan from-memory <slug> <id…> [--title <title>] [--primary-area <area>] [--force]`.
It writes `plans/<slug>/plan.md` with front matter (`slug`, `title`, `status: draft`, `created`,
`primaryArea`), the standard section skeleton, each open todo as a linked task line
(`- [ ] [@@T-…](…) Title`, checked when done) without creating a duplicate entry, and each decision,
friction or rationale as a linked line in `## Decisions and frictions` or a citation the plan
already understands. Refuse an existing file without `--force`, report unknown ids, and test with a
throwaway repository.

- verify: `cd tools/blong-dev && node --run ci-test`

Added plan from-memory scaffolding with linked tasks and context entries.

### T-1397 — Prove the plan-from-memory flow end to end

> _2026-12-20 · tools/blong-dev · done · sha256:4f2b76fc2847_

Planned in [the plan](https://github.com/feasibleone/blong/issues/566).

Add an integration-style tap test using a throwaway memory tree and a fake Hindsight client: seed
open todos and frictions across two packages, group them, run `plan from-memory`, fill the overview
paragraphs, run `plan init` with fake ticket/gh seams, and assert one `R-` entry in the primary
package, the overview link in the plan and published body, the planned date, and that a second init
changes nothing. Ensure the file and the semantic index stay green under `memory check`.

- verify: `cd tools/blong-dev && node --run ci-test`

Added end-to-end test covering group, plan from-memory and plan init rationale creation.

### T-1399 — Define the deploy artifact policy and derive scenario filters

> _2026-12-20 · tools/blong-dev · done · sha256:3c5e91d44c2c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/567).

Add `tools/blong-dev/src/artifact/artifactPolicy.ts` with the platform closure rule (the dependency
closure of `@feasibleone/blong-gogo` from Rush project manifests, verified against a deployed
image's `extractor-metadata.json` in a fixture), the shared dev path globs, the per-project
browser-only dependency map, and the per-scenario dist rule. Add
`tools/blong-dev/src/artifact/validateTree.ts` (tree checks for absent platform projects, dev paths,
forbidden npm packages, extra `dist/` trees and `devDependencies`) so the policy has one definition
used by sync, audit and tests. A scenario generator merges `projectSettings` into every
`common/config/rush/deploy*.json` while preserving its comments and keys; `check` reports a missing
or stale scenario. Reject positional drift by writing a unit test that adds a fake realm dependency
and asserts the generated project list gains its filters.

- verify: `cd tools/blong-dev && blong-dev test -- artifactPolicy` exits 0 and the policy test fails
  on a scenario whose project list is emptied

Added tools/blong-dev/src/artifact/artifactPolicy.ts and jsonc.ts; platform closure, dev-path and
browser-only exclusions, and scenario renderers drive six deploy scenarios; policy unit tests pass.

### T-1400 — Add blong-dev artifact check and normalize commands

> _2026-12-20 · tools/blong-dev · done · sha256:b9ccd81439d9_

Add `tools/blong-dev/src/commands/artifact.ts` with verbs `sync` (write scenario filters), `check`
(validate scenario files and, with `--tree <dir>`, an assembled deploy tree), `normalize <dir>`
(strip `devDependencies` from each deployed project `package.json`, leaving other maps intact) and
`--json` for CI. Wire the help entry into `src/help/commands.ts` and keep the command free of Rush
internals so it runs from any package. `check --tree` derives the allowed projects from
`<tree>/extractor-metadata.json`, the allowed dist trees from its main project (plus
`blong-kustomize` when the tree is an operator scenario), and checks the platform closure against a
framework root supplied by `--framework-root` or `BLONG_FRAMEWORK_ROOT` (default
`/opt/blong/common/deploy`). On a missing framework root it reports a clear failure rather than
passing silently.

- verify: `blong-dev artifact sync --check` exits 0; `blong-dev artifact normalize` on a fixture
  removes `devDependencies`, and `blong-dev artifact check --tree` rejects a fixture with `.tap/` or
  `mermaid`

Added blong-dev artifact sync/check/normalize in commands/artifact.ts and validateTree.ts; CLI
dispatch, help entries and usage test updated; artifact tests pass.

### T-1401 — Verify the artifact policy and commands pass their tests and lint

> _2026-12-20 · tools/blong-dev · done · sha256:c034117e44b2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/567).

Run the full package tests and the repository's lint gate on the new command, policy and help
entries; confirm the help usage test covers the new command and its verbs.

- verify: `cd tools/blong-dev && blong-dev test && blong-dev lint`

tools/blong-dev lint passes and artifact tests pass; full blong-dev test passes 2458/2464 with the
pre-existing environment-dependent hindsightConfig default URL failure only.

### T-1406 — Prove sport and agent deploy trees carry no platform or dev content

> _2026-12-20 · tools/blong-dev · done · sha256:b2d8bed76b15_

Add a regression test (a tap entry beside the artifact modules) that runs the sport and agent
scenarios into temporary folders when a Rush install is present and applies the same tree checks as
`artifact check`: no image-closure projects, no dev paths, no browser-only packages in
`common/temp/node_modules`, only the main `dist/`, no `devDependencies` in deployed manifests, and
the main project still present with its `dist/index.html`. Keep the test fast by reusing one deploy
per scenario and assert the measured categories (`test/CI hidden`, `common/temp`, package dist
trees) are absent or within the policy rather than hard-coding an exact byte size; log the after
sizes for the docs task. If the workspace has no Rush install, skip with an explicit message rather
than failing.

- verify: `cd tools/blong-dev && blong-dev test -- artifact` exits 0 and fails when a fixture tree
  adds `mermaid` to `common/temp/node_modules` or a second `dist/`

deploy.test.ts runs fresh sport and agent rush deploys, normalizes and checks them; 42 assertions
pass with no platform projects, dev paths, devDependencies or browser-only packages.

### T-1407 — Verify the artifact test suite and lint across touched packages

> _2026-12-20 · tools/blong-dev · done · sha256:1a6c9858bc29_

Planned in [the plan](https://github.com/feasibleone/blong/issues/567).

Run the tests and lint for every package this plan touches and confirm no generated scenario or
memory reference is stale.

- verify: `cd tools/blong-dev && blong-dev test && blong-dev lint`;
  `cd core/blong-gogo && blong-dev test`; `cd core/blong-browser && blong-dev test`;
  `cd realm/blong-kustomize && blong-dev test`; `cd realm/blong-sport && blong-dev test`;
  `cd realm/blong-agent && blong-dev test`; `blong-dev plan check review-dependencies`

Ran lint/test for tools/blong-dev (artifact tests pass; one pre-existing env hindsight default
failure), core/blong-gogo (2450 pass), core/blong-browser (vitest 989 pass, lint pass),
realm/blong-kustomize (188 pass, lint pass), realm/blong-sport (26 pass), realm/blong-agent (385
pass) and test/blong-int-kustomize (17 pass); artifact sync --check clean.

### T-1485 — Guard deployed source against imports of other platform packages

> _2026-12-20 · tools/blong-dev · done · sha256:03d5fc37de96_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

Extend the runtime-import guard (or add a sibling source guard under `src/repo/`) to inspect
deployed source in the artifact packages and reject imports/resolve calls naming any
`@feasibleone/*` package other than `@feasibleone/blong` and its published subpaths. Allow the
existing build/test exemptions and type-only imports; report the file, line, and package in the
finding. Add fixture cases for a forbidden static import, dynamic import, `require.resolve` and
`import.meta.resolve`, and an allowed blong subpath.

- verify: `cd tools/blong-dev && blong-dev test -- runtimeImportGuard && blong-dev lint`

runtimeImportGuard checks deployed realm/suite/demo source for any @feasibleone/\* import other than
blong subpaths, catching static/dynamic/require.resolve/import.meta.resolve and allowing type-only
imports and self-carried packages; fixtures and repo scan green.

### T-1487 — Exclude the platform closure and browser-only platform packages from suite artifacts

> _2026-12-20 · tools/blong-dev · done · sha256:bd3bd9448db5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

Restore the platform closure calculation in `artifactPolicy.ts` and make every non-image scenario
exclude platform projects from its deployed project set and platform package names from each
project's `dependenciesToExclude`; keep `deploy.json` carrying its closure. Add
`@feasibleone/blong-chain`, `@feasibleone/blong-template`, and `@feasibleone/blong-mle` (plus
`blong-mock` where no server runtime import remains) to the browser/build-only exclusion set for the
projects that pull them. Reintroduce the platform-project and framework-metadata checks in
`validateTree.ts`, driven by `extractor-metadata.json` from `BLONG_FRAMEWORK_ROOT`/the image
default, and update `artifactPolicy.test.ts`, `validateTree.test.ts`, and `deploy.test.ts` so a
fresh sport/agent deploy passes with no platform project and only the main portal's `dist`.

- verify: `cd tools/blong-dev && blong-dev test -- src/artifact && blong-dev lint`;
  `blong-dev artifact sync && blong-dev artifact sync --check`

artifactPolicy computes platformClosure from blong-gogo, excludes platform projects from non-image
scenarios and platform package names from dependency walk, adds browser/build-only platform deps;
validateTree checks framework metadata/platform projects; scenarios synced; artifact tests 91 pass
and deploy test passes.

### T-1527 — Add a guard against new untyped validation schemas

> _2026-12-21 · tools/blong-dev · done · sha256:efb8fd4937f6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Add a lightweight check (in the `blong-dev lint` pipeline or a focused test invoked by it) that
scans tracked `gateway/**/*.ts` validation files and `~.schema.ts` files for `Type.Unknown()`,
`type.Unknown()` and `unknown` in generated handler types. An occurrence passes only with a nearby
`@@D-` reference or an explicit allowlist entry (with a reason) for opaque external payloads.
Include a test fixture that proves the check reports an unannotated occurrence and that generated
`~.schema.ts` files match the generator output.

- verify: `blong-dev lint` in `tools/blong-dev` and `blong-dev lint --files <sample fixture>`

Added blong-dev lint schemaUnknownGuard scanning gateway validations and ~.schema.ts for
Type.Unknown()/unknown with @@D- annotation or reasoned allowlist, plus generated-schema drift
checks; 4 fixture tests pass and tools/blong-dev lint passes.

### T-1633 — Treat uncreated draft entries as notes in plan check

> _2026-12-26 · tools/blong-dev · done · sha256:95ebeb995c71_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

In `tools/blong-dev/src/commands/plan.ts` `check`, read `plan.meta.status`. For `status: draft`, an
uncreated task or decision (no id) becomes a note such as
`line N: "Title" will be created by plan init` instead of a problem. Keep every other check
unchanged: missing/invalid area, bad tracker, missing rationale link, drift, missing entry, unlinked
task/decision, duplicate title and positional title. For approved plans, preserve today's problems.
Add tests covering both statuses in `src/commands/plan.test.ts`.

- verify: `cd tools/blong-dev && blong-dev test "src/commands/plan.test.ts"`

plan check treats uncreated draft tasks and decisions as notes; approved plans keep the
uncreated-decision problem. Added draft-vs-approved test.

### T-1634 — Verify plan creation questions, approval and draft checks

> _2026-12-26 · tools/blong-dev · done · sha256:2b9be29c1f52_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

Run the touched package's full suite and lint the skill files; the tests assert the approval commit
message, staged path set, idempotent second run, `--no-commit`/`--dry-run`, and the
draft-vs-approved check behaviour. Check that `blong-dev plan --help` lists `approve`.

- verify: `blong-dev test && blong-dev plan --help | grep -q approve`
- verify: `cd ../.. && blong-dev lint --files .github/skills/blong-{plan,planner,ask}/SKILL.md`

Verified tools/blong-dev full suite (2736 pass/5 skip), plan --help lists approve, and the three
skill files lint clean.

### T-1641 — Update plan channels' title as the plan state changes

> _2026-12-26 · tools/blong-dev · done · sha256:47fb22edc638_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

In `tools/blong-dev/src/plan/planSlack.ts`, compose the title with `chatChannelTitle` and add
`updatePlanChannelTitle` (a topic-style runner seam for tests, best-effort warning on failure,
`--dry-run` support). Call it after the existing topic update in `draft` (draft → 📝), `init`
(backlog/todo), `claim` (inProgress → ⚙️), `release` (review → 👀, `--force` → ⚙️) and when `sync`
observes a changed ticket state. Add payload/runner tests in `src/plan/planSlack.test.ts` and a
command assertion in `src/commands/plan.test.ts`. Keep the topic untouched (it still leads with the
issue link, `@@D-812`).

- verify:
  `cd tools/blong-dev && blong-dev test "src/plan/planSlack.test.ts" "src/commands/plan.test.ts"`

Implemented and verified during plan execution.

### T-1632 — Add a plan approve verb that publishes and commits memory

> _2026-12-26 · tools/blong-dev · done · sha256:aa744ba1622f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

Add `approve` to `tools/blong-dev/src/commands/plan.ts` and its usage list. It runs the existing
init flow (with `--no-claim` when the run has an ambient channel, otherwise claiming; forward
`--server`, `--target`, `--plain`, `--no-issue`, `--no-slack`, `--tracker` and the other options the
init path already accepts), releases the draft, publishes the ticket/issue and writes
`status: approved`. Snapshot the memory files (`**/.github/memory/*.md`) before and after the init
writes (`createPlanTasks`, `createPlanDecisions`, `createPlanRationale`, `rewriteProvenance`) and
select the files whose content changed, plus `cspell.config.yaml` when changed. Stage only those
paths with `git`, commit with subject `plan: <slug> #<issue-or-ticket>` plus the repository's
Co-authored-by trailer, and print the commit hash and file count. `--dry-run` prints the would-be
commit without running the init; `--no-commit` runs init without committing. A second run with
nothing changed reports that and exits successfully. Use the `executeCall`/dispatch seams already
present rather than shelling out for the gateway calls; only git itself runs as a command.

- verify: `blong-dev test src/commands/plan.test.ts src/plan/planRationaleFlow.test.ts`

Added plan approve verb: snapshots memory + cspell, runs init (`--no-claim` with ambient channel),
stages only changed memory/dictionary files, commits `plan: <slug> #<issue-or-ticket>` with trailer;
supports `--dry-run`/`--no-commit` and is idempotent.

### T-1688 — Verify deploy artifacts and runtime boot on pnpm 12

> _2026-12-27 · tools/blong-dev · done · sha256:667c0b7f8225_

Run `cd tools/blong-dev && blong-dev test -- src/artifact/deploy.test.ts` (it invokes
`rush deploy --scenario sport` and `--scenario agent` and validates the trees, including pnpm
virtual-store package-name parsing). Also deploy the suite and operator scenarios with `rush deploy`
to `/tmp/rush-upgrade/deploy-suite` and `/tmp/rush-upgrade/deploy-operator`, then check each tree
with `blong-dev artifact check --tree <dir>`. Verify the framework image install/build/deploy
commands still resolve: run `cd core/blong-gogo && blong-dev test` plus `node --run browser-check`
(or record if the browser executable is unavailable in the environment) and the deploy/boot smoke in
`test/framework`. These exercise the pnpm-store and deploy consumers most exposed by pnpm 12.

- verify: `deploy.test.ts` exits 0, both `blong-dev artifact check --tree` calls exit 0, and
  `cd core/blong-gogo && blong-dev test` exits 0.

tools/blong-dev deploy.test.ts 42/42 pass; rush deploy --scenario suite and operator exit 0; trees
normalized with blong-dev artifact normalize and both pass blong-dev artifact check --tree
(framework-root metadata synthesized as deploy.test.ts does); core/blong-gogo blong-dev test exit 0
(3084 pass/6 skip) and test/framework smoke pass; browser-check ran with CHROMIUM_PATH (default
/usr/bin/chromium-browser absent), Vite started via rush-pnpm and page loaded, remaining 502/MLE
errors are due to no dev backend on :8080.

## Retired

- T-335 — done 2026-10-13 - T-336 — done 2026-10-13 - T-591 — renumbered to T-592 (2026-10-31)
