# blong-dev: the development CLI

`blong-dev` is the command line the repository is worked with — by people at a terminal and by
coding agents through the same binary. It exists because the loop around the framework has a dozen
small jobs that each used to be a paragraph of shell in someone's notes: query the development
database, read back a log from a run that has finished, open a Playwright trace, put plain JSON in
front of an encrypted gateway, run the tests, turn their output into the one report CI consumes,
check the generated documentation, keep the dictionary sorted, keep the vocabulary in order and keep
the memory files.

```bash
node tools/blong-dev/bin/blong-dev.ts <command> [args]
```

It is a workspace package (`@feasibleone/blong-dev`, binary `blong-dev`) and not a published tool:
the commands assume they are running inside a checkout, and several of them read the repository's
own configuration (`.blong_devrc`, `rush.json`, `cspell.config.yaml`, the memory files).

## Discovering usage

The CLI documents itself, so neither the instructions nor the skills carry its parameters. `--help`
answers at whichever of the three levels the command line names:

```bash
blong-dev --help                 # every command, one line each
blong-dev memory --help          # the command, and its verbs one line each
blong-dev memory close --help    # the verb: usage, options, examples
```

A command that is given an incomplete argument reports what it is missing and ends with the line
that names the help for exactly that verb —
``Run `blong-dev memory close --help` to see its parameters.`` — so a missing parameter is a
discovery step rather than a dead end. `help <command> <verb>` is the same as `--help` in that
position.

The text is rendered from one registry, `tools/blong-dev/src/help/commands.ts`, and each command
prints from it rather than carrying its own copy. Adding a verb or an option means adding it there;
a level that would mention it then follows, and `USAGE_LINES` (the flat index) is derived too.

## The commands

| Command             | The problem it removes                                                                                                                   |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `lint [files…]`     | Which of tsc, cspell and eslint to run, with which config, over which files.                                                             |
| `lint-staged`       | The same, fanned out over every package the staged files belong to.                                                                      |
| `test`              | A TAP wall and a report format nobody remembers.                                                                                         |
| `playwright [args]` | Running the browser suite and then assembling its Allure report and CI contract by hand.                                                 |
| `report <runner>`   | Turning another runner's raw output (vitest) into the same CI contract.                                                                  |
| `ci-report`         | Aggregating every package's report into the one file CI publishes, with metrics and a bundle.                                            |
| `ci <verb>`         | Diagnosing a red run: which operations failed, why, and whether the run before was green, and `ci e2e` for the `Kustomize E2E` workflow. |
| `proxy`             | The gateway speaks MLE; curl does not.                                                                                                   |
| `trace <trace.zip>` | Unzipping a Playwright trace and reading JSON lines to find out which step failed.                                                       |
| `log [ulid]`        | Log lines that only existed live, in a terminal that has been closed.                                                                    |
| `sql [query]`       | Reaching into a pod with a MySQL client to look at development data.                                                                     |
| `user <verb>`       | Bootstrapping a login with no gateway to call, and the three tables a login spans.                                                       |
| `cspell <verb>`     | A word list that has to be sorted by hand, and the insertion point that goes with it.                                                    |
| `glossary <verb>`   | A vocabulary that drifts out of order, or a link that points at a page that moved.                                                       |
| `memory <verb>`     | Agents hand-editing the memory format, and forgetting its index and wrapping.                                                            |
| `plan <verb>`       | A plan whose tasks never became todos, or whose boxes were ticked by hand.                                                               |
| `docs <verb>`       | Refreshing a generated diagram or screenshot and proving it is not stale.                                                                |

## Linting and tests

```bash
blong-dev lint --files $(git diff --name-only)
blong-dev lint --fix --files docs/blong/docs/patterns/blob.md
blong-dev lint-staged              # what the pre-commit hook runs
blong-dev test                     # tap, in the current package
blong-dev playwright --coverage
```

