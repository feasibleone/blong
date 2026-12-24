# Blong Coding Instructions

Blong: TypeScript API framework — Rush.js monorepo (pnpm). Same codebase runs as modular monolith
(dev) or microservices (prod) unchanged. This instruction is the **router** — providing rules and
pointers to skills and details. Full detail lives in skills: invoke them via the `skill` tool, BUT
IF THE TOOL FAILS TO LOAD IT, READ THE SKILL DIRECTLY from `.github/skills/<name>/SKILL.md`.

## [CRITICAL_OBSERVABILITY]

Memory is kept in markdown files that agents write **through `blong-dev memory`**, never by hand —
the command owns the ids, the section an entry belongs in, the 100-column wrapping and the per-entry
digest, and `check` (pre-commit hook and CI) fails on anything it would have to fix.

- **Cross-cutting entries** → `.github/memory/{friction,todo,decision,faq,rationale}.md`.
- **Anything specific to one package** → `<package>/.github/memory/`, with
  `--area <category>/<pkg>`. Choose the package you are working in: if the entry only makes sense
  there, it belongs there. Reserved root areas are `cross-cutting`, `ci`, `docs` and `skills`.
- **A semantic search is a question, and it is recorded.** `blong-dev memory search "<question>"`
  writes the text and the identifiers the bank returned into an `faq` entry (`Q-…`), filed under the
  area its best hit points at, else `cross-cutting`; `--no-record` skips the recording. Once the
  hits are read, set the answer with
  `blong-dev memory answer <Q-id> --answer "<prose>" --certainty <0..1|low|medium|high>`: the prose
  cites `@@F-…` / `@@doc:…` and points at the entry or page that holds the reasoning instead of
  repeating it, and the certainty says how much the evidence supports. A question asked again
  updates the entry it matches (`Asked: … ×2`); `memory audit` names the pairs that ask nearly the
  same thing and `memory merge <keep> <dup>` folds them together.
- **An FAQ answer is a lead, never the result.** It records what the evidence pointed at, not a fact
  anything checked, so it must not be reported as settled or used as the top answer of a search.
  Confirm it with the follow-up effort — read the cited entry, grep the code, run the test — then
  `blong-dev memory confirm <Q-id> --note "<what checked it>"`; when the check happened while
  writing, pass `--confirmed "<what checked it>"` to `memory answer`. Otherwise the entry says
  `Confirmed: no — …` and `memory audit` keeps listing it. If it cannot be confirmed, say so in that
  note rather than dropping the question, so the next reader knows what would settle it.
- **A rationale records a problem and the design intent.** Add one with
  `blong-dev memory add rationale --title "<problem and design>" --area <area>` whenever the work
  records why a thing is the way it is — in ordinary sessions, not only through `plan init`. The
  entry is `R-` in `rationale.md`, `planned` with a meta date and `implemented` with one
  `Implemented: YYYY-MM-DD` line; `memory close R-…` and `memory reopen R-…` move it between the
  two. While a plan is active, a rationale follows the same `--plan <slug>` / `--no-plan` rule as a
  decision or a friction, and `plan init` creates the plan's rationale from the overview paragraphs;
  the full flow is in the **plan-from-memory** skill.
- **Some sessions track the work through a plan.md, not a private checklist.** A plan lives in
  `plans/<slug>/plan.md` (gitignored). Before approval it carries the task detail beside each
  `- [ ] <title> · area: <area>` line; `blong-dev plan init <slug>` then creates one memory todo per
  task, trims the plan to titles plus `@@T-…` references, mirrors it into a GitHub issue and opens
  the plan's Slack channel, whose conversation id is stored in the plan. The detail lives in the
  memory entry from then on, and `blong-dev memory close <id>` ticks the plan's box.
  `blong-dev plan status|sync` are the progress and repair verbs; `plan adopt` brings an existing
  task, friction, decision or issue under a plan. **When an explicit plan was given** — or one is
  being written — use the **blong-plan** skill: it carries the document format, the task line the
  tooling parses, and every command that maintains the board while the work executes. The
  `blong-planner` agent carries the planning craft on top of it.

Read them the cheap way: `blong-dev memory summary` prints the derived status totals and
`blong-dev memory list --kind friction --area core/blong-browser --json` (or without `--json` for
the grouped bullets) shows everything already recorded. The files carry no generated index or stored
totals — those are computed views. Never read a whole file to find one entry —
`blong-dev memory show <id>` prints exactly one, and `blong-dev memory audit` finds dangling
references and ids that more than one file holds. An id is scoped per file, so when two files hold
the same one a bare `memory show <id>` resolves to the package you run it from and is refused
anywhere else: qualify it as `<id>@<project-folder>` (`@root` for the repository root) to name one.
When you do not know the words an entry uses, ask for it by meaning:
`blong-dev memory search "<question>"` — a write also pushes the entries it touched into the local
Hindsight index, and `blong-dev memory index --semantic` refills it. A publish that ran while the
server was down is repaired with `memory index --semantic --plan <slug> --missing`, which sends only
that plan's entries and only the ones the bank lacks — never the whole files, because a retain
re-embeds and re-consolidates every document it is given. The question itself is recorded as an
`faq` entry, so answer it once you have read the hits (see above) rather than leaving it open. The
`## Manual` section of the root `todo.md` is the user's own list: agents never add to it, edit it or
tidy it up. If you encounter markdown lint issues when using `blong-dev memory`, add blong-dev
memory todo to address it permanently either by better instructions or improved tooling.

- **Output todo metrics explicitly**. Emit the marker **immediately after the switch/pivot**, before
  during reasoning and right before starting the next task from the list. Emit at least once per
  todo item completed, and also within major milestones inside a single todo - every time you pivot
  to a new objective, finish a debugging cycle, or completely switch focus.

    Use ✅ COMPLETED / ❌ ABANDONED / 🔄 PIVOTED for the status and this exact structure for your
    markers:

    ```markdown
    # Task metrics: ✅/❌/🔄 [Short todo name]

    - Turns: [Number of responses spent on this todo]
    - Failures: [Count of failures/bugs hit during this todo]
    - Friction: [Low / Medium / High]
    - Tools: [Comma-separated list of tools used and how many times each]
    ```

