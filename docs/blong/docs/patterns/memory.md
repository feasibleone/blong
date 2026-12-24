# Memory files

How to add, correct, find and verify the repository's frictions, todos, decisions and questions. For
what they are, see the [concept overview](../concepts/memory).

## Where the files live

| Scope                                        | Path                                              |
| -------------------------------------------- | ------------------------------------------------- |
| Root (cross-cutting, `ci`, `docs`, `skills`) | `<repo>/.github/memory/<kind>.md`                 |
| Package                                      | `<repo>/<projectFolder>/.github/memory/<kind>.md` |

`<kind>` is `friction`, `todo`, `decision`, `faq` or `rationale`. A package file starts with the
entries that belong to that package; anything cross-cutting belongs in the root file, and
`memory check` warns when a root file holds a package entry.

## The shape of an entry

```markdown
### F-014 — A nested `tap` run ignores `--reporter=json`

> _2026-09-15 · ci · resolved · sha256:1a2b3c4d5e6f_

The nested tap inherited `TAP_CHILD_ID`, concluded it was a child job and reported zero tests. Unset
the `TAP_*` variables before spawning the inner run.
```

- `F-`/`T-`/`D-`/`Q-`/`R-` plus a number, allocated from the shared `core.counter.next` route and
  never reused.
- The title is one line, at most 100 characters, and reads on its own.
- The line under it — a blockquote, so markdownlint does not read it as a heading — carries the
  date, the area, the status and the entry's short SHA-256 digest. The date, area and status are
  what `list --area` and `list --status` filter on; the digest is recomputed by the CLI on every
  write (`add`, `edit`, `format`, `import`, `migrate`, `close`, `move`).
