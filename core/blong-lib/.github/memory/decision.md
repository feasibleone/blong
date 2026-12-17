# Decisions — core/blong-lib

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`core/blong-lib`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-099 — WELL_KNOWN_LAYERS and the template file list moved to blong-lib

> _2026-09-12 · core/blong-lib · active · sha256:45b52a66f7d4_

`WELL_KNOWN_LAYERS` and `listTemplateFiles` now live in `@feasibleone/blong-lib` behind the subpath
exports `./layers` and `./template`, and gogo re-exports `src/template-files.ts` unchanged so
`copy-template.mjs` and `kopi.ts` keep working. `**/.tap/**` was added to the ignore list at the
same time, because it was leaking hundreds of coverage files into every scaffolded realm.

### D-1016 — The perf toolkit is a library utility, so it lives in blong-lib and not in blong

> _2026-11-25 · core/blong-lib · active · sha256:7fb88d6aea93_

The perf toolkit lives at `@feasibleone/blong-lib/perf` rather than in `@feasibleone/blong`. The
blong package is the framework's type surface — it is what a realm imports for `handler`, the
runtime interfaces and the schema builders — so a measurement module beside `types.ts` made a
package whose contract is declarations also a home for report code, and its `./stream` and `./blob`
subpaths are the last of that kind rather than a precedent for more. `core/blong-lib` is the
repository's utility package (merge, ids, yaml, template scaffolding), it already exports one
subpath per file, and it depends on no framework package, which is what a module built on node
builtins should look like.

`@feasibleone/blong-allure` was the other candidate and is rejected: it is the writer the ttk engine
hands results to, so a sampler and a histogram there would make a measurement toolkit depend on a
reporting backend, while `perfWrite` writes the Allure attachment itself and imports nothing from
allure. The five pieces stand as they were decided: a sample set, a summary, a histogram, a text
report and an SVG chart, with `perfWrite` putting both files on disk and a result of the report's
own tagged `perf`, because a perf run is not a step result.

### D-1091 — Sealed values use an open() envelope, not a $$ key prefix

> _2026-12-04 · core/blong-lib · active · sha256:99448bfa8bdc_

Sealed configuration values are written in an authenticated envelope, and the file form is a new
template function, `open`, rather than a `$$`-prefixed property. The `$$` convention was the other
candidate: it would have needed a renaming pass in both renderers after every render — silently
changing a property name for every consumer, and nowhere near where the template is resolved — while
a function name costs nothing because `blong-template` already resolves names from the render
context. A legacy `${decrypt('<hex>')}` value keeps working, so no tenant file had to be rewritten
at cut-over.

The envelope is `v1.<fingerprint>.<iv>.<tag>.<ciphertext>`: AES-256-GCM, with the first 8 hex of the
key's SHA-256 in the clear, so `secret open` names the key that sealed the value and the key in hand
before it fails, and a changed ciphertext fails its tag instead of opening. Opening never returns
bytes the way the CBC form did.

Provisioning (`provision`, `init`, and the rc seal) reads the tenant's
`system/provision/.master_key` and never the environment: two keys on one machine were otherwise
indistinguishable and the pass compared the shell's dev key with the cluster's (`@@F-907`). `init`
mints the key and does not copy an exported one. The `secret` verbs still fall back to
`BLONG_MASTER_KEY` when the folder holds no file — they work on any file — but they print which
source supplied the key and its fingerprint before any value. `blong-dev`'s call rc refuses the
envelope rather than sending it, because `@feasibleone/blong-lib` depends on `blong-dev`, so opening
it there is a later change.

### D-1092 — The CBC pair is part of secret.ts, not a package

> _2026-12-04 · core/blong-lib · active · sha256:5647130e84af_