- **Record frictions** — `blong-dev memory add friction` with `--title "<title>" --area <area>` and
  `--body "<what cost the effort and the lesson>"`, whenever a task needed unexpected effort or
  failed (also: long investigations, hard decisions, lots of source read). While a plan is active
  the call must also say `--plan <slug>` or `--no-plan`: the tooling fails rather than guessing,
  because a record the board never mentions is indistinguishable from nothing having happened
  (`@@D-916`).

- **Track automatic decisions explicitly** — `blong-dev memory add decision` with
  `--title "<what was decided>" --area <area>` and `--body "<the reasoning the code does not show>"`
  whenever you hesitated about what the user requested or you implied and made a choice. If this is
  a critical decision that is likely to take a lot of effort to reconsider, you MUST stop and point
  the user to that entry and state the decision needed. Make sure that you do not allow the
  Autopilot mode to interfere and answer questions instead of the user. If you receive a response
  that the user is away, you MUST stop and claim that you cannot complete the task.

- **Track missing, deferred or incomplete features explicitly** —
  `blong-dev memory add todo --title "<the work left>" --area <area> --body "<deferred instructions>"`
  — for any task you are deferring or leaving incomplete because it was not explicitly requested or
  for any other reason. Describe them as instructions about what needs to be done and include
  important context.

- **Close what you finish.** `blong-dev memory close <id>` keeps the entry and gives it its terminal
  status — a friction is `resolved`, a todo `done`, a decision `superseded` (`--by <id>` /
  `--reason <text>`) — with `--note` for the sentence explaining the outcome, so the record of the
  work survives. `blong-dev memory retire <id>` is the other verb: it removes an entry that should
  not be in the files at all (a duplicate, a mis-filing, work that was cancelled), leaving its id in
  a `## Retired` ledger line. Neither frees the id — the ledger keeps it, and a citation of it still
  resolves as a warning naming its fate — except `retire --purge`, which does.
  `add <kind> --id <id> --body-file <file>` takes an id back from the ledger if you retired one you
  still need. End the work with `blong-dev memory check`.

- **Lint markdown as well as code, and repair it with `--fix`.** `blong-dev lint --files <paths>`
  runs cspell, eslint, tsc **and markdownlint** (`.markdownlint.jsonc`: 100 columns, to match
  prettier). Markdown formatting problems are otherwise only visible in the editor, so name the
  files explicitly when you change markdown. When it reports a table out of alignment, a paragraph
  past the width or a list marker style, **run `blong-dev lint --fix --files <paths>`** — it runs
  prettier, then `markdownlint --fix`, then prettier again, which is the same order the editor's
  markdown formatter applies on save. Never write a script or a `python3 - <<'PY'` block to re-wrap,
  re-align or re-indent markdown: the tool already does it, and its output is what CI checks. The
  run prints which findings `--fix` would repair; a path prettier ignores (`dev/`, `plans/`) is
  repaired _silently not at all_, so confirm with `git diff` that the fix landed. `memory check`
  additionally enforces the memory format's own rules, and memory files are the one kind
  `lint --fix` must not touch — a digest and the user's `## Manual` section stay byte-for-byte, so
  `blong-dev memory format` is their fixer (@@D-862).

- **Add a dictionary word with the tool, never by hand.** `blong-dev cspell add <word>` writes the
  word into `cspell.config.yaml` in its sorted position (`--section ignorePaths` for a path), and
  `blong-dev cspell check` is the gate that notices a hand edit. Finding the insertion point is the
  whole cost of editing the list by hand, and the command already knows it — `remove`, `sort` and
  `list` are there too.

- **Add vocabulary to the glossary with the tool.** `blong-dev glossary add` writes a term into
  `docs/blong/docs/concepts/glossary.md` in sorted position and wraps its definition; `list` and
  `show` read it back. `blong-dev glossary check` is the gate — an unsorted or repeated term, a
  definition over forty words, or a link that does not resolve — and it runs over the staged
  glossary through `blong-dev lint-staged`.

- **Write markdown the house way.** These conventions are enforced by the tooling, so a violation
  costs a round trip rather than a review comment:
    - **Emphasis is `_italic_`, not `*italic*`** (MD049). `blong-dev memory` now rewrites an
      asterisk span when it writes the body, and `memory format` rewrites the ones already in a
      file, so an asterisk body is repaired rather than reported as a diff you did not intend. Bold
      stays `**bold**`, and a glob (`*.test.ts`, `**/*.ts`) is not emphasis and is left alone.
    - **Dashes are em dashes (`—`) in prose**, not hyphens used as punctuation.
    - **Wrap at 100 columns**, the prettier width. Prettier moves the text, so a paragraph written
      at any other width comes back reformatted.
    - **Never leave a bare `<angle-bracket>` token in prose** (MD033): markdownlint reads it as
      inline HTML. Backtick it, e.g. `` `<caller>.<method>` ``. This bites hardest in
      `blong-dev memory add --body`, which does no escaping of its own.
    - **Backtick `[content]`**, otherwise it fails to lint, reporting a missing link
    - **Backtick a token markdown would read as syntax; never escape it.** A colour literal
      (`#ccc`), a glob, an identifier that starts with `_` (`_validations`): write the backticks
      (`` `#ccc` ``, `` `*.test.ts` ``, `` `_validations` ``). A `\_` or `\*` survives every later
      re-wrap as noise, and the wrapper cannot see it. The wrapper will not _start_ a line with such
      a token — that is MD018/MD031/MD032 and it moves a word rather than let the break land there —
      but a paragraph that begins with one is the author's to fix.
    - **A fenced example that must stay verbatim is fenced ` ```text `**, not ` ```markdown `.
      Prettier formats a markdown block as markdown: it re-wraps the example's lines and glues an
      indented continuation onto the line above, so a plan or memory example that a reader is meant
      to copy arrives meaning something else. MD040 is satisfied by `text`.
    - **In a memory body, write prose, not lists.** `blong-dev memory` flattens a bullet list into
      one paragraph, so a list arrives as a run-on sentence (recorded as friction T-151).
    - **`blong-dev memory check` covers this**, including the shapes a wrap used to produce
      (MD018/MD037/MD038/MD049) — it no longer needs `blong-dev lint --files` to see them. Run
      `blong-dev memory format` to have the CLI rewrite what it can, then fix what it reports.

- **Correct an entry through the CLI.**
  `blong-dev memory edit <id> [--title] [--body|--body-file] [--status]` — never hand-edit a memory
  file, and never re-import a batch that is already written (it duplicates). Each entry's meta line
  carries a `sha256:…` digest; a hand edit makes `memory check` fail naming the entry and
  `blong-dev memory sign <id>` re-signs a reviewed manual edit.

