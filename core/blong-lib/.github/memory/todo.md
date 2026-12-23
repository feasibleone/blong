# Todo — core/blong-lib

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`core/blong-lib`; anything cross-cutting belongs in the repository-root memory.

## Open

## Done

### T-1157 — Render a Copilot session event stream as conversation markdown

> _2026-12-14 · core/blong-lib · done · sha256:bec8d10a6fed_

Planned in [the plan](https://github.com/feasibleone/blong/issues/516).

Add `core/blong-lib/copilotSession.ts` with `parseCopilotSessionJsonl`, `copilotSessionTranscript`,
`copilotSessionStats` (or one exported summary shape) and `copilotSessionMarkdown`, exported from a
new `./copilotSession` entry in `core/blong-lib/package.json` (source export like
`./layers`/`./template`). Implement the filtering and statistics above: user and assistant content
only, `askHuman`/`ask_user` Q/A kept and deduplicated, `reasoningText` and other tool traffic
excluded, malformed lines skipped and counted, unknown event types ignored, deterministic output,
plain-Markdown escaping of nothing (content verbatim), and conversation headings that include the
turn sequence and event timestamp (`### 1 · User · <time>`, `### 2 · Assistant · <time>`) so
repeated text never trips markdownlint MD024. Unit-test all cases with synthesised JSONL fixtures in
`core/blong-lib/copilotSession.test.ts`: reasoning-only assistant message omitted, tool calls
counted but absent from the conversation, Q/A from tool result and from the follow-up user message,
tokens/durations/peak input, skills, context clear and compaction, unmatched tool start, malformed
line, empty session, unknown events, and two identical messages producing distinct timestamped
headings. Do not add Node or DOM imports.

- verify: `cd core/blong-lib && node --run ci-test` and
  `blong-dev lint --files core/blong-lib/copilotSession.ts core/blong-lib/copilotSession.test.ts`

core/blong-lib/copilotSession.ts plus tests and ./copilotSession export; lib ci-test and lint pass

### T-1163 — Lock the exported Markdown and statistics with a golden fixture

> _2026-12-14 · core/blong-lib · done · sha256:9d9cfd15788e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/516).

Add one small, synthetic JSONL fixture and a golden Markdown assertion to
`core/blong-lib/copilotSession.test.ts` covering every statistic and the conversation layout, so a
later change to one event's shape or a new runtime event cannot silently redefine the output.
Include a fixture with a question answered through the follow-up user message and one with a tool
call left open, assert reasoning/tool payloads never appear in the Markdown, and run
`blong-dev lint` on the generated Markdown (or a saved fixture) to prove repeated content does not
raise markdownlint findings such as MD024.

- verify: `cd core/blong-lib && node --run ci-test`

Golden fixtures cover every statistic, follow-up answer, in-flight tool and malformed lines;
generated markdown passes markdownlint

### T-1270 — Define the API docs inventory contract and reader

> _2026-12-17 · core/blong-lib · done · sha256:57d8c4f2a0f2_

Add core/blong-lib/apiDocs.ts with the constant mount path /etc/blong/api-docs/api-docs.json, the
per-namespace IApiDocEntry shape {docId, docName, docRealm?, docDeployment?, docVersion?, docUrl}
(flattened one entry per namespace, per @@D-1313), and a parser/reader that validates the
`{docs: [...]}` JSON shape and produces a readable error for malformed input. Export it as ./apiDocs
in core/blong-lib/package.json and add @feasibleone/blong-lib to core/blong-realm's dependencies.
Test valid, empty, missing and malformed files; the helper is shared by the generator (to build the
same shape) and the realm (to read it).

core/blong-lib/apiDocs.ts exports API_DOCS_PATH, IApiDocEntry (per-namespace flattened),
parseApiDocs, readApiDocs (ENOENT -> undefined), sortApiDocEntries and buildApiDocsDocument;
exported as ./apiDocs; blong-realm depends on blong-lib

### T-1196 — Make blong-lib session parsing and slug regexes linear

> _2026-12-17 · core/blong-lib · done · sha256:0121c6bac74f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix `js/polynomial-redos` at `core/blong-lib/copilotSession.ts` lines 235-238
(`copilotSessionShortId`: replace the two hyphen-trimming regexes with a linear scan) and lines
309-311 (the answered-question match: use anchored linear parsing or disjoint delimiters). Add long
repeated hyphen and question-marker cases to `core/blong-lib/copilotSession.test.ts`.