`lint` bundles its own cspell, eslint and tsc, so it works from any package without that package
declaring them. Passed files narrow the spell and lint work; the type check still covers the
package, because a file cannot be type-checked in isolation. `lint-staged` is the same command
applied per-package over `git diff --cached`; it also runs `artifact sync --check` on every commit
with staged work, because generated deploy scenario settings drift as soon as a manifest changes.

`--fix` is the markdown repair, and it is the same one the editor performs on save: prettier, then
`markdownlint --fix`, then prettier again — the order that leaves a paragraph wrapped at 100 columns
and a table aligned, because markdownlint has no fixer for `MD013` or `MD060`. A run without `--fix`
counts the findings a formatter would repair and says so, so a mechanical finding is not mistaken
for a decision. A path prettier ignores (`dev/`, `plans/`) is skipped silently, so a `✎ prettier`
line proves the tool ran, not that the file changed.

`test` runs tap in the current package, keeps the TAP in `.ci-report/` and prints a compact failure
view — enough that a failing suite is readable without reaching for `--reporter`. Both `lint` and
`test` delegate to runners in `@feasibleone/blong-lib` (`core/blong-lib/ci/`), the same entry points
`core/blong-lib` uses in its own scripts, so `blong-dev` and `blong-lib` share one implementation
without depending on each other in a cycle. `playwright` wraps the browser runner and builds the
Allure report; `report vitest` exists so a package that runs vitest (such as `blong-browser`) feeds
the _same_ `.ci-report/` contract, which is what lets `ci-report` aggregate a monorepo whose
packages do not share a runner. `report jest` does the same for a leg that is jest underneath — the
Storybook test runner beside tap in `tools/blong-log`, whose `--json` output is the document vitest
already writes.

## Diagnosing a CI run

```bash
blong-dev ci failures                  # the release-please PR, newest completed run
blong-dev ci failures --pr 200         # another pull request
blong-dev ci failures --run 622        # one run by number
blong-dev ci failures --full           # + the reasons, read from the reports artifact
blong-dev ci runs --limit 10           # recent runs and what failed in each
blong-dev ci history blong-cli         # one package's verdict and test time, run by run
blong-dev ci e2e                       # the newest completed Kustomize E2E run
blong-dev ci e2e --run 1234            # one Kustomize E2E run: artifact first, step log second
```