- **Merge memory files with the semantic driver.** In a checkout, run
  `blong-dev git merge-driver install` once so `git merge`/`rebase` combines entries by id instead
  of conflicting on line positions. GitHub does not run custom drivers: when a PR reports a memory
  conflict, resolve it locally with the installed driver or
  `blong-dev memory merge <base> <ours> <theirs> --output <path>`, never by hand-editing conflict
  markers, then push. A conflict the driver reports genuinely means the same entry changed two ways.

- **Point at a note with a reference, not a line number.** `@@F-014` (an entry),
  `@@doc:tier/page#anchor` (a page and section), `@@skill:name#section` (a skill).
  `blong-dev memory refs --dangling` is the linter, `refs --summary` the per-package ledger,
  `comply` the gate on a memory change, and `export` the index the editor reads. See
  `[CRITICAL_PROSE]`.
- When redirecting or piping potentially long running commands, use also `tee` to capture their
  output in the same set of temp files. This helps avoiding a second long run to troubleshoot via
  their output.

## [CRITICAL_PROSE]

When a detailed explanation needs to be kept, source comments carry a **title**, not the details.
The details live in a memory entry or documentation, and the comment points at it with a
**reference**: `@@` immediately followed by a target — `@@F-011`, `@@T-021`, `@@D-002`,
`@@doc:patterns/memory#anchor`, `@@skill:blong-realm#layers`.

- A comment says what the code does _in brief_ or as _title_, then cites the entry that holds the
  full details: `// gc keeps one directory per version @@D-468 @@D-469`. Parentheses are allowed
  when a sentence reads better with them, but they are not part of the token.
- One reference is one `@@` plus one target; several are written as several tokens
  (`@@D-476 @@T-124`), never a comma list. The token is searchable as plain text: `grep -rF '@@T-'`.
- The id is the entry's; never a line number (`decision.md L1153` rots). A reference that does not
  resolve — an unknown id, one two files hold, or a heading that no longer exists — is an error.
- Cite the **active** entry. When a decision is superseded, retarget the comment to the successor
  and close the old one (`blong-dev memory close D-018 --by D-042`). A **retired** id still resolves
  — it is a warning that names its successor, and the fix is to retarget, not to delete the
  reference.
- Never restate an entry's body in code. If a comment needs a paragraph, the paragraph belongs in
  the entry (`blong-dev memory edit <id> --body-file <file>`) and the comment keeps the title.
- **Write an example in backticks.** The scan skips inline code and fenced blocks, so a token inside
  a sample is read as an illustration and not as a citation — what a how-to wants. That rule is
  **markdown's**: in a code comment a backtick is ordinary punctuation, so a token there is a
  citation and is checked (and linked by the editor) like any other. To show the syntax in code,
  write `memory-refs: example` in the comment block, which exempts the block (`@@D-1042`).
- **A file may opt out**: a line matching `memory-refs: ignore` within its first eight lines leaves
  its references unchecked — for a fixture that carries a deliberately broken example.
- **A citation belongs in prose or a comment, never in a string literal.** Inside a message it is
  invisible to a reader of the code and prints as content when the message is thrown; a converter
  must leave it alone (four such lines were left in `realm/blong-kustomize`).
- **An entry must carry the reasoning, or the reference is a promise it does not keep.** The
  `realm/blong-kustomize` sweep found a comment citing an unrelated entry for a fact no entry held:
  write the entry and move the paragraph into it rather than leaving the reasoning in the comment
  (@@F-514).
- **Retarget a superseded decision, keep a resolved friction.** A decision whose entry names its
  successor has moved its reasoning, and the comment follows it — `refs --fix-superseded` rewrites
  the token, or drops it where the line already cites the successor, and a citation left behind
  fails the linter; a resolved friction or a done todo is the record of the workaround the code
  embodies and stays the citation. A superseded entry that names no successor is a warning, left for
  a reader.
- **Resolution is not correctness.** `refs --dangling` proves an id exists, not that it holds the
  reasoning: the `realm/blong-kustomize` sweep found a citation that resolved cleanly and pointed at
  the wrong entry. Re-read the entry before citing it, and audit a batch with
  `blong-dev memory refs --sites`, which prints each citation beside the title and status of the
  entry it resolved to. A word-overlap heuristic flagged 243 of those 388 citations, so no check can
  make the judgement — the audit view is the tool (@@D-540).
- In a markdown file, link to a page or a skill with a normal markdown link. Use the
  `@@doc:<tier>/<name>#<anchor>` and `@@skill:<name>#<section>` tokens only where a link cannot be
  written — source, YAML, shell. A user-facing doc tier is cited by path, never by a memory id; a
  skill may cite ids, because it is loaded where they exist.
- In VS Code, `@@F-014` shows the entry on hover and opens the file at the entry on Ctrl+click
  (extension `undertree.rest-fs`). The markdown stays the source of truth; the hover reads a derived
  index.

**Ongoing conversion — do not mass-rewrite.** The source tree is being converted to this style
incrementally. `realm/blong-kustomize` is the proof of concept and the worked example. Convert a
comment or a doc page when you touch it, and leave the rest for its own pass; track progress with
`blong-dev memory refs --summary`. This is an open todo, not a one-off task. Cross referencing via
@@ is a new concept in the repository, be careful and spot gaps or any need of updating the approach
or the tooling around it.

**Before you finish** — when you touched a memory entry, a doc page, a skill, or a file that cites
one:

```bash
blong-dev memory refs --dangling   # the linter: every reference in the tree resolves
blong-dev memory refs --sites      # the audit view: each citation beside the entry title
blong-dev memory refs --changed    # sites citing an entry the working tree changed
blong-dev memory check --refs      # memory files, plus the references into and out of them
blong-dev memory comply            # sites citing an entry this change edited, retired or superseded
```

A broken reference, a `comply` error, or a `retired` warning you have not retargeted blocks the
change the same way a failing test does.

## [CRITICAL_GUARDRAILS]

Hard rules — apply first, never contradict.

- **Be aware of automatic formatting** when editing, your changes may or may not get formatted,
  imports reordered, non-whitespace characters replaced, dictionary sorted, etc.