- verify: `cd core/blong-lib && npm test`

Replaced copilot session hyphen trim and native answer regexes with linear parsing; blong-lib tests
pass.

### T-1210 — Make the CI report heading parser strip tags completely

> _2026-12-17 · core/blong-lib · done · sha256:8d44680b6345_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix `js/incomplete-multi-character-sanitization` at `core/blong-lib/ci/report/packagePage.ts:328` by
replacing the single `<[^>]*>` strip with a loop or linear scanner that cannot leave tag text
behind. Keep parsing old report headings unchanged on valid input; add nested and unclosed-tag
headings plus a long `<` case to `ci/report/packagePage.test.ts`.

- verify: `cd core/blong-lib && npm test`

Replaced package summary tag strip with linear scanner; packagePage tests pass.

### T-1211 — Make the allure analytics test assert the script host precisely

> _2026-12-17 · core/blong-lib · done · sha256:5eea9fc722f3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix `js/incomplete-url-substring-sanitization` at
`core/blong-lib/ci/report/allureAnalytics.test.ts:72`: replace the raw
`html.includes('googletagmanager.com')` assertion with a check that no `<script>` `src` resolves to
the `googletagmanager.com` host (parse the script tags or match the URL), while keeping the
`window.dataLayer` and report-script assertions meaningful.

- verify: `cd core/blong-lib && npm test`

Asserted script src resolves to no googletagmanager host; allure analytics tests pass.

### T-1217 — Guard blong-lib mergeWithSymbols against prototype pollution

> _2026-12-17 · core/blong-lib · done · sha256:73040094d312_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix `js/prototype-pollution-utility` at `core/blong-lib/index.ts:58`. Skip (or define via safe
assignment) string keys `__proto__`, `constructor` and `prototype` while keeping symbol keys and
normal nested merges. Add a test in `core/blong-lib/index.test.ts` merging
`JSON.parse('{"__proto__":{"polluted":true},"a":{"b":1}}')` and asserting
`({} as {polluted?: boolean}).polluted` is undefined and `a.b` merges.

- verify: `cd core/blong-lib && npm test`

Skipped dangerous string keys in mergeWithSymbols while preserving symbols; blong-lib tests pass.

### T-992 — Declare where each primitive may live in a shared placement table

> _2026-12-11 · core/blong-lib · done · sha256:9b4563647eeb_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Add `core/blong-lib/placements.ts` with `Placement`, `PLACEMENTS` and
`placementProblems(layer, group, file, kind)`, following the sketch in
[placement vocabulary](https://github.com/feasibleone/blong/issues/485#the-placement-vocabulary).
Cover every entry in `WELL_KNOWN_LAYERS` plus the structural names and the browser-only layers; keep
the table in declaration order and treat `<group>`/`<name>` as they are written there. Export it as
`@feasibleone/blong-lib/placements` in `package.json`. The table is data plus one pure function — no
filesystem, no imports from `blong-gogo`.

- verify: `cd core/blong-lib && node --run test` plus a unit test that a handler at
  `orchestrator/foo.ts` is rejected and an adapter at `adapter/foo.ts` is accepted

Added core/blong-lib/placements.ts, exported as @feasibleone/blong-lib/placements, with
placementProblems and unit tests.

### T-993 — Name the intent vocabulary and decide whether an activation is active

> _2026-12-11 · core/blong-lib · done · sha256:eb8a1f40a87f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Add `KNOWN_INTENTS` and `activationActive(activation, configNames)` to `core/blong-lib/layers.ts`,
beside `WELL_KNOWN_LAYERS`, and import the list in `core/blong-lib/layers.test.ts` instead of
restating it. The predicate is true when the activation names an active intent, and it also answers
"is this object an activation at all?" for the loader's custom-layer case: an object with any key
outside `KNOWN_INTENTS` is a config block and is not gated. Unit tests pin `{microservice: true}`
under `integration` (inactive), `{default: true}` under `release` (active) and
`{'adapter.http': true}` (a config block, so active by declaration).

- verify: `cd core/blong-lib && node --run test`

Added KNOWN_INTENTS and activationActive to core/blong-lib/layers.ts; layers.test.ts imports
KNOWN_INTENTS and pins activationActive.