- The body is wrapped at 100 columns by the CLI; paragraphs are separated by a blank line. A fenced
  code block is passed through untouched and needs a language (` ```bash `).

Entries are ordered canonically by numeric id inside each status section. Memory files carry no
generated index and no stored status totals: `blong-dev memory summary` and `blong-dev memory list`
derive them from the entries on demand, so two branches touching unrelated entries cannot conflict
in a shared counter row. `check` fails on a legacy `<!-- memory:index -->` block, and
`blong-dev memory migrate --apply` strips one and re-signs the file.

The digest guards against a hand edit: changing an entry's title, meta or body without the CLI makes
`memory check` fail with the entry id and the `blong-dev memory sign <id>` command that re-signs a
reviewed edit. The digest is metadata, not part of the body, so search and display ignore it.

## Rationale entries

A rationale (`R-`) is the problem a piece of work starts from and the design intent behind it, kept
in `rationale.md` in the package that owns it. It has two dated states:

- `planned` — the meta line carries the planned date.
- `implemented` — the meta line keeps the planned date and the body opens with one
  `Implemented: YYYY-MM-DD` line.

```bash
blong-dev memory add rationale --title "Why the store is a scope" --area core/blong-blob \
    --body-file /tmp/rationale.md
blong-dev memory close R-001                 # planned -> implemented, dated today
blong-dev memory reopen R-001                # implemented -> planned, date line removed
blong-dev memory edit R-001 --status implemented
```

`memory check` requires exactly one correctly dated `Implemented:` line on an implemented rationale,
forbids it on a planned one, rejects a malformed date and a date before the meta date. `plan init`
creates the rationale for a plan from its overview paragraphs and `plan release` of a complete plan
marks it implemented; `plan rationale --tickets` backfills rationale from GitHub-mirrored plan
tickets. Use `memory add rationale` directly whenever a session records a problem and its design
intent outside a plan.

## Shared ids

Ids come from the core realm's shared counter, `core.counter.next`, with one counter per kind
(`core.memory.friction`, `core.memory.todo`, `core.memory.decision`, `core.memory.faq`). Every write
— `add`, `import`, `migrate`, `renumber`, and the tasks `plan tasks` creates — reserves its range
through `.blong_callrc`, found upward from the working directory. The file is gitignored and a
workspace inherits the one above it unless it carries its own:

```yaml
# /var/lib/blong/.blong_callrc — the file above the workspaces, gitignored
server:
  chat:
    url: 'https://chat.feasible.one'
    username: blong-dev          # holds `Agent CLI`
    password: '${open('v1.…')}'  # or a plain development credential
route:
  chat.: chat
  core.: chat                    # `core.counter.next` reaches the shared counter
```

The credential must belong to a user holding `Agent CLI` or `Admin`. A workspace whose
`.blong_callrc` cannot resolve the route refuses the write before touching a file, and says which
route and file search it tried; there is no local fallback. The package's tests inject a counter
seam, so the suite does not need a backend.

## Adding and correcting entries

```bash
blong-dev memory add friction --area core/blong-gogo --title "…" --body "…"
blong-dev memory add todo --area cross-cutting --title "…" --body-file body.md
blong-dev memory edit F-014 --body-file body.md                       # correct one (never hand-edit)
blong-dev memory close F-014 --note "fixed in b1f3c9a"                # resolved, entry kept
blong-dev memory close D-018 --by D-042 --reason "the union is no longer debounced"
blong-dev memory retire F-014 --reason "never a real defect"          # removed, id left in the ledger
blong-dev memory reopen F-014                                          # it came back
blong-dev memory move F-014 --area core/lukaot                          # it belongs elsewhere
blong-dev memory prune F-101,F-102 --reason "duplicated by F-090"
```

`add` refuses a title longer than 100 characters and refuses an area that is neither a package
folder nor a reserved label. For a long body use `--body-file`; `--date` and `--status` override the
defaults (today, and the first status of the kind).

`move` is how an entry reaches the package that owns it: `--area realm/blong-agent` writes it into
that package's file, removes it from the one that held it, re-signs both files and pushes it back
into the Hindsight index — and the id travels with the entry, so a reference in the source keeps
resolving. The ids are a comma list, because misfiled entries arrive in batches: a plan imported
into the root scope leaves thirty there at once, and a package that grew out of the root is named by
every entry about it. One id that does not resolve is reported and the rest still move, and the run
exits non-zero, so a partial move is visible rather than an all-or-nothing run that stops on the
first typo.

`close` keeps the entry, whatever the kind: the reasoning outlives the status, and the id is never
reused. A friction becomes `resolved`, a todo `done`, a decision `superseded` by the successor its
`--by`/`--reason` name, and all three stay readable where they are. An entry that should not be in
the files at all — a duplicate, a mis-filing, work that was cancelled — is `retire`d instead: the
entry goes and only its id stays, as a `## Retired` line. `retire` takes `--reason` for the fate the
line records, and `--purge` to drop the local line too — the shared counter never moves back, so the
number stays allocated in every workspace.

A body that cites `T-318` when nothing holds that id is an **error**, in every command that checks a
reference: `check --refs` (the pre-commit hook), `refs --dangling` and `audit` all read the entries
as well as the sites that cite them, share one implementation, and exit non-zero. An id two files
hold fails the same way, because a reference cannot resolve to two entries. Inline code and fenced
blocks are exempt — `` `@@F-014` `` in a body is the form of a reference, not a citation — which is
why an example is written in backticks. That exemption is **markdown's**: in a TypeScript comment a
backtick is ordinary punctuation, so the token is a citation there and is checked (and linked by the
editor) like any other. A comment block that has to show the syntax writes `memory-refs: example` in
it, which exempts that block. The fix for a dangling reference is to name the entry that now carries
the reasoning, or to drop the number: the enclosing entry is already the record of the work it
describes.

## Reading them

```bash
blong-dev memory list --kind friction --area core/blong-browser --status open
blong-dev memory list --search "connection pool" --json     # agents use --json
blong-dev memory show F-014 --json
blong-dev memory audit                                      # dangling references, duplicate titles, stale entries
```

Start with the derived views: `blong-dev memory summary` prints `open (N)` / `done (N)` style totals
per file and overall, and `blong-dev memory list` prints the grouped index bullets matching the
entries (or `--json` for agents). Neither view is written into a memory file — they are computed
from the entries every time, so they cannot drift. Only read the file when an entry looks relevant.

`list --search` matches the text of an entry. It is always available, it is exact, and it needs
nothing running — when you know a word the entry uses, it is the shortest path. When you know only
the _meaning_, use the [semantic search](#searching-by-meaning) below.

## Searching by meaning

`search` asks a local Hindsight server which entries are close to a question, so a paraphrase finds
the entry that uses different words.

```bash
blong-dev memory search "why do agents keep editing memory files by hand"
blong-dev memory search "coverage thresholds" --kind friction --area core/blong-browser --limit 5
blong-dev memory search "the union is no longer debounced" --json
blong-dev memory search "how do the notes work" --source docs
blong-dev memory search "handler naming" --source entry,docs   # both streams in one query
blong-dev memory search "open work" --kind todo,friction --status open,planned --max-tokens 2400
```

`--kind` and `--status` accept comma-separated values or repeated flags, combined with OR tag groups
(several kinds match any of them). `--max-tokens` (or `--budget`) caps the recall token budget; the
default comes from `HINDSIGHT_RECALL_MAX_TOKENS`, then `.hindsight_rc` `hindsight.maxTokens`, then
2400 — enough for the 10–20 entries a group asks for.

`--source` selects the stream: `entry` (the default), `docs` or `skill`, comma-joined for several. A
search defaults to the entries, so adding the documentation to the bank never changed what an
existing query returns. `--kind`, `--area` and `--status` describe entries only, so asking for them
beside a page source is refused rather than answered with nothing.

Each hit prints a rule, the entry's id, kind, status and similarity, the file it lives in, and the
entry text as it stands in that file. The number is the cosine similarity of the embedding. The
server also reports a ranking score, but it is not comparable between queries — a relevant match can
rank first at `0.0006` — so it is carried in `--json` rather than shown.

Treat an empty result as "nothing close", not as "not written down", and fall back to
`list --search` — the two read the same tree, one by text and one by meaning.

### Grouping open work

`memory group` returns related open entries as groups of 10–20, for planning rather than answering a
question: it records no FAQ.

```bash
blong-dev memory group                                  # observation themes when the bank has them
blong-dev memory group "connection pool" --json         # budgeted recall, JSON output
blong-dev memory group T-001 T-004 --size 15            # seed ids form the query
blong-dev memory group --kind todo,friction,decision,rationale --status open,planned
blong-dev memory group --from-observations
```

It defaults to open `todo` and `friction` entries; `--kind decision,rationale` adds context and
`--area`, `--status`, `--max-tokens` and `--size` narrow it. With a query or seed ids it runs a
budgeted recall with OR tag groups across the selected kinds and statuses. Without a query (or with
`--from-observations`) it reads the bank's observation scopes and observation nodes, maps their
sources back to entry ids, and prints each theme with its supporting entries; a bank with no
observations says so and points at the query form.

### What the index holds, and when

Every entry is one document, keyed by its id, so re-ingesting an edited entry replaces it rather
than duplicating it. The dimensions a search can filter on — kind, area, status, id, file path — are
written as tags, and mirrored into the document's metadata for the server's own UI.

The bank holds three streams, told apart by a tag rather than by a second bank, so one query can
span them:

| Stream  | What it is                                                   | Id                     | Tags                                   |
| ------- | ------------------------------------------------------------ | ---------------------- | -------------------------------------- |
| `entry` | one document per memory entry                                | the entry id (`F-316`) | `memory`, `kind:`, `area:`, `status:`  |
| `docs`  | one document per published page in `docs/blong/docs/<tier>/` | `doc-<tier>-<name>`    | `kind:documentation`, `tier:`, `path:` |
| `skill` | one document per `.github/skills/*/SKILL.md`                 | `skill-<name>`         | `kind:agent-skill`, `scope:`, `path:`  |

A page or a skill is stable state rather than an event, so its id comes from its path: an edit
replaces the document instead of adding a second fragment, which is what makes re-ingesting a whole
tier cheap and safe. `--sources docs,skill` ingests them; the default is `entry`, so nothing about
an existing query changes.

An agent that wants Hindsight's own documentation as a skill can pull it in beside the local ones
(Blong discovers skills from `.github/skills/*/SKILL.md` and has no installer of its own):

```bash
npx skills add https://github.com/vectorize-io/hindsight --skill hindsight-docs
```

The index is **derived**: the markdown is the source of truth, and the bank can be dropped and
rebuilt at any time.

| Command                                  | What it does to the index                                                                     |
| ---------------------------------------- | --------------------------------------------------------------------------------------------- |
| `add`, `edit`, `close`, `reopen`, `move` | Queues the entries the command touched (one call, not one per entry).                         |
| `prune`                                  | Deletes the pruned entries' documents, so a search cannot find what the tree no longer holds. |
| `index --semantic`                       | Ingests every entry of the selected files — the first fill, and the repair.                   |
| `index --semantic --dry-run`             | Reports how many entries would be ingested, without touching the server.                      |
| `index --semantic --stats`               | Also compares the bank with the tree and names what drifted.                                  |
| `index --semantic --prune`               | Deletes the bank documents the tree no longer holds.                                          |
| `index --semantic --ids T-945,D-1122`    | Sends only those entries, never the files they live in.                                       |
| `index --semantic --plan <slug>`         | Sends only the entries the plan's tasks, decisions and rationale name.                        |
| `index --semantic --missing`             | Sends only what the bank does not already hold — the cheap repair and the check.              |

A write never fails because of the index: if the server is unreachable, the command prints one
warning on stderr and the entry is written anyway. The backfill is the repair for whatever was
skipped, and re-running it is safe.

```bash
blong-dev memory index --semantic                        # every file
blong-dev memory index --semantic --files .github/memory/friction.md
blong-dev memory index --semantic --dry-run              # count only
blong-dev memory index --semantic --sources docs,skill   # the docs site and the skills
blong-dev memory index --semantic --stats                # what the bank holds, and what drifted
blong-dev memory index --semantic --prune                # drop what the tree no longer holds
blong-dev memory index --semantic --plan agent --missing # repair a publish that missed the bank
```

A publish that ran while the server was down is repaired with `--plan <slug> --missing`: it sends
the entries that plan named, and only the ones the bank does not hold. Naming whole files instead is
not a repair — a retain re-embeds every document it is given and queues a consolidation for each, so
one entry that was missed would cost the file's hundreds of neighbours.

### Pointing the CLI at a server

| Setting                       | Default                 | Meaning                                                                |
| ----------------------------- | ----------------------- | ---------------------------------------------------------------------- |
| `HINDSIGHT_API_URL`           | `http://localhost:8888` | The server; `.hindsight_rc` may hold it as `hindsight.url`.            |
| `HINDSIGHT_BANK`              | `blong`                 | Which bank to read and write; `.hindsight_rc` `hindsight.bank`.        |
| `HINDSIGHT_DISABLED`          | unset                   | `1`, `true`, `on` or `yes` turns the feature off, write hook included. |
| `HINDSIGHT_RECALL_MAX_TOKENS` | `2400`                  | default recall budget; `.hindsight_rc` `hindsight.maxTokens`.          |
| `HINDSIGHT_ENTITIES`          | `0`                     | `1` attaches explicit entities to entries, pages and skills.           |

The server is deployed by `common/hindsight.sh`, which carries the two settings that cannot be
changed later without wiping the bank: the embedding model, and therefore the vector width, and the
bank's `retain_extraction_mode: chunks` — entries are stored verbatim and ingestion calls no LLM at
all.

The embedding model is the built-in `BAAI/bge-small-en-v1.5` on purpose. Measured over the whole
tree, it and two Ollama models three times its width rank every benchmark query identically while
the cross-encoder reranker runs, and differ by noise without it — so a bigger model buys nothing
observable against a LAN dependency. `EMBED_MODEL` on the script still selects an Ollama model for
anyone re-measuring; the numbers are in `plans/memory-index/embedding-model-comparison.md`.

One bank means one embedding model for everything in it: the entries, the documentation pages and
the skills are chunked and embedded by the same settings, so a query compares them on equal terms.
The width is fixed by the first write, which is why the model is chosen once, at the script.

### Observation settings and rebuilding

`common/hindsight.sh` is the source of truth for the bank's observation configuration. Running it
applies the complete override set (idempotently) — observation settings with a planning mission,
bounded `max_observations_per_scope`, lifecycle scopes `work:open` and `work:closed`, the docs and
skill scopes, consolidation batch size, source-fact token budgets, `recall_max_tokens`, text search
and reranking — with environment overrides:

| Variable                              | Default             | Meaning                                                     |
| ------------------------------------- | ------------------- | ----------------------------------------------------------- |
| `OBSERVATIONS`                        | `0`                 | `1` enables observation consolidation                       |
| `AUTO_CONSOLIDATION`                  | `0`                 | `1` lets the server consolidate in the background           |
| `LLM_MODEL`                           | `qwen2.5-coder:14b` | model that consolidates observations                        |
| `OBSERVATION_MISSION`                 | planning mission    | what consolidation should synthesise                        |
| `MAX_OBSERVATIONS_PER_SCOPE`          | `300`               | bound for `work:open` observations                          |
| `CLOSED_OBSERVATIONS_PER_SCOPE`       | `300`               | bound for `work:closed` observations                        |
| `CONSOLIDATION_BATCH_SIZE`            | `16`                | LLM batch size for consolidation                            |
| `CONSOLIDATION_SOURCE_FACTS`          | `4096`              | source-fact token budget                                    |
| `CONSOLIDATION_FACTS_PER_OBSERVATION` | `2048`              | per-observation source-fact budget                          |
| `RECALL_MAX_TOKENS`                   | `4096`              | bank recall token ceiling                                   |
| `GRAPH_RETRIEVAL`                     | `0`                 | `1` enables graph retrieval                                 |
| `HINDSIGHT_ENTITIES`                  | `0`                 | `1` attaches explicit entities to entries, pages and skills |

Entries are scoped as `work:open` (for `open`, `planned` and `active` statuses) and `work:closed`,
so todos, frictions, decisions and rationales can consolidate together; the `kind:`, `area:` and
`status:` tags stay available for recall filters. Consolidation is a slow LLM job, so settings are
first proved on a small pilot bank, and only then are the old per-kind/area/status observations
discarded (`DELETE /v1/default/banks/blong/observations`) and the tree re-indexed with
`blong-dev memory index --semantic`.

Observations are **off by default** (`OBSERVATIONS=0`). With `OBSERVATIONS=1` the default mission
makes them **workstream themes** (`@@D-1506`): one observation per package or subsystem, not one per
entry. The first fact of a theme creates it, every later fact of the same theme cites it with
`same_as_fact` or updates its text with `effect: changes`, and a capacity-limited scope still
attaches facts to an existing theme rather than answering `adds: no`. On the pilot bank 25 entries
became 6 theme observations citing all 25 in three LLM calls and under three minutes.

Two rules make a run safe:

- **Keep the cap above the number of themes.** Hindsight truncates a batch's creates once
  `max_observations_per_scope` is reached; the facts look unaddressed, get re-asked one at a time
  with `adds: no`, and are stamped consolidated without entering an observation (`@@F-1049`). The
  defaults are 300 for each lifecycle scope.
- **Consolidate the memory scopes only.** Background auto-consolidation stays off
  (`AUTO_CONSOLIDATION=1` turns it on) because the docs and skill streams chunk each page into facts
  that carry no page identity in the prompt, so they would produce one observation per chunk.
  Trigger the run scoped to the entries instead:

    ```bash
    curl -fsS -X POST "http://localhost:8888/v1/default/banks/blong/consolidate" \
      -H 'content-type: application/json' \
      -d '{"observation_scopes":[["memory","work:open"],["memory","work:closed"]]}'
    ```

`blong-dev memory group <query>` remains the recall-backed view (all kinds and statuses) and
`memory group --from-observations` reads the theme observations. Re-enabling observations on a bank
that already holds partial observations should start from `DELETE .../observations` so the new
mission builds fresh themes.

Explicit entities (`HINDSIGHT_ENTITIES=1`) are attached on a **fresh retain** to all three streams:
entries carry their area, package paths and cited entries; a documentation page carries its path
(`patterns/memory`) and the packages it names; a skill carries its declared name and the packages it
drives. They become entity rows and a co-occurrence graph (`/entities`, `/entities/graph`,
`/memories/list?entity_id=`), and memory rows carry the entity names. Re-retaining an unchanged
document does not write caller entities — the delta path skips unchanged chunks — so an entity
backfill means deleting and re-ingesting the documents. On the pilot the entity grouping linked
related entries across areas while the recall graph arm changed neither hits nor latency, so keep
`GRAPH_RETRIEVAL=0` and use entities for grouping.

### Observation pages (the Pages tab)

The control plane's **Pages → Observations** view is
`GET /v1/default/banks/{bank}/observations/tree` (the control-plane UI proxies it at
`/api/observations/tree?bank_id=…`). It lays the bank's observations out as an Open Knowledge Format
folder — one markdown file per topic and an `index.md` per folder — with no LLM call.

The tree groups by the **entities observations inherit from their source memories**; tags and text
play no part. An observation whose sources carry no shared entity lands in `misc.md`, which is what
an entity-less bank renders. Hindsight treats an entity as a topic only when it appears in at least
two and at most a third of the observations, and it splits into topic files and folders only once
the entity-bearing bank passes about 120 observations (`LEAF_MAX`); below that it renders a single
`all.md` titled from the common entities that do exist. So a useful Pages tree needs the
`HINDSIGHT_ENTITIES=1` ingest above plus enough observations that pages share entities — the
memory-scoped workstream themes alone are a handful of observations, while consolidated doc and
skill chunks share a page entity each and fill folders by page. The tree is rebuilt per request and
can be scoped by tags (`tags`, `tags_match`, `tag_groups`) like recall.

## Questions and answers

A semantic search is a question, and the answer to it is the expensive part: someone reads the hits
and decides what they mean. `search` therefore records the question it asked — the text, the
identifiers the bank returned, and the area its best hit points at — as an entry in `faq.md`, so the
same question is answered once rather than from scratch every week.

```bash
blong-dev memory search "why does the index go stale after a move"
# question Q-012 · core/blong-browser — recorded in core/blong-browser/.github/memory/faq.md
blong-dev memory answer Q-012 --answer "See @@doc:patterns/memory#adding-and-correcting-entries." \
    --certainty high
blong-dev memory search "…" --no-record      # a lookup that should leave no trace
```

A question is filed under the area its best hit names, else `cross-cutting`.

Asking the same question again updates the entry it already has instead of adding a second one: the
`Asked:` line counts how often it was asked at the latest date, and the new result set is folded
into the evidence. The answer already on an entry is never touched by a later search. "The same
question" is decided twice, because neither signal is enough on its own: the words of the two
spellings decide it when they agree (a `move` and a `moves` are one word, and so is an identical
query), and otherwise the bank's own best question decides it when it clears a floor — a paraphrase
shares almost no vocabulary with the terse title of the entry that answers it, but the semantic arm
knows it is the same question.

Below that floor the question is recorded, and the one it resembles is printed beside it — with the
answer it already has, not a pointer to it, and with the single command that folds the two:

```text
# question Q-004 · realm/blong-agent — recorded in realm/blong-agent/.github/memory/faq.md
# answer it with: blong-dev memory answer Q-004 --answer "…" --certainty 0.7
# already on file: Q-002 · realm/blong-agent — answered (match 0.736)
#   Syntax highlighting highlighter code colouring dependency?
# it is answered (confirmed 0.85):
#   Settled: the transcript colours code with `@speed-highlight/core` v2 rather than a scanner of
#   its own, and `@@D-1011` holds the reasoning …
# same question? fold this one in: blong-dev memory merge Q-002 Q-004
```

A question asked again that folds on the bank's ranking prints its answer where it was asked, so a
reader is answered by the search rather than sent to a second command:

```text
# question Q-002 · realm/blong-agent — already asked 3 times — evidence refreshed
# it is answered (confirmed 0.85):
#   Settled: the transcript colours code with `@speed-highlight/core` v2 …
# the whole entry: blong-dev memory show Q-002
```

`merge` is the repair for a pair the floor let through: it folds the `Asked:` lines, the evidence
and a missing answer into the entry kept, and leaves the other's id in the file's `## Retired`
ledger. `audit` lists the pairs whose titles agree closely enough to be one question.

Both the fold and the ranking come from the index, so the index must hold nothing but the tree:
`memory index --semantic --prune` removes the documents the tree no longer holds, and `--stats`
prints the drift without changing anything. A test process builds no bank at all — the write path
ingests whatever it writes, and a suite that reached the real server would leave its fixtures there
for the next search to answer with.

The answer is prose that **points at** its evidence, plus the certainty it is held with:

```markdown
### Q-012 — Why does the index go stale after a move?

> _2026-11-12 · core/blong-browser · answered · sha256:1a2b3c4d5e6f_

Asked: 2026-11-13 ×2 — "why does the index go stale after a move"

Answer: The index block is derived from the parsed lines, so a move that splices them leaves the old
block in place; see @@doc:patterns/memory#adding-and-correcting-entries.

Evidence: @@F-316 (0.742) @@doc:patterns/memory (0.611)

Certainty: 0.85 — the entry and the page agree; the fix itself is untested

Confirmed: no — not checked yet by analysis or a run
```

- The `Evidence:` line is what the bank returned: entry ids as `@@F-…`, pages as `@@doc:…`, skills
  as `@@skill:…`. Those are references like any other, so `refs --dangling` fails when a question
  points at an entry that was pruned or renumbered.
- The answer may not merely repeat what it cites: `check` refuses an answered question whose answer
  carries no `@@` reference, and warns past 120 words. A question no search recorded has no
  `Evidence:` line — `memory add faq --title "…"` writes one — and may be answered freely.
- `--certainty` takes `0`–`1`, or `low` (0.3), `medium` (0.6) and `high` (0.85); `--note` is what
  the score rests on. `close` does not apply to a question: it is `answered`, or `retire`d when it
  will not be.

### An answer is a lead, not a verdict

An FAQ answer must **never** be treated as the authoritative result of a search. The bank ranks a
`Q-…` entry like any other document, so it will surface as a top hit — but a question that was
answered is the record of what someone concluded from a result set, not a fact the repository
checked. Read it as the first thing to verify.

Most answers therefore need a second pass: open the entry or page the answer cites, grep the code
that the conclusion is about, or run the test that would fail if it were wrong. Only that pass turns
an answer into something a later reader can rely on:

```bash
blong-dev memory answer Q-012 --answer "…" --certainty high    # written as a lead
# …the check happens: the entry is read, the command is run…
blong-dev memory confirm Q-012 --note "reproduced with blong-dev memory index; the block is derived"
```

Until then the entry says so itself. Every answered question carries a `Confirmed:` line, and
`memory answer` writes `no` unless `--confirmed` says the check already happened — so a reader who
finds an answer in a search sees, in the entry, that nothing has checked it. `audit` lists every
answered-but-unconfirmed question with the `confirm` command that closes it, and `check` refuses an
answered question with no `Confirmed:` line at all.

An answer that could not be confirmed is left that way rather than deleted: it still records what
the evidence pointed to, and the `Confirmed: no — …` note says what would settle it. The
`--confirmed` value on `memory answer`, or the note on `memory confirm`, is where the method goes —
"confirmed" with no method is one more claim nobody can weigh.

### Merging duplicates

Two questions that ask the same thing are one answer written twice, and the second drifts from the
first. `audit` names the pairs whose wording overlaps enough to be one question, with the command
that settles it, and `check` warns on a duplicate inside one file:

```bash
blong-dev memory audit
# Q-004 and Q-011 ask nearly the same question (0.71) — merge them: blong-dev memory merge Q-004 Q-011
blong-dev memory merge Q-004 Q-011 --reason "asked twice in one session"
```

The kept entry absorbs the others' `Asked:` lines and evidence, and takes an answer from a duplicate
when it has none of its own. Each duplicate leaves its id in its file's `## Retired` ledger, naming
the survivor as its successor — so a citation of the merged id becomes a warning that says where the
reasoning went.

## Writing a batch (migration, or an agent's work)

A batch is JSON, authored outside the CLI and written by it:

```json
{
    "kind": "friction",
    "entries": [
        {
            "title": "A stale line range spliced items into the index block",
            "body": "Sections are line ranges; a refresh moves them. Re-read the structure after any refresh.",
            "area": "tools/blong-dev",
            "status": "resolved",
            "date": "2026-09-15"
        }
    ]
}
```

```bash
blong-dev memory import batch.json            # dry run: what would be written, and what is refused
blong-dev memory import batch.json --apply    # write it
```

Import validates the whole batch before writing anything: a bad title, an unknown area, a status the
kind does not have, an entry that is already in the tree (same title and body) or one that repeats
earlier in the batch are all reported and nothing is written. `--force` overrides the duplicate
check, and is almost never what you want — importing a batch twice duplicates every entry it holds.

## The user's own list

The `## Manual` section of the root todo is the user's: it is never indexed, never rewritten, and
never touched by an agent.

```bash
blong-dev memory manual list
blong-dev memory manual add "the thing I keep meaning to do"
blong-dev memory manual done 3
```

## Parallel branches and conflicts

Memory files merge by entry identity rather than line position. Install the driver once per
checkout:

```bash
blong-dev git merge-driver install       # sets merge.blong-memory.driver and .gitattributes
git merge <branch>                       # independent adds and closures combine without conflict
```

The driver runs `blong-dev memory merge %O %A %B %L`, which merges entries by id, the `## Retired`
ledger by id and the user's `## Manual` items by item, strips any legacy index block, sorts entries
by numeric id and refuses a mismatched digest. GitHub does not execute custom merge drivers, so when
a PR reports a memory conflict resolve it locally with the installed driver or

```bash
blong-dev memory merge <base> <ours> <theirs> --output <path>
blong-dev memory check --refs
```

Never hand-edit a memory file or a conflict marker. A driver conflict names the entry id (or manual
item) the two branches changed differently — take the intended text through `memory edit`, then
`memory sign <id>`, and commit the resolved file.

## Before you finish

```bash
blong-dev memory check                  # format, ids, areas, digests, statuses, markdown rules
blong-dev memory check --files a.md,b.md
blong-dev memory summary                # derived status totals per file and overall
blong-dev memory format                 # re-wrap, re-sign and sort everything the CLI owns
blong-dev memory migrate --apply        # strip legacy index blocks and re-sign every entry
blong-dev lint --fix --files <a.md>     # the repair for markdown outside the memory tree
```

`check` is the gate: `common/git-hooks/pre-commit` runs `blong-dev lint-staged`, which detects the
staged files under `.github/memory/` and checks them, and the CI memory job runs
`blong-dev memory check --refs`, so a malformed entry fails a commit and a review rather than
reaching main. The CI Summary table carries per-package memory counts and totals (including the
`(root)` row for `.github/memory/`), not a separate `Memory summary` block. It also reports the
markdown a hand-written body would break — a section heading in the middle of a body, a line over
100 columns, `<placeholder>` HTML, emphasis on a line of its own, a list or fence without a blank
line around it. `memory format` is what repairs it, and it is the only fixer in the memory tree: a
memory file is a format — per-entry digests, ids allocated across files, a `## Manual` section that
is the user's own — so a general formatter must not touch it. Every other markdown file is repaired
by `blong-dev lint --fix --files <paths>`, which is what the editor does on save and what cspell and
markdownlint then check (@@D-862).

## Pointing at a note from the code

A comment carries a **summary**, not the reasoning, and cites the entry that holds it with `@@`:

```ts
// gc keeps one directory per version, so a rebuilt tree is never rewritten under a reader (@@D-468 @@D-469).
```

Parentheses are optional. Never cite by line number (`decision.md L1153` rots). Cite the **active**
entry: when a decision is superseded, retarget the comment to the successor and close the old one.

```bash
blong-dev memory refs --dangling   # the linter: every reference in the tree resolves
blong-dev memory refs D-476        # what cites this entry
blong-dev memory refs --summary    # references per package, the conversion ledger
blong-dev memory refs --sites      # the audit view: each citation beside the title it resolved to
blong-dev memory refs --changed    # sites citing an entry the working tree changed (--since <ref>)
blong-dev memory refs --fix-anchors   # rewrite an anchor whose heading only moved
blong-dev memory refs --fix-superseded   # follow the successor a superseded decision names
blong-dev memory comply            # sites citing an entry this change edited, retired or superseded
blong-dev memory check --refs      # the memory files, plus the references into and out of them
blong-dev memory export --out .github/memory/references.json   # the index the editor reads
```

`refs --dangling` exits non-zero on an error; a retired id is a warning. `comply` compares the
memory files with a git ref (`--since`, default `HEAD`) and names the code to re-read.

A token on an entry's `Evidence:` line is a **record**, not a citation: it is the list of what a
search returned, so a hit that has since been resolved or superseded is exactly what belongs there,
and `comply` leaves it out of its live set. `refs` still resolves it — an evidence id that no longer
exists is worth knowing about — and `--sites` marks it `(record)` so a reader can tell the two
apart.

A citation of a **superseded decision** is reported in two ways: an error when the entry names the
successor its reasoning moved to (the paragraph `close --by` writes), because
`refs --fix-superseded` follows it in one command, and a warning when it names none, because only a
reader can settle that. A resolved friction or a done todo stays the citation, because it is the
record of the workaround the code embodies — which is why the linter counts the two apart:
`N retired, M superseded`.

`comply` follows the same reading: a closing todo is a warning, because the code still does what
that task says it does, so completing a plan does not fail every comment that cites its tasks. A
retired entry and a superseded or resolved one stay errors — those cite reasoning that moved or no
longer holds.

Resolution is not correctness: the linter proves an id exists, not that it holds the reasoning. A
sweep of `realm/blong-kustomize` found a citation that resolved cleanly and pointed at the wrong
entry, so an audit reads the title `--sites` prints beside each citation — a word-overlap heuristic
flagged 243 of those 388 citations, too many to be a check. `--fix-anchors` rewrites a token whose
heading moved and whose replacement is unambiguous, and reports rather than guesses otherwise.

## Retiring an id

A retired entry, a pruned one or a renumbered one leaves a line in `## Retired`, and its number is
never reused, so a reference that outlived the entry stays diagnosable. `retire` removes one entry
(`--purge` drops the local ledger line too, but the shared counter only moves up, so the number
stays allocated across workspaces), and `prune` refuses an id any file cites (`--force` retires it
anyway).

`renumber <id>` fixes a collision by taking the next shared id, and `renumber <id> --to <new-id>`
reserves a specific target. Any target held by an entry or a retired ledger line in any file is
refused; a target at or below the shared mark is refused unless `--force`, which writes it anyway
and says what the counter answered. The old id stays in the local ledger, pointing at the new one:

```bash
blong-dev memory retire T-123 --reason "superseded by the new flow"   # the id stays in the ledger
blong-dev memory prune F-101 --reason "duplicated by F-090"
blong-dev memory renumber D-001                    # the next shared id
blong-dev memory renumber D-001 --to D-050         # reserve a target; --force to go below the mark
```