The AES-256-CBC pair a configuration renders with is now twelve lines of `node:crypto` in
`core/blong-lib/secret.ts`, replacing the `ut-function.cbc` dependency. The package shipped no
types, so the module loaded it through `createRequire` with an ambient declaration and a cast, and
every consumer — `blong-config`, the server loader, `blong-login`'s refresh token, `blong-dev`'s
call rc — carried its own declaration or its own copy of the calls. All of that is gone:
`secretRenderContext` builds `encrypt`, `decrypt` and `open` in one closure from one key, and
`cipherPair` is a projection of it for callers that only seal or open a value.

The layout is the old package's, byte for byte, because values in the field only open if it is: a
random 16-byte prefix, the plaintext padded with spaces to a 16-byte multiple, a random IV, and a
reader that discards the first block (the only one that depends on an IV it does not have). The pair
also keeps the old package's pooling: one cipher and one decipher are built when the closure is, and
each call feeds them another whole number of blocks — the prefix is a buffer that is re-randomised
rather than re-allocated. Pooling is safe because every value carries its own prefix, and the block
the IV touches is the one a reader drops. Fixed fixtures captured from the old package are in
`secret.test.ts` and `callRc.test.ts`, and a one-off matrix (since removed) checked new writes
against both new readers and the old package, and old writes against the pooled reader.

Two behaviours differ on purpose. Decryption sets `autoPadding(false)` and refuses a ciphertext that
is not a whole number of blocks, where the old `validate` flag was off by default. And the pair no
longer carries a mutable IV across calls: the cipher's IV is drawn once, and the random prefix is
what makes two seals of one plaintext differ.

One copy remains, in `tools/blong-dev/src/callRc.ts`, and it opens both forms: `.blong_callrc` holds
credentials `secret seal` writes, and a tool that could not read them would send a template as a
password. The workspace cycle that prevented importing this package was later broken when the shared
lint and test runner moved into `core/blong-lib` (D-1277), so importing these helpers is possible
now; the copy is left in place because the envelope is authenticated, so a copy that drifted would
throw on the fingerprint or the tag rather than hand a credential over (`@@T-900`).

### D-1166 — One placement table is shared by the loader and kukum

> _2026-12-11 · core/blong-lib · active · sha256:41dceb6ffab2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Two checkers that disagree are worse than none: the runtime would admit what the audit rejects,
which teaches a reader to ignore the audit. `WELL_KNOWN_LAYERS` already proves the pattern — the
loader, kukum's `activation.find` and the generated docs read one table. The table is pure data
(folder pattern → allowed kinds + note) so it can be tested without a filesystem and shared by a
browser bundle.

### D-1263 — The transcript renderer is one pure module in `core/blong-lib`, shared by server and CLI

> _2026-12-14 · core/blong-lib · active · sha256:c3bb662f343d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/516).

`core/blong-lib/copilotSession.ts` accepts JSONL text or an event array and optional metadata and
returns a normalized transcript plus statistics and the Markdown string. It imports neither
`node:fs` nor React/DOM, so the realm, the browser-free CLI and a tap test all use it. Export it as
`@feasibleone/blong-lib/copilotSession` in `core/blong-lib/package.json` (the source-export shape
`./layers`/`./template` already use); `realm/blong-agent` and `tools/blong-dev` add
`@feasibleone/blong-lib` as a workspace dependency. Functional code does not belong in `core/blong`;
keeping the renderer in the lib package means two renderers (or one inside a realm) do not drift and
both the server and CLI test the same code.

### D-1265 — The conversation keeps user and assistant text plus `askHuman` questions and answers only

> _2026-12-14 · core/blong-lib · active · sha256:cd1c3678f996_

