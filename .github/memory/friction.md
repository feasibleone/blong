# Frictions

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Cross-cutting entries only: anything specific to one package belongs in that package's
`.github/memory/friction.md`.

## Open

### F-160 — The batch files cannot be used as the coverage map

> _2026-09-15 · cross-cutting · open · sha256:58763d607b90_

The friction batches in dev/memory-migration/ account for 75 of the 77 legacy entries that reached
the memory tree: F-080 and F-081 were imported by another route, so diffing the batches against the
legacy document flags those two lines as missing when they are in fact covered. Compare the memory
files, which are the authority for coverage, not the batches. The same comparison surfaced a
duplicate: F-080 and F-090 are one legacy line imported twice, a day apart, for the same finding.

### F-161 — A terminal result can be another command's output

> _2026-09-15 · cross-cutting · open · sha256:dff2549362a5_

Twice in one session a run-in-terminal result came back with output that belonged to a different
command — a repo-wide grep returned a ranked search listing, and a targeted grep returned a diff of
decision.md. Both times the shape was plausible enough to act on, and the first one nearly produced
a wrong conclusion about what existed in the repo, because a search that silently returns nothing
looks like 'the string is absent'. Re-run any command whose output does not match the command, and
cross-check reachability questions with the workspace search tools instead of a single shell pipe.

### F-162 — A platform rule about CI triggering was assumed rather than verified

> _2026-09-15 · ci · open · sha256:d1b538848ec9_

The CI design rested on a documented platform rule - that a push made with the workflow token does
not create a new workflow run - without checking it against the repository. In fact three metrics
commits had started runs, and the newest was held as `action_required`, asking a human to approve a
full re-run to commit two files. The user hit it, not the tests, because a wrong assumption about
_whether CI runs_ leaves nothing to fail. Lesson: for a trigger rule, read the run list after the
first real use.

### F-163 — Resolving a session by its title needs list --json

> _2026-09-15 · skills · open · sha256:71c4ad6191f9_

The session-analyser skill requires the user to name a session, but the text listing truncates each
title at roughly 72 characters, so a user answering with a paraphrase of the title (e.g.
"Requirement document for logging ideas") cannot be matched against it. Cost two clarification
round-trips. Lesson: run 'session-analyser list --limit 400 --json' and match on the full title
before asking, and when the cap is needed note that --limit-segments drops whole requests, so with
an average of ~180 segments per turn a partial budget covers only a couple of turns rather than
spreading evenly.

### F-164 — A writer whose CI branch was never exercised lost the PR comment

> _2026-09-15 · ci · open · sha256:abc7edfdcf3c_

`ci-report.md` was written only when `GITHUB_STEP_SUMMARY` was unset, so every local check - the
fixture harness and the unit tests - took the branch that writes it while CI took the one that did
not. The workflow then uploaded no artifact and the comment was never posted, and because
`continue-on-error` covers the missing-artifact download, nothing failed. Lesson: when a helper
branches on a CI-only environment variable, exercise that branch in a test with the variable set;
`GITHUB_STEP_SUMMARY` now has a regression test that asserts both outputs.

### F-199 — A tool package cannot run itself from PATH

> _2026-09-19 · ci · open · sha256:fc3ae72fea9e_

Seeding tools/blong-dev with '"test": "blong-dev test"' failed with '/bin/sh: blong-dev: not found':
the package does not depend on itself, so node*modules/.bin has no link, and the global bin is not
on a non-interactive PATH (every other package resolves it from its own node_modules). The lesson: a
package that \_is* the tool invokes its own entry - 'node bin/blong-dev.ts test' - which is also why
its ci-lint is 'tsc --noEmit' rather than 'blong-dev lint'.

### F-219 — get_errors missed a duplicate declaration that stopped the CLI from loading

> _2026-09-21 · cross-cutting · open · sha256:6989426dcd40_

Moving legName into lib.ts left the local copy in handlerProxy.ts. tsc through get_errors answered
'No errors found' for the file, while the spawned-CLI test failed with "SyntaxError: Identifier
'legName' has already been declared" - three failures that looked environmental (a dev server on the
port) and were not. Lesson: an import that clashes with a local declaration is only certain when the
module is loaded (or the file is linted through the package's ci-lint, which did catch a different
tsc error in the same change); after moving or renaming a symbol, run the affected suite rather than
trusting the editor's diagnostics.

### F-221 — A diagram baseline follows the run's log content, not just the code

> _2026-09-21 · cross-cutting · open · sha256:890998ea13ef_