`ci-report` writes the documents; `ci failures` reads them back and answers the question a red run
raises. Three sources are merged, because each is the only witness to something: the run's failure
bundle (which packages and tests failed, and how they stand against the base branch), the job log's
operation summary (an operation that failed while publishing no report of its own — the leg-gap of
build #622), and, behind `--full`, the `reports` artifact (the raw TAP stream a timeout is only
readable from, and a leg's own jest log).

With no flag it diagnoses the release-please pull request, which is the run that decides whether a
release can go out, and it says which run it chose and what it passed over — an in-progress or
cancelled run published nothing. It stays read-only (a diagnosis is not a fix), and it is
deliberately hypothesis-shaped: a verdict names the numbers it rests on, and a failure nothing
explains is left as `unknown` with the note saying what would settle it. See the `blong-ci` skill
for the vocabulary it reads.

`ci e2e` is the second verb for the `Kustomize E2E` workflow, which publishes neither a reports-site
bundle nor a `reports` artifact. It reads the run's `kustomize-diagnostics` artifact first, because
the reason is there — the CR's `lastResult` errors, a pod that is not running, a failed Job, or the
operator's thrown reconcile — and only then prints the tail of the failed step, because the step log
names the command that gave up rather than why. A path-filter skip is reported as skipped rather
than green, and an expired artifact says which half is missing while the answer rests on the step
log.

## The dictionary

```bash
blong-dev cspell add kukum mxbai                    # words, inserted where they belong
blong-dev cspell add --section ignorePaths "core/**/fixture/**"
blong-dev cspell check                              # non-zero when a list is not sorted
blong-dev cspell sort                               # put a drifted list back in order
blong-dev cspell list --section words | grep -x kukum
```

`cspell.config.yaml` holds two lists a person appends to — `words` and `ignorePaths` — and cspell
reads them in any order, so the order is only ever maintained by hand. That makes the insertion
point the whole cost of the edit, and an insertion one word off invisible in review.

`cspell` owns that decision. `add` places the value where it belongs, reports one the list already
has instead of repeating it, and quotes a glob the way YAML needs it; `sort` normalises a list that
has already drifted and drops an exact duplicate; `check` reports one that is not sorted and exits
non-zero, which is the gate for a hand edit. Everything else in the file — comments, blank lines,
the keys around the lists — is left byte for byte as it was, and a run that changes nothing does not
write the file at all.

## The glossary

```bash
blong-dev glossary add adapter --definition "A component that exposes an external system as a high-level handler API and hides the protocol it speaks. See [adapter](./adapter.md)."
blong-dev glossary list
blong-dev glossary show adapter
blong-dev glossary check                             # non-zero on an unsorted entry or a dead link
```

The [glossary](../concepts/glossary.md) is the repository's vocabulary: one term, one sentence, one
link to the page that explains it. A hand edit gets two things wrong — where the term belongs in an
alphabetical list, and how long a "short" definition may grow — so `glossary` owns both. `add`
inserts the term in sorted position and wraps the sentence to the repository width, replacing the
definition when the term is already present; `list` and `show` read it back, with `--json` for a
caller. `check` is the gate: it fails on a repeated or unsorted term, a definition over forty words,
a paragraph inside the managed region that is not an entry, a missing marker pair, or a link that
points at a file which does not exist. The region it owns is delimited by `<!-- BEGIN GLOSSARY -->`
and `<!-- END GLOSSARY -->`, so the intro above it is never touched.

## The proxy: curl cannot speak MLE

The gateway's RPC endpoint is encrypted end to end, which is a good property and a bad development
loop. `blong-dev proxy` sits between plain HTTP and that endpoint: it performs the MLE handshake on
startup, optionally logs in, then forwards each request encrypted and returns the decrypted result
as plain JSON.

```bash
# A server the shared file describes (see the next section)
blong-dev proxy --server local --port 8099

# Pre-authenticated: log in on startup (or from MLE_USERNAME / MLE_PASSWORD)
blong-dev proxy --port 8099 --target http://localhost:8080 \
    --username testAdmin --password testPassword

# Manual login: the handshake happens through the proxy
blong-dev proxy --port 8099 --target http://localhost:8080 --no-login
curl -s -X POST http://localhost:8099/login/token/create \
     -H 'content-type: application/json' -d '{}'
```

The method comes from the path (`/rpc/gateway/bundle/find` → `gateway.bundle.find`) or from a dotted
`method` in the body, so anything that can send HTTP can now call the gateway:

```bash
curl -s -X POST http://localhost:8099/gateway/bundle/find \
     -H 'content-type: application/json' -d '{"params":{"paging":{}}}'
```

## One call, without the loop

A single call does not need a server in front of it. `blong-dev call` performs the same MLE session
as the proxy and prints the result instead of forwarding it:

```bash
blong-dev call chat.prompt.ask '{conversationId: C0ABCDEF, kind: text, text: Which one?}'
blong-dev call access.user.find '{paging: {}}' --payload.paging.pageSize=10
blong-dev call chatPromptAsk --payload.text='Which one?' --dry-run
```

The payload is JSON or YAML — a JSON document is read as JSON, anything else as YAML, so a
hand-written `{platform: slack}` needs no quoted keys and a generated payload keeps its numbers.
`--payload.<path>=<value>` sets or overrides one property at a dotted path and its value keeps its
JSON type (`10` is a number, `true` a boolean), which is what makes a paging argument reach the
server as a number rather than a string. `--dry-run` prints the method, the server, the config file
it came from and the payload it would send, and touches no network — the first thing to reach for
when a call goes somewhere unexpected.

Both commands read one file, `.blong_callrc`, found upwards from the working directory and
gitignored because it holds a credential:

```yaml
server:
    local: {url: 'http://localhost:8080', username: testAdmin, password: testPassword}
    chat: {url: 'https://chat.example', username: testAdmin, password: testPassword}
route: # method prefix → server alias; the longest match wins, an exact name beats a prefix
    chat: chat
    access: local
    core: chat # memory ids come from core.counter.next
default: {server: chat} # a method no route covers
payload: # what a method starts from, by prefix or by exact name
    chat: {platform: slack, account: blong-bot}
plain: # routes a realm serves without auth (`auth: false`): their params travel as JSON
    - demo.public
```

The resolution order is a flag, the file, the environment: `--server`/`--target`/`--username`/
`--password` override the file, the file falls back to `MLE_USERNAME`/`MLE_PASSWORD`, and a method
with no route falls to `default.server`, then to the file's `target`, then to the one server the
file declares. A call that cannot tell says so and names the servers it could have picked, rather
than guessing.

The memory tool needs a route to `core.counter.next` — every memory id is reserved through it — and
a credential holding `Agent CLI` or `Admin`. The file is found upward from the working directory and
is gitignored, so a workspace inherits the one above it unless it carries its own:

```yaml
# /var/lib/blong/.blong_callrc — the file above the workspaces, gitignored
server:
    chat:
        url: 'https://chat.feasible.one'
        username: blong-dev # holds `Agent CLI`
        password: '${open('v1.…')}' # or a plain development credential
route:
    chat.: chat
    core.: chat # `core.counter.next` reaches the shared counter
```

A workspace whose `.blong_callrc` cannot resolve that route refuses a memory write and says which
route is missing and where it looked for the file.

A credential may be sealed in the file — either form `blong-kustomize secret seal` writes, the
authenticated `${open('v1.…')}` envelope and the earlier `${decrypt('…')}` — and both commands open
it with `BLONG_MASTER_KEY`, the same renderer the loader applies to a deployment's configuration
([the master key](configuration.md#the-master-key)). The file is read with `yaml` rather than
through `blong-config`, which depends on this package and would close a build cycle; the readers for
the two forms live beside that read, because `blong-lib`, which owns them, depends on this package
too. A sealed value with no key, a key that is not 64 hex characters, ciphertext that is not hex, or
an envelope sealed with another key is an error naming the path — plus both fingerprints for that
last one: a template sent as a password is a login the gateway rejects with no clue why.

`plain` exists because the gateway decodes MLE only on a route that requires auth: an encrypted body
on a public route arrives at the handler as an opaque string, and the validation failure then blames
the caller for properties the payload carried (@@F-710). A method listed there is sent as JSON
instead, with the session's bearer token when one was obtained — `--plain` forces it for one call.
The list is the exception, not the rule: a realm whose routes all require auth needs nothing here,
and a route that answers for itself is worth revisiting rather than listing.

Two things `call` deliberately does not do: it does not hold business logic (the orchestrators and
adapters do, and the CLI is only a way in, like the gateway), and it does not load a realm into the
process — calling a loaded suite in-process is a separate extension (@@T-627).

## Traces and logs

```bash
blong-dev trace .playwright/results/my-test/trace.zip
blong-dev log --level error --name gateway --limit 20
blong-dev log 01J8Z6…            # one entry, as JSON
```

A Playwright trace is a zip of JSON lines, and a failed test often captures no screenshot, so
`trace` prints the action timeline, the requests that failed and a console count. It reads every
numbered `*-trace.trace` chunk rather than the first one, because a run long enough to split its
trace keeps the interesting events in the later chunks.

`log` reads the entries the `pino-cacache` transport wrote to disk (default `~/.blong/log-cache`,
`$BLONG_LOG_CACHE` to move it), which is what makes a log line from a run that has already finished
recoverable. It filters by level, service name, trace id, method or free text, and a ULID prints one
entry in full.

## Discovery summary and conformance problems

Every process emits one `discovery.summary` record from `Registry.start`, naming the realms, layers
(including the skipped ones and their reasons), ports and conformance problems it found. Each
problem is warned once as `conformance.problem`, then the process fails once with an aggregate error
listing the whole set; a `wip` problem survives only under `dev`. Read them with:

```bash
blong-dev log --search discovery.summary
blong-dev log --search conformance.problem
blong-dev call kukum.tree.find '{}'
curl http://127.0.0.1:8080/api/sys/discovery   # under the debug intent
```

The same report is `Registry.describe().discovery`; `kukum audit check --target=<package>` is the
whole-tree gate a developer or CI runs on disk.

## The development database

```bash
blong-dev sql "SELECT * FROM access_role"
blong-dev sql "SELECT 1" --output json
```

`sql` opens a MySQL connection from `.blong_devrc` (found in the current directory or its parents,
or in the home directory; the key defaults to `srv.db.knex.connection`) and falls back to the
development defaults, deriving the database name as `<suite>-<user>` when none is configured.
Multiple statements separated by `;` run in one round trip. `--output json` exists for the non-TTY
case, which is what makes the command usable from an agent as well as from a terminal.

## A login without a gateway

```bash
blong-dev user add admin --password change-me --role Admin
blong-dev user passwd admin --password another-one
blong-dev user add admin --password change-me --role Admin,Manager --update --database blong-sport
blong-dev user list --database blong-sport
```

A deployment has no session to call `access.user.add` with, and often no reachable gateway at all,
so `user add` writes the rows itself in one transaction: the `core_resource` that carries the login
name, the `access_user` row, the password credential, the `hasRole` edges and the
`access_pathRefresh()` call that materializes the permission paths. It then reads back whether the
granted roles reach the `accessLogin` action and prints the verdict, because a login can fail on any
one of those away from the record that is missing it: a wrong name answers "User not found", a
missing role answers "User is not allowed to log in".

The login name is the resource name — `access_user` holds no user name at all — so `add admin`
creates a login called `admin`, while the New user screen names the resource after the email address
it submits. `--password` is the new user's secret and `--db-password` the database's; everything
else resolves as `blong-dev sql` does, so pointing the command at a deployed database is a matter of
`--database`.

`passwd` rotates a password the way the realm's own `access.profile.password.change` does — the
stored rows are deactivated and a new active one is inserted, so the previous secret stops working
the moment it commits. It exists because a deployment may reach no page that changes a password, and
a forgotten one would otherwise have no route back in. The active `access.policy` decides the digest
parameters and the minimum length: a shorter secret only warns, `--strict` refuses it and `--force`
silences the warning, because a throwaway bootstrap password is a deliberate act and the policy
governs the page rather than the row.

## Docs and memory

```bash
blong-dev docs list            # the register of generated artefacts
blong-dev docs check           # regenerate, compare, restore — non-zero when stale
blong-dev docs verify          # build/serve the site and load every page in Chromium
blong-dev memory add friction --title "…" --area core/blong-browser --body "…"
blong-dev memory add decision --title "…" --area core/blong-browser --plan agent
blong-dev memory search "why do agents edit memory files by hand"
blong-dev memory check
```

`docs` reads `docs/blong/docs-artifacts.json`, the register of everything in the documentation site
that is generated rather than written. `check` snapshots the destinations, runs the generators and
restores them, so a stale diagram is a non-zero exit rather than a silent difference in review;
`verify` starts its own static server (a Docusaurus build does not resolve absolute asset paths over
`file://`), loads every page and every blog post in Chromium, and reports the diagrams and images it
expected against those that rendered.

`memory` is the writer and validator of the agent memory files: it owns the identifiers, the section
an entry belongs to, the wrapping and the per-entry digest, and `check` is the gate — it is wired
into the staged-file lint, so a malformed memory file fails a commit rather than a review comment.
Every write also pushes the entry it touched into a local Hindsight index, which is what
`memory search` reads; the markdown stays the source of truth, so an unreachable server costs a
warning and `memory index --semantic --plan <slug> --missing` repairs a write that missed the bank.
`--plan <file|slug>` on a decision or a friction lists it in the plan's `## Decisions and frictions`
section, which is how a choice taken while the work runs becomes visible on the board;
`memory close` and `plan sync` keep those lines current. See the
[memory pattern](./memory#searching-by-meaning) for the settings and the backfill.

## Plans

```bash
blong-dev plan check agent            # parse the work breakdown; report what would not create
blong-dev plan tasks agent --apply    # one todo per task and one decision per decision, linked
blong-dev plan init agent --repo feasibleone/blong --invite U123   # publish, and claim for this host
blong-dev plan claim agent            # take a plan published earlier, before working it
blong-dev plan claim <issue-url>      # …or rebuild it here from its issue, and claim it
blong-dev plan status agent           # done / open, per area, with the issue and channel links
blong-dev plan sync agent             # tick, align titles and links, republish the issue
blong-dev plan sync agent --channel    # also re-apply the channel's topic (the issue link)
blong-dev plan release agent          # finished or suspended: let another host take it
blong-dev plan release 296 --remove   # …and drop the local plan.md; the issue is the record
```

A plan is a board, not a document: the work breakdown is `- [ ] <title> · area: <area>` with the
detail indented below it, and `plan tasks` is what moves that detail into memory and leaves the
title and a reference behind. The decisions the plan takes are listed the same way one level up —
`- <title> · area: <area>` under `### Decisions this plan takes` — and become `D-` entries in the
same run, because a planning decision a comment cannot cite is a decision nobody can follow. The
reference is a markdown link to the entry
(`[@@T-531](../../realm/x/.github/memory/todo.md#t-531--…)`), so the board is navigable in the
editor and the issue published from it rewrites the same link to a github.com URL. `memory close`
then ticks the box through that token, and `plan init` mirrors the plan into an issue and opens a
private Slack channel whose id, and whose link, it records. See the
[plan tracking pattern](./planning).

**A plan belongs to one host at a time.** Its folder is gitignored, so it exists on the machine that
created it and nowhere else, and two hosts working one plan would edit two memory trees that never
meet. `plan init` therefore claims the plan for the host that publishes it, `plan claim` takes one
published earlier, and every verb that writes — `tasks --apply`, `sync`, `adopt`, `init` — refuses a
plan another host holds. The claim is in the front matter and, because that is the only place two
checkouts can see each other, in the issue itself: the mirrored header names the host, a marker the
tool reads back sits under it, and the `plan-claimed` and `plan-host:<name>` labels make the state
visible in the issue list. `plan release` clears all of it when the work is finished or suspended,
and `release --remove` deletes the local `plan.md` — keeping the folder and its support files — once
the issue is the record a reader needs. Either verb takes the plan folder or the published issue
number: a host that claimed from the issue never saw a folder, and the number is what it still has.

The issue carries the plan's front matter as well, in an HTML comment under the header, so a rebuild
from the board is not a fresh plan: the approval and close dates, the Slack channel and a `closed`
status are read back from there, and a reader of the issue never sees them. Every republish writes
the block, and an issue published before it existed rebuilds from defaults and says so.

## Why agents and people use the same commands

The reason this is one CLI rather than a set of convenience scripts is that the development loop and
the agent loop have the same shape. An agent asked to fix a failing test needs the same four things
a person needs: the test's output, the persisted log, the query against the development database,
and the memory file that records what was learned. When those are commands, both callers can run
them — and the repositories' own instructions say so, pointing agents at `blong-dev memory`,
`blong-dev sql`, `blong-dev cspell` and `blong-dev lint` by name.

Two small conventions keep that honest. Anything with output gets a machine mode (`--output json`,
`list --json`) beside its human one. And anything that would otherwise be a one-off shell
incantation becomes a command, so it can be tested and documented.

## See also

- [The log](log.md) and [the log viewer](log.md) — what `log` reads.
- [Playwright](playwright.md) — the suite `playwright` runs and `trace` explains.
- [Memory](memory.md) — the format `memory` writes.
- [Plan tracking](planning.md) — the grammar `plan` parses and the board it maintains.
- [Glossary](../concepts/glossary.md) — the vocabulary `glossary` maintains.
- [Integration tests in CI](test-int.md) — what `report` and `ci-report` produce.