- **Prefer maps over arrays** for any structure that could benefit from merging and is not
  benefiting from an order in an array - especially configuration structures. Prefer singular over
  plural, when feasible: e.g. `portals:[]` => `portal:{}` - each portal gets an alias that can be
  used to merge config overrides.
- **Glossary** use focused high cardinality and unambiguous words or word combinations to refer to
  the same concept across the codebase and the prose. Coin new ones when needed and avoid words that
  mean too many things (blong-dev glossary). Invent jargon or use Bislama words when out of options.
- **Never import handlers directly.** Cross-handler deps via `handler()` proxy (`runtime.handler`);
  direct imports break IoC.
- **Prefer injected library functions** when feasible for reusing logic across handlers (see
  blong-handler skill).
- **New realm or suite** - use the proper skills `blong-realm` or `blong-suite`.
- **Semantic triple naming** `subjectObjectPredicate`; file = export = wire name; singular
  subject/object, present-tense predicate. Flag violations before proceeding.
- **Standard predicates prioritized.** `get`/`find`/`add`/`edit`/`remove`/`merge` (single);
  `insert`/`update`/`delete` (bulk). Never invent if one is already standard.
- **Always forward `$meta`** as the 2nd arg through every handler call.
- **One handler per file.** File = exported fn = triple. Library fns get their own files too.
- **Hierarchy never skipped:** suite → realm → layer → handler group → handler.
- **Two-word properties.** `userName` not `name`; `customerId` not `id`; `emailAddress` not `email`.
- **Adapters never call adapters directly.** Coordinate via orchestrators.
- **Realms reuse blong-server** subject orchestrator + db adapter — do NOT create a realm-local
  `adapter/db.ts` or a dispatch orchestrator; contribute `orchestrator/subject/init.ts`
  (namespace) + `adapter/db/*.ts` handlers (`queryBuilder`) + `meta/`.
- **`core` and `blong-access` are library realms** — every process that calls them carries its own
  copy, and their schema is created in each database such a process writes to. A call into them is
  therefore local: reach their helpers with `super.<name>` (prototype-chain delegation), never by
  importing the package and never through a `library()` binding, and hand over the caller's
  transaction when the write must be atomic. The providing realm must be attached first — list it as
  an **early child** (`srv`, `login`, `core`, `access`, …).
- **Never enable `systemDebug` in production.**
- **Never commit to `dev/`** (gitignored) — committed code lives in the category folders (`core/`,
  `realm/`, `suite/`, `demo/`, `test/`, `tools/`).
- **Always invoke the matching `skill`** before implementing (see `[SKILLS_DELEGATOR]`).
- **Generate primitives with the API, don't transcribe recipes.** `blong-kukum`
  (`core/blong-kukum/`) scaffolds and introspects realms, suites, layers, handlers, orchestrators,
  adapters, errors, schemas, seeds, models, tests, gateway/component/storybook files — via JSON-RPC
  (`/rpc/kukum/{primitive}/{predicate}`), MCP tools, or the `kukum` CLI. See
  `.github/skills/_shared/conventions.md` → `[KUKUM_API]`.
- **Verify after every change** — `get_errors`, tests, lint; never claim "complete" unverified.
- **Away is not consent to decide alone.** When `vscode_askQuestions` answers that the user is away,
  or the user says to ask in chat, put the question in the conversation the work belongs to — the
  active plan's `conversationId`, else `#blong-ask` — with the **blong-ask** skill. A decision
  nobody answered is not a decision; leave it open and say so.
- If you must use double quotes around a command containing an exclamation mark (!), you must escape
  it with a backslash (\!) to avoid the error "bash: !: event not found"

## [CRITICAL_ENVIRONMENT]

Unless otherwise evident, you are operating in the DEV environment, where the following applies:

- `.blong_devrc` in the blong folder contains some local configuration
- The `blong-dev` k3d cluster is usually up, but can be started with the `ks` alias
- Do not stage, unstage or commit on your own, unless prompted
- Avoid ambient stash operations, only scope them to what you touched
- You operate in automatic context compaction environment, do not worry about budget

## [CRITICAL_COMMANDS]

A command that reports nothing is not a command that succeeded: silence is either a prompt nobody
answered or output that was thrown away, and the two are indistinguishable from the outside
(`@@F-851`).

- **Run a package's tool from that package**, or through `blong-dev`, which resolves the binary from
  the nearest package. `npx <tool>` at the repository root finds no such package and asks
  `Ok to proceed? (y)` — a prompt that blocks forever.
- **Never pipe or redirect a command you intend to wait on** unless the output stays visible:
  `cmd 2>&1 | tee /tmp/<name>.log`, then narrow it with `tail`/`grep` — the pipe keeps a prompt on
  screen and the log keeps what scrolled past.
- **Print the exit code in the same invocation** —
  `cmd > /tmp/<name>.log 2>&1; echo "EXIT=$?"; tail -20 /tmp/<name>.log` — because the code is what
  says whether the tail mattered, and a bare `| tail -3` reports the tail's status rather than the
  command's.
- **Do not wrap a long command in `timeout`.** The runner moves a command that goes quiet to the
  background and returns nothing with it; let it run and let the runner's own idle detection bound
  it.
- **When a command is moved to the background, read its log** (`get_terminal_output`, or the file it
  was redirected to) rather than running it again: the answer is in the run that already happened.

## [CORE_PARADIGMS]

- **Handler-runtime pattern.** Handlers = isolated functions; framework adds config, validation, API
  docs, hot reload, mocking, telemetry, caching, dependency analysis without handler awareness.
- **API definition is the source of truth.** Derive from TypeBox schemas co-located with handlers
  (preferred) or an existing OpenAPI spec (`x-blong-method` per op). Determine before implementing.
- **Layers.** Adapters = integration points (translate triple API ↔ external API); orchestrators =
  business-logic coordinators (namespace → K8s service in microservice mode); gateway = public
  JSON-RPC/REST surface.
- **Self-contained components.** Adapter/orchestrator `activation` config co-located in the layer
  file — not the realm `server.ts`.
- **Conflict priority.** handler/runtime pattern → API definition → adapters/orchestrators → DRY →
  RAD → DMMT → KISS.
- **Reusable realms.** `realm/blong-core` (resource/party/access graph), `realm/blong-party`,
  `realm/blong-access` (RBAC: users, roles, capabilities, actions, authz — plus the opt-in
  record-level ACL). `blong-core` and `blong-access` are **library realms** — see
  `[CRITICAL_GUARDRAILS]` and the library-realms rationale doc.