Planned in [the plan](https://github.com/feasibleone/blong/issues/516).

Include `user.message.data.content` and non-empty `assistant.message.data.content` in event order.
Exclude `assistant.message.data.reasoningText` and all `toolRequests` (which are where the reasoning
and tool calls live), `system.message`, `instruction.update`, `tool.execution_start`/`complete`
(except the question tool below), `permission.*`, hooks, `skill.invoked` payloads and telemetry.
`askHuman`/`ask_user` is promoted into the conversation as a question block from
`tool.execution_start.data.arguments.question` (with options) and an answer block from
`tool.execution_complete.data.result.content` (`answerText`, or the `User responded:` text) or the
following user message that quotes the question (`nativePrompt` from `agentSessionResume`,
`@@D-976`); deduplicate when both carry the answer. Message content is rendered verbatim — no
rewriting or summarising.

### D-1266 — Statistics come only from JSONL timestamps and usage records; reasoning time is model-call time

> _2026-12-14 · core/blong-lib · active · sha256:1c88f56376d0_

Planned in [the plan](https://github.com/feasibleone/blong/issues/516).

Runtime 1.0.124 has no separate reasoning span: reasoning text rides in `assistant.message` and each
model call emits `session.usage_record` with `usage.duration`, token counts and `reasoningTokens`.
Report _model (reasoning + generation) time_ as the sum of `usage.duration` and report
`reasoningTokens` separately rather than inventing a span. Tool time is the sum of paired
`tool.execution_start` → `tool.execution_complete` timestamp deltas by `toolCallId`, per tool name
with count, total/average/max, failures (`success === false` or `error`) and unclosed starts called
out as in flight (a running session exports as a snapshot). Turns report user messages and
`assistant.turn_start` count, and model calls count `session.usage_record`; tokens sum
input/output/cacheRead/cacheWrite/reasoning with peak input as the context high-water mark and
per-model breakdown when models differ; wall time is `session.start`/first event to last event
(minus question wait for active time). Skills come from `skill.invoked.data.name` (fallback `skill`
tool argument `skill`). Context resets count `session.context_cleared` and
`session.compaction_start`/`session.compaction_complete` pairs with token metrics when present;
`session.resume` is shown as resumes. Malformed JSONL lines are skipped and counted, unknown event
types ignored, and absent fields tolerated.

### D-1277 — The lint and test runners live in core/blong-lib and blong-dev delegates to them

> _2026-12-16 · core/blong-lib · active · sha256:79ad220938f7_

The session-export renderer made `tools/blong-dev` depend on `core/blong-lib` (D-1263), while
`core/blong-lib`'s `ci-lint` and `ci-test` scripts still invoked `blong-dev` on PATH. Removing the
`@feasibleone/blong-dev` devDependency (D-1276) cleared the Rush cycle but would break CI, where
those scripts run with no `blong-dev` binary guaranteed.

The lint and test runner implementation now lives in `core/blong-lib`: `ci/lint.ts`, `ci/test.ts`,
the report contract under `ci/report/`, and the shared spawn/mock-port utilities under `ci/utils/`.
`core/blong-lib` exposes them through package subpath exports (`./ci/lint`, `./ci/test`,
`./ci/report/*`, `./ci/utils/*`) and its own scripts use `node ./bin/lint.ts` and
`node ./bin/test.ts`, so the package needs no devDependency on `blong-dev` and still writes its
`.ci-report` slice. `tools/blong-dev` delegates to the same `runLint`/`runTest` functions and passes
its bundled `node_modules/.bin` as `binPaths`, keeping its pinned tap/allure/cspell/eslint copies
preferred. This mirrors `core/blong-lint` owning the structured lint logic while keeping one
implementation instead of duplicating the tap runner.

## Superseded

### D-1276 — Break the blong-dev/blong-lib cycle by dropping blong-dev as a devDependency of blong-lib

> _2026-12-16 · core/blong-lib · superseded · sha256:0ce24ccc94d8_

Rush rejects the workspace when tools/blong-dev depends on core/blong-lib (D-1263) while
core/blong-lib lists @feasibleone/blong-dev in devDependencies for its ci-lint and ci-test scripts.
The scripts invoke the blong-dev binary from PATH, so the devDependency is unnecessary; removing it
breaks the cycle while keeping the CLI on the shared renderer.

Removing the devDependency alone left core/blong-lib's ci-lint/ci-test npm scripts invoking
blong-dev, which may be absent in CI; the runner now lives in core/blong-lib and blong-dev delegates
to it (D-1277).

Superseded by `D-1277`.
