# Todo — core/blong

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern `core/blong`;
anything cross-cutting belongs in the repository-root memory.

## Open

### T-1421 — Make `storedProcedure` extensible for dialect/version options

> _2026-12-20 · core/blong · open · sha256:7a5177413bb4_

Planned in [the plan](https://github.com/feasibleone/blong/issues/570).

Allow the boolean to remain a shorthand and add an object form only when a concrete option exists
(dialect, procedure name, version header). Keep the resolved default and browser-safe model
contract.

- verify: model defaults and kukum/kopi template tests cover both forms.

## Done

### T-460 — Define the feedback payload types

> _2026-10-28 · core/blong · done · sha256:539aebb3b9b0_

Add core/blong/feedback.ts with IFeedbackTarget, IFeedbackItem, IFeedbackSessionInput and
IFeedbackShot so the browser and the realm share one shape. Verify both consumers type-check. Plan
section 6.

core/blong/feedback.ts defines IFeedbackTarget, IFeedbackItem, IFeedbackShot, IFeedbackSessionInput,
IFeedbackSession and the kind/status unions; re-exported from core/blong/types.ts (export type *
from './feedback.ts'). Both blong-browser and realm/blong-feedback type-check against them.

### T-649 — Add the blob reference contract to `core/blong`

> _2026-11-14 · core/blong · done · sha256:9b4f7bc0fd70_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

A new `core/blong/blob.ts` exporting `IBlobMeta`, `blobUriParse('blob://party/<key>')`,
`blobUriFormat`, and `blobScopeMatch(meta, scopes)`, with the `anonymous` and `authenticated` tokens
as constants (`BLOB_SCOPE_ANONYMOUS`, `BLOB_SCOPE_AUTHENTICATED`). Both the server realm and the
browser widget import this file, which is why it is here rather than in the realm (@@D-842).
`IBlobMeta` is the shape the store persists, field for field.

- verify: `blong-dev test --files core/blong/blob.test.ts` covers a URI round trip, a malformed URI,
  `any`/`all` matching, and an anonymous blob matching an empty scope list.

core/blong/blob.ts with IBlobMeta, URI parse/format and scope matching, re-exported from types.ts;
26 tap assertions, full coverage, package lints

### T-714 — Re-export the signal and error types from `core/blong/types.ts`

> _2026-11-18 · core/blong · done · sha256:4a1e8957d432_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

Make `ITypedError`, the declared-vocabulary types and the signal method type come from
`@feasibleone/lukaot`, keeping the names every realm imports. `IErrorFactory` stays the framework's
own interface, and `ILog` stays declared for the packages that import it while nothing calls a
level. Confirm the dependency direction: `core/blong` depends on lukaot, never the reverse.

- verify: `cd core/blong && blong-dev test && blong-dev lint` passes, and a grep shows no lukaot
  import inside the package's runtime code beyond the type re-export.

core/blong re-exports ITypedError, the vocabulary types and the signal method types from lukaot;
lukaot gained a declaration-only build and a types export condition so a consumer that emits JS can
read them. blong 26 assertions, gogo lint clean, manifests regenerated.

### T-762 — Add copilot to the engine kinds and its account fields

> _2026-11-23 · core/blong · done · sha256:21c4fcde32e1_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

In `core/blong/agent.ts`: `AgentEngineKind` gains `copilot`; `IAgentEngineAccount` gains
`runtimeUrl` (`host:port`, no scheme), `runtimeTokenEnv`, `runtimeToken`, `workspaceRoot`,
`timeoutMs` and `workingDirectory`, each with a comment saying what a deployment sets and pointing
at `@@D-700` for why a missing runtime fails one account only.

- verify: `blong-dev lint --files core/blong/agent.ts`

AgentEngineKind includes copilot; the account carries runtimeUrl, runtimeTokenEnv, runtimeToken,
workspaceRoot, timeoutMs and workingDirectory. Lint clean and all 42 dependents of core/blong
type-check.

### T-763 — Carry instructions, the command switch and a native suspension through a session

> _2026-11-23 · core/blong · done · sha256:7012aac39b63_

Planned in [#300](https://github.com/feasibleone/blong/issues/300).

`IAgentSessionRequest` gains `instructions`, `allowShell` and `toolDispatch` (method name, ticket
and session ids, channel); `IAgentSessionResult` gains `suspended: {promptId?: string}`. Each field
is optional so `deepseek`, `vercel`, `mastra` and `sim` compile unchanged.

- verify: `blong-dev lint --files core/blong/agent.ts` and the realm's step tests still pass

IAgentSessionRequest and IAgentStepRequest carry instructions, allowShell and toolDispatch;
IAgentSessionResult carries suspended. Every dependent package type-checks.

### T-929 — Declare the schedule record, job spec and port settings in a new `schedule` module

> _2026-12-08 · core/blong · done · sha256:8f8b214ece3a_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

`core/blong/schedule.ts` with `IScheduleRecord` (the row: `scheduleId`, `scheduleCron`, … and dates
as ISO strings), `IScheduleJobSpec` (a job declared in `job`: name, method, params, cron, zone,
parallelism, catch-up, enabled), `IScheduleSettings`, `IScheduleState` (the four method names) and
`ISchedulePort` (`tick`, `refresh`, `run`). Register the subpath as `./schedule` in `package.json`
`exports` and `dts-gen.config.json`, the way `./blob` and `./stream` are, so a realm imports
`@feasibleone/blong/schedule` and never blong-gogo.

- verify: `cd core/blong && node --run build`

schedule types, ./schedule export, build and declaration bundle verified

### T-964 — Expose the prefixed audit column set as type.audit(object)

> _2026-12-10 · core/blong · done · sha256:90bda5d26b38_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

Add `audit(object)` to the `type` object in `core/blong-lib/index.ts`. It returns the four prefixed
columns — `<object>CreatedAt` and `<object>UpdatedAt` as `dateTimeNull()`, `<object>CreatedBy` and
`<object>UpdatedBy` as `uidNull()` — and is declared on `BlongType` in `core/blong/types.ts`. The
returned object is spread into `type.Object({...})` beside the table's own columns; the suffix is
what the adapter looks for, so the prefix is the only thing a schema decides.

- verify: `cd core/blong-lib && node --run ci-test`

Added type.audit in core/blong-lib with BlongType declaration in core/blong; unit tests cover the
four nullable prefixed columns.

### T-965 — Add the migration actor constant to the framework package

> _2026-12-10 · core/blong · done · sha256:e126a58210e8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

In `core/blong/types.ts` (which already carries the runtime exports `handler`, `schema`, …) add
`MIGRATION_ACTOR_ID` — a fixed v4-shaped UUID — and export it from the package's `.` entry. It is
the one value a realm needs, because `realm/blong-access` inserts the `migration` user with that
exact id; everything else about stamping stays in the runtime, which a realm cannot import.

- verify: `cd core/blong && node --run ci-test`

Added MIGRATION_ACTOR_ID to core/blong/types.ts and rebuilt the dist entry used by runtime tests.

### T-1008 — Type-check `model()` and `schema()` definitions with `@ts-expect-error` tests

> _2026-12-11 · core/blong · done · sha256:8f42def16ddd_

Planned in [the plan](https://github.com/feasibleone/blong/issues/485).

Add `core/blong/model.type.test.ts` following the `@ts-expect-error` pattern in
`core/lukaot/src/declare.test.ts`: a `model()` whose result misses `subject` or `object` is a
compile error; a `model()` with a valid spec is accepted; a `schema()` returning a string is
rejected where the type permits it. `blong-dev lint`/`tsc` is the gate.

- verify: `cd core/blong && node --run ci-lint`

Added core/blong/model.type.test.ts with @ts-expect-error checks for model() and schema().

### T-1067 — Hand the metric registry to adapters through the runtime api

> _2026-12-12 · core/blong · done · sha256:1089e742eb22_

Planned in [the plan](https://github.com/feasibleone/blong/issues/503).

`core/blong/types.ts` gains `IApi.metrics?: IMetrics` and `Adapter.metrics?: IAdapterMetrics`, both
optional and minimal (`forAdapter`, `counter`, `gauge`, `latency`, the predefined members, `scrape`,
`history`). Optional is what keeps the browser platform, a test double and an older consumer
compiling, and `?.` at every call site is the cost of that. `AdapterBase` stores it in its
constructor from the api subset, beside `_createLog`, for the reason the class already documents:
realms never import the base.

- verify: `cd core/blong && blong-dev lint && cd ../blong-gogo && blong-dev lint` — the two type
  graphs that consume the interface compile.

Added IApi.metrics and Adapter.metrics contracts in core/blong/types.ts plus metric type exports;
tsc and lint pass in core/blong and core/blong-gogo.

### T-1198 — Make blong chat workspace URL parsing linear

> _2026-12-17 · core/blong · done · sha256:fad8faed9d5f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix `js/polynomial-redos` at `core/blong/chat.ts` lines 409-412 by parsing the workspace URL without
the `\/.*$` expression (strip scheme then take up to the first slash with `indexOf` or `new URL`).
Keep the output for `https://host/...`, bare hosts and empty input; add a long slash input to
`core/blong/chatLink.test.ts`.

- verify: `cd core/blong && blong-dev test`

Replaced workspace URL slash regex with indexOf slice; blong tests pass after building package dist.

### T-1284 — Extend IModelDetail with related model references and payload types

> _2026-12-18 · core/blong · done · sha256:b394da1ea612_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

In `core/blong/model.ts`, extend `IModelDetail` with the related-model reference shape (keeping
`object` as the table/object name or qualified `realm.table`, adding optional `keyField`,
`foreignKey`, `presentation` (`'page' | 'card'`, default `'page'`) with optional tab/card placement,
and `schema`, `cards` and `layouts` overrides), define the resolved detail type and shared
aggregate/change-envelope types (`added`, `edited`, `deleted` per related object, and
`{[object]: Row}`/`{[object]: Row[]}` aggregate types), and update the doc comments on
`IModelSpec.details`. Keep existing inline detail declarations source-compatible and do not change
the runtime behaviour of unrelated model fields. Update `core/blong-mock/defaults.ts` so
`withDefaults` fills detail defaults (`keyField` from the related model or `<object>Id`,
`foreignKey` as `<hostObject>Id`, `presentation` defaulting to `'page'`, overrides preserved)
without requiring the related model to be loaded at default time. Add tests to
`core/blong-mock/master-detail.test.ts` (or a new test) for defaults (including the card
presentation), for auto-generated page/tab placement, and for the existing
sibling-array/optional-validation behaviour (`@@D-056`).

- verify: `cd core/blong-mock && blong-dev test` and `cd core/blong && blong-dev test`

Extended IModelDetail with related-model reference/presentation/override fields, added resolved
detail and aggregate/change-envelope types, and filled detail defaults in withDefaults with tests.

### T-1326 — Add the stored-procedure opt-in to the model spec

> _2026-12-18 · core/blong · done · sha256:57ae31f6dac5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

Add `storedProcedure?: boolean` to `IModelSpec` in `core/blong/model.ts` with a comment naming the
multi-crud procedure and its migration `.sql` artifact; fill the resolved default `false` in
`core/blong-mock/defaults.ts` without changing browser behavior. Add a defaults unit test that an
unspecified model resolves false and an opted-in model resolves true, and verify the field survives
the existing model merge path.

- verify: `cd core/blong-mock && blong-dev test "src/defaults.test.ts"`

Added storedProcedure?: boolean to IModelSpec, defaulted false in blong-mock/defaults.ts and covered
default/opt-in/merge in defaults.test.ts (67 pass).

### T-1475 — Expose vocabulary and server log helpers from `@feasibleone/blong`

> _2026-12-20 · core/blong · done · sha256:68aca56d301f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

Re-export `declare`, `contribute`, and the vocabulary type surface from `lukaot`'s browser-safe root
in `core/blong/types.ts`, and add a `./node` export that re-exports the server-only log writer/UDP
helpers (`createFanoutWriter`, `createUdpWriter`, `getWriter`, `setWriter`, `stdoutWriter`,
`HEADER_SIZE`, `sendBatch`). Update `core/blong/package.json` exports and declaration build so both
subpaths resolve in source and built modes; keep `lukaot` an internal dependency of `blong`. Verify
no server-only module enters the browser bundle.

- verify: `cd core/blong && blong-dev test && blong-dev lint`; an import from `@feasibleone/blong`
  resolves `declare` and an import from `@feasibleone/blong/node` resolves the writer/UDP helpers

Exposed declare/contribute and model helpers from @feasibleone/blong root; added ./node with
writer/UDP helpers and secret helpers; updated exports/.npmignore; subpathExports tests pass; lint
green.

### T-1476 — Move `apiDocs` and `copilotSession` helpers into `@feasibleone/blong`

> _2026-12-20 · core/blong · done · sha256:81e9177124f9_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

Move the pure `apiDocs.ts` and `copilotSession.ts` implementations from `core/blong-lib` to
`core/blong` and publish them as `./apiDocs` and `./copilotSession` subpaths. Keep a compatibility
re-export in `blong-lib` only while callers migrate; the realm packages must not keep a runtime
dependency on `blong-lib`. Cover the helper tests in `core/blong` and remove the duplicate test
coverage once moved.

- verify: `cd core/blong && blong-dev test && blong-dev lint`;
  `cd tools/blong-dev && blong-dev test -- publish`

Moved apiDocs/copilotSession implementations and tests into core/blong under ./apiDocs and
./copilotSession; blong-lib keeps package re-exports; core/blong tests and publish guard pass.

### T-1639 — Compose channel titles with ticket and session state indicators

> _2026-12-26 · core/blong · done · sha256:a95505625ecc_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

Add a pure exported `chatChannelTitle` to `core/blong/chat.ts`: input
`{title, ticketState?, sessionStatus?}`, result `<indicator> <title>` truncated to 250 characters.
Indicators: `draft` `📝`, `backlog` `🗂️`, `todo` `⏳`, `inProgress`/`running` `⚙️`,
`awaiting`/`suspended` `⏸️`, `review` `👀`, `done` `✅`, `failed` `❌`, `stopped` `⏹️`; an
active/failed session state wins over a ticket state, an unknown state returns the title unchanged.
Export it from the `./chat` subpath and cover the mapping, precedence and truncation in a new unit
test beside `core/blong/chatLink.test.ts`.

- verify: `cd core/blong && blong-dev test`

Implemented and verified during plan execution.