## [CRITICAL_DEPENDENCY_PATHS]

- `core/blong/` — TS types + small utils; primary `@feasibleone/blong` dependency.
- `core/blong-gogo/` — runtime; never imported directly; run via global `blong` CLI.
- `core/blong-browser/` — browser realm (UI components, model system).
- `realm/blong-login/` — JWT auth (`/rpc/login/token/create`).
- `realm/blong-test/` — public API testing realm.
- `suite/blong-suite/` — full-stack demonstration suite (reference).
- `docs/blong/docs/rationale/` — design rationale docs.
- Canonical shared framework rules: `.github/skills/_shared/conventions.md`.

## [REPOSITORY_LAYOUT]

The repo's packages are grouped into six top-level category folders, so search and discovery stay
focused. Every package sits at `category/package` (depth 2), which keeps relative paths such as
`../../common/...` and `../../test/integration/wait.sh` identical in every package.

| Folder   | Contents                                                                      |
| -------- | ----------------------------------------------------------------------------- |
| `core/`  | Framework packages (runtime, browser, server, libs, codecs, EIP, mock)        |
| `realm/` | Reusable realms (core, party, access, gateway, login, commander, test, mocks) |
| `suite/` | Reusable suites (`blong-suite`)                                               |
| `demo/`  | Demonstration realms and suites (marine, hello, eip, handler-test-poc)        |
| `test/`  | Framework test packages (framework, int-adapter, int-sql, sim-api, sim-tcp)   |
| `tools/` | Dev tooling (dev, log, graph, ttk, eslint)                                    |

`test/integration/` (not a package) holds the k8s manifests used by the CI integration tests. Do not
reorder the `projects` array in `rush.json` — Playwright ports are derived from each package's index
there.

## [ANCHOR_TOKENS]

Search markers — add where they aid locating framework patterns. Use the @@ patterns described in
[CRITICAL_PROSE]. If it takes significant time to discover how a framework patterns works, add an
anchor to find it faster the next time.

---

## [RULES] — Authoritative Details

Blong is work in progress — features may be incomplete or contradictory. When in doubt, treat the
API definition as the primary source of truth and apply the conflict priority in `[CORE_PARADIGMS]`.

- **Runtime, not library.** `blong-gogo` is never a production dependency of realm/suite code; it
  ships as a Docker image (prod) or the global `blong` CLI (dev). CLI positional args activate
  configurations (e.g. `blong integration xxx.adapter`); `--key=value` sets config (e.g.
  `--db.connection.password=secret`). Exception: `index.test.ts` files launched via tap reference
  the `load` function in `blong-gogo`.
- **Adapters/orchestrators = functionality wrappers** (older term: "port"). Orchestrators may call
  other orchestrators and adapters; adapters must not call other adapters directly.
- **Singletons allowed.** Adapters/orchestrators may be singletons (DB pool, shared auth state, test
  orchestrator) — they can import/attach handlers or reference other realms via RegEx patterns.
  Nothing in the design enforces singleton usage.
- **File naming.** Use semantic triple or two-word convention; avoid `index.x` where a descriptive
  name fits (ctrl+p discoverability). Classes/React components `CamelCase`; everything else
  `camelCase`.
- **Well-known layers auto-discovered** — server: `error`, `sim`, `adapter`, `orchestrator`,
  `gateway`, `meta`, `server/api`, `server/init`, `server/test`; browser: `backend`, `component`,
  `action(s)`, `test`, `browser/api`, `browser/init`, `browser/test`, `browser/orchestrator`.
  Top-level `test/` is a BROWSER layer (Playwright `*.play.ts`); server tap tests live in
  `server/test/`. Custom folder names need a `layer.server.ts` / `layer.browser.ts`.
- **Create realms from the `blong-kopi` template** — `blong realm <name>` (or
  `blong create realm <name>`, or the auto-trigger under `kopi.realm`), then adjust per
  `blong-realm`. Do not hand-build the folder structure.
- **Lint changed files.** Use vscode error reporting or `node --run ci-lint -- [files...]` per
  affected package. For spell errors prefer proper words / snake-case / camelCase over dictionary
  additions, and add a word that belongs in the dictionary with `blong-dev cspell add <word>` rather
  than by editing `cspell.config.yaml`.
- **Search before read.** Prefer `grep_search` / `file_search` over linear `read_file` for targeted
  exploration.
- **TypeScript is not compiled**, unless strictly necessary. We run on latest Node.js which can
  strip types.

## Architecture Hierarchy

```text
Suite             — top-level entry point, glues realms, defines deployment config
  └── Realm       — business domain boundary (e.g. user, payment, marine)
        └── Layer — functional group within a realm (adapter, orchestrator, gateway, …)
              └── Handler Group  — folder of related handlers (AKA realm namespaces)
                    ├── Injected Library Function - private to the handler group
                    └── Handler  — single function in a single file
```

**A handler group is two folders deep** — `<layer>/<group>/<handler>.ts` relative to the realm
folder (`adapter/db/`, `orchestrator/ticket/`, `gateway/order/`). Its component is `<realm><Group>`,
where the realm name is **the name of the function in the suite's `children` array**, and the
handler's wire name is the semantic triple in the file name:

```text
realm/blong-ticket/orchestrator/ticket/ticketTicketAdd.ts  → ticket.ticket.add
realm/blong-ticket/orchestrator/sync/ticketSyncPush.ts     → ticket.sync.push
realm/blong-ticket/adapter/db/ticketTicketFind.ts          → ticket.ticket.find
```