Accepting the regenerated diagram baseline was not the end of it: the next plain run failed on a
two-pixel-taller render of the same diagram (a retry), and the framework realm's template baseline
had changed on its own, because the Observe page lists whatever the run logged (one extra 'call
error' row, and a 'Seen 2' where the committed baseline had 'Seen 1'). Two runs of each suite after
accepting were green, so the accepted baselines stand. Lesson: after regenerating a diagram or
viewer baseline, re-run the suite at least once before committing, and expect the change to include
rows and counts that the run, not the code, decided.

### F-244 — Documented modes drifted from the code in three places

> _2026-09-23 · docs · open · sha256:f28192f2dafa_

Three documents stated the old behaviour and none of them is compiled, so nothing failed while they
drifted: `concepts/checkpoint.md` had a Modes table with a **Monitoring** row that never existed
(and said debug only records), `rationale/unified-handler-test.md` showed `createAttachCheckpoint`
returning `undefined` in production (it now always returns an attacher, so a dispatch can get
`decide`), and `demo/handler-test-poc/README.md` named the marker's type on `ILib.checkpoint`.
Lesson: when a mode's _semantics_ change, grep the docs for the table that states them — the docs
are the only place the old shape is still asserted, and the pre-commit lint does not read meaning.

### F-265 — get_errors said no errors for a file with an unbalanced brace

> _2026-09-26 · cross-cutting · open · sha256:bcc770426a69_

Editing core/blong-allure/lifecycle/allureSessionEnd.ts left a duplicated function header and an
unclosed promise body. The editor reported no errors for the file, while the run surfaced it as a
parse failure at the end of the file, and the suite that imports it failed every scenario. The
package lint and tsc caught it immediately once asked. Worth remembering: treat a package-level lint
or tsc as the check after an edit, not the editor's error list, which appears to lag for files that
were not already open.

### F-268 — A .js specifier in a source-consumed package passes tap and breaks the runtime

> _2026-09-26 · cross-cutting · open · sha256:9be19d345347_

A `blong` realm stopped starting entirely, and every test suite stayed green — which is the part
worth remembering.

The cause was one import specifier. `core/blong-chain/index.ts` imported `progressTree` from
`./progress.js`, and there is no `progress.js`: the package is consumed as source
(`"exports": "./index.ts"`), so the runtime resolves relative specifiers against the real files and
found nothing (`ERR_MODULE_NOT_FOUND`). The `.js` suffix looked right because the same file's
`./test-types.js` imports work — but those are `import type`, and type-only imports are stripped
before resolution, so they never ask for a file. Only value imports do.

tap hides the difference: a run under tap resolves `.js` to the `.ts` file, so the whole suite
passed while `blong` could not boot a realm. The lesson is to check the plain runtime, not only the
test runner, after touching an import in a package another package consumes as source.

Two packages needed their compiler options aligned with `core/blong-gogo` for `.ts` specifiers to be
legal at all: `allowImportingTsExtensions` with `noEmit`, `moduleResolution: bundler`,
`module: preserve`. `core/blong-chain` and `core/blong-allure` had `NodeNext` and emitted
declarations, which is why their authors had reached for `.js` in the first place.

### F-274 — One package's .ts imports break a consumer's build

> _2026-09-26 · cross-cutting · open · sha256:6d04ed168259_

CI failed building the ttk package with TS5097 (an import path can only end with .ts when
allowImportingTsExtensions is enabled) against core/blong-allure/index.ts, even though
blong-allure's own tsconfig sets that option. The mechanism is that packages in this repo export
their sources ("./index.ts"), so a consumer's tsc program compiles the dependency's files as if they
were its own and inherits their import syntax: blong-allure and blong-chain moved to .ts import
extensions in the same commit, and tools/blong-ttk was one of the few tsconfigs that had never set
the option, so its build broke while the changed packages and every other consumer stayed green. The
fix was one tsconfig — module preserve, moduleResolution bundler, allowImportingTsExtensions with
noEmit, and the declaration plus declarationMap pair removed because they cannot coexist with either
— after which ttk's type-check, lint, heft build and tests all pass. The lesson for the next import
sweep is to type-check the dependents of a package whose imports changed before finishing, which is
one local tsc run per dependent and much cheaper than a CI round trip; four other consumers
(core/blong-browser, core/blong-openapi, realm/blong-test, demo/blong-hello) still lack the option
and would break the moment their dependencies use .ts extensions.

### F-293 — Six doc pages and two skills described behaviour the code does not have

> _2026-09-27 · docs · open · sha256:765dc8ec2edf_

Verifying the five batch-5 posts before writing them turned up roughly twenty statements across the
Playwright concept and pattern pages, the three schema-sync tiers, the sessions concept page, two
realm READMEs, three skills and one RBAC diagram that the code contradicts: CI Playwright ports, an
unconditional webServer, a table cell id, a static-key section describing nothing in the repository,
a 'no manual SQL' claim that ignores procedure bodies, a deploy-time-only split that is
configuration, CRUD described as synthetic handlers when it is the generic exec, a type map wrong
about three types, an example whose table key cannot resolve under its own namespace, an adapter
method that is a realm handler, a realm example that does not exist, a refresh sequence naming a
grant that does not exist, and config that no caller passes to its handler. The pattern is the same
every time: the page was written from the design intent and the implementation moved, and nothing
re-reads it. That is the argument for treating 'Docs status: ready' as a claim to test rather than a
fact to quote, which is what the blog plan already says.

### F-295 — Nine areas recorded as ready needed roughly thirty corrections

> _2026-09-27 · docs · open · sha256:e8f4d7533633_

Batch five and six verified eleven documentation areas before writing their posts and found about
thirty statements the code contradicts: the Playwright ports and webServer, a table cell id, a
static-key section describing nothing, no-manual-SQL, a deploy-time-only split that is
configuration, CRUD described as synthetic handlers, a type map wrong in three places, an example
whose table key cannot resolve, an adapter method that is a realm handler, a realm example that does
not exist, a refresh sequence naming a grant that does not exist, config that never reaches its
handler, an in-process import path the package does not export, a guardrail claim true for one
primitive out of fourteen, an eleven-pillar count for a twelve-row table, a fault fixture credited
with drift when the test asserts template turnover, a cache that holds shapes rather than records,
masking described as total, a theme described as a configuration object when a variant is two
stylesheets, a light/dark switch that variants do not have, and a commander explorer credited with
an edit path that does not exist. The pattern is uniform: the page was written from intent and the
code moved on, and nothing re-reads it. The practical rule this earns is the one the blog plan
already states - treat Docs status ready as a claim to test, budget for the corrections in the same
session, and prefer the code over the prose when they disagree.

### F-306 — One new italic in a markdown file can light up every pre-existing one

> _2026-09-28 · cross-cutting · open · sha256:3e64d372a724_

Adding a sentence with _shape_ in italics to .github/skills/blong-model/SKILL.md turned a file with
two pre-existing markdownlint findings into one with ten: eight MD049 emphasis-style errors appeared
on lines I never touched, reporting expected asterisk and actual underscore. markdownlint resolves
the style from the first emphasis token in the file, so the new asterisk early in the document
became the expectation and every older underscore italic after it became a violation. The fix is one
word; the lesson is to match the italics the file already uses (the house style is underscore) and
to re-lint a markdown file after adding prose rather than assuming pre-existing findings are all it
has. It is also why the same edit looked harmless: the eight errors were in table cells and
paragraphs far from the change.

### F-308 — A glob inside a block comment ends the comment

> _2026-09-28 · cross-cutting · open · sha256:c974e977d8af_

A `/** ... */` doc comment that quotes a glob — the example shapes the merge helpers recognise —
contains `**/`, and the `*/` in it closes the comment early. The file then fails to parse, and the
syntax error points at the comment body, so it reads like a broken template literal or an unescaped
character in a string rather than a comment that ended two lines too soon. Quote the shape without
the trailing slash, spell it as prose, or keep the glob out of block comments; when a parse error
lands inside a doc comment, suspect the comment before rewriting the code.

### F-309 — The test job inherits a build-less cache written by another workflow

> _2026-09-28 · ci · open · sha256:07c64b06c146_

Nineteen packages came back with a module-not-found for the blong package dist types file while the
same suites passed locally, and nothing in the diff touched that package. The cause was not in the
code. The release flow on main and the pull-request Build workflow share one pnpm cache key, and the
Chromatic job of the release flow, which only installs, saved its filesystem under that key because
its save finished before the save of the job that runs rush rebuild did. Because a restore that hits
exactly suppresses the save, every later Build run in a different pull-request ref restored that
build-less archive, and the test job never builds. The diagnosis that settled it was the caches API:
the archive created_at matched the Post cache step of the Chromatic job to the second, while the
save of the builder completed a minute later. The same archive is what the release job packed from,
so blong 1.31.0 reached npm without dist. Lesson: when one missing module shows up in many packages
at once, look at what the run restored before reading the diff.

### F-310 — A repaired CI surfaced failures the broken runs could not reach

> _2026-09-28 · ci · open · sha256:aace9f6c7aeb_

Fixing the cache took the Build workflow from 19 failing packages to 3, and then the re-run of the
same commit failed in two packages it had never reached before: the blong-access user editor
screenshot and the blong-realm digest page. Both look like regressions and neither is. The re-run
let packages that used to die at import run to completion for the first time in days, and what they
exposed is order dependence. The evidence for that reading: no functional change in the window
touches those paths (the blong-access and blong-core edits there are comments, the roleBit allocator
is protected by the unique constraint on access_role.roleBit plus the three attempts loop, and the
materialized path refresh deferral dates from 2026-08-12). What the suites depend on instead:
access.permission.list reads the roleBits and the action names of the user out of the materialized
core_path (access.effectiveRole and access.effectiveAction), so a race with the single refresh the
seed performs can drop an action from the paths (the 403 on blong.flow.find) and leave the effective
panel stale; and the create-test helper toggles the first pivot row rather than a named role, while
the bits of the seeded roles are handed out in whatever order the concurrent seed merges commit, so
which role is row zero changes between runs. Lesson: after unblocking a long-broken workflow, triage
the newly reachable failures separately from the ones that motivated the fix.

### F-311 — The report consolidation dropped the trace links

> _2026-09-28 · ci · open · sha256:3bc8108ea746_

The consolidation of the CI reports onto Allure (93276a27, fb730360) removed the page whose Trace
column opened `https://trace.playwright.dev/?trace=...` and left only the bare `traces/<file>` name
plus a generic hint. The Allure attachment alone is not a viewer link, and nothing asserted either
one, so the loss was silent until a user missed it. Lesson: a feature that moves between report
formats needs an assertion on its observable, which is what `test/blong-ci-report` now has for the
summary row and `allurePublish.test.ts` for the attachment link.

### F-313 — A flag cleared by the repair is not a cross-process signal

> _2026-09-29 · cross-cutting · open · sha256:341dd1d783c8_

The fix went in as a dirty flag plus a read-side fallback, and it passed every test that existed
because all of them ran in one process. The hole only shows up with two: process A rebuilds, process
B's merge commits while that rebuild runs, and A's rebuild deletes B's flag on its way out without
ever having seen B's edges — B's own drain then finds nothing owed, the edge is absent from the
flattened paths, and nothing is scheduled to put it back. The lesson is about the shape of
inter-process state rather than about this feature: a signal whose clearing is done by the party
that repairs it must be monotonic and written where the repair can compare it against what it read,
which is what the generation and covered counters do. It also cost a second lesson: all the existing
tests were in-process, so the missing coverage was the topology itself — the test that would have
failed is two coordinators over one database, and it now exists.

### F-316 — The ensure was ruled out of the transaction on a wrong premise

> _2026-09-29 · cross-cutting · open · sha256:d5f2cf650f5e_

D-323 stated as a design fact that core.resource.ensure cannot join a caller's transaction because
core might be a separate service, and the session before this one built a workaround on that premise
(leaving the ensure outside, describing idempotency as the mitigation) instead of asking whether the
premise held. It did not: core is a library realm and its copy is in the calling process, so the
ensure is local and takes a transaction as soon as the mechanism to reach it is chosen. The cost was
a boundary written into code comments, a decision record and a close note, all of which had to be
rewritten. The lesson is to check the deployment fact a boundary claim rests on before building
around it, and — where the framework hides the fact (nothing said core is a library realm) — to
record it as a decision as soon as it is known, which is what this turn does.

### F-328 — A docs link must name its tier or only the build notices

> _2026-09-30 · docs · open · sha256:63b2985ffece_

Editing a page under `docs/blong/docs` needs relative links that name the tier: `./memory` for a
sibling in the same tier, `../patterns/memory` across tiers. A bare `../memory` from inside
`patterns/` resolves to `/docs/memory`, and nothing local notices — markdownlint and cspell do not
resolve links, so the page stays lint-clean while the route is wrong. Only `npm run build` reports
it, through `onBrokenLinks: 'throw'`, and finding it cost a full build cycle. The habit that avoids
it: a cross-tier link always has `concepts/`, `patterns/` or `rationale/` in it, so a relative link
without one of those words is either a sibling or a mistake.

### F-329 — A blog request names the feature, not the by-product

> _2026-09-30 · docs · open · sha256:67d8f457f5a2_

Asked for a blog article because a measurement came out well, I wrote about the measurement: 1431
words on three embedding models and the reranker, with the new ability as background. The user
wanted the opposite — the ability as the subject, the comparison as one small section — so the post
had to be rewritten and every claim in it re-verified. The lesson: a request for a blog article
names a feature, not the most interesting by-product of building it. Check the blog index for what
the feature still lacks first, and if the ability itself is not covered anywhere, that is the
article. A long-form measurement belongs in the plan that produced it, and in the blog only as the
section that says which choice could not be undone.

### F-330 — One Playwright install covered three Playwright copies

> _2026-10-01 · ci · open · sha256:03bf282e0e1f_

The reusable workflow installed browsers with
`find . -path */node_modules/.bin/playwright -print -quit`, which resolved to demo/blong-marine
(@playwright/test 1.63, chromium 1243). The Storybook leg of tools/blong-log launched the
`playwright` copy that @storybook/test-runner resolves for itself, pinned at 1.60.0 in the
shrinkwrap, so it needed chromium_headless_shell-1223 and died with the message that the executable
does not exist, before its first test. The test job sets PLAYWRIGHT_SKIP_INSTALL=1, so nothing
installed at test time and the miss was fatal. Lesson: three Playwright versions in one workspace
are three browser revisions, and an install that picks one of them by `find -quit` is a lottery.
Fixed by pinning playwright and playwright-core to 1.63.0 through globalOverrides (10 insertions, 39
deletions in the lock) and by a per-leg preflight in blong-dev.

### F-332 — The test job restored a cache without docs/blong/.rush

> _2026-10-01 · ci · open · sha256:1cf671e36a4f_

Every `rush ci-test` in CI opened with "Error calculating the state of the repo:
docs/blong/.rush/temp/shrinkwrap-deps.json is missing" and then "This workspace does not appear to
be tracked by Git", which turns off the diffing, caching and change detection of the rest of the
run. The tests job never runs `rush install`, and the cache step lists nine category folders of
which docs was not one. Fixed by caching `docs/*/.rush`; docs/blong/node_modules (817MB, installed
by npm rather than through the pnpm store) is deliberately left out, because no job in the workflow
builds or tests that project.

### F-333 — A semicolon-chained ci-test script hides the first failure

> _2026-10-01 · ci · open · sha256:8420e6a20e03_

tools/blong-log ran `blong-dev test;node --run storybook:test:ci` and core/blong-chain ran
`blong-dev test *.test.ts;./test-examples-ci.sh`; both scripts return the last command status, so a
red tap suite reported green whenever the second command passed. In blong-log that is the same leg
that was failing for another reason, which is how the masking stayed invisible. Both now capture
each status and exit non-zero if either command failed, while still running the second command,
which is what the chains were for.

### F-342 — The repo holds stale autostash entries that a bare stash pop applies

> _2026-10-04 · cross-cutting · open · sha256:8a1d28a5eb0e_

The blong repo carries several stale autostash entries left by interrupted rebases (the oldest from
April). A bare git stash pop applies one of them to the working tree: it wrote conflict markers into
the root .github/memory files, put them in UU state and made memory check report 244 errors. Never
run a bare git stash pop here; name the stash, or compare a baseline with cp and git show HEAD:path
instead. Recovery when there is no MERGE_HEAD but UU paths: git checkout --ours then git reset,
which keeps the local side.

### F-424 — rush update --full re-resolves the lockfile and breaks the deployed suite

> _2026-10-07 · ci · open · sha256:707ab5494b63_

Running `rush update --full` to repair the store passes `--no-prefer-frozen-lockfile` and
`--config.resolutionMode=highest`, so pnpm re-resolves every range: typebox went from 1.1.8
to 1.3.36, which no longer exports `Type.Awaited`. That run then failed on the native build of
node-rdkafka and left the rewritten lockfile in place. Image and artifacts are built from that
lockfile, so every tenant pod of the suite started, logged its adapters as ready and died inside
`Registry._validations` with `TypeError: Type.Awaited is not a function` at
`core/blong-mock/index.ts:330`, while the operator pod stayed up — the symptom looks like a broken
build prune or a missing dependency, not like a resolution drift. Read the previous container log
(`kubectl logs <pod> --previous`) to see it; the current attempt only shows the crash loop. Fix:
`git checkout HEAD -- common/config/rush/pnpm-lock.yaml`, then a plain `rush update`, which
reconciles the intended change and keeps the pins. Lesson: never reach for `--full` on this host; a
lockfile that differs from HEAD for any reason other than the edit at hand is a regression until
proven otherwise, and `git status --porcelain` on the lockfile is worth one second before any
deploy.

### F-433 — The skill corpus outgrew the prompt budget, so eleven skills cannot load

> _2026-10-08 · skills · open · sha256:2d935cef4284_

The `skill` tool resolves a name only against the rendered skill index: `resolveSkillUri` in the
Copilot extension reads the chat variable that carries the prompt own skill section and collects the
entries that have a `<file>`, which is `jIe.getValuesInIndexFile("skills","skill","file")`. The
prompt builder inlines that section until a 15,000 character budget is spent (`let E=15e3`, and only
when the skill tool is enabled) and renders the remainder as a bare name list under a second 5,000
character budget (`let I=5e3`), and a bare name carries no `<file>` — so every skill past the cut is
advertised as loadable by name and cannot be loaded at all. The arithmetic now reproduces the
observed prompt exactly: the 33 workspace blocks total 22,063 characters in the builder own format,
the first 22 reach 14,744, and the 23rd, `blong-rest`, would reach 15,305, so the eleven that are
unreachable are `blong-rest` through `storybook-v10-setup` in alphabetical order. Order is workspace
root first, then the user-level `~/.agents/skills` library, then the bundled and extension skills,
and the budget is global rather than per root, so every `~/.agents` skill is name-only here as well
and the two roots cannot be balanced against each other. No setting exposes the size:
`chat.skillTool.enabled`, `chat.useAgentSkills` and `chat.agentSkillsLocations` exist, but none of
them sets it. The only supported way to keep a skill out of the block list is
`disable-model-invocation: true`, which is why the six wrapper skills in `~/.agents/skills` never
appear in a prompt. Repo-side levers are therefore to shrink the blocks — descriptions, or fewer
blocks by merging families, or a shorter `<file>` path — and the upstream fix is for the tool to
resolve from the discovered skill folders, which the extension already tracks, instead of from the
budgeted render. Measure with a YAML parse of the frontmatter: a regex that reads the `description:`
line alone under-counts every skill whose description is a multi-line YAML scalar, which is how this
was mis-measured twice.

### F-455 — A passing comparison never rewrites a stale baseline

> _2026-10-10 · cross-cutting · open · sha256:1dd146fe85a6_

Playwright updates a snapshot only when the comparison fails, so `--update-snapshots` (the default
mode) leaves a baseline that is stale but inside `maxDiffPixelRatio` exactly as it was. That is how
two commander explore shots kept a navigator tree listing the cluster namespaces the source had
stopped showing: the shot whose text had shifted 7% was rewritten, and the two whose stale rows sat
under 1% were not, so a regeneration looked complete while two thirds of it had not happened. Force
the rewrite with `--update-snapshots=all`, or delete the baseline file first. A golden that passes
is never inspected, which is what makes the tolerance silent rather than safe.

### F-462 — A rehomed operator left a workflow naming a Deployment that does not exist

> _2026-10-10 · ci · open · sha256:095184cc7b88_

The operator was rehomed out of the suite's namespace into its own (Phase 15 A, D-396), and the
kustomize workflow's two failure dumps went on naming `deployment/blong-suite-operator` in
`blong-suite`, where no such Deployment exists — the diagnostics written for the moment a job fails
printed nothing at all. The same job never watched `test/blong-int-kustomize`, the runbook it runs
end to end, so a change to its tree generation would not have triggered the job it is the subject
of. Both are fixed together. The lesson is the shape: a move has to be carried to the path filter
and the failure dumps as well, and neither of those is compile-checked — a grep for the old name
after a rename is what finds them.

### F-463 — The E2E job never collected the workloads that stalled

> _2026-10-10 · ci · open · sha256:aabb77a60ce5_

The kustomize E2E job has failed in every run it has had, each time one step further along: the
image build, then a strategic merge patch that named a Deployment in blong-suite that had moved to
blong-services, then the runbook's waits timing out on workloads that never became available. The
third failure could not be read at all, because the job collected the MySQL namespace and nothing
about the suite: no pods, no events, no node conditions, so a pod that never scheduled and a node
that stopped reporting look the same. Three runs of up to 31 minutes bought no evidence, and the fix
was to collect the state of every namespace a failure could be in rather than the one the
diagnostics script happens to know.

### F-464 — The image deployed a package whose export needs a build output

> _2026-10-10 · ci · open · sha256:07cc814b715e_

The framework image is built before anything else in the workflow, and its deploy copies each
package as it is: `@feasibleone/blong`'s `.` export resolves its `default` condition to
`./dist/types.js`, which `.gitignore` keeps out of the repository, so the deploy tree carried the
package's sources and no `dist/`. Every process then died on ERR_MODULE_NOT_FOUND — the operator and
all four suite pods crash-looped, the migrate Job errored, and the runbook waited out four progress
deadlines and a Job timeout before failing, because a container has no `--conditions=blong-dev` to
reach `types.ts` the way a development shell does; the trap only shows where the dev condition is
absent. The image now builds the package before deploying, verified by rebuilding it with `dist/`
moved out of the context. The class is worth remembering: a deploy copies files, an export names a
path, and the two only agree by accident when a build output happens to sit in the working tree —
which is exactly what a developer has and a runner does not.

### F-465 — A metric change broke the package that renders it

> _2026-10-10 · ci · open · sha256:2d4690ccf85c_

Changing what the CI report measures broke seven specs in `test/blong-ci-report`, the package that
renders it, because the specs pin the rendered strings and I ran only the specs of the package that
produces the numbers (`tools/blong-dev`), which stayed green. The cost was a red `build / tests` in
CI and a round of localising it. The lesson is mechanical: after changing a shared helper, run the
specs of every package that consumes it — `grep -rl` for the module is enough to find them — because
a renderer's expectations move with its input's meaning even when no signature changes.

### F-466 — A package has two legs, and the count line names one

> _2026-10-10 · ci · open · sha256:de6389a28887_

Reading a package's count line in the rush test summary as the whole package is wrong:
`blong-commander: 16 passed, 0 failed (16 total)` is the tap leg, while the same package's
playwright leg failed on `explore.play.ts:402` and appeared in the log only as a test name in a
block above. I reported the package as passing when it had failed, and the correction came from
outside the evidence I had gathered. The guard is to read the FAILURE block of each package in that
summary, not only its counts line, and to treat a package flagged twice — once as failed to build
and once as a count — as two legs with two answers.

### F-473 — A kubectl spelling copied from cp to exec cost the diagnosis

> _2026-10-10 · ci · open · sha256:944b1406deb2_

A step that publishes the release's artifact died with
`error: the server doesn't have a resource type "default"`, which names neither the pod nor the
command. Two defects sat behind that one message, and the run could not say which fired. The first
is the command: `kubectl exec "default/$pod" -- cp …` used the `namespace/pod:path` form that
`kubectl cp` takes and `kubectl exec` does not — it takes a pod name, or `pod/name` — so kubectl
read `default` as a resource _type_ and answered exactly that. The step above uses the form
correctly for `cp`, which is where the spelling came from, and this repository's own
`test/integration/ci-diagnostics.sh` uses the right one (`kubectl exec -n "$NS" "$POD" -- mysql …`).
The second is the lookup: both `kubectl get pod -l app=artifact` calls trusted the kubeconfig's
_current_ namespace, which is shared state across a job's steps — on the machine this was diagnosed
on that namespace is `blong-suite`, and the bare lookup returns an empty list where
`kubectl -n default get pod -l app=artifact` returns the pod. An empty `$pod` produces the same
message as the wrong argument form, and no step switches the namespace, so which of the two failed
in CI cannot be settled from the log; both are fixed, every artifact command now names `default`,
and each step guards an empty `$pod` by listing the pods. The cost was the diagnosis rather than the
fix, and two lessons came with it: a bare `kubectl` command is not the same instruction in two
steps, and a message that fits two causes has to be narrowed by evidence rather than by preference.
Worth recording alongside: this is the first run that got past
`Wait for the operator to report Ready`, where the reconcile reported
`0 created, 0 updated, 21 unchanged, 0 deleted` — the claim that blocked three runs now settles as
unchanged, exactly as D-501 predicted.

### F-485 — Piping a long run through tail hid its prompt

> _2026-10-11 · cross-cutting · open · sha256:80d9921aa941_

A cycle run looked hung for twenty-five minutes: no children, an idle event loop, no new pods. It
was not hung at all, it was waiting for a yes/no answer to 'create it with 1 agent node(s)', and the
prompt was invisible because the command was piped through tail — which prints nothing until the
process exits. The lesson is to send a long-lived or interactive command's output to a file and to
close its stdin, so a prompt fails loudly instead of stalling: run it under nohup, with stdin from
/dev/null and the output into a log, then read the log. A second finding from the same run: the
runbook never assumes a cluster (F-446), so with no --cluster it offers to create its own, and one
it creates has none of the integration backends the deploy needs.

### F-514 — A citation can resolve, name the wrong entry, and have nothing behind it

> _2026-10-13 · cross-cutting · open · sha256:454d10ba1f30_

The realm sweep read 84 cited ids across 386 sites and found three ways a citation can be wrong
while resolving cleanly. One comment cited F-379, a dockerignore fact, for the separator fact F-395
holds. One cited F-404, a CR-shape friction, for an entry-path fact no entry carried at all — a
reference is a promise that the reasoning is in memory, and that one had nowhere to point, so F-513
was written from the comment and the paragraph moved into it. And 21 sites cited a superseded
decision: where the entry names its successor, which is the Superseded-by line that close --by
writes, the retarget is mechanical and 14 sites were fixed; where it does not name one (D-433,
D-514, D-515) a person has to decide. Two hygiene findings came with it: F-404 and F-405 held the
same friction twice, same title and body, because a batch import had been applied twice and the copy
had collected its own citations, and one prune wrote a ledger heading that the file's own markdown
check rejects. A word-overlap heuristic flagged 39 of the 386 sites, three of them real, so the
audit is reading rather than scoring.

### F-521 — Dropping a devDependency re-resolved supports-color everywhere

> _2026-10-13 · ci · open · sha256:456498b837b6_

Removing @vscode/test-cli, @vscode/test-electron and @types/mocha from ext/rest-fs, to drop a test
harness whose only test had been deleted, made a plain rush update delete supports-color@10.2.2 from
the lockfile entirely: 1119 peer suffixes flipped from supports-color@10.2.2 to
supports-color@8.1.1, because @vscode/test-cli was the only claimant of version 10 and debug
resolves its optional supports-color peer to the highest version in the graph. The churn reproduced
after reverting the lockfile and re-running a plain rush update, so it was a real re-resolution and
not leftover common-temp state, and a 2500-line diff for removing a test dependency is the
regression F-424 warns about. The fix is to drop the three devDependencies and instead pin
supports-color at ^10.2.2 in the ext/rest-fs package.json itself: that keeps version 10 in the graph
and shrinks the lockfile diff to 3 added and 288 removed lines, all of them the dropped packages.
The lesson is that when a removed dependency is the last claimant of a transitive version, re-add
that version as a direct dependency of the same package rather than keeping the whole dependency or
reaching for common-versions.json.

### F-522 — The cache save costs per file, and CI caches 209k of them

> _2026-10-14 · ci · open · sha256:d49bd41e425c_

Run 38593732609 is the measurement that corrects this entry's numbers, and the correction matters
because it changes what the fix is. CI's archive carries 208 877 files in 2.8 GB and its save took
41m22s, while the _restore_ of that same 767 MB archive takes 20s in every job that reads it, a
local `tar` plus `zstd` of the same tree takes 2.8s, and the 271 MB Playwright archive saves in 6s.
The cost is therefore per _file_ — the enumeration, not the bytes — and the same rate shows up in
the `build / audit` job, whose `Upload Audit Results` step globs `**/audit/auditResults.json` and
spends 20m40s walking this workspace for one small file, in this run and in the previous one alike.
The 462 281 figure was this machine's own artifact of a pnpm upgrade: on the runner the store holds
two layout generations, `v11` with 80 549 files and `v12` with 2 626, and none of the older ones, so
pruning there buys nothing. What the archive is made of, measured on the runner: `common/temp` 206
268 files, of which the store is 83 176, `common/temp/node_modules` 98 765 and
`common/temp/install-run` 24 316; the project `node_modules` are 427 files because they are
symlinks, `*/dist` is 2 042 and `*/.rush` is 138. The lesson is to count files rather than bytes
before a tree goes through the cache or an artifact, to keep the archive to a single file by packing
it first, and never to put a `**` glob in front of an upload.

### F-525 — A mis-indented line broke the shared workflow for every caller

> _2026-10-14 · ci · open · sha256:61808c431ca7_

One line's indentation in `rush.yaml` put the setup job's new `audit` output at the job level
instead of inside `outputs:`, which is valid YAML and invalid Actions: every run in this repository,
and in the two others that call `feasibleone/actions/.github/workflows/rush.yaml@main`, failed with
`Invalid workflow file (Line: 81, Col: 5): Unexpected value 'audit'` before a step started. What
would have caught it is a key-set validation rather than a YAML parse — `import yaml` accepts the
file happily, and so did my own verification, which printed the parsed step lists and never looked
at the keys around them. A workflow file has to be checked against the keys Actions accepts at each
level (workflow, job, step), that a step holds exactly one of `uses` or `run`, and that a
`needs.<job>.<output>` reference names an output its target declares; the last of those reports this
fault on its own, because the same line moved the output out of the job that declared it.
`.github/check-workflows.py` in the actions repository is that check and answers in about a second.
The edit itself slipped because the replacement text I wrote carried four spaces of indentation
where the file had six, and the tool matched the four inside the six — a change to a file that three
products call deserves the gate before the push, not after.

### F-526 — A 24-hour release-age policy, not the cache, blocked the install

> _2026-10-14 · ci · open · sha256:d043ae7c3131_

Run 38613947575 failed in `Rush Install`, which looks like the cache change and is not: the workflow
parsed, the cache step reported a genuine miss for that lockfile, the unpack printed its documented
fallback, and what failed is pnpm's supply-chain policy —
`[ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION] 2 lockfile entries failed verification` — naming
`@fastify/helmet@13.2.0`, published 2026-10-13T19:28:14Z, and `undici@8.12.1`, published
2026-10-14T09:24:19Z, against a cutoff twenty-four hours before the run. The limit is Rush's default
rather than anything set in this repository, and it is deterministic: deleting
`common/temp/pnpm-store/lockfile-verified.jsonl` and running `rush install` reproduces the same two
packages in ten seconds, and restoring the file makes the install pass again — so the store's own
verification record is what lets a warm machine keep installing, while a cold one, which is what CI
is on every cache miss, re-checks and is refused. The gate clears by itself: `@fastify/helmet` at
19:28Z the same day and `undici` at 09:24Z the next, unless the lockfile is changed first or the
policy is relaxed with `minimumReleaseAgeExclude`. Two consequences worth keeping: while the install
fails no run reaches the pack step, so the packed-store payload stays unmeasured, and the lesson is
to read the failing command before the diff — the error sat three lines below a message naming two
packages and two timestamps.

### F-543 — A suite that dies at load publishes exit 1 and no reason

> _2026-10-16 · ci · open · sha256:660c2b27c9fb_

Run 618 of Build left four of its seven failed operations with no reason at all.
`realm/blong-access`, `realm/blong-gateway`, `realm/blong-party` and `test/framework` each reported
only `test process exited with code 1` beside `1..0 # no tests found`, and the check that actually
refused them — the unknown-key validation a suite runs while it loads — writes to stderr, which
neither the tap stream the report bundles nor the job log carries.
`blong-dev ci failures --run 618 --full` therefore answered
`unknown — nothing in the evidence points at a cause` four times, and the cause was only recoverable
from the repository itself: the check shipped in c6c07611 (`fix: config validation and hot reload`),
its allow-list was widened in 4789ec10, and `D-554`, `D-555` and `F-527` name the three key shapes
it wrongly refused.

Half of it is fixed. The reading side now uses what the tap runner already captures: `artifacts.ts`
reads `tap-stderr.txt` out of the artifact (`RUNNER_STDERR_FILE` in ci/evidence.ts), and for a
failure whose message is `test process exited with code N` it prefers that slice over the stream,
labelling it `from tap-stderr.txt:`. What remains is the capturing side, and it is the reason this
entry is still open: run 618's artifact had **no** `tap-stderr.txt` although the tap runner writes
one whenever stderr is non-empty, so the refusal never reached the tap process's own stderr — it is
written by the loader the suite spawns, or swallowed by the logger, and finding out which is the
next step before adding a capture. The lesson stands: a module's load failure must leave a reason
the run can publish — either the loader logs the refused key through the log server, or the child's
stderr is kept the way 9abdd6dd made `graceful-shutdown.spawn.test.ts` keep it.

### F-546 — The validation budget depends on the failure, not the tool

> _2026-10-16 · ci · open · sha256:659ea036feb0_

The fidelity variant of the validation — the prompt a user types,
`check the failure in the last build of blong`, no mention of the skill, the command or the run —
was run twice with a fresh subagent. Both loaded the blong-ci skill, both reached for
`blong-dev ci failures` first, both found the three failing operations including the leg-gap the
published bundle misses, and both reported the two expired budgets and the timing-dependent snapshot
with the prior-run comparison. The quality was higher than the analysis that motivated the work.

The cost was not. The plan budgeted four tool calls and two turns against the 35-call baseline; the
runs cost nine and ten calls over five turns, and the explicit-target variant on run 618 cost
thirty-five. Two reasons, and only one of them was a defect: run 622's bundle was published before
the publisher fix, so the reasons still needed a second call with `--full`, and every extra package
in a comparison cost a call of its own (fixed by letting `ci history` take several packages). The
second reason is a property of the failure class rather than of the tool: run 618's failing suites
died while loading, and the message that refused them is in neither the tap stream nor the job log,
so the agent went to git history to reconstruct what the reports could not say (@@F-543). A budget
for this command has to be stated per class of failure — a run the reports describe is one or two
calls, a run whose causes were never captured is archaeology, and the second class is what the
tooling should be judged on next.

Measured again after the flaky rule and the report-contract changes: the green variant
(`was build 621 green?`) took three commands, two of them cross-checks, and answered
`1 flaky test(s), no failure` without inventing one — against roughly twenty calls for the same
prompt before the fix. The reduction came from the tool and not from the prompt, which is the
evidence that a _fix_ shortens a class of question rather than one question: the same measurement on
622's shape has not dropped yet, because its bundle still predates the publisher fix.

Measured again on run 625 — the first red run published after the publisher fix, and the same shape
as 622: one test file killed before it emitted TAP. The publisher half of the fix did land, since
the bundle carries the message and a 23-line excerpt, so the first call alone printed the failing
file, the reason and the raw block, and the extra `--full` call 622 still needed is gone. The cost
did not fall with it: the run took twenty-one terminal commands, because the message read
`test process exited with code unknown` while `signal: SIGILL` — the one field naming the cause
class — sat in the same diagnostics block and was dropped by `tapReport.ts` (@@F-549). That is the
sharpened lesson, and it holds past this command: evidence the tool can print is not a cause it can
state, so the agent returned to the artifacts to recover a field the tool already had. The next
measurement is the same question on the next red run after @@F-549 is fixed.

Measured once more on run 626, the first red run published after @@F-549 was fixed, and the same
question cost eight terminal commands instead of twenty-one. What moved is where the reason came
from: the first `ci failures` call answered `test process exited with signal SIGILL`, so the agent
never left the tool for the field that names the cause class, and the remaining commands were the
diligence the answer invites — `--full` for the stream, `ci history` and `ci runs` for the
comparison, a grep of the test file for what it spawns. That is the measurement the paragraph above
was waiting for: fixing the message moved this shape's cost, where the publisher fix on its own had
only removed one call.

### F-550 — The same kill hit two consecutive runs, unexplained

> _2026-10-16 · ci · open · sha256:6a954a8decba_

Run 626 killed the tap child for tools/blong-ttk/integration.test.ts with SIGILL before it emitted
TAP (`1..0 # no tests found`, `not ok 2`, `exitCode: null`, 15.75s), one run after 625 killed the
child for tools/blong-dev/src/memory/memoryFormat.test.ts the same way — two consecutive red runs,
two different packages, one class, plus a local occurrence the day before (@@F-533). Neither report
says why: tap records only the signal, no artifact captures the killed child's stderr (@@F-543), and
the job log holds no reason, so both diagnoses end at `unknown`. Two lessons.
`1..0 # no tests found` is not a signature by itself — core/blong-gogo and core/blong-mock report it
in every run, green ones included, where it is the empty plan of a file that loaded, registered
nothing and passed; what marks a kill is that phrase beside `not ok` and a signal. And the tool
answers per run, so a recurrence across runs is invisible in it: an agent reading only the default
answer sees one package dying on a signal, not that the previous run died the same way in a
different package.

Measured correlation, added 2026-10-16: commit 00307735 raised the workflow's ci-test-jobs from 2 to
4 on 2026-10-15 14:48, and the per-package test times of unchanged suites tripled at that boundary.
blong-ttk, whose counts are 168 in every one of these runs, went from 4.3 to 7.4 seconds under 2
jobs to 13 to 16 seconds under 4; blong-dev from 51 seconds and 1m33s to 4m27s and 4m34s. The first
run after the change (622) failed on two expired tap budgets, which is what a loaded machine
produces, and the two runs after it (625, 626) died at load with the signal. An earlier reading in
this entry implied the class predated the change because 618 died at load under 2 jobs; that bundle
says `test process exited with code 1` in four packages with 24 failures and 12 of them new, which
is a broken commit rather than a killed child, so the signal variant is only known at 4 jobs — the
concurrency is the leading explanation rather than a bystander, four packages at once with tap's own
per-file concurrency on one runner. What the signal adds is that the trap is native rather than
resource denial, since a Rust component's abort is an illegal instruction and lightningcss ships
such a binary in the tree; the module and its message are still unknown because no artifact captures
the child's stderr (@@F-543). @@T-359 is the investigation.

### F-554 — Dev shell resolves the framework source, CI resolves the built dist

> _2026-10-17 · ci · open · sha256:b7748839d360_

The dev shell exports NODE_OPTIONS with --conditions=blong-dev (in ~/.bashrc), so locally every
import of @feasibleone/blong resolves to core/blong/types.ts (source). CI sets no such condition, so
Node takes the default condition of the exports map and loads core/blong/dist/types.js. A new
runtime export added to types.ts therefore works locally and fails only in CI. The Build #629
failure read SyntaxError: The requested module '@feasibleone/blong' does not provide an export named
'handlerGroup' at realm/blong-core/adapter/db/handlerGroup.ts:1. Prove the CI path before concluding
anything about a local pass: run the probe with NODE_OPTIONS cleared, e.g. env -u NODE_OPTIONS
node --input-type=module -e "console.log(import.meta.resolve('@feasibleone/blong'))".

### F-575 — Docs check needs Kafka for an unrelated artefact

> _2026-10-18 · docs · open · sha256:fa848fbce736_

blong-dev docs check runs every registered artefact generator. One of them starts blong-commander's
dev server, which waits on Kafka and times out after 60s, and the run ends by reporting an unrelated
stale docs/blong/docs/concepts/layer.md. A page that only adds prose cannot get a green check
without those services, so docs verify (build plus diagrams, images and embeds) is the useful gate
unless the changed artefact is actually one of the register entries.

### F-589 — ci-lint linted the generated CI report

> _2026-10-23 · ci · open · sha256:bb9696c2f283_

Running `node --run ci-lint` in a realm that had published a CI report reported 2717 errors, every
one of them inside `.ci-report/publish/allure-main-*.js` — a gitignored bundle of the Allure client
that a run copies into the package. The real errors were invisible behind it, and the count made the
package look broken. The shared eslint config now ignores `.ci-report/**`, beside `.playwright/**`
and `allure-results/**`; a package's own gates must never see a generated artifact.

### F-590 — memory refs skips an untracked package

> _2026-10-23 · ci · open · sha256:4dade7b388a9_

A new realm is untracked until its first commit, and `blong-dev memory refs` reads the files git
tracks. Thirty files of `realm/blong-sport` cited memory entries and the audit view showed none of
them, while `--dangling` reported the same total as before they existed, so the check looked clean
for a package it had never read. The tokens are still worth writing bare (a backticked token is an
example, not a citation) — the lesson is that the gate only proves something about files already in
the index, and a package's citations get their first real check after it is added.

### F-593 — memory edit rewrote emphasis in entries it did not touch

> _2026-10-25 · cross-cutting · open · sha256:b0c608f3c262_

Editing one entry with `blong-dev memory edit` re-serialises the whole file, and the round trip
turned an underscore-emphasis span in an unrelated entry into asterisks — `memory check` then failed
with MD049 at a line the edit never meant to touch, on a file that had passed moments earlier.
`blong-dev memory format` repaired it in place, so the recovery is one command; the lesson is to run
`memory check` after an edit and to read the diff as a whole-file diff, not as 'my entry changed'.

### F-611 — k3d Traefik needs ServiceLB and unprivileged host ports

> _2026-10-27 · ci · open · sha256:644bf5fd714f_

Rootless podman cannot bind 80/443, so the k3d load balancer publishes host 8080/8443 mapped to
Traefik's 80/443. ServiceLB must stay enabled or Traefik's LoadBalancer stays pending and the k3d
load balancer has no backend. With both fixed, a Let's Encrypt staging HTTP-01 certificate for the
probe host was issued; the router already forwards public 80/443 to the host ports.

### F-633 — Lint fails a package on warnings, and an any alias hid where nothing is linted

> _2026-10-29 · ci · open · sha256:96082d9ccbb4_

The commit would not go through, and not because of an error in the change: blong-dev lint fails a
package on warnings too, and the feedback feature carried twelve (six set-state-in-effect, a ref not
named ref, three useContext reads, a cloneElement, three stale eslint-disable directives). Each rule
fires on a pattern the feature uses deliberately, so every site now names its reason in a disable
comment instead of the rules being widened. Separately a KnexQb alias defined as any was invisible
in seven sibling realms only because those packages have no eslint config and are never linted;
typing it cost one more fix, since whereIn with an unknown array resolved to the overload that takes
a column list.

### F-649 — A leg that reports no test at all publishes no failure

> _2026-10-30 · ci · open · sha256:0ea26e8bd80c_

Build 648 failed at blong-feedback while the reports site had nothing to say about it: the tap leg
passed its 16 tests and published its slice, and the Playwright leg died before reporting a single
test (`Error: No tests found`), so the failure bundle had no entry for the package and its page read
as green. `blong-dev ci failures` did name the operation — as a leg-gap, from the run's own
operation summary — which is what made the diagnosis possible, but the report itself carried no
witness.

The lesson is that a leg producing no results is a failure shape the publish path does not carry: a
package whose second leg found nothing looks exactly like one that ran only its first, and the
operation summary in the job log stays the only place the failure exists. A fix would let the runner
publish a slice that says it found no tests, rather than publishing nothing.

### F-662 — A port method taken off the port loses its this

> _2026-11-01 · cross-cutting · open · sha256:53a166c464d8_

Extracting `const dispatch = port.dispatch` and calling it detaches the method from the adapter, and
the failure is Cannot read properties of undefined (reading \_dispatch) from AdapterBase, several
frames below the handler that did it. Three runs were spent on it. Always call port.dispatch on the
port, or bind it explicitly.

### F-664 — The schema sync widens tables by adding columns only

> _2026-11-01 · cross-cutting · open · sha256:e34c6fc38318_

Making `agent.session.ticketId` and `workspacePath` nullable in `meta/type/schema.ts` did not change
the existing table: the sync adds columns and never relaxes one, so the insert failed with Column
ticketId cannot be null on a table the upgrade had just visited. A chat session therefore writes its
channel key as the ticket id and an empty string as the workspace path. Also, the seed phase runs
only for the dev and upgrade intents, so a configured preset reaches a database in an integration
run only if something materialises it: the first conversation calls the seed when it finds no
persona at all.

### F-665 — A handler method name is at most three parts

> _2026-11-01 · cross-cutting · open · sha256:eb6264a2a49b_

Naming a seed `agentPersonaPresetMerge` produced the method `agent.persona.presetMerge` rather than
`agent.persona.preset.merge`, because the file name is split into subject, object and one remainder.
The dispatch then failed with no matching handler, which surfaced as a knex error during the seed
phase. Keep a triple to three words, and read the method name out of a log line before assuming it.

### F-667 — The rc file is named after the last intent, so intents collide over it

> _2026-11-01 · cross-cutting · open · sha256:4a4872744fdb_

A machine s Slack account and model endpoint live in an rc file, and the file name is the last
intent in the run: the chat rc file for `b chat`, the slack one for `b slack`. A test command that
ends in the same intent therefore reads the developer s machine configuration, which is how a real
model account replaced a scripted one in an integration run and turned a green suite red. Give a
real deployment its own intent suffix (and a real config block behind it) rather than sharing the
one the tests use.

### F-673 — A nullable string column ignored the width it declared

> _2026-11-01 · cross-cutting · open · sha256:0a7d6896c618_

`stringNull` builds a union of null and the string, so the `maxLength` a caller wrote sits on the
union branch and not on the property, and the SQL layer read it from the property: every nullable
string became `varchar(255)` whatever it declared, and the sync never grew one afterwards. The
failure surfaces far away, as a write that says Data too long for column on a field that is plainly
shorter than its declaration. The width is now read from the branch, and the sync widens a string
column when the declaration asks for more — strings only, because altering the column a key is built
on drops the key and the constraint pass then fails.

### F-675 — Archify repairs are canvas width, column cap and note spacing

> _2026-11-02 · docs · open · sha256:fdcff8892240_

Authoring and enriching Archify diagrams costs one repair round per gate, and the repairs are the
same three rather than content problems. A workflow diagram has at most six columns (col 5 is the
maximum) and an implicit canvas that must stay near 1240px wide, because the projected-text check
measures an 8px label against a 930px reader: at 1492px a label projects at 5px and a run fails, so
the fix is to narrow every node in the widest column and shorten sublabels rather than to touch the
layout. An architecture with four process columns of three nodes each is about as much detail as
that budget holds, and a fourth node per column (a library realm beside the orchestrator) pushes it
over. A phase range that touches a neighbouring phase fails as overlapping, and a phase at the last
column gets its label clipped at the canvas edge, so the last two are merged. Sequence diagrams
reject a note that reaches the next message, so the message after a two-line note sits 55px further
down. Explicit fromSide/toSide pins are not free: pinning two entry edges into one gateway made one
of them cross the node between, which the clean-flow gate reports as edge-through-node. Browser and
renderer resolution stopped being part of this cost once the command resolved both by itself
@@D-732.

### F-686 — editing a padded markdown table row breaks MD060

> _2026-11-04 · docs · open · sha256:e38a2d47a26c_

Editing one cell of the kustomize pattern doc's key table broke MD060: the rows are hard-padded to a
fixed width, and a replacement that keeps the text but not the trailing spaces moves the closing
pipe. The fix is to pad the row to the width the neighbouring rows use (175 columns in that file);
blong-dev lint --files reports the column, and awk length on the line confirms the fix.

### F-688 — MD060 needs the delimiter row rebuilt, not just the cells padded

> _2026-11-04 · cross-cutting · open · sha256:2c1251545ffd_

markdownlint MD060 (table-column-style aligned) fails when a row's trailing padding differs from the
header's, and padding the cells alone is not enough: the delimiter row must be rebuilt to the same
width with dashes, otherwise the `---` cell keeps its own length and the style check still reports a
misaligned pipe. Cost: one lint round trip while adding a table to
docs/blong/docs/patterns/feedback.md. The fix that worked was a throwaway script that groups
consecutive `|` lines, computes the widest cell per column, pads every cell to it and rewrites a
delimiter row as `-` of that width (keeping `:` markers). Prettier is not the tool here: it rewraps
the whole page, which a doc that predates the formatting rules cannot afford.

### F-696 — The reports site publishes every Playwright trace three times

> _2026-11-06 · cross-cutting · open · sha256:12e3f0ffd290_

The `github-pages` artifact of a reports run is a compressed copy of the whole published site, and
the site is over 1.5GB, mostly because every Playwright trace is published three times: the
per-package page (`<pkg>/<workflow>/<run>/traces/*.zip`), the failures bundle for the same run
(`failures/<workflow>/<run>/`), and the `latest` alias, which `deploy-report` builds with
`copyRecursive` of the run directory rather than a pointer. Measured on 2026-11-06: 988MB of `.zip`
traces and 599MB of `.html` (310MB of it the `coverage/lcov-report` trees of fifteen runs, and
per-package `index.html` pages of 8-11MB that inline their report JSON).

The numbers come from the gh-pages tree:
`gh api repos/feasibleone/blong-ci/git/trees/gh-pages?recursive=1` lists every blob with its size,
which is how this was measured without cloning 20k files. Any change here belongs in
`deploy/actions/.github/workflows/rush.yaml` (`keep-reports: '15'`, `aliases`) and in
`feasibleone/actions/.github/actions/deploy-report`, not in this repository.

### F-703 — A dropped table leaves its foreign keys behind

> _2026-11-07 · cross-cutting · open · sha256:776efe7b2a85_

Dropping a table from the schema does not drop the foreign keys that point at it, and dropping a
column that a foreign key holds fails: the sync drops an absent column (dropColumns) and then adds
the declared constraints, but it never removes a constraint the schema no longer declares. Removing
sport.category therefore died at boot on an existing database with ER_FK_COLUMN_CANNOT_DROP (needed
in a foreign key constraint sport_participation_fk_categoryId), and the fix in dev was to drop
blong-sport and let it be recreated, which also discards the data.

The gap is in core/blong-gogo/src/adapter/schema/knex/schemaTable.ts, which has no counterpart to
schemaTableConstraintSyncImpl for removal. A deployment upgraded across this change hits the same
error, so the upgrade intent cannot bring an existing database to the new schema. The repair worth
making is a pass that drops the constraints this adapter names itself (table_fk_column,
table_ux_key, table_idx_key, table_pk) when their column or key is no longer in schema.properties,
run before the columns are dropped; a constraint a deployment created by hand is left alone by that
naming rule. Until it exists, the manual step is to drop the three constraints of sport.category by
hand before the upgrade.

### F-751 — A shipped tree keeps what an older plan held, because the overlay patches only what it knows

> _2026-11-16 · ci · open · sha256:4877f7fe69c7_

The k8s e2e failed with "blob has no endpoints, so the portal's path leads nowhere". The blob
Service selected a Deployment named blob, and that pod sat in ContainerCreating: MountVolume.SetUp
failed for volume suite: hostPath type check failed: /opt/deploy/suite is not a directory. Two stale
objects, one cause. Yesterday's generation ran while the blob realm's validation schema nested its
own keys, so k8sRealmRole was read from the wrong place, the realm looked like a service rather than
a companion and the tree wrote a blob Deployment of its own; the schema was fixed the next morning
and the tree was not regenerated. Nothing local could see it: a fresh generation writes the base
from scratch and never produces blob, so the checkout's own tree looks right the moment you run
`blong k8s`. What failed is the artifact, which ships the committed base beside the suite entry, and
the operator deliberately writes its overlay beside that base rather than beside a fresh one
(@@D-490) — the overlay patches the workloads the plan knows, so the one it does not know is applied
exactly as committed, with the base's placeholder hostPath, which names the container's mount path
rather than a directory on the node. The same reading explains why the reconcile reported it
unchanged rather than obsolete: the base is an input to the operator's tree, so what the base
carries is owned and never pruned. The fix was to regenerate the committed tree, so the blob Service
selects the namespace label four deployments carry and the stale Deployment is gone. The guard is a
CI step that regenerates the base and diffs it: a generation is deterministic (two runs over one
plan write the same bytes, verified), and the check runs before the artifacts are built, because an
artifact carrying a drifted base is the one thing a later step cannot repair.

### F-755 — The skill tool does not expose blong-plan

> _2026-11-18 · skills · open · sha256:6a91250d6822_

The skill tool refuses `blong-plan` although the session's skill list names it: its "available
skills" message ends at blong-model, so the router's "call the skill tool first" instruction fails
for the planning skill and the SKILL.md has to be read directly. Cost one round trip at the start of
a planning session, and it is the first skill a planning session needs. Either expose every skill
the list names through the tool, or have the blong-planner mode point at
`.github/skills/blong-plan/SKILL.md` explicitly as the fallback.

### F-757 — A chat gateway login needs the realm role, and a live session blocks a role update

> _2026-11-18 · cross-cutting · open · sha256:8f67ee192b7f_

Creating a plan channel against the deployed chat realm took three attempts, and both failures are
the tool's, not the caller's. A dedicated user granted `Chat Viewer` could log in but every method
was refused with "Authorization denied: method chat.channel.create not allowed" — a viewer role is
read only, so a route that writes a conversation needs the realm's own operational role
(`Chat Admin`), not the deployment-wide `Admin`. Re-applying the role then failed with a foreign key
error, `access_session` referencing `access_credential`, because the first login had left a session
row and `blong-dev user add --update` rewrites the credential: deleting the user's `access_session`
rows first is what lets the update land. The lesson is to grant the realm role from the start and to
clear the sessions before changing a role on a user that has logged in at least once.

### F-758 — plan sync leaves a duplicated title line that the wrap-join doubles

> _2026-11-18 · cross-cutting · open · sha256:aadfc9ee8ffc_

`plan sync` re-renders a created entry's line and can leave the tail of the old title behind as an
indented line under it — the back half of a decision's title under the decision, and the whole title
again under each closed task — and the plan parser's wrap-join then reads the pair as one line
carrying the title twice. The entries then disagree with the plan and `plan check` reports every one
of them. Two guards in `readWrappedTitle` now stop it: a continuation that repeats part of the title
the line above already carries is not joined. The lesson is that a join added for one shape of
damage will meet the other shapes too, so it must be told what a duplicate looks like rather than
assuming every indented line under a title continues it.

### F-759 — An answered prompt is dropped when the asking process was killed

> _2026-11-18 · cross-cutting · open · sha256:e42f86398020_

A question asked with `chat.prompt.ask` is only answered while the asking process lives: the handler
blocks, the answer arrives as a `chat.in.answer.receive`, and `chatDispatch` hands it to the waiting
consumer. Run the ask under `timeout` — which is how it was run twice here — and the process dies
first, so the answer arrives with nothing to receive it and the log says
`chat.chatDispatch dispatch chat message dropped: no consumer configured`. The question stays in
`chat.prompt.find` as pending, so it looks as if the person never answered.

The fix is in how the ask is held, not in the question: start it as a background terminal that is
left running, end the turn, and read that terminal on the next turn — the blocked call returns with
the answer when it arrives. A timeout may be used to _post_ a message; it must not be used to hold a
question. A stored-answer path (an answer row a later caller can pick up) would be a realm change
and is not what this session should invent mid-plan.

### F-782 — TSServer SIGABRT is heap OOM at the 3072 MB default

> _2026-11-20 · cross-cutting · open · sha256:c38806283366_

A TS server that exits with SIGABRT in this workspace is heap OOM, not a crash bug. The default heap
cap of 3072 MB is below what the monorepo needs once the extension builds many configured projects
at once. Reproduced with a script that calls `ts.createProgram` for the 16 tsconfigs the semantic
server had loaded when it died: 5699 distinct source files (19254 file slots across the projects)
need about 3.4 GB of heap, and the run aborts at `Ineffective mark-compacts near heap limit` under
`--max-old-space-size=3072`, which is the signal the log reports. The trigger is a single
`updateOpen` carrying files from a dozen packages, so each package's project is created in one
burst. The workspace file `blong.code-workspace` now sets 8192 MB through
`js/ts.tsserver.maxMemory`, the successor of the deprecated `typescript.tsserver.maxTsServerMemory`.

Excluding files does not pay. Of the 5699 files only 1011 are repo sources, 313 are repo tests and
169 are generated `dist` declarations, while about 4200 are third-party declarations that follow
from imports (typebox 605, kubernetes 816, aws-sdk with smithy about 500, keycloak 103, primereact
102, zod 90). Dropping every test and story root saves 444 MB, 13%, and costs IDE support in the
colocated `*.test.ts` and `.play.ts` files, which tsserver then re-adopts as inferred projects.
Dropping the `dist` declaration roots saves nothing because consumers import them through each
package's `exports`. Dropping the 825 kubernetes files of `core/blong-gogo` saves only 42 MB, so
file count is a poor proxy for heap: the large source files with heavy inference are what cost.
`core/blong-gogo`, `core/blong-mock` and `core/blong` declare no `include`, so they pick up
`scripts/*.mjs` and `eslint.config.mjs`; that is worth fixing for hygiene, not for memory.

### F-865 — An adapter folder shadows the adapter of the same name

> _2026-11-27 · skills · open · sha256:324114131d25_

The noise was one `Watch error loading ...`: `adapter/server/` is scanned as "adapter instances and
the handler groups they serve", so every folder in it is a handler group, and a folder named after
an adapter file shadows it — `server/kafka.ts` beside `server/kafka/` read as the `kafka` adapter
and its group of handlers, and each module in the folder was reported as generic source. The code
kept working because the adapter imports its modules directly, which is what made the line easy to
skim past. Implementations belong in `adapter/impl/`, which nothing scans (`folderShape.test.ts`
states the rule). Read a load-time error before calling a run clean: the suite was green with this
in it, and the stall it hinted at — a stream destroyed by its own error path — cost far more to find
than the move did (`@@D-1037`).

### F-867 — Backticks hid every reference in code from both the link provider and the linter

> _2026-11-28 · cross-cutting · open · sha256:ffe989d020c3_

In code comments a reference was written in backticks, the way markdown marks an example, and both
readers of a token treated it as one: the editor skipped anything inside a code span, and
`parseReferences` skipped it in every file type, not only in markdown. A count over the tracked
sources found 1813 such tokens in `.ts` files against 610 in markdown, so the great majority of the
references in the tree were invisible to the hover, the document link and the linter at once. The
habit also hid a real defect: the reference in `test/blong-int-kustomize/lib/users.ts` names an
entry no indexed memory file holds, and only the backticks kept `refs --dangling` quiet about it.
The lesson is that a formatting convention which suppresses a check has to be scoped to the format
it was meant for: backticks mean "an example" in markdown prose, and nothing at all in a TypeScript
comment.

### F-878 — A release run that fails after creating the tags loses its image and npm package

> _2026-11-29 · ci · open · sha256:72a8559a3730_

The v1.58.1 batch released six tags at 12:28 and the Release run then failed its release job with
`release-please failed: <!DOCTYPE html>` (a GitHub API 5xx after the releases were created). Because
publish-image, publish-npm and setup-node gate on `releases_created == true` in the same run, every
one of them was skipped, and the two re-runs of the workflow found the releases already there and
reported `releases_created = false`, so they skipped them again. ghcr has no `blong-gogo:v1.58.1`
and npm has no `@feasibleone/blong-gogo@1.58.1` to this day; the Deploy workflow that the failed run
triggered then failed its ten-minute wait for the image, and its operator-artifact job was skipped,
so the operator kept running 0.14.0. The lesson: what a release must publish is decided by the tags
the commit carries and by what the registry already holds, never by `releases_created` alone; the
reusable Release workflow now reads `git tag --points-at HEAD` on a run that reports no releases and
skips images and versions the registry already has, so a re-run heals the gap. Recorded as F-872.

### F-879 — The dev operator swept identity kinds it no longer has rights for

> _2026-11-29 · ci · open · sha256:dcb3f69a0817_

Three BlongDeployments sat in phase Failed with `3 step(s) failed, first: <ns>/service_account`
while every pod was available: the operator ran artifact 0.14.0 on framework v1.58.0, whose
reconciliation swept service_account, role and role_binding against a tenant Role that 0.14.1
deliberately gives no identity verbs. The 0.14.1 fix (INSTALL_OWNED_KINDS includes the three
identity kinds; the draft provision applies them) was published as a tag but never reached the
cluster, because the batch's Deploy run failed before its operator-artifact job. Fixed live by
running `npm run deploy` from realm/blong-kustomize in its operator-only source mode, with
FRAMEWORK_IMAGE and FRAMEWORK_VERSION pointed at the released framework image, after which all three
CRs went Ready. Lesson: an operator and its tenants are upgraded by different legs of the same
workflow, so a skipped operator-artifact job looks like a tenant bug; check the artifact's package
version inside the operator pod before reading tenant symptoms.

### F-886 — Archify routing gates cost eight cycles; automatic routes are the fix

> _2026-12-02 · docs · open · sha256:06e9ee07458b_

Authoring the software-factory map as an Archify architecture candidate cost eight `finalize`
cycles, almost all of them on routing rather than on content. The first candidate hand-routed edges
with `via` and drew five diagnostics at once: an endpoint whose final segment did not run
perpendicular to its declared side, a label zero pixels from another relationship's route, a route
that left the viewBox, a label overlapping a node, and a boundary frame seven pixels off the top of
the canvas. Each repair produced a new class of defect, because moving one corridor moved the
crossings onto another. What ended it was deleting every `fromSide`, `toSide`, `route` and `via` and
letting the planner place the lines: it bundles the fan-out into shared rails on its own, which is
what a reader wants, and the gates accept its choices. Two structural fixes were still needed and
are worth remembering: a node that sits inside a region needs its y at least ~36 units from the
canvas edge or the boundary frame overflows, and a label above the top row pushes past the viewBox
unless the whole grid is inset. The browser gate also needs `ARCHIFY_CHROME` and
`ARCHIFY_CHROME_NO_SANDBOX=1` here, or it reports `viewer/chrome-check-runtime` with a zygote
sandbox failure that reads like a diagram defect.

### F-887 — Archify: one anchor per node side, so a hand-set route cannot spread

> _2026-12-02 · docs · open · sha256:b7b7b3d92895_

Archify anchors are fixed at a node side's centre. A via whose first point leaves that centre is
rejected as clean-flow/endpoint-side-direction, so two edges on one side either share the centre
point (which the renderer draws as a doubled tail or two arrowheads 14 units apart) or must both be
left to the planner, which is the only thing allowed to choose a neighbouring slot. The planner does
spread the slots when it routes (the person's right side landed on y=382 and y=396), but its own
route can still hug a region frame: the build-to-registry lane sat four units inside the GitHub
frame until it was pinned 14 units in, halfway between the frame and the cards. Pinning any other
edge on that side with a hand-set route also re-centres the anchor and re-creates the overlap, so
the working arrangement is one pinned lane plus planner-chosen edges elsewhere on the node. Markdown
emphasis is written `_italic_` and strong `**strong**`.

### F-939 — Binlog recovery needs a decoder the MySQL server image does not ship

> _2026-12-10 · cross-cutting · open · sha256:9f9e2ff5989a_

Recovering overwritten column values from the dev MySQL binlog costs a few surprises. The official
mysql:8.0 image ships no mysqlbinlog (only the server and the shell client), so the file has to be
copied out of the pod and decoded elsewhere; the mariadb:11 image's mariadb-binlog reads a MySQL 8
binlog fine. The decoded output prints binary(16) keys as a quoted literal with control bytes
escaped but high bytes raw, so a line-oriented UTF-8 parser trips; read the stream as bytes and
unescape the literal. Which file holds an event is not obvious — each rotation is hundreds of
megabytes and the table name appears in Table_map lines too — so grep the raw files for the table
name first, then decode only the one that matches. Local dev writes land in a `<suite>-kalin`
database while the deployment writes in `<suite>`, and a parser that filters one silently finds
nothing.

### F-943 — A realm db change cannot claim a green package lint

> _2026-12-12 · cross-cutting · open · sha256:09191bcd5d55_

blong-dev lint --files meta/db/db.ts from realm/blong-access, realm/blong-ticket and
realm/blong-agent type-checks the whole package and fails on browser pages that were already red:
accessUserProfilePage.tsx does not match IBlobImageProps, ticketTimelinePage.tsx imports a Markdown
export blong-browser does not have, and agentSessionPage.tsx has implicit any parameters and an
IActionButtonProps mismatch. The db.ts files this plan changed are clean, but the gate is red before
and after, so the task's verify cannot be met as written. Hit while renumbering the tables (T-1029,
T-1032, T-1033); a lint of a server-layer file should not be blocked by a browser layer that
predates the change.

### F-961 — plan draft took a status label and a second open draft after a rewrite

> _2026-12-12 · cross-cutting · open · sha256:1b39ecf8bf45_

Writing a plan twice with 'blong-dev plan draft' produced a second open draft issue (489 then 484)
instead of rewriting the first: the front matter's 'draft' key was replaced rather than reused, so
489 had to be closed by hand. The new draft also carried 'status:backlog' beside 'draft', which the
plan skill says a draft must not carry, because a draft is a document rather than work a worker may
take. Repair: close the orphaned draft, remove the status label, and record it here; the tooling
should reuse the draft named in the front matter and strip any status label it writes.

### F-978 — Live pipeline verification and the shared actions repo need a push

> _2026-12-17 · ci · open · sha256:7acd0b35b40d_

The shared workflow changes in `feasibleone/actions` (docker.yaml, release-docker.yaml, rush.yaml
and the summary script) live in the `/tmp/actions` clone because this session does not commit or
push. The four live verification tasks need those changes pushed and a workflow or cluster run.

Local verification passed: release guard fixtures, release target helper tests, kustomize
operator-self and same-version update tests, the vulnerability summary fixtures, and the workflow
key checks on all changed YAML files. The kustomize suite's remaining failures are the pre-existing
cluster tests that cannot reach `0.0.0.0:6443` in this environment.

### F-979 — A scanner DB update turned ignored perl-base CVEs critical

> _2026-12-17 · ci · open · sha256:5375075de5ff_

The release-please PR's Build run (50057110835) went red in the new framework image scan. The image
itself had not changed: grype DB 6.1.11 (2026-12-16T00:24:39Z) reclassified CVE-2026-151128 and
CVE-2026-151129 from Unknown to Critical, while the release scan a day earlier used DB 6.1.10 where
both were Unknown. Both are in perl-base 5.36.0-7+deb12u4 from the node:24.22.2-slim runtime base
and Debian lists no fixed version, so the build could only pass by ignoring them in `.grype.yaml`
beside the existing base-image ignores. Reproducing locally needed grype's database download, which
takes minutes; the job log does not print the rendered summary, so the critical rows could only be
read from a local scan of the pushed staging digest.

### F-980 — A metadata-only release PR still carries the release's other changes

> _2026-12-17 · ci · open · sha256:dc2fb8f18042_

The release-please fast path was planned on the assumption that a metadata-only PR diff meant the
PR's tree had already been tested by the feature PR that produced main. That is wrong:
release-please rebases its PR onto main, so the PR tree includes the other changes in the release,
and a stale release PR can merge a newer main than the commit it was written against. The gate now
runs the full Build on release-please PRs unless the diff is metadata-only, the release commit sits
directly on the base, and a completed full Build's ci-meta proves the base commit's exact tree was
tested; only then do the summary and release gate reuse that previous run. Reproducing the
assumption locally needed checking git history of PR #533 (parent 2ae6ffb9 vs base at event) and the
CI checkout default (merge ref) to see why the tree differs from the PR diff.

### F-981 — A sort_by inside a jq comprehension failed the Kustomize image-reuse step

> _2026-12-17 · ci · open · sha256:589135cdd588_

The Kustomize E2E image-reuse step failed before printing which Build run it found: gh api --jq
'[.workflow_runs[] | sort_by(.created_at)] | last | .id' applied sort_by to each run object inside
the comprehension, and gh's jq reported "expected an object but got: string
(\"https://api.github.com/r ...\")". The correct shape closes the array before sort_by:
'[.workflow_runs[]] | sort_by(.created_at) | last | .id'. Reproduced locally with gh api against the
same run before editing.

### F-991 — A new realm can leave CI red in three places at once

> _2026-12-18 · ci · open · sha256:29ae1a7d771f_

After 8139a066 added realm/blong-analytics, the Build and Kustomize E2E workflows went red together
for three unrelated reasons. The generated package-manifest block in
core/blong-gogo/docker/blong-gogo.Dockerfile had not been regenerated, so the blong-gogo ci-lint
failed on a missing COPY line and the Docker image's rush install could not find the package.json;
regenerating it with node core/blong-gogo/docker/manifests.mjs --write fixed both, and the check is
now part of that package's ci-lint. The Build tests job also failed the blong-dev guard because
realm/blong-analytics/index.ts imported the runtime just for the Load type. The runtime is a binary
and never a dependency of deployed code, so the local structural Load type already used by
demo/blong-eip and demo/handler-test-poc is the pattern to copy rather than relaxing the guard. The
ticket Playwright baselines were stale because 09e85d44 moved the description into its own card and
hid the widget label without updating realm/blong-ticket/test/ticket.play.ts-snapshots; regenerating
them with --update-snapshots=all, reading the images, and rerunning the suite green fixed the last
failure. The blong-int-adapter kafka timeout is broker flakiness in the integration cluster, as the
local kafka pod restarts confirm, and it does not follow any code change.

### F-1002 — Playwright realm suites collide on default ports and the kukum e2e database keeps rows

> _2026-12-19 · cross-cutting · open · sha256:460fc5660e2a_

Running realm ci-test suites in parallel reused ports 8080 and 5173 and produced false failures, so
each suite had to run alone. The kukum e2e fixture also duplicates fixed widget names on a database
left by a previous run; dropping the e2e dev database before the run makes it deterministic.

### F-1026 — E2E prune assertion read a lastResult overwritten by the restarted operator

> _2026-12-22 · ci · open · sha256:7344ba48347c_

Kustomize E2E #325 failed at "Assert what a prune reaches and what it leaves" because the assertion
read status.lastResult.obsolete after the runbook's workload refresh had restarted the operator: the
old pod, still running while the rolling update waited for the new pod to become ready, handled the
CR update, pruned the alias and credentials, and wrote obsolete >= 1; the new pod then reconciled
the same generation, reported 0 obsolete, and overwrote lastResult before the step ran.
wait-operator.sh also checked only status.phase, so a stale Ready from the previous generation
counted as convergence. The switch-off runbook now runs with REFRESH=0 (same artifact, no restart
needed), the assertion greps the operator log since a timestamp captured before the runbook for a
pass reporting obsolete objects, and wait-operator.sh requires observedGeneration to match
metadata.generation. Lesson: a test asserting a particular pass's counts cannot read lastResult
after another pass can run, and a phase-only wait is not a settled generation.

### F-1030 — Vitest unhandled error leaves a leg with no published reason

> _2026-12-22 · ci · open · sha256:2e2257cc14c7_

Build #834 failed at @feasibleone/blong-browser with a vitest unhandled error raised during teardown
(`ReferenceError: window is not defined`, from a PrimeReact debounce timeout left behind by
`portalReady.test.ts`). The leg exited before publishing its report slice, so the failure bundle
held nothing for the package and the run summary had no reason; `blong-dev ci` named it a leg-gap
and the reason lived only in the job log. The test must unmount the React root it renders through
the portal ready handler, which also silences the act warnings. The publish path still carries no
witness for an unhandled post-test error.

### F-1041 — Partial dependency bumps collide with ensureConsistentVersions and hoisted peer types

> _2026-12-23 · cross-cutting · open · sha256:c7346bc8b790_

The plan moved only `core/blong-gogo/package.json`, but `ensureConsistentVersions` made
`rush update` refuse 19 shared ranges. Allowing alternatives then left fastify 5.12.7 and 5.12.10
resolved, so plugin type augmentations bound to the old hoisted copy and tsc failed at 40 sites.
Updating every workspace declaration of the shared ranges removed both problems; the blong-gogo-only
scope cannot work while sibling packages share those dependencies.

### F-1049 — A full observation scope truncates new themes and re-asks facts that never get observed

> _2026-12-24 · cross-cutting · open · sha256:ace0eec607ba_

Hindsight drops every create once `max_observations_per_scope` is reached: it truncates the batch's
creates to zero (`consolidator._process_memory_batch`) and the facts look unaddressed, so the caller
re-asks them one by one with `adds: no` and no `existing` change, stamps them `consolidated_at` and
they never enter an observation. On the pilot at a 2/2 cap, new facts for existing themes were cited
via `changes`, but a new theme (`realm/blong-kustomize`, `F-362`, `F-363`) was truncated and lost.
On the full bank at 40/10 the same mechanism produced 119 LLM calls for 100 facts and 0 new
observations over 12 hours. Keep the cap above the number of expected themes, and when adding a new
theme that has no existing observation, raise the cap rather than relying on the mission to attach
it elsewhere.

### F-1056 — Generated table validation schemas leaked Decode defaults and rejected parsed JSON columns

> _2026-12-25 · cross-cutting · open · sha256:989468877926_

TypeBox Value.Decode applies schema defaults, so table-derived params schemas carrying
type.uuid()/type.ulid()/increment() markers injected 'uuid'/'ulid' into filterBy and failed binary
parsing; fast-json-stringify also rejected parsed *JSON columns because the table types them as
string. jsonSafeSchema now deletes default markers and maps *JSON columns to Type.Any(); CRUD add
also generates omitted marker keys, dropdown values keep numeric IDs, and new tap tests/rootDir were
needed.

### F-1064 — The memory files CI job needs the blong-dev export condition

> _2026-12-27 · ci · open · sha256:febdef446a34_

Build run 52104687339 failed the `Memory files` job before any build with `ERR_MODULE_NOT_FOUND` for
`core/blong/dist/chat.js`, imported from `tools/blong-dev/src/plan/planSlack.ts`. The command
`node tools/blong-dev/bin/blong-dev.ts memory check --refs` runs after Rush Install only, so the
default export condition of `@feasibleone/blong/chat` points at the absent build output; the local
dev shell hides this because it sets `NODE_OPTIONS=--conditions=blong-dev`. The workflow now passes
`--conditions=blong-dev` on that step, and the check passes without `core/blong/dist`. Verified by
moving `core/blong/dist` aside and running the CI command with `NODE_OPTIONS` unset.

### F-1066 — pnpm 12 enforces workspace: range matching that pnpm 11 ignored

> _2026-12-27 · cross-cutting · open · sha256:cda95f2e0c0e_

The pnpm 12 audit checked workspace settings and .npmrc keys but missed that pnpm 12 enforces the
version range in `workspace:` dependency specifiers, while pnpm 11 linked the workspace package
regardless of version. Plain `rush update` failed with
`ERR_PNPM_NO_MATCHING_VERSION_INSIDE_WORKSPACE` on `realm/blong-agent` (`blong-chat` 0.17.0 vs
`workspace:^1.0.0`) and would also fail on `suite/blong-suite` (`blong-fs` 0.1.0). Lesson: when
auditing a package manager major, check every `workspace:` specifier against the target package's
version, not only configuration keys.

### F-1067 — Local rush ci-test parallel Playwright suites collide on default ports

> _2026-12-27 · cross-cutting · open · sha256:6de239304b18_

Running `rush ci-test` locally is not comparable to CI. With `CI` unset, every Playwright suite
binds the default 8080/5173 ports while Rush runs up to 12 projects in parallel, so parallel suites
hit each other's dev servers (`ERR_CONNECTION_REFUSED`, wrong app served, `remote.bindingFailed`);
only in CI does `defineBlongConfig` derive unique per-project ports. The shared dev MySQL also
carries a stale schema, so `blong-kopi`'s seed failed with `Unknown column 'createdAt'`. Each failed
package's unit suite passed when run standalone (`tools/blong-dev`, `core/blong-gogo`,
`realm/blong-fs`, `realm/blong-viewer`, `core/blong-realm`, `realm/blong-ticket`, `tools/blong-log`,
`test/framework`, `test/blong-ci-report`), and `rush rebuild --verbose` and `rush ci-lint` exited 0.
Treat the full `rush ci-test` result as the CI PR gate, not a local parallel run.

### F-1068 — Upgrade PR gate red on pre-existing blong-sport memory markdown lint

> _2026-12-27 · ci · open · sha256:167d5d385261_

The upgrade PR #644 gate was red solely on `build / lint`, failing on two pre-existing
`markdown/no-missing-label-refs` errors in `realm/blong-sport/.github/memory/todo.md` lines 1324 and
1345 (un-backticked `[ui, analytics]` and `script[data-blong-analytics]`) that exist on main from
commit 26c10aa6 and are untouched by the upgrade. Everything else passed: setup, the full tests job
(33m58s), audit, deprecation, chromatic, report, the framework image build and scan, and the memory
files check. Lesson: compare a red PR gate with the base commit before attributing it to the change;
the sport memory fix was already staged in another session working plan #641.

### F-1071 — pnpm 12 publish error only shows at release time

> _2026-12-27 · ci · open · sha256:743eaa73432d_

The Rush upgrade to pnpm 12.31.0 left a release publish failure that surfaces only when a package is
published: pnpm 12 rejects any package whose `dependencies` list a private workspace package.
Reproducing it with
`node ../../common/scripts/install-run-rush-pnpm.js pack --pack-destination /tmp/...` in the package
directory gives the same `ERR_PNPM_PRIVATE_WORKSPACE_DEPENDENCY` as CI in seconds. The pnpm help
text suggests `bundleDependencies`, which does not work under Rush: the packed file list resolves
each bundled package to its real path and refuses it as outside the package tree because the pnpm
workspace root is `common/temp` and the workspace packages sit in `core/`. Check `rush-pnpm pack` in
the package before trusting any manifest change made for publishing.

## Resolved

### F-083 — The workspace markdown validator mis-resolves two link forms

> _2026-09-12 · cross-cutting · resolved · sha256:0174aca604cc_

A cross-file fragment (`./references/textures.md#delivery`) is resolved as a FILE PATH and reports
'File ./references/textures.md#delivery not found', and a same-document anchor (`#variant-contract`)
is likewise resolved against the file system. Both were in the new blong-theme skill; the fix is to
reference the section by name in prose and link the file without a fragment.

A freshly created file is also not yet in the link index, so brand-new reference files report 'not
found' for a while — the same four links resolved cleanly on the next `get_errors` call after an
unrelated edit re-triggered analysis. Do not start moving files around in response to those two
diagnostics.

### F-084 — `[CRITICAL_GUARDRAILS]` headings trip a 'No link definition found' warning

> _2026-09-12 · cross-cutting · resolved · sha256:a6fdb7476acb_

The bracket style in that heading is parsed as a shortcut reference link, so it raises a markdown
warning. It is a repo-wide convention — 14 skills use it — and it surfaces only for the file that
currently has diagnostics, so it is accepted noise. Do not 'fix' it locally by renaming one skill's
heading and breaking the convention.

### F-085 — `create_and_run_task` cannot write tasks.json in this workspace

> _2026-09-12 · cross-cutting · resolved · sha256:f071e02a95e9_

The tool errors with `EACCES … mkdir '/workspaces'` for any `workspaceFolder`. The workaround is to
hand-edit the workspace `.vscode/tasks.json` with a file edit and run the task with `run_task`, then
revert the file.

### F-106 — The scaffolded browser orchestrator folder stays literally `subject`

> _2026-08-21 · cross-cutting · resolved · sha256:b7e8c7722713_

Do not replace `subject` with the realm name in `browser/orchestrator/subject/init.ts`. The
guardrail is stated in blong-realm, blong-layer and the shared conventions, and in the template file
comments: the scaffolded folder name stays literal and only the `namespace` value is the realm name.

### F-107 — Models are public by default; override only the operation that differs

> _2026-08-21 · cross-cutting · resolved · sha256:7759ce7e0445_

Agents were writing manual validations for every operation, so blong-model now states the decision
rule: models are `public: true` by default, and only the differing operation gets an explicit
`gateway/<subject>/<method>.ts` validation. The template ships a public model plus an override
example. The rule is deliberately not universal — the master-detail case (an invoice with `lines`)
is still a separate work item for auto-modelling.

### F-108 — A realm-local orchestrator replaced blong-server's subject orchestrator

> _2026-08-21 · cross-cutting · resolved · sha256:91a84341ed0f_

Agents kept creating `orchestrator/$subjectDispatch.ts` and a realm-local `adapter/db.ts` instead of
reusing blong-server. The `[REUSE_SERVER]` guardrail was added to the shared conventions,
blong-realm, blong-layer and `copilot-instructions.md`, and the kopi template no longer ships either
file: it scaffolds `orchestrator/subject/init.ts` (namespace only) and reuses blong-server's
`srv.db`.

### F-109 — Skills disagreed with the code about where the server test layer lives

> _2026-08-21 · cross-cutting · resolved · sha256:184fec898160_

Skills and the shared conventions now match `WELL_KNOWN_LAYERS` in `core/blong-gogo/src/load.ts`:
server tap tests live in `server/test/`, browser tap tests in `browser/test/`, and the top-level
`test/` folder is the Playwright (browser) layer. The template scaffolds `server/test/` plus
`browser/test/`. The `docs/blong/docs` pages still need the same alignment — deferred.

### F-110 — A helper file sitting in a handler group raises a loader warning

> _2026-08-21 · cross-cutting · resolved · sha256:dce26e432dcf_

blong-handler documents the convention: a helper used by handlers in the same group may live beside
them (the `Watch.ts` warning is benign), shared helpers belong in a `lib/` group, and a `_` or `.`
prefix marks plain files.

### F-111 — The `db_invoice` synthetic-handler naming rabbit hole

> _2026-08-18 · cross-cutting · resolved · sha256:d13f63eebcfd_

`[DB_ACCESS]` and blong-handler now state plainly that database persistence handlers live in
`adapter/db/` and read `this.config?.context?.queryBuilder`, and the template ships the canonical
`adapter/db/$subject$ObjectAdd.ts`. Time was lost inventing subject-suffixed handler names such as
`db_invoice` before realising there was nothing to invent.

### F-112 — Over-exploration of reference realms before scaffolding a new one

> _2026-08-21 · cross-cutting · resolved · sha256:2122ab490f29_

In the run that cost the most, the agent explored existing realms at length before building
anything. blong-realm is now kopi-first ('scaffold, then adjust'), lists the recommended skill set,
and the blong-kopi README explains how to use the tooling, so the scaffold is trusted instead of
re-explored.

### F-113 — Capability names are non-dotted; the dotted form is discouraged

> _2026-08-21 · cross-cutting · resolved · sha256:ee26ba863049_

blong-core documents non-dotted handler names as the default (`invoiceInvoiceAdd`) and dotted forms
as discouraged special cases, and the template seed uses the non-dotted form. Verifying the rule
against `access.authorization.list` expectations remains a follow-up.

### F-114 — Audit columns must be nullable or the gateway rejects the write

> _2026-08-18 · cross-cutting · resolved · sha256:b2d9fff3055d_

blong-schema carries an `[AUTO_VALIDATION]` guardrail: server-managed audit fields must be nullable
(`createdAt: type.dateTimeNull()`), because the gateway auto-validates CRUD params against the
table's `NotNull` columns. The template schema demonstrates the convention with a comment.

### F-116 — A stale editor error that a clean `tsc` run disproves

> _2026-09-10 · cross-cutting · resolved · sha256:e1473ce6d60a_

`get_errors` reported a stale `Property 'retry' does not exist on type '{}'` on `knex.ts(384)` long
after `tsc -p tsconfig.json` had passed with exit 0. The language-server cache lags multi-file type
edits: `types.ts` had gained `retry`, but the Problems panel was still holding an old module graph.

When the Problems panel disagrees with a clean package `tsc --noEmit -p tsconfig.json` run, trust
the `tsc` run. Do not chase phantom errors by changing code that compiles.

### F-117 — A folder-only refactor broke paths a text grep could never see

> _2026-09-10 · cross-cutting · resolved · sha256:2ccfda2aa145_

Moving `eslint` to `tools/eslint` left 25 `eslint.config.mjs` files importing
`../eslint/config.mjs`; `tools/blong-graph/tsconfig.json` extended a sibling tsconfig by relative
path; and `common/git-hooks/pre-commit` invoked `core/blong-dev/bin/blong-dev.ts` by path. Each of
the three classes was found only by running the tooling, because a grep for `core/<pkg>` matches
none of them.

`rush build` had already passed clean, which made the breakage look impossible: `eslint.config.mjs`
is not part of any build graph, so lint was the only thing that could catch it, and `blong-dev lint`
failing on one package masked the rest.

After moving packages run `rush ci-lint` and `rush build`, and grep for `../<pkg>` as well as
`core/<pkg>`. A green build is not evidence for a path-only refactor.

### F-118 — A trailing comma in `tsconfig.json` looked like a path-mapping bug

> _2026-09-10 · cross-cutting · resolved · sha256:5c09fc0d32f7_

An edit added a trailing comma where the original JSON line had none, in
`tools/blong-graph/tsconfig.json`. The malformed config made TypeScript fall back to the base
config's `rootDir` and emit a cascade of TS6059 errors that read like a broken path mapping; the
decisive clue came from `blong-dev lint`, which reported `Parsing error: Unexpected token RBrace`.

After editing JSON or JSONC, re-read or parse the file to confirm punctuation before drawing
conclusions from downstream errors.

### F-119 — `tap` compiles with the package tsconfig, so it needs `ts-node` and node types

> _2026-09-12 · cross-cutting · resolved · sha256:a23f77cdeb2f_

`tap` transpiles with the package's `tsconfig.json`, which makes two omissions fatal in ways that
`node file.ts` never shows. A new package tsconfig with `outDir` but no
`ts-node: {transpileOnly: true, swc: true}` block made tap fail with TS5011
(`The common source directory ... must have rootDir set`) or with an opaque
`Debug Failure. Output generation failed`; copying the `blong-kopi` template's `ts-node` section
fixed it. A tsconfig that omits `types: ["node"]` cannot resolve `node:*` or `process` even though
`@types/node` is installed — `core/blong-lib` only got away with it because it never imports a node
builtin.

Keep a package's tsconfig aligned with the `blong-kopi` template whenever the package is created or
its build settings change.

### F-145 — Edit anchors failed on text inferred from a summary instead of read

> _2026-09-12 · cross-cutting · resolved · sha256:b5770b73a9fb_

Three edit anchors failed on text that had been inferred rather than read: the box-drawing `// ──`
runs, and a doc comment assumed to be wrapped over two lines that was on one. Read the exact lines
before editing, and do not reconstruct them from a summary.

### F-146 — A fast `tap` subset run needs different flags

> _2026-09-14 · cross-cutting · resolved · sha256:d6b7876d91a9_

`tap` 21 in this repo rejects `--no-coverage` with `Unknown option`. For a fast subset run use
`--allow-incomplete-coverage --coverage-report=none` and ignore the resulting 'incomplete' ERROR
lines, which are an artifact of running a subset rather than a real coverage gap.

### F-147 — Four independent CI causes behind three apparently unrelated failures

> _2026-09-15 · ci · resolved · sha256:180d24af205f_

The CI failures looked like three unrelated problems — a `blong-kukum` e2e assertion, a
`semantic-log` suite 'failure' and a flaky realm test — and were four independent causes: a regex
assertion reading console text the runner no longer prints, tap's `failures` counter counting skips,
a hidden-folder artifact upload, and tap's own configuration leaking into a nested run.

### F-148 — A nested `tap` run ignores `--reporter=json` and reports zero tests

> _2026-09-15 · ci · resolved · sha256:66dd651d6512_

`blong-kukum`'s e2e suite runs the fixture realm from inside its own tap process, so the nested tap
inherited `TAP_CHILD_ID` and `TAP_JOB_ID`, concluded it was a child of the outer run and printed
plain TAP. The symptom was maximally misleading: `blong-dev test` exited 0, printed no summary line
and wrote a report with zero tests, which reads like a reporting bug — three hypotheses died first
(spawnSync versus shell, stale 'first run after regeneration' state, a stale Playwright report
overwriting the tap one) because each was plausible and none was checked against the raw child
output.

What found it was dumping the raw artifact and the environment: `blong-dev test` writes its unparsed
stream to `.ci-report/tap.json`, and dumping `process.env` from inside a tap process named the cause
in one line. `mimic.mjs`, which spawns the fixture run exactly as the e2e does from a plain node
script, passed while the e2e failed, which proves the difference is the context (inside tap) rather
than the command.

Dump the raw artifact and the environment before forming a fourth hypothesis about the code under
test, and write the cheaper reproduction — a throwaway tap file that spawns and dumps — before the
third run of a 3-minute suite.

### F-193 — One portal can only be configured by one handler

> _2026-09-17 · cross-cutting · resolved · sha256:0322950bc1a1_

Loading a second realm that answers portalConfigGet into realm/blong-gateway replaced that realm own
model-driven menu, and all thirteen of its own specs timed out waiting for portal-menu-gateway - one
child entry, thirteen failures. blong-commander and blong-realm each answer portalConfigGet for
their own pages, so a suite that loads two such realms loses one of the menus. Lesson: before adding
a page-owning realm to another realm, check which handler wins the portal config, and treat the
other realm own suite as the evidence.

orchestrator/portal/portalConfigMerge.ts merges every portalConfigGet provider via
mergePortalConfigs, and portalMerge.play.ts proves two menus compose

### F-225 — tap 30s subprocess default is smaller than an integration file startup

> _2026-09-21 · ci · resolved · sha256:dd25ff160b7a_

realm/blong-access failed CI with a single `timeout!` failure and 52 tests passing, which reads as a
hung suite. Running the same file locally took 25.9s, and instrumenting it showed where the time
goes: 13.5s of `load()` (both platforms through the runtime) before any test runs, 0.5s of
`start()`, 2.7s of tests, 2.3s of `stop()`.

tap's default is 30 seconds for the subprocess, and it is the same number tap hands the child as the
per-test timeout, so one budget answers two questions. `--timeout` takes **seconds**, which tap's
own source comment ("timeout in ms for test subprocesses") contradicts: `--timeout=1` reproduces the
CI failure exactly, while `--timeout=20000` does nothing at all.

Lesson: a tap file whose fixed startup dominates its runtime is judged against a budget it cannot
see, and `timeout!` names the failure after the mechanism rather than the cause — measure the phases
before believing a suite hung.

Fixed by D-247: blong-dev test passes --timeout=180 unless the invocation sets its own.
realm/blong-access now runs its 52 tap tests green in ~26s, and --timeout=1 still reproduces the CI
failure, so the override path works.

### F-241 — Markdown edits need prettier before markdownlint passes

> _2026-09-23 · docs · resolved · sha256:5d3d8da008c3_

blong-dev lint --files marks a hand-written markdown table with MD060 (table pipes must align with
the header, style aligned) and MD049 (emphasis must be underscore, not asterisk), neither of which
is obvious while editing. The fix for the alignment rule is to run the repo's prettier shim
(rush-prettier, installed under common/temp) with --write on the file, so the order is: edit,
prettier, then lint.

blong-dev lint --fix now runs prettier (the pinned rush-prettier autoinstaller), then
markdownlint --fix, then prettier again, so the edit-prettier-lint order is one command; the memory
pattern page was rewritten with it and the diff stayed at 44 insertions with no unrelated rewraps

### F-287 — A committed dark diagram was unreadable because the theme owns the label colour

> _2026-09-27 · docs · resolved · sha256:8cb392a43722_

The first two posts of the 2026 series were rendered and verified, and both renders loaded in the
built site, so every check the repo had said the diagrams were fine: docs verify counts the diagrams
that drew and the images that loaded, and it cannot see a colour. Mermaid paints label text from the
theme, so the style directive that set fill:#e8f4ff for emphasis left the text to the dark theme's
`#ccc` and the words on those nodes measured 1.44:1 for a dark-mode reader while the same SVG was
perfect in light mode. The lesson is that an image is only verified when its pixels are reasoned
about, not when it loads: the fix is a rule (a fill must carry its own color, at 4.5:1 or better)
enforced by blong-dev mermaid check, which measures the source and the rendered SVG, and runs in
ci-docs.

Fixed by the colour rule and by blong-dev mermaid check, which measures both the source and the
render.

### F-288 — A committed diagram image was invented before the house convention was read

> _2026-09-27 · docs · resolved · sha256:8fe130778823_

The first five blog posts were written with a light and dark SVG pair and a playbook to render it,
because the plan asked every post to ship an image and a static image was assumed to need its own
palette. The docs site already answers this: a diagram written into the page is rendered by the site
with the reader's theme, which is why every other page embeds mermaid and nobody maintains a diagram
palette. Building the renderer, the contrast rule, the unit tests and the ci-docs step took most of
a session and then had to be removed again, and the static render it produced was the only artefact
in the series that could be unreadable without any check noticing. Lesson: read how the site renders
the artefact type before inventing tooling for it, and prefer the surface that inherits the theme
over the one that has to be told the colours.

Resolved by removing the renderer and the pairs: the posts embed mermaid, and docs verify now covers
the blog.

### F-289 — A greedy scripted replacement deleted three plan sections with no git history

> _2026-09-27 · docs · resolved · sha256:fa7ea9314a1c_

A python replacement that took its start index at a new subsection and its end index at the next arc
heading swallowed everything between them: the Where the posts go, Publishing and The series at a
glance sections, the 36-post table and the Preparing a missing or partial doc subsection, about 90
lines. plans/ is untracked, so git could not restore it and the text survived only in the session
transcript and was written back by hand. Lesson: index-based slicing in a script is a delete with
extra steps, so anchor on a unique string with a try-asserted count, prefer the edit tool for a
large removal, and treat a document that git does not track as one where a bad edit is
unrecoverable.

The lesson was correct and insufficient on its own: what stops the third occurrence is the rule in
the file being edited, plus keeping a copy of a document git does not track.

### F-303 — The repo formats markdown with a prettier the packages do not have

> _2026-09-28 · cross-cutting · resolved · sha256:73e6be43d9bd_

Running the prettier binary from a package node_modules reformatted whole markdown files (it is v2
with a different trailing-comma and prose default than the config assumes, so list markers and
paragraph wraps changed everywhere), and it reported a different file as unformatted than the pinned
formatter does. The repository pins prettier v3 under common/, and the format rush command uses that
one, so use it rather than a package copy. A second trap: prettier takes .gitignore as an ignore
path in addition to .prettierignore, so checking copies placed under a gitignored folder such as
dev/ silently matches zero files and prints the all-clean line. Baseline a formatting question
against the file in its real path, never against a copy under an ignored directory.

Resolved as guidance: the two traps are now recorded, and the changes made after the discovery were
checked with the pinned prettier on the files in place.

### F-376 — Rush deploy honours .npmignore, a deployment is not a publish

> _2026-10-05 · cross-cutting · resolved · sha256:f8b3e2b35a3e_

rush deploy applies the .npmignore filter unless the scenario sets includeNpmIgnoreFiles, whose name
reads backwards: true disables the filter and the default applies it.

The repository templates ignore every file and un-ignore a short list, so a module that no entry
point outside its own package names never reaches the deploy tree.

The framework image died on @feasibleone/semantic-log/attachable.ts, and the suite artifact was
missing realm/blong-kustomize/plan.ts and its siblings, realm/blong-login/server.ts and
core/blong/knex.ts, none of which anything failed on until a pod imported it.

Both scenarios now set includeNpmIgnoreFiles true, which is the rule to copy into a new scenario,
and a scanner that compares a packed artifact against the source tree found every remaining hole in
one pass.

Closed as the deploy half, which is fixed and verified: all three scenarios set
includeNpmIgnoreFiles true, the framework image and both artifacts build from an unfiltered tree,
and a dev-cluster cycle fills a node and starts the suite.

What the entry could not say is that the ignore files were never wrong only for deploys: the same
allow-lists decide what npm receives, and four of the seven packages that declare ci-publish ship
without their declared entry points, two of them empty on the registry (F-488 carries the fix).

### F-467 — A mask hides a wrong shot; redaction showed one

> _2026-10-10 · ci · resolved · sha256:3f65850e1497_

A masked cell turns a wrong screenshot into a stable one, which is how the commander's
`explore-kafka-messages.png` sat in the repository for as long as it did showing the topic list: the
walk accepted the table it had not left, the filter matched nothing, and the magenta `offset` box
hid a cell that held a topic name — so the shot passed in CI and locally while documenting a level
nobody reached. Redacting the value instead of painting the cell is what exposed it, because the
table it belongs to is then visible; the same rewrite of the pod-size and keycloak columns made
their headers, their shape and their place in the table legible. The lesson is to reach for a mask
only when the whole element is noise, and to treat a mask over a value whose _frame_ is meaningful
as a sign the shot is hiding something.

The wrong shot is gone: the kafka messages step reaches its level and the remaining commander
columns redact the value rather than painting it, so what a shot shows is now the table it claims to
show.

### F-471 — The e2e wait step hides its reason in the diagnostics artifact

> _2026-10-10 · ci · resolved · sha256:c38aef60af0a_

Two rounds went into the kustomize e2e's `Wait for the operator to report Ready`, and both times the
answer was one line of the custom resource it polls: `phase: Failed` with
`message: '1 step(s) failed, first: <kind>/<namespace>/<name>'`. The failing step is a bare poll
loop, so its log says only that the operator never reported Ready, and the line lives in the
diagnostics artifact instead. The first round found the service objects were never listed in their
own namespace; the second, one round later, found the apply replacing a bound
`PersistentVolumeClaim` with a manifest that dropped the `volumeName` the API assigned when it
bound, refused with status 422. Neither was in the code the failure was attributed to, and neither
would have been found without the artifact — which makes the real lesson that the artifact is the
_first_ place to look when a wait fails, not the last: the resource being waited on already knows
why, and the step could say so itself (a todo in the `ci` area asks for exactly that).

Addressed by T-317: the wait step now prints the status it polls (message first, then the resource)
and fails fast on Failed, so the reason no longer lives only in the diagnostics artifact.

### F-488 — The publish allow-lists release packages without their entry points

> _2026-10-11 · cross-cutting · resolved · sha256:081fa77a9e3b_

rush deploy and npm pack read the same file, but only one of them is described by it. Every
published package carries a .npmignore that ignores everything and un-ignores a compiled layout:
bin, lib, dist, CHANGELOG. Nothing in this repository compiles TypeScript and every consumer imports
the sources through an exports map that names index.ts, so that allow-list keeps build output nobody
produces and drops the code everybody imports. Measured with npm pack --dry-run and confirmed
against the registry: @feasibleone/blong-login@1.12.0 and @feasibleone/blong-openapi@1.2.1 are three
files each, metadata only, an empty package; @feasibleone/blong@1.32.0 is thirteen files of
untracked dist plus types.ts, with no index.ts and no knex.ts; @feasibleone/semantic-log@1.4.0
carries 94 files including every test but omits attachable.ts and capability.ts, two of the five
entry points its own exports map declares, and the first of those is what core/blong-gogo imports
and what started F-376 on the deploy side. What a tarball contains depends on untracked build output
happening to be present in the publishing checkout, which is why two of them are empty. Nobody
notices because every resolution inside this repository goes through the workspace, so the published
packages are only ever consumed from the outside.

Fixed on both halves. The four whitelists that hid entry points now name them: semantic-log gained
attachable.ts and capability.ts (the subpath blong-gogo imports), and the realm-shaped packages
gained their sources, so blong-login packs 31 files where it packed 3, blong-openapi 22 where it
packed 16, blong-test 27 where it packed 20. Eight files that served no publish purpose are deleted
— blong-allure, blong-graph, blong-ttk, blong-kustomize, blong-realm, dev, and the kukum e2e-realm
fixture — while blong-kopi's is kept deliberately because that package may start publishing, and
that list was confirmed before anything was removed. The check that found the defect is committed as
blong-dev publish check, with a unit test of the reader and a repo-level gate in the same suite, and
it fails on a fixture whose whitelist hides a declared subpath. Residual findings are T-323: the
declared targets under dist/ exist only after a build, and blong-openapi declares a browser half it
does not have.

### F-534 — docusaurus serve drops the query from an iframe URL

> _2026-10-15 · docs · resolved · sha256:4646b4518383_

`docusaurus serve` — which docs/blong used to run as `npm run serve` — rewrites URLs to clean ones:
a Storybook frame URL such as the iframe entry point with its id query becomes a query-less path,
and the `/storybook/<name>/` directory URL loses its trailing slash. The first loses the story id,
so the preview renders its "No Preview" notice; the second makes a published Storybook's relative
module imports resolve one directory above where they live, so every manager bundle 404s (measured:
/storybook/sb-manager/globals-runtime.js is 404 where
/storybook/browser/sb-manager/globals-runtime.js is 200). It cost a debugging cycle because it looks
like a broken embed: the page was right, the component was right, the server was rewriting the URL.
The dev server (`npm start`) serves the same URLs untouched and a static host does too. Fixed by
pointing docs/blong's `npm run serve` at `blong-dev docs serve` @@D-559; the Docusaurus one stays as
`npm run serve:docusaurus`.

### F-535 — A relative img src in JSX is not an asset the build copies

> _2026-10-15 · docs · resolved · sha256:9b1c0ad05ed1_

Docusaurus copies an image into the build only when something imports it: a markdown reference goes
through webpack and lands in `assets/images/` under a hashed name, while a plain relative src in JSX
(poster="./img/editor-toolbar.png") asks for a path the build never wrote, so the poster 404s and
the reader gets a broken-image icon. Pass the import instead —
poster={require('./img/editor-toolbar.png').default} — which is what the component's JSDoc, the
Storybook pattern doc and the blong-docs skill now say. The first `blong-dev docs verify` run over
the new embeds reported exactly this (image did not load), which is the check to trust over a
browser glance.

### F-539 — A red run's bundle names fewer legs than the run

> _2026-10-16 · ci · resolved · sha256:0d4f14bab397_

The red run 622 of Build published `totals.packages: 2` and neither failure carried a message, while
the run's own summary block named three failing operations. blong-log failed its storybook leg (an
image snapshot) and is published as passed, because only the tap, vitest and Playwright legs write
`.ci-report/report.json` and that file is all the bundle reads; the storybook leg leaves
`storybook.log` and an exit code. The two entries that are present are tap's own words —
`tap exited with code 1 without reporting a failing test` and `timeout!` — which name the verdict
and not what was running when the budget ran out. The reason is in the raw stream: `tap.raw.tap`
beside each report, where the last emitted assertion and tap's `expired: index.test.ts` line show
which budget expired and where. Fetch it from the run's `reports` artifact with `gh run download`;
the published per-package page renders the same report the bundle already had, so it adds nothing.

Resolved: the storybook leg reports a slice of its own into .ci-report, so a failing leg decides the
package status and reaches the bundle with the jest message; the raw tap stream is still where a
timeout is read.

### F-540 — An in-file tap timeout undercuts the runner's budget

> _2026-10-16 · ci · resolved · sha256:78a7cd64758e_

`blong-dev test` passes `--timeout=240` so that a tap entry point is never judged by a budget
smaller than its own startup (@@D-247), and both files that failed in run 622 replace that budget at
runtime: `t.setTimeout(60_000)` in `demo/blong-cli/index.test.ts`, `tap.setTimeout(60_000)` in
`core/blong-kukum/index.test.ts`. tap hands one number to the root test and to its children, so the
expiry lands in the middle of the file rather than isolating a hang: blong-cli expired after four of
its five tests and 51.6s of spawned CLI runs, and kukum's gateway test ended at 60044ms while
`kukum.source.check` — a package-wide lint run for a request that names one file — was still going.
Both files had passed on the previous run at 26.7s and 1m50s, and took 70s and 5m43s in this one, so
the in-file 60s is a budget a loaded shared runner crosses rather than a ceiling only a hang
reaches.

Resolved: the in-file setTimeout ceilings are gone from both test files, so the budget the runner
passes applies instead.