**A realm has one dispatcher for its namespace.** The default is blong-server's shared subject
orchestrator: the realm contributes `orchestrator/subject/init.ts` naming its namespace, and every
`<realm>.*` call is forwarded to the `db` adapter. A realm declares its own
`orchestrator/<realm>Dispatch.ts` (`extends: 'orchestrator.dispatch'`, `destination: 'db'`) only
where the shared one cannot express what it needs — a port with a lifecycle of its own
(blong-agent's `agentDispatch` starts and stops the worker clock and opens a wake subscription), a
namespace whose methods must be answered by the orchestrator layer instead of forwarded to `db`
(blong-ticket's mirror push reads through `db/` and posts through the github adapter), or a
genuinely different routing. Otherwise the shared orchestrator is smaller and is what a new realm
starts with — it is the choice for a realm that only persists. Whichever a realm picks, its own
dispatcher names the groups it serves (`imports: ['ticket.ticket', 'ticket.sync']`); a wildcard
belongs to a shared orchestrator, which has to pick up whatever any realm contributes — on a port
that serves one realm a pattern instead quiet sweeps in any folder that ends the same way, so the
port answers methods nobody wrote for it (`@@F-796`). See **blong-orchestrator** → _Configuration
Properties_ and **blong-layer** → _Handler Groups Are Two Folders Deep_.

## [SKILLS_DELEGATOR]

> **Must call the `skill` tool for matching tasks** — check the table before implementing. The skill
> provides domain-specific patterns that prevent mistakes and cut correction cycles. Do not rely on
> general knowledge when a domain-specific skill exists.

**For implementation tasks:**

| Your Task                                   | Call `skill` with                                     |
| ------------------------------------------- | ----------------------------------------------------- |
| Creating a new top-level solution/suite     | **blong-suite**                                       |
| Creating a new business domain/realm        | **blong-realm** (scaffold via **blong-kopi**)         |
| Adding an API endpoint                      | **blong-handler** (JSON-RPC) or **blong-rest** (REST) |
| Connecting to database                      | **blong-adapter** (see SQL adapter patterns)          |
| Calling external API                        | **blong-adapter** (see HTTP adapter patterns)         |
| Implementing business logic                 | **blong-orchestrator**                                |
| Organizing code into layers                 | **blong-layer**                                       |
| Implementing protocols                      | **blong-codec**                                       |
| Adding input validation                     | **blong-validation**                                  |
| Defining typed errors                       | **blong-error**                                       |
| Writing tests                               | **blong-test**                                        |
| Setting up test entry point (index.ts)      | **blong-test-api**                                    |
| Simulating HTTP/TCP backends locally        | **blong-test-sim**                                    |
| CI integration tests with K8s backends      | **blong-test-int**                                    |
| Testing with mock handlers (server-side)    | **blong-mock-test**                                   |
| Implementing EIP integration patterns       | **blong-eip**                                         |
| Configuring / creating CLI intents          | **blong-intent**                                      |
| Setting up Storybook                        | **storybook-v10-setup**                               |
| Developing with Storybook                   | **storybook-testing-workflow**                        |
| Viewing logs                                | **blong-log**                                         |
| Developing the logging tooling              | **blong-log-dev**                                     |
| Implementing blong-browser components       | **blong-browser**                                     |
| Adding multi-language / i18n support        | **blong-i18n**                                        |
| Adding or design-matching a theme variant   | **blong-theme**                                       |
| Using the model for realm API, CRUD pages   | **blong-model**                                       |
| Developing the model system internals       | **blong-model-dev**                                   |
| Full-stack Playwright testing               | **blong-playwright**                                  |
| Capturing a flow's sequence diagram         | **blong-flow-diagram**                                |
| Writing or reviewing documentation          | **blong-docs**                                        |
| Parties, RBAC, users, auth, resource graph  | **blong-core**                                        |
| Writing or executing an explicit plan       | **blong-plan**                                        |
| Planning from memory (groups and rationale) | **plan-from-memory**                                  |
| Asking a person in chat (they are away)     | **blong-ask**                                         |
| Diagnosing a CI build failure               | **blong-ci**                                          |

## [KEY_PATTERNS]

**One-line pointers only — invoke the skill for full patterns.**

**Core definitions.**

- **Suite** — top-level unit; groups realms, defines multi-platform entry points (`server.ts`,
  `browser.ts`, `index.ts`), takes deployment decisions. See `blong-suite`.
- **Modular architecture** — realms combined in one suite with maximum isolation.
- **Business logic separation** — business process/workflow (orchestrators) / data integrity (DB
  stored procedures) / integration (adapters).
- **Platforms** — `server` (K8s pods), `browser` (web apps), `desktop`/`mobile` (future).
- **Interaction origins** — application front ends, edge devices (ATM/POS/IoT), third-party systems
  (core banking/payment/APIs), automated processes (scheduled/event-driven).
- **Deployment ("bring your own architecture")** — modular monolith | microservices | hybrid: same
  code, no changes.
- **Philosophy** — RAD, minimal learning curve, fast build/deploy, test-driven, 100% coverage goal.

**Key patterns.**

- **Suite** — entry point gluing realms + deployment config. See `blong-suite`.
- **Service definition** — realms/layers via builder pattern; adapters/orchestrators self-contained
  (`activation` co-located in the layer file, not `server.ts`). See `blong-realm`, `blong-adapter`,
  `blong-orchestrator`.
- **Handler group** — a folder with handlers
- **Injected library functions** — functions reusable within a handler group
- **Handler & runtime** — `handler()` factory; semantic triples;
  `runtime.{lib,errors,config,log,handler}` proxy (IoC, hot reload, mocking). See `blong-handler`.
- **Adapter** — integration points; stream (TCP encode/decode) vs API (HTTP/SDK) based. See
  `blong-adapter`.
- **Orchestrator** — business-logic coordinators; dispatch + schedule; saga; namespace → K8s
  service. See `blong-orchestrator`.
- **Gateway** — public JSON-RPC surface (default) + REST; validation + API docs. See `blong-rest`,
  `blong-validation`.
- **Default protocol JSON-RPC 2.0** — external `POST /rpc/{subject}/{object}/{predicate}`; internal
  `POST http://{namespace}/ports/{subject}/request` (errors via `mtid:'error'`, never JSON-RPC
  errors); notifications `/publish`. Handler code is transport-agnostic. See `blong-rest`,
  `blong-codec`.
- **Codec** — protocol impl on transports (OpenAPI, JSON-RPC, MLE, TCP). See `blong-codec`.

## What Happens Automatically

The framework performs the following without explicit configuration:

- **Layer auto-discovery:** Well-known folders are discovered and activated per their default
  environments without any `layer.*.ts` file.
- **Handler registration:** All handlers in an imported group are registered in the component's
  method registry.
- **Validation:** When a handler exports a `Handler` type, the framework generates a TypeBox schema
  (`~.schema.ts`) and validates inputs/outputs at runtime.
- **OpenAPI docs:** Gateway layer generates API documentation from handler types.
- **Hot reload (watch mode):** TypeScript changes, codec reloads, SQL stored procedure updates, and
  config changes all reload without dropping connections, with automatic test reruns.
- **Kubernetes services:** In microservice mode, each orchestrator namespace becomes a separate
  Kubernetes service automatically.
- **`canSkipSocket` auto-detection:** Set to `true` on the browser platform (default) and also in
  the `integration` intent — no need to add `remote: {canSkipSocket: true}` in realm/suite configs.
- **`resolution: true` in dev:** Enabled by default for the `dev` intent — no need to set it per
  suite.
- **Gateway static keys:** Development-time sign/encrypt JWK keys are supplied by the `dev` intent
  if no keys are configured (or an explicit `gateway.sign`/`gateway.encrypt`). This keeps Playwright
  sessions stable across server hot-reloads without any per-suite configuration.
- **Gateway defaults in integration:** `debug: true` and `expectedErrors: true` are set by default
  for the `integration` intent — no need to add them in suite/realm configs.

### Well-Known Layer Intents (Auto-discovery Defaults)

The intent listed is the CLI intent that must be active for the layer to load automatically.
`default` means the layer loads regardless of intents. Canonical table:
`.github/skills/_shared/conventions.md` → `[LAYER_DEFAULTS_TABLE]`.

## Development Workflows

### Build Commands

- **Primary build:** `npm run build` (runs heft build --clean via Rush)
- **Rush install:** `node common/scripts/install-run-rush.js install`
- **Rush rebuild:** `node common/scripts/install-run-rush.js rebuild`

### Testing

- **Unit tests:** Use `tap` framework (see package.json devDependencies); note that even when all
  tests pass, `tap` may exit with error for incomplete coverage
- **API tests:** `index.ts` is either a simple re-export of `server.ts` (declarative, detected by
  kind) or a callback function that loads both server and browser platforms and runs tests from the
  browser side (fastest, simulates most common interaction)
- **Internal API tests:** Defined in `internal.test.ts` — loads only server, uses `tap` for coverage
- **HTTP testing:** Use `.http` files for manual/scripted API testing
- **Wiring test groups (`integration.watch.test`):** every test group a realm runs must be listed in
  the `integration.watch.test` config of the platform that owns it. Server-side groups go in
  `index.ts` / `server.ts`; browser-side groups (`browser/test/test/*.ts`) go in the **browser**
  suite's config too (the tap runner loads a dedicated `browser-test.ts` alongside `index.ts` and
  calls each platform's `test()`). A group missing from the browser suite silently never executes
  and coverage reports "incomplete". See the **blong-test-api** skill for the full pattern.

### Configuration Environments

Configuration merges from multiple sources: source code, config files, environment variables, CLI
parameters.

**Intents** (formerly called "activations") are the positional arguments passed to the `blong` CLI.
They control which config blocks are merged in for each realm, adapter, and orchestrator. See the
**blong-intent** skill and the [intents rationale doc](../docs/blong/docs/rationale/intents.md) for
the full reference.

**Standard intents:**

| Intent         | Purpose                                                                                                                   | Process lifetime                                             |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `default`      | Base configuration (always active)                                                                                        | —                                                            |
| `dev`          | Development — verbose logs, hot-reload                                                                                    | Long-running, restarts on file changes                       |
| `release`      | used for prod/UAT/staging and other environments after CI/CD                                                              | Long-running                                                 |
| `integration`  | Integration testing — enables watch/test mode                                                                             | Long-running, reruns tests on change; exits when `CI` is set |
| `microservice` | Activates the layers needed to run a realm as a standalone microservice                                                   | Long-running                                                 |
| `upgrade`      | Brings a deployed database up to date (schema sync plus production seeds) through the owning adapter                      | **Short-lived** — exits after completion                     |
| `cli`          | Serves nothing (no gateway/RPC server/API gateway/rest-fs/debug/MCP), watches nothing, resolves every dispatch in-process | **Short-lived** — exits after its work                       |
| `k8s`          | Writes a deployment tree instead of serving — every realm the suite declares                                              | **Short-lived** — exits after its work                       |
| `playwright`   | Marker: the Playwright runner owns the process lifetime                                                                   | Long-running until the runner stops it                       |
| `debug`        | Enable `/api/sys/*` introspection, stack traces                                                                           | No effect on lifetime                                        |

**Platform intents (implicit — added by the framework, never passed on CLI):**

- `server` — always present on the server platform
- `browser` — always present on the browser platform
- `ci` — present when the process runs on CI (`isCI()` in the loader). It is the captured-run
  configuration (colours off, Allure results written, connection resilience in the db adapter), so a
  package's report no longer depends on its entry remembering to pass the intent.

**Default intents:** Running `blong` with no arguments activates `dev + microservice + integration`.
This default provides a fast feedback loop — file saves trigger hot-reload and integration tests
rerun automatically — fulfilling the "Minimising development effort" goal.

**Suite/realm config:** declared in `server.ts` / `browser.ts` as
`config: { default: {}, microservice: {}, dev: {} }`. Keys are intent names merged into active
config.

**Adapter/orchestrator config:** declared in the `activation` property co-located in the layer file
— no need to touch the realm's `server.ts`. Config is validated via TypeBox schemas declared
alongside the component.

**Watch Mode (Hot Reload):** Framework provides server-side hot reload for:

- TypeScript handler/adapter/validation changes
- Codec reloads without dropping connections
- SQL stored procedure updates
- Configuration changes
- Automatic test reruns

## TypeScript Conventions

### Type System

- Uses `typebox` for runtime schema validation
- Framework provides `blong.type.*` builders for schema definition
- OpenAPI integration via `openapi-types` package

### Module System

- **ESM modules only** (`"type": "module"` in package.json)
- Use `.ts` extensions in local imports
- Workspace dependencies use `workspace:^` protocol
- Framework built entirely on TypeScript and ECMAScript modules
- CommonJS supported when possible but ESM preferred
- **A package's tsconfig must allow `.ts` import extensions** — `allowImportingTsExtensions: true`
  with `noEmit: true` (or `emitDeclarationOnly`), and the matching `module: "preserve"` +
  `moduleResolution: "bundler"`. Packages here export their _sources_ (`"./index.ts"`), so a
  consumer's type-check compiles the dependency's files too and inherits their import syntax: adding
  `.ts` extensions inside one package breaks every consumer whose tsconfig lacks the option
  (TS5097), while a stray `declaration: true` cannot coexist with it. Set it in a new package's
  tsconfig from the start, and after changing a package's imports, type-check the packages that
  depend on it.

### File Structure

- Entry points: `index.ts` (exports both server/browser)
- Configuration: Framework handles validation via TypeBox schemas
- Extensions: Use URL-based imports (`import.meta.url` pattern)

## Key Dependencies

- **typebox** - Runtime type validation and schema
- **fastify** - Fast, low overhead web framework for Node.js
- **pino** - Very low overhead structured logging
- **@rushstack/heft** - Build system and toolchain
- **jose** - JWT handling for authentication
- **tap** - Testing framework
- **got** - HTTP request library for Node.js
- **ky** - Browser HTTP client based on Fetch API
- **p-queue** - Promise queue with concurrency control
- **ut-bitsyntax** - Serialization/deserialization based on patterns

## Integration Patterns

### OpenAPI Integration

Services can import OpenAPI specs for external API integration.

**For detailed patterns, see:**

- **blong-rest** - REST API implementation and OpenAPI integration
- **blong-codec** - OpenAPI codec configuration

### Authentication

Uses `@feasibleone/blong-login` for JWT-based authentication with token creation endpoints at
`/rpc/login/token/create`.

### Authorization

- **blong-access** - RBAC
- **blong-gateway** - API gateway (optional)

### Error Handling

Typed domain errors via `IErrorFactory` (error object shape, definition, throwing, expected errors
in tests) — see **blong-error**.

### Runtime Introspection (Debug Mode)

`systemDebug: {enabled: true}` (default in `dev`) exposes `/api/sys/*` introspection endpoints:
`/api/sys/config` (merged config snapshot), `/api/sys/ports`, `/api/sys/methods`,
`/api/sys/modules`, `/api/sys/rpc`. **Never enable in production** (see `[CRITICAL_GUARDRAILS]`).
They are enabled in `dev` and are unlikely to need config changes. For deeper understanding or
extending, see the source: `core/blong-gogo/src/SystemDebug.ts`.

## Common Tasks

- **Implementation guides** → invoke the skill from `[SKILLS_DELEGATOR]` above (task → skill table).
- **Manual testing** → use `.http` files.
- **Expected errors in tests** → enabled by default in `dev`, set `$meta.expect` in test calls — see
  [expected errors concept](../docs/blong/docs/concepts/expected-errors.md).

## Local Development Environment

### Storybook (blong-browser / blong-marine / blong-suite)

When working on `core/blong-browser/`, `suite/blong-suite/` or any realm, Storybook may already be
running on `http://localhost:6006`. A shared browser tab pointing to it may also be available in the
session.

**Check if Storybook is running and which package it belongs to:**

```bash
PID=$(ss -tlnp | grep ':6006' | grep -oP 'pid=\K[0-9]+'); [ -n "$PID" ] && readlink /proc/$PID/cwd || echo "Storybook not running"
```

This prints the working directory of the Storybook process (e.g. `.../demo/blong-marine`,
`.../suite/blong-suite`, or `.../core/blong-browser`), making it clear which package's Storybook is
running. If the port is listening, open or reuse the shared browser tab at `http://localhost:6006`
to validate UI changes interactively after each edit.

### Integration test backends (blong-int-adapter)

When working on `test/blong-int-adapter/` or running its integration tests, the required backend
services are usually already started in k8s (using k3d) with ports exposed. The ports are:

| Port  | Service               |
| ----- | --------------------- |
| 8180  | Keycloak              |
| 9092  | Kafka                 |
| 27017 | MongoDB               |
| 3306  | MySQL / MariaDB       |
| 9000  | MinIO (S3-compatible) |
| 8200  | Vault                 |
| 6379  | Redis                 |

**Check if backends are running:**

```bash
ss -tlnp | grep -E ':8180|:9092|:27017|:3306|:9000|:8200|:6379'
```

Any port not listed in the output means that service is not yet started.

### dev tooling (`blong-dev`)

`blong-dev` is the repository's development CLI, and its own `--help` is the reference — do not
carry its usage in instructions. With no command it lists the commands, with a command it lists the
verbs, and with a verb it shows that verb's parameters and examples:

```bash
blong-dev --help                   # the command list
blong-dev memory --help            # the verbs of one command
blong-dev memory close --help      # one verb: usage, options, examples
```

A command that is given an incomplete argument reports what it needs and points at its `--help`.

- `lint` `lint-staged` `test` `playwright` `report` `ci-report` — the test-and-report loop CI runs.
- `ci` — a red run: which operations failed, why, and whether the run before was green.
- `call` `proxy` — a gateway call, printed or proxied.
- `log` `trace` — the persisted log, and a Playwright trace.
- `sql` `db` `user` — the dev database: queries, a backup, a login without a gateway.
- `cspell` `glossary` — the dictionary and the vocabulary page.
- `plan` `docs` — the plan board and the generated docs artefacts.
- `publish` — a published tarball against its declared entry points.

Rules that `--help` does not state:

- **One gateway call is `blong-dev call`** — never add a bespoke CLI for a single API call; business
  logic stays in the orchestrators. Servers, routes and payload defaults come from `.blong_callrc`
  (gitignored); `--dry-run` prints what would be sent.
- **Reach the dev database with `blong-dev sql`**, not a MySQL client or `kubectl exec`; JSON is the
  default output off a TTY. Use `blong-dev user` to bootstrap a login when no gateway is reachable.
- **Never edit `cspell.config.yaml` or the glossary by hand** — `blong-dev cspell` and
  `blong-dev glossary` own the sorted position, and their `check` is the gate.
- **`blong-dev ci` diagnoses from the documents a run published**; the **blong-ci** skill carries
  the vocabulary it prints, and [the blong-dev pattern](../docs/blong/docs/patterns/blong-dev.md)
  says why each command exists.

## Architecture & Design Documents

For detailed design rationale and architecture decisions, see the
[docs/blong/docs/rationale/](../docs/blong/docs/rationale/) folder:

- **[Goals](../docs/blong/docs/rationale/goals.md)** - Framework goals and approach
- **[Prior Art](../docs/blong/docs/rationale/prior.md)** - Related paradigms and inspirations
- **[Error Proxy System](../docs/blong/docs/rationale/error-proxy.md)** - Simplified error
  referencing implementation
- **[Real-Time Log](../docs/blong/docs/rationale/real-time-log.md)** - Real-time log viewer design
  and implementation
- **[Expected Errors](../docs/blong/docs/rationale/expected-errors.md)** - Expected-errors design
  and `$meta.expect` matching rules