### F-542 — A storybook snapshot reason still classifies as unknown

> _2026-10-16 · ci · resolved · sha256:0b89f84e66b7_

Diagnosing run 622 for the blong-log package: the storybook leg failed on a LogViewer image snapshot
diff (0.527% differing pixels) and `blong-dev ci failures --full` printed the excerpt correctly but
still classified the leg as `unknown — nothing in the evidence points at a cause`. The blong-ci
skill's own table names a storybook image snapshot diff as timing-dependent, so the classifier has
the vocabulary for this reason and did not apply it; a reader gets `unknown` where the answer is
available. The lesson is that the leg-gap path (a leg publishing no report, read from the leg's log)
may bypass the snapshot rule the single-leg path applies. Verify by rerunning `--full` on 622 and
checking whether the verdict differs for a leg whose reason came from the storybook runner rather
than from TAP.

Fixed in the same change: classify.ts now reads the tolerated diff out of the message or the excerpt
and returns snapshot-mismatch with the percentage and pixel count, so a leg whose reason came from
its own log no longer reads as unknown (verdict kind snapshot-mismatch in ci/types.ts, cases in
ci/classify.test.ts).

### F-544 — A flaky retry makes a green run look red

> _2026-10-16 · ci · resolved · sha256:9c0db988966b_

Build 621 was green and every tool in the chain agreed except the one built to answer the question.
`gh run view 38750588310` reports conclusion success, all ten jobs succeeded and the first attempt
was the only one; the run's reports artifact holds 34 `.ci-report/report.json` files with
`failed: 0` between them, and one entry whose status is `flaky` (`realm/blong-party`, playwright
`profile.play.ts`, whose published `summary.json` says `status: passed` with `retries: 1`).
`blong-dev ci failures --run 621` nevertheless printed `Build #621 · 3803c5d9 · red`, because
`isProblem` counts flaky, so `collectFailures` puts the retried test in the failure list,
`buildFailuresBundle` returns null only for an empty list, and `diagnose.ts` derives `red` from
`observed.tests > 0`. Two consequences cost the investigation: the premise stated in `site.ts` and
in the blong-ci skill — that a green run publishes no bundle — is false, so the presence of
`failures/<workflow>/<n>/failures.json` is not evidence of a red run; and the command's own
interpretation table calls a flaky status not a failure while its verdict line calls the run red.
Trust the run's own conclusion, and read the bundle's `totals.failed` rather than its existence.

Fixed: red in ci/diagnose.ts is now a failed test or a failed operation, a bundle whose only entries
are flaky is reported as N flaky test(s), no failure with a note saying why the bundle exists, and
the claim in ci/site.ts and in the blong-ci skill no longer says a green run publishes no bundle.
Run 621 is a fixture in ci/diagnose.test.ts.

### F-545 — ci history cannot read a package page Allure replaced

> _2026-10-16 · ci · resolved · sha256:f5257ed128a4_

`blong-dev ci history blong-party` printed one run, #618, although the site holds a blong-party page
for 618 through 622. The pages for 619, 620, 621 and 622 are Allure reports (their title is Allure
Report – Pull request #200), because a package whose tests report to Allure publishes that report in
the page's place, and `packagePage.ts` can only read its own `blong-package-summary` script tag.
History therefore appears to end five runs back, and the `prior` line of a diagnosis named a stale
run: for run 621 it named 618, whose blong-party record is a one-test failure.

Half of it is fixed: the comparison a diagnosis makes no longer needs the page. `comparisonReader`
in commands/ci.ts asks for the page first and falls back to the run's failure bundle, which answers
whether the package was red (and nothing about how long it took), so the `prior` line names the run
before it rather than a run five back, and the comparison says when it came from the bundle. What
remains is the `history` verb itself, which prints nothing for a package whose runs published Allure
pages: either read the Allure document (its embedded summary or `widgets/summary.json`) or publish
the package summary beside it.

Fixed on both sides: the published directory now carries package-summary.json, written by the page
renderer and by the Allure publish path alike, and site.ts reads it before the page and before the
run's bundle, so a package whose runs publish Allure pages is comparable again — and for the fifteen
runs already published the page-or-bundle fallbacks still apply. ci history takes several packages
in one call too.

### F-555 — CI tests run against a dist cached under a lockfile-only key

> _2026-10-17 · ci · resolved · sha256:d43b90dfe746_

The shared Rush workflow (feasibleone/actions) caches every project's dist in the same archive as
the pnpm store, under a key that hashes only common/config/rush/pnpm-lock.yaml. setup restores that
key, runs rush rebuild and creates a correct dist, but an exact key hit suppresses the archive save,
so the cache keeps serving the dist of whatever commit first wrote that key. The tests job (needs:
setup) restores the same archive, runs rush install and the suites without a rebuild, so it tests
against that stale framework build. Build #629 died this way: a handlerGroup export added to
core/blong/types.ts was in neither the cached core/blong/dist/types.js nor the type-only code path.
Any change to a runtime export or runtime logic in types.ts is invisible to CI until the lockfile
changes. The fix belongs in the workflow: carry the dist as a per-run artifact (or under a
per-commit key) instead of inside the lockfile-keyed dependency archive.

Fixed on 2026-10-17 in feasibleone/actions: the lockfile-keyed archive carries dependencies and the
per-project .rush trees only, and the job that runs rush rebuild packs every dist tree into
common/temp/build.tar.zst and uploads it as the build artifact of the run, which each job that reads
the tree downloads and unpacks. Verified by rebuilding core/blong/dist locally and running the
blong-access and blong-gateway suites with NODE_OPTIONS cleared: 70/70 and 21/21 through the same
resolution CI uses.

### F-597 — The k3d Kafka broker OOMs and looks like a broken port mapping

> _2026-10-25 · cross-cutting · resolved · sha256:9809662c759e_

The local k3d broker is OOMKilled about every four hours at its 512Mi memory limit (39 restarts in
two weeks), and the container keeps no volume, so each restart loses the topic and the postStart
hook recreates and re-seeds it. A commander explore run that lands in that window fails the whole
webServer with node-rdkafka `Local: Broker transport failure`, which looks like a broken port
mapping: the k3d port 9092 is exposed and open, and the broker answers `kafka-topics` from inside
the pod throughout. Check `kubectl describe pod -l app=kafka` for
`Last State: Terminated, Reason: OOMKilled` before touching ports, wait for the rollout, and read
the topic's offsets with `kafka-get-offsets` before re-seeding by hand. CI is unaffected — a fresh
cluster on every run — so the limit stays as it is and the lesson is local-only.

No change: the OOM is local-only (CI runs a fresh cluster) and the limit stays. The diagnostic order
— describe the pod for OOMKilled, wait for the rollout, then read offsets — is the part worth
keeping.

### F-622 — The Kustomize E2E workflow has no verb in blong-dev ci

> _2026-10-28 · ci · resolved · sha256:8e5913667cec_

The Kustomize E2E workflow is a second workflow beside Build and `blong-dev ci` reads only the
latter, so a red e2e run has no verb: the diagnosis was `gh run view --job --log` for the step that
failed, then `gh run download kustomize-diagnostics` for the reason. The reason itself is nowhere
the job log reaches: a reconcile pass that throws before it writes the CR status says so only in the
operator's own log, which the runbook's "Collect the cluster state when a step failed" step tails
into `cluster-state.txt`, inside the artifact. So the order that works is the artifact first and the
step log second, and a workflow of its own in the tool is what would remove both calls.

ci e2e answers a red Kustomize E2E run, reading kustomize-diagnostics before the failed step log.

### F-627 — A namespace rewrite moved cert-manager leader election

> _2026-10-28 · ci · resolved · sha256:de8ed7633950_

The integration cluster's cert-manager installed through
`test/integration/cert-manager/kustomization.yaml` looked healthy — three Running pods, CRDs present
— while nothing worked: the controller and cainjector logged
`leases.coordination.k8s.io ... is forbidden ... in the namespace "kube-system"`, the webhook
configurations carried no `caBundle`, and creating a ClusterIssuer failed with
`x509: certificate signed by unknown authority`. The two halves disagreed on one namespace: the
chart's `global.leaderElection.namespace` defaults to `kube-system` and templated the
leader-election Role and RoleBinding there, but the kustomization's `namespace: cert-manager`
transformer rewrote both into `cert-manager`, so the ServiceAccount held the grants in a namespace
it never used and the components passed `--leader-election-namespace=kube-system`.

Fixed by pinning global.leaderElection.namespace to cert-manager in kustomization.yaml valuesInline,
so the flag and the RBAC meet in the release namespace.

### F-631 — A lazy poster image never loads and collapses to nothing

> _2026-10-29 · docs · resolved · sha256:a1d99d824fed_

Taking the fixed height off the poster button was right, but the image kept loading="lazy": with no
height of its own until it decodes, the image has a zero-height box, the lazy loader never sees it
as in view, it never fetches, and the poster renders as an empty strip under its caption. The page
looked broken in a way that pointed at the CSS. The poster image now loads eagerly (decoding async)
since its height is its own aspect ratio, and a section has at most two of them.

Fixed: the poster image is no longer lazy, so it fetches, takes its natural height, and the embed
shows the whole picture at the article width (verified on the built site: a 830x320 poster renders
557x215 inside a 558px column).

### F-676 — A 3200px poster PNG never paints on first load

> _2026-11-02 · docs · resolved · sha256:c847b5a90a83_

A poster that never painted cost three wrong hypotheses. Every docs page showed a blank white panel
where the diagram poster belongs, while the DOM said the image was complete and visible, its
dimensions were right, nothing covered it and its URL served the picture. The cause was the
picture's size: the capture used deviceScaleFactor 2 on a drawing about 1600 CSS px wide, so each
poster was a 3232px PNG whose decode finished after the first paint and nothing scheduled another
one. Forcing any repaint, or removing the overlay span I first suspected, made it appear, which is
what kept the diagnosis wrong. The fix is to capture at 0.75 and drop decoding="async": a poster is
shown at 600 to 900 px, ~1200 px is sharp enough, and the files fell from ~370KB to ~96KB each. The
lesson for any screenshot placed in a page is to check it painted on a fresh load rather than after
interaction.

Solved by capturing posters at deviceScaleFactor 0.75 and dropping decoding=async; verified painting
on a fresh load.

### F-724 — Measuring what a deploy job pays for takes three readings

> _2026-11-12 · ci · resolved · sha256:fe5380ebd2e1_

Attributing the release jobs' time cost several rounds. What made it answerable:
`gh run view <id> --json jobs` prints every step's start and end, which separated install (197 s)
from build (238 s) from deploy (2 s); the build step's own log ends with a per-project table, which
named the projects that dominate; and `rush list --to <realm>` shows that the closure includes the
realm's devDependencies transitively, so the 27 projects built for a 12-project artifact are visible
before any timing is needed.

Two traps in the local reproduction. `blong-gogo`'s `build` is `true`, so "it builds blong-gogo" is
never the cost — its dependency tree in `rush install` is, node-rdkafka's native build included. And
a local `.rush` build cache reports a project "already up to date" even when its `dist` is empty,
which is why the deploy workflow restores the pnpm store and not the `.rush` trees; the filtered
build is only meaningful on a checkout where every `dist` is built by that run.

The shipped set needs no hand-written list: `rush deploy` writes it into `extractor-metadata.json`,
which is also the cheapest way to ask which projects an artifact can run (@@D-830).

Both release jobs now restore the pnpm store and build the deploy scenario's own project list
(D-830).

### F-725 — A cache restore must name the paths the save named

> _2026-11-13 · ci · resolved · sha256:5a8e89564493_

The deploy run 43404113031 asked for `Linux-pnpm-80fa1d90...`, the exact key of an archive sitting
on `refs/heads/main`, and the restore answered "Cache not found for input keys" — then installed
cold for 169 s, node-rdkafka's native build included.

It is not a race. The cache was written by the release run 43404036297, whose `setup-node` job
finished at 09:53:21, three minutes before the deploy's restore at 09:56:27.

The restore step named `path: common/temp/deps.tar.zst` and nothing else, where the saving workflows
name the whole `CACHE_PATHS` list — the archive plus every `*/.rush` tree. `actions/cache` hashes
the path list into the cache _version_ (`getCacheVersion`: the paths, the compression method and the
cross-OS flag, joined and sha256'd) and matches on key _and_ version, so a restore that names fewer
paths can never find an archive that was saved with more. The scoping rules were never the problem:
a tag run does fall back to the default branch.

The lesson is that a cache's identity is the pair, not the key: copy the list from the saving
workflow verbatim, and narrow what is _used_ after the restore instead. Here the `*/.rush` trees
that arrive with it are removed before the install, because their build cache describes a run whose
`dist` this checkout does not have (@@F-555).

The deploy jobs restore with CI's CACHE_PATHS list and delete the .rush trees that arrive with it;
verified against the toolkit's version hash and the 2026-11-13 release run.

### F-728 — The blob realm's tap entry hangs after both platforms start

> _2026-11-14 · cross-cutting · resolved · sha256:7e27dd7ca9dc_

The realm's tap entry never completes. Both platforms start — the log reaches `gateway listening`
and every adapter reports ready — and then `serverPlatform.test(test)` answers nothing until tap's
30 second alarm, with the watch list empty as well as with a group in it. What was ruled out: a
missing `@feasibleone/blong` import (the broken `export * from './blob.js'` in `types.ts` was one
real cause of an earlier failure and is fixed), an unregistered test group, a server-only run
(loading both platforms as `blong-sport` does changed nothing), and missing infrastructure (MySQL on
3306 and Keycloak on 8180 are up). The working theory is the manifest handshake between the two
platforms in a realm whose browser side carries no test group. The store itself is proven by
`adapter/storage/storageCache.test.ts`, which needs no loaded suite, and the package's test script
runs that file until the tap-groups task wires the entry.

Resolved: a plain adapter never called super.connect(), so the platform never became ready, and the
adapter did not name its handler group in activation.imports, so the group loaded and answered
nothing. Both fixed in adapter/store.ts; the realm's server group now runs under blong-dev test (151
assertions)

### F-731 — An orchestrator group answers nothing until a dispatch orchestrator serves it

> _2026-11-14 · cross-cutting · resolved · sha256:8411f2246c9b_

A realm whose handlers live in `orchestrator/<group>/` is not reachable from another port until a
dispatch orchestrator serves the namespace. Without one the call falls through to the gateway, asks
for `/rpc/ports/<ns>/request`, and that route exists only when some port registered the namespace,
so the answer is a 404 from the rpc server. The realm needs an `orchestrator/<ns>Dispatch.ts` with
`extends: 'orchestrator.dispatch'` and `activation.default.imports` naming its groups (blong-chat
`chatDispatch`, blong-agent `agentDispatch`); the port is then `<realm>.<ns>Dispatch`, which is also
the config key a deployment addresses. Two things make the mistake expensive to see: the handler
proxy answers `undefined` for a method nobody registered rather than throwing, so it reads like a
wrong method name; and a suite's own `server/test/` group is dispatched by the auto-provisioned
`testDispatch` port, which is why the test group answers while the orchestrator handler it calls
does not.

recorded

### F-744 — A plan's planning decisions had nowhere to go

> _2026-11-15 · cross-cutting · resolved · sha256:0d79fd12684a_

The blob plan decided three things while it was being drafted — the CLI argument convention, the
promotion deletion mode, the per-route stream body — and none of them had a home. The plan format
had a work breakdown with a task line the tooling parses and nothing for a decision, so the choices
were argued in prose, approved as prose, and recorded as `D-` entries only once implementation had
started and a comment needed to cite them. The cost is not the writing: it is that a decision
recorded after the code exists is a description of the code, while the same decision recorded before
it is what the code was written to satisfy, and a reader cannot tell which they are looking at.
`@@D-861` gives the list its shape and `plan init` creates the entries.

Resolved by D-861: a plan lists the decisions it takes and plan init creates one entry each.

### F-745 — Markdown was repaired by scripts the tooling already owned

> _2026-11-15 · cross-cutting · resolved · sha256:be913ef83f37_

Roughly half of one session's editing effort went into markdown: a table that MD060 read as
misaligned, a paragraph past the 100-column limit, a definition over the glossary's forty-word
ceiling. The repairs were written as `python3` heredocs that re-wrapped and re-indented text, which
is work the editor does on save and `lintFix` already did on the command line — the instruction said
"lint markdown as well as code" and never mentioned `--fix`, so the tool was found by reading the
source, after the scripts. Two lessons: a repair that a formatter performs must be named in the
instruction that asks for the check, or it will be re-invented; and a lint run that reports a
mechanical finding should say it is mechanical. Both are `@@D-862`.

Resolved by D-862: lint --fix is the repair, the instruction names it, and lint says which findings
are mechanical.

### F-756 — The markdown formatter flattens a plan's lazy continuations

> _2026-11-18 · cross-cutting · resolved · sha256:d6d6f08d8311_

A plan's structure is a parser contract, not a style: the task line must stand alone and its detail
hangs below it, with `- verify:` as a list item. Prettier's markdown formatter, which the
repository's `.vscode/settings.json` runs on save for `[markdown]` via `esbenp.prettier-vscode`,
folds a task line and its detail into one paragraph, splits `· area:` from its value across a line
break, and turns `- verify:` into prose at the end of a wrapped line. One save of
`plans/lukaot/plan.md` did all three across the whole document: nine task titles gained the first
line of their detail, seven lines lost their area, and twenty-six of twenty-nine verify items
stopped being list items. `blong-dev plan check` still reported twelve problems instead of nineteen
because it only notices a missing area — the polluted titles and lost verify markers are silent
until `plan init` writes them into memory entries.

Two lessons. The plan is gitignored, so the CLI's prettier runs never touch it, but the editor
extension does not read `.gitignore` — only `.prettierignore`; an exemption there was the first fix
and was withdrawn. The real one is the format: a blank line after the title, the body indented four
spaces, and `readWrappedTitle` in `planParse.ts` joining a title that the formatter wraps, so the
formatter and the parser agree instead of fighting (D-877). After any mass edit of `plan.md`, look
for a verify marker sitting inside a paragraph rather than trusting `plan check`.

### F-781 — Tests green, commit blocked: an optional field is a compile-time change

> _2026-11-20 · cross-cutting · resolved · sha256:3738c000f9c5_

Making one field optional on a shared wire type (IngestEvent.signal) broke eight type errors in the
package's own service modules, and they reached the commit instead of a review because node --run
ci-test passes with them: blong-dev test runs the tests and not the type-check, and the tests were
green. What caught it was the pre-commit lint on the changed package - a round trip that a single
ci-lint run would have avoided.

The lesson is narrow and repeatable: after changing a shared type, run the package's ci-lint, not
only its tests. The tests exercise behaviour, and an optional field is a compile-time event - it
changes what every consumer may assume, which is exactly the class of change a test suite cannot
report.

Resolved by running ci-lint on core/lukaot: eight consumer sites now state what an event with no
identifier means (lineage's node carries none, the flow summary lists no ref, the ledger refuses to
key an entry, search falls back to the flow kind). Narrow technique kept as the lesson.

### F-796 — A single-realm port listed its group by pattern

> _2026-11-21 · cross-cutting · resolved · sha256:64deb3451aae_

The viewer adapter listed its handlers as imports: [/\.log$/], which happens to match the one group
the realm has and reads as if the pattern were the intended form. A pattern is the form for a port
that gathers handler groups from several realms: the srv subject orchestrator in blong-server, the
test dispatch ports, blong-browser's orchestrator. A port that serves one realm's one folder should
name it, imports: ['viewer.log'], because the name says the whole truth while a tail match quietly
sweeps in any other folder that happens to end the same way, and the failure it produces is a group
attached to a port nobody wrote it for. The habit came from copying examples that legitimately used
patterns; blong-layer, blong-adapter and blong-orchestrator now say when each form applies.

Verified: realm/blong-viewer/adapter/log.ts:54 imports its own group by name, `['viewer.log']`;
blong-layer, blong-adapter and blong-orchestrator now say when a pattern is the right form.

### F-810 — The e2e deployment had no tenant rc, so no login could be provisioned

> _2026-11-22 · ci · resolved · sha256:024b391b839b_

The kustomize e2e failed at "the deployment names no database this run can reach". The runbook had
started provisioning its own login instead of assuming a test seed, and to do that it reads the
deployment's own configuration — the rc Secret `blong-releaserc-etc`, which the suite's tree mounts
and never writes, because both rc Secrets are `optional: true` and what a deployment dials is the
tenant's answer. The workflow never supplied one, so in CI there was no connection to read and no
database to create a login in.

It could not be seen locally: a developer's cluster has carried that Secret since the first cycle,
so the read succeeds and the check passes. The message the run prints names the reason and even the
remedy ("mount one, or point the suite at a database the run can dial"), which is how it was found.

The fix is in the job, because the job is the tenant: a step writes the document a real tenant would
mount — `srv.db.knex.connection` naming `db`, the ExternalName the tree puts in the suite's
namespace, with the user the integration manifest creates. Two lessons. A check that reads
tenant-owned configuration is only exercised where a tenant exists, and CI is one — an e2e that
passes on a developer's machine because of state an earlier run left is a check nobody has run. And
optional mounts make absence ordinary, so the run's own sentence has to name what is missing and who
supplies it, which is the one thing this failure did right.

Fixed in the e2e job: a step before the first deploy writes the document a tenant mounts —
blong-releaserc-etc in the suite's namespace, key blong_releaserc, naming srv.db.knex.connection
with host db, the integration user and its database. Verified against the dev cluster with the
runbook's own deploymentDatabase: the document resolves to the mysql.blong-integration forward, and
deleting the Secret reproduces the CI failure. The runbook's message now names the key and the
field, and says the rc is the tenant's.

### F-827 — A new dependency's version hoisted over an undeclared one and broke two browser builds

> _2026-11-23 · cross-cutting · resolved · sha256:24539dfb69d4_

The setup job failed in blong-docs and blong-kustomize, not in anything the change touched: both
bundle mermaid, whose parser (langium, in @mermaid-js/parser 1.x) deep-imports
vscode-jsonrpc/lib/common/cancellation.js and events.js without declaring the package, so it
resolved whichever copy pnpm had hoisted. Adding the Copilot SDK, which requires vscode-jsonrpc 10
exactly, made 10 the hoisted copy, and 10 has an exports map exposing only its root, ./node and
./browser, so the deep path is refused under browser conditions. A globalPackageExtensions entry
giving langium ~8.2.0 fixed the build, and it was the wrong fix: the dependency was upstream's to
stop needing. Mermaid 12's parser (@mermaid-js/parser 2) dropped langium for chevrotain, so the
upgrade removes the deep import entirely, keeps the workspace on one mermaid through a
globalOverrides pin (the Docusaurus theme accepts >=11.6.0), and leaves vscode-jsonrpc 10 to the
SDK. Five Playwright snapshots of mermaid drawings were re-baselined for the new layout. The lesson
is that rush update can change resolution for packages nobody edited, so a red setup job is worth
reading for the module it names before the change that was just made — and the durable fix for a
transitive deep import is to stop depending on the package that has it.

### F-849 — A workflow diagram is six columns wide, and a nine-column draft cost four renders

> _2026-11-25 · docs · resolved · sha256:90901c411d89_

The first attempt at the agent workflow diagram was authored as if a workflow could be as wide as
the story needed: nine columns, a phase per beat, and a return arrow from the wake to the session.
Three gates refused it in turn — a phase past column 5, a main path whose pairs had no edges, and a
canvas 1343px wide where the sublabels fell below the eight-pixel floor — and each refusal named one
symptom, so repairing them one at a time took four renders.

What would have saved the renders: the readable layout builds exactly six columns (columns 0 to 5),
so a workflow is six beats and no more, and a return arrow crossing four columns will always find a
row occupied somewhere. Folding the resume into the wake node's tag, merging the question and the
answer into one edge, and dropping a node the card already explained took the picture to six columns
and one screen. The constraints are now in the `blong-docs` skill beside the pipeline it documents.

The constraint and the three gates it produced are now in the docs skill, so the next author starts
from six columns; the entry keeps the why beside the entry that documents it.

### F-850 — A diagram with two targets and two sources is a crossing the gates cannot route away

> _2026-11-25 · docs · resolved · sha256:4d2403905283_

The test-loop diagram draws three agents and, under them, one model each reaches with a token of its
own, and every attempt to put the model beside the two runtimes failed the composition gates. The
shape is the reason: two runtimes that each reach the same model and the same broker is a K2,2, and
no drawing of straight edges lays that out without a crossing, so the gate named a pair of edges
each time rather than the shape. Four layouts were tried — the model above the runtimes, below them,
beside them, and Kafka stacked in the runtimes' own column — and each failed on a different pair:
the first runtime's feed over the second's token edge, an account edge over a token edge, and two
edges sharing a 364px corridor.

What renders is a star: the model in its own lane at the bottom, the author's token edge straight
down the empty left column, and the two runtimes' edges routed around the outside. A star is always
drawable — three sources, one target — so the shape to author is "one shared target, everybody else
a column of their own", and the broker has to stop sharing a column with the model. The corridor
gate also needs authored `bias` on the token edges (0.15, 0.5 and 0.85) because auto routing
otherwise puts two of them in the same channel, which the gate reports as a merge rather than a
crossing. `route: outside-right` and `route: drop` cannot be used to escape: the first refuses a
target whose endpoint side is perpendicular, the second needs the target directly below.

The test-loop diagram now renders as a star: the model in its own bottom lane, three token edges
separated by bias, and the broker in its own column.

### F-851 — Three runs reported nothing because npx at the repository root was prompting

> _2026-11-25 · cross-cutting · resolved · sha256:2b89cddeb0d3_

Three runs of one unit-test file reported nothing, and none of them had failed: the command was
`npx tap --disable-coverage src/db/db.test.ts` started in the repository root, where no package
declares `tap`, so `npx` asked
`Need to install the following packages: tap@21.8.1 — Ok to proceed? (y)` and waited. The first run
piped that into `tail -4`, so the prompt was swallowed and the visible result was the tail of
nothing; the second wrapped it in `timeout 600`, which the runner then moved to the background and
returned empty; the third redirected it to a log and asked for the tail, which hung the same way.
What finally named the cause was reading the log file the third run wrote, where the prompt had been
sitting the whole time (`@@D-1018`).

Two lessons, and only the second is about piping. The first is where a command runs: a package's
devDependency is resolvable from that package and from nowhere else, and `blong-dev` exists to
resolve it from the package you are standing in. The second is that a prompt and a discarded output
are the same silence from outside, so a run that is meant to be waited on must keep its stdout
visible — `tee`, not `>` — and must report the exit code in the same invocation, because `| tail -3`
reports the status of `tail`.

The command now runs from tools/blong-dev, where tap is declared: 32/32 assertions pass. The rule it
cost is the [CRITICAL_COMMANDS] block of .github/copilot-instructions.md (@@D-1018).

### F-856 — The reference gate skips backticked citations and untracked files

> _2026-11-26 · cross-cutting · resolved · sha256:412c6f11a003_

Two of this repository's @@ gates cannot see the citations the code carries, and both hid behind a
green run. `blong-dev memory refs` skips a token inside backticks by design — an example rather than
a citation — so every code comment written as ``(`@@D-855`)`` was an illustration the gate never
read: converting the backticks in five `realm/blong-kustomize` files and the pages beside them
turned 51 previously invisible citations into 51 checked ones (1336 references resolved before, 1387
after, and all of them resolve). The scan also reads `git ls-files`, so a citation in a _new_ file
is invisible until that file is committed, which is exactly when a typo in an id would be noticed
and the gate stays quiet. The lesson for a writer is to leave a citation bare in prose and a comment
and to reserve backticks for an example; the lesson for the tooling is that "0 dangling" answers
only for what it could see, so a run should say how many references it read.

the 51 citations in realm/blong-kustomize are bare now and resolve; the tooling half is T-833

### F-922 — A hidden last field in a Card list leaves the previous row's bottom margin

> _2026-12-05 · cross-cutting · resolved · sha256:483ae27201e7_

A Card's widget list gives the bottom margin to the last entry by index, so a field that hides
itself (visible / hideWhenEmpty) as the last entry leaves the row before it with the margin the list
reserves for what follows, and the card grows by that margin with nothing visible in it. The symptom
was a Playwright snapshot diff of ~20 px on the card's bottom padding, which looks like a rendering
regression and survives a zoom of the area because there is nothing to see. The lesson: when a list
gains a conditionally hidden entry, put it before the last always-visible one, and treat a small
uniform vertical drift in a screenshot as layout arithmetic before hunting for a missing element.

Fixed in the ticket model by listing the conditional link before the tags; the Playwright baselines
then matched unchanged.

### F-944 — The built-in blong realm is missing from a deploy artifact

> _2026-12-12 · cross-cutting · resolved · sha256:fc818487f02f_

The deployed agent portal drew the Observe menu and every `blong.*` call failed with
`gateway.mleUndecoded` (`JOSE Header missing` in the browser). `@feasibleone/blong-realm` was
declared only in `devDependencies` of `realm/blong-agent`, and a Rush deploy closure carries
`dependencies` only, so the realm was absent from the artifact. The loader reads all three maps when
it decides which framework realms a suite declares, so it tried to resolve the package, could not
find it in the artifact and skipped the realm silently, while the browser bundle still carried its
pages. The k8s child run against the same artifact saw no `blong` realm either, so `blong` never
became a deployment namespace and the generated Ingress carried no `/rpc/blong` path. The call then
fell to the `/rpc/` catch-all, reached the web process whose not-found route refuses a sealed body
with `gateway.mleUndecoded`, and the browser reported the missing JOSE header for an answer that was
never sealed. The realm is a runtime dependency of every package whose browser half attaches it now,
and the loader warns when a declared framework realm does not resolve. Diagnosed by reading the
artifact's `package.json` in the operator's cache and the generated overlay patch, which listed
seven namespace labels where the shipped base listed eight.

The realm is a runtime dependency of every package whose browser half attaches it, and a k8s pass
now refuses a tree when a declared framework realm does not resolve; verified by generating the
agent tree from a rebuilt deploy artifact, whose Ingress carries /rpc/blong.

### F-1009 — A release-please 0.x bump broke the framework image build through a workspace range

> _2026-12-20 · ci · resolved · sha256:919459503f09_

The Kustomize E2E framework image build (run 50681648688, commit c377fd6d) failed at
`rush build --to @feasibleone/blong-gogo` with TS2307 for `@feasibleone/blong` and `typebox` in
`core/blong-fn/model/validation.ts` and `core/blong-fn/model/defaults.ts`, which commit eb8c4292a
had moved into the new `@feasibleone/blong-fn` package. The tree was the release-please PR, where
`@feasibleone/blong-fn` was bumped to 0.2.0 while its dependents still declared `workspace:^0.1.0`.

The local build passed because local node_modules were complete, and
`rush list --to @feasibleone/blong-gogo` named 14 projects while the Docker install printed
`Scope: 13 of 61 workspace projects`. Reproducing the manifest layer in a scratch directory (the
generated COPY block from the Dockerfile plus a symlink to the local pnpm-store) and running
`rush install --to` showed the missing project in seconds instead of a two-minute image build. The
pnpm scope line is the diagnostic: one project fewer than `rush list --to` is the workspace range
mismatch.

Fixed by declaring 0.x workspace dependencies as `workspace:^` across the 25 specifiers; a simulated
release-PR filtered install now scopes 14 of 61 projects and the build passes.

### F-1044 — Creating a second Hindsight bank fails on the remote PostgreSQL shared memory limit

> _2026-12-23 · cross-cutting · resolved · sha256:6c02969c5db0_

PUT /v1/default/banks/blong-pilot on the running Hindsight server at 192.168.8.100:8888 answered 500
with 'could not resize shared memory segment ... to 533795296 bytes: No space left on device',
retried with a minimal body and failed identically. No local Hindsight image or Ollama endpoint is
available, so the observation pilot (T-1393) could not run and the full bank rebuild (T-1398)
remains gated and not executed. Recorded in plans/hindsight/pilot.md.

Fixed on the host: container recreated with --shm-size 1g (upgraded to 1.4.1 in passing) and
common/hindsight.sh now carries SHM_SIZE + --shm-size; blong-pilot created and the full bank
rebuilt.

### F-1046 — Full-bank re-ingest deadlocks against running auto-consolidation

> _2026-12-23 · cross-cutting · resolved · sha256:2cb26d8e1c10_

Re-ingesting the full tree into the live `blong` bank while its auto-consolidation was running hit a
PostgreSQL deadlock at 2450 of 3815 documents: `retain` waited on the consolidator's transaction and
vice versa. Two consolidation operations were left pending/processing from the partial ingest.
Pausing auto consolidation (`PATCH /config {"updates":{"enable_auto_consolidation":false}}`),
cancelling the pending operations with `DELETE .../operations/{id}`, clearing the partial
observations, and re-ingesting completed 3815/3815; consolidation is then triggered once with
`POST .../consolidate` and auto consolidation re-enabled. A full-bank rebuild should always pause
auto consolidation until ingestion finishes, and a failed `memory index --semantic` leaves partial
documents that a rerun upserts without harm.

Resolved by pausing auto-consolidation during full-tree re-ingest, cancelling pending operations and
clearing partial observations; recorded in F-1047 for the clean rebuild.

### F-1047 — Re-ingest keeps old Hindsight memory-unit tags, so scope changes need a clean rebuild

> _2026-12-23 · cross-cutting · resolved · sha256:55e2bb0c4724_

After the observation scopes changed to `memory`/`work:open`/`work:closed`, re-running
`blong-dev memory index --semantic` over the existing `blong` bank left the old memory units' tags
in place — retain upserts the document and its content hash, but an unchanged chunk keeps its
existing `memory_units.tags` (no `work:open`), and consolidation then scoped those memories by the
old `kind/area/status` tags, recreating per-kind scopes despite the new strategies. The fix is a
clean rebuild: disable auto consolidation, bulk-delete every document
(`POST /v1/default/banks/blong/documents/delete` with `{"tags":["memory"]}`, then
`kind:documentation`, `kind:agent-skill`, and the four `type:documentation` leftovers by id),
re-ingest (3817/3817), then consolidate. A fresh document's units carry the new tags.

Resolved by bulk-deleting every document (memory, documentation, agent-skill and the four
type:documentation leftovers), re-ingesting 3817/3817, then consolidating; fresh memory units carry
the work:open/work:closed tags.

## Retired

- F-637 — renumbered to F-649 (2026-10-30)
