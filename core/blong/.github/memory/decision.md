# Decisions — core/blong

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`core/blong`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-059 — A library exposes its handler bindings under ILib.methods

> _2026-08-20 · core/blong · active · sha256:286e1830cd2e_

`ILib.methods?: LibMethods` was added to `core/blong/types.ts`
(`LibMethods = {[m: string]: LibFn | undefined}`), so a `library()` factory returns its object
DIRECTLY and the conventional `methods` member holds the resolved handler bindings, typed through
ILib. Handlers destructure `lib: {methods = {}, ...}` (the default is needed because the member is
optional) and call `methods.<name>?.(...)`. Libraries do NOT re-export config constants — handlers
read `config` directly and the library keeps only the method resolution plus pure helpers;
`blong-login/sessionLib.ts` is the reference implementation with 11 `login.methods.*` bindings.
Trade-off: members other than `methods` are `LibFn` with unknown returns, so a call site needing a
precise type needs a generic (one place: `sha256Hex<string>` in a string comparison). Verified:
core/blong, blong-login, blong-access and blong-gogo lint green; tap access 37/37, party 15/15,
gateway 20/20, kopi 6/6; Playwright 21 passed.

### D-100 — IPlatformApi gained an optional mkdirSync for scaffolders

> _2026-09-12 · core/blong · active · sha256:a89c6b7145c5_

Scaffolders must create directories, and the alternative was requiring every caller to pre-create
them. It was added as optional so the browser stub stays valid.

### D-266 — One progress array on the invocation, replaced outright

> _2026-09-25 · core/blong · active · sha256:27d2b6c341d4_

meta.checkpoints and meta.decisions are gone, replaced by meta.progress, one array holding points
and branches in the order they were announced. Two arrays could not say where a branch sat relative
to the points: a report groups by the region chain each entry names, and the order is what makes the
nesting visible. Each entry is record-shaped (kind point with name, data and timestamp; kind region
with discriminator, candidates, chosen, values) and both shapes name the branches they sat inside.
No alias was left behind, and the transport field was renamed with it: the JSON-RPC response, the
MLE envelope and the receive codec carry progress, so a caller collects what a callee announced
under the name the callee used. The demo scenarios reach the handlers over that wire and assert on
their own meta.progress, which is what exercised the rename; their run does not complete yet (see
the demo friction and todo entries).

### D-267 — A region in meta carries names, not the log position

> _2026-09-25 · core/blong · active · sha256:2e7ff53ac557_

The log keeps its own RegionMark with an id and pointsBefore, which describe a place in the
execution that minted them: a position is only meaningful inside the process that assigned it, so a
chain that arrived over the wire from another process would bring a number that means nothing
locally. The mark copied onto meta progress entries therefore keeps the three names only
(discriminator, candidates, chosen), and a report identifies a group by the chain of names rather
than by an id. pointsBefore is deliberately not copied either: it counts points still pending for
the next record, while the array counts everything announced, so the two would disagree.

### D-280 — Progress reports double their gap, up to five minutes

> _2026-09-26 · core/blong · active · sha256:74d6629afc35_

The progress reporting of a long step now backs off instead of repeating on a fixed cadence: the
first report comes when the step crosses `thresholdMs`, and each later one comes after twice the gap
of the one before it, capped at `MAX_PROGRESS_INTERVAL_MS` (five minutes). A step that ran an hour
used to print a line every five seconds, which is the excessive logging the reporting exists to
avoid; with defaults it now prints at 1 s, 6 s, 16 s, 36 s, 76 s, 156 s and then every five minutes.

Two things to know before changing the options. `withProgress` is declared in three places — the
implementation in `core/blong-lib/index.ts`, the `withProgress` entry on the lib surface in
`core/blong/types.ts`, and `ILogger.progress` on the same file — so an option added to one is
silently unusable from the other two, which is what happened to `slowMs` until it was noticed while
adding this one: the runtime forwards its options wholesale, so only the types were wrong. And the
cap applies to the gap, not to the count: a step that never finishes keeps reporting, just rarely.

### D-869 — A stream helper a handler needs is published by the shared package, not the runtime

> _2026-11-15 · core/blong · active · sha256:984e33f8441d_

A route that asked for its raw body is handed the request stream and must enforce its own ceiling,
because a route's bodyLimit is checked while a body that is held is parsed and a stream is never
held. The enforcement was limitBytes in the runtime, and the blob realm imported it from there,
which is the one dependency realm code may not have: the deploy tree has no @feasibleone/blong-gogo,
so the migration Job died at module load and took the pods with it (@@F-750). The helper now lives
in core/blong/stream.ts and is published as the @feasibleone/blong/stream subpath, with the runtime
re-exporting it from rawBody.ts so there is still one implementation and the runtime's own test is
unchanged. A new entry point rather than an addition to blob.ts because the browser imports that
module — core/blong-browser reads BLOB_URI_SCHEME and blobUriParse from it — and node:stream has no
meaning in a browser bundle; stream.ts is therefore server-only and absent from the package root for
the same reason. The entry needed the two things this repository has learnt an entry needs: the
exports map, and a line in .npmignore, because that file starts by excluding everything and a
declared entry that is not brought back ships nothing (@@F-746). The publish guard passes over it.

### D-898 — `ITypedError` becomes lukaot's error shape, re-exported by `core/blong`

> _2026-11-18 · core/blong · active · sha256:42124db77acc_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

The

gateway, the expected-error matcher and every unconverted realm read the type from
`@feasibleone/blong/types`. lukaot defines it (a library usable outside the framework must own its
contract) and `core/blong` re-exports it, so one shape reaches both worlds and no realm changes an
import. `ILog` and `ILogger` keep their declarations so existing imports still compile, but no level
is called anywhere after this plan; deleting them is deferred.

### D-903 — The vocabulary types reach blong through lukaot's declarations, not its sources

> _2026-11-18 · core/blong · active · sha256:0b14ed33d221_

The vocabulary types are re-exported from `@feasibleone/lukaot` by `core/blong/types.ts`, as the
plan asked, but the route is not the obvious one: `core/blong` cannot import lukaot's sources at
all. lukaot exports its `.ts` files and imports with `.ts` extensions, which a consumer may only
compile with `allowImportingTsExtensions`, and that flag is legal only beside `noEmit` or
`emitDeclarationOnly` — while `core/blong` emits JavaScript through heft's TypeScript plugin, whose
`default` condition is `./dist/types.js`. Re-exporting from the sources therefore failed with 35
TS5097 errors before a single line of blong was type-checked.

So lukaot gained a declaration build: `tsconfig.build.json` (extends the package's own, emits
declarations only, excludes tests) and the four export entries now carry a `types` condition
pointing at `dist/*.d.ts` while `blong-dev` and `default` keep the sources. A consumer type-checks
the declarations and loads the sources; the package keeps the properties it had — no emitted
JavaScript, sources published, one format — and gains a shape every consumer can read without the
flag.

What this costs is a build-order requirement: `core/lukaot/dist` must exist before anything that
type-checks against it, so `rush build` (which orders by dependency) is the entry point, and a bare
per-package lint on a fresh tree fails until it has run. The alternative — lukaot importing blong's
types and extending them — was rejected: it reverses the dependency the plan pins, and lukaot would
then need blong's declarations to describe its own error.

`ITypedError` also gained the transport fields the framework stamps on a thrown failure (`method`,
`code`, `req`, `res`) in lukaot rather than in the re-export, because a realm that catches one reads
them there; `params` widened from `object` to `unknown` with the shape, which is the change most
likely to surface in a realm that assumed otherwise.

### D-1146 — The four columns are prefixed with the table's object name

> _2026-12-10 · core/blong · active · sha256:aec1563c6461_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`core_resource` gets `resourceCreatedAt`, `party_person` gets `personCreatedAt`, `ticket_workflow`
gets `workflowCreatedAt`. The prefix is the object name the schema keys the table by — the table
name without its subject — so `core.resource` reads `resource…`, not `coreResource…`. A bare
`createdAt` cannot say which table's clock it is once two tables are joined, and the generic read
joins `core_resource` for every resource-backed row.

### D-1147 — `type.audit('<object>')` is the only declaration of the four

> _2026-12-10 · core/blong · active · sha256:72a5fe6d1a92_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

The helper lives on the `type` object beside `dateTimeNull()` (`core/blong-lib/index.ts`) and is
declared on `BlongType` (`core/blong/types.ts`), so a schema spreads it as
`...type.audit('person')`. It returns the prefixed names; the prefix is a parameter because the
builder cannot know the table. `createdBy`/`updatedBy` are `uidNull()`: the actor is a
`core.resource` id, the same value `$meta.auth.actorId` carries.

### D-1151 — The actor columns carry no foreign key

> _2026-12-10 · core/blong · active · sha256:49d602309a51_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`createdBy`/`updatedBy` are `uidNull()` with no constraint. An FK to `core.resource.resourceId`
would order every seed behind the migration user's own seed, fail in a database that carries the
schema but not the access realm, and refuse a row that arrived from another database by mirror or
restore. Provenance is a fact about an actor that may no longer be in this database; the id is kept,
the constraint is not.

### D-1153 — The migration actor is a fixed UUID with nothing that can authenticate

> _2026-12-10 · core/blong · active · sha256:c9ac011446bf_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

A constant `MIGRATION_ACTOR_ID` (a fixed v4-shaped UUID) in `core/blong/types.ts` names the actor in
every database and every release, so a seed's id is comparable in code, in SQL and across a restore.
`realm/blong-access` seeds the matching `core_resource` (`access.user` type, name `migration`) and
`access_user` row with `isActive: 1`, no `access_credential` and no `hasRole` edge — the login gate
and `access.credential.check` need both to let an identity in.

### D-1252 — A conversation link names its Slack workspace, or it opens nothing

> _2026-12-13 · core/blong · active · sha256:1cad5c3b8373_

`https://slack.com/app_redirect?channel=C0CS413NHM4` is Slack's deep link and it does not say which
workspace: a person signed in to several had the channel looked up in whichever workspace their
client used last, where the id means nothing, so a session's channel link opened nothing. Measured
against Slack on 2026-12-13 with the deployment's own bot: `app_redirect?channel=…&team=<team id>`
is accepted (302 into that workspace), `team=feasible` — the workspace's _name_ — is a 404, and
`https://feasibleone.slack.com/…` answers inside that workspace. So the disambiguator is the team id
Slack gives, or the workspace's own address; neither is something this repository can invent.

The first attempt used `chat_account.workspace` as the subdomain and was wrong for a reason worth
recording: that column is this repository's **record key** for the workspace (`feasible`), not the
workspace's Slack name, which is `feasibleone` and comes with a team id (`auth.test` answers
`team: feasible.one`, `team_id`, `url: https://feasibleone.slack.com/`). A link built from the
record key opens nothing, so the identity had to come from the platform.

The link is built by one function, `chatChannelUrl` in `core/blong/chat.ts`, exported as a value
through `types.ts`: the team id when it is known
(`https://slack.com/app_redirect?channel=…&team=…`), the workspace address when only that is known
(`https://<workspace>.slack.com/app_redirect?…`), and the unscoped link when neither is — a wrong
link is worse than an unscoped one. The identity itself is `chat.account.identity`: the chat realm
asks the adapter's `slack.workspace.identity` (an `auth.test` with the account's token, which the
adapter holds and the realm never sees), maps `team_id`, `team` and `url`, and remembers them per
account for the life of the process — a token belongs to one workspace and a workspace does not
move. The account row is not consulted for this and needs no new column.

The session page asks `chat.account.identity` once per open for the account its `channelKey` names
(the chat realm registers its browser subject, which is what makes the call answer at all), and
`plan init` asks it through its own replaceable runner before it writes `channelUrl`, only when it
is writing a link. `blong-dev` keeps its own `planChannelUrl` with the same rule because that tool
deliberately does not depend on `@feasibleone/blong` — a guard test keeps the dependency out — so
both are pinned by their own test.

What this does not repair: a `channelUrl` already stored in a plan file keeps whatever it was
written with. Re-running `plan init` on that plan rewrites it; `plan sync` does not, because the
field is the plan's own record of a channel rather than something a sync recomputes.

The route is a capability item too: `chat.account.identity` is granted in the chat realm's
authorization seed to both `chatView` and `chatManage`, because the link is drawn for whoever may
read a session and the route names a workspace rather than a credential. A unit test beside the seed
reads every file under `gateway/chat` and fails if one is missing from `chatManage`, which is the
check that catches the next route added without a grant — the seed is applied by the `upgrade`
intent, so an existing deployment needs that run before the route answers.

The function is a value, and that is what decides where it lives. The root entry `types.ts` carries
types only: a relative value specifier there can be `./chat.ts`, which the emitted `dist/types.js`
does not resolve, or `./chat.js`, which a process loading the source cannot resolve — the two paths
disagree and tsc refuses the one the source needs. So `chatChannelUrl` sits in `chat.ts` beside the
interfaces it composes and is reached through the `./chat` subpath, the way `./blob` and `./stream`
expose the other pure helpers of this package; the browser build aliases that subpath to its source
in `core/blong-browser/src/vite.ts`, where a subpath nobody aliased would otherwise be read as a
directory.

One consequence of a subpath whose `types` condition names the source: the file has to be
re-included in the package's `.npmignore`, whose allow-list publishes `dist/` and the entry modules
and nothing else. Without it the tarball ships a subpath that resolves to nothing, which is the
failure `blong-dev publish check` exists for (@@F-488) and what it reported as `chat.ts`.

### D-1318 — Related models extend the existing `details` declaration

> _2026-12-18 · core/blong · active · sha256:df7bea46bcb6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

`IModelDetail` gains a related-model reference, FK/key defaults and schema/card/layout overrides
instead of a second `related` field, because `details` already generates sibling arrays, cards,
tabs, optional validation and the knex adapter's FK-detected detail persistence. A declaration whose
`object` is a same-subject name or a qualified `realm.table` resolves the loaded model and reuses
its schema/UI; legacy inline detail declarations keep working, with their inline properties
overriding the related model where both exist. The FK column to the host is hidden in the embedded
table/editor because the back end owns it.

### D-1319 — Related tables ride as sibling keys beside the main object in the aggregate

> _2026-12-18 · core/blong · active · sha256:d1c673d8e3c1_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

The form value, get response and save response use the table/model object names as top-level keys —
`{athlete: {...}, participation: [...]}` — matching the requested example and the current
sibling-array implementation and validation (`@@D-056`). This supersedes the nested wording of
`@@D-039`. The keyed-by-PK map alternative is deferred to a later phase; phase 1 fixes the array
shape with a stable per-model key field.

### D-1320 — Writes send a per-table change envelope and reads return the full aggregate

> _2026-12-18 · core/blong · active · sha256:97cb2971bbe8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

A save request carries the main object and, for each related table that changed,
`{added: Row[], edited: Row[], deleted: [pk]}`; an omitted related key means unchanged, `added` rows
have no PK value, `edited` rows carry their PK and the complete row, and `deleted` lists primary-key
values. Every get/add/edit response returns the full aggregate keyed by table, including generated
PKs and server-derived values, so the client can reset its baseline and transition from create to
edit. This envelope maps directly to the operation sequence phase 3's stored procedure will execute
and to phase 2's generated validation.

### D-1325 — The related declaration names its FK and key fields with convention defaults

> _2026-12-18 · core/blong · active · sha256:65f834f5bc67_

Planned in [the plan](https://github.com/feasibleone/blong/issues/553).

`foreignKey` defaults to `<hostObject>Id` (for athlete/participation, `athleteId`) and `keyField`
defaults to the related model's key field; both can be overridden in the detail declaration. The
browser uses them to hide the FK and key rows; phase 2 verifies the relation against the table
schema constraints (`meta/type/schema.ts`), which remain authoritative for the single-FK scope.

### D-1350 — The model opts in with `storedProcedure: true` and its `.sql` file lives beside the model

> _2026-12-18 · core/blong · active · sha256:a73817600842_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

`IModelSpec.storedProcedure?: boolean` defaults to `false` in `withDefaults`, so existing models and
new realm scaffolds are unchanged. Opt-in applies to the model's own table plus its declared detail
tables, verified against the table schemas with the phase-2 rules (table exists, key column exists,
FK targets `${subject}.${object}.${keyField}`); a broken declaration fails migration instead of
silently generating a wrong procedure. The generated `.sql` is an artifact named after the procedure
next to the model, deterministic with no timestamps, and regenerated during migration when it
differs.

### D-1438 — `@feasibleone/blong` is the only framework package an artifact imports

> _2026-12-20 · core/blong · active · sha256:56d588a4445f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

A realm or suite imports `@feasibleone/blong` or one of its published subpaths; no other
`@feasibleone/*` package is a runtime dependency of artifact code. The image supplies that one
package at fill time, and the artifact excludes the rest of the platform closure. Rejected: carrying
the platform closure in every artifact (duplicates the framework and hides accidental internals) and
linking the whole closure (the current `D-1407` approach, which made every runtime package
resolvable from realm code).

### D-1440 — Vocabulary and server log primitives travel through `@feasibleone/blong` subpaths

> _2026-12-20 · core/blong · active · sha256:8a056d90d679_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

`declare` and `contribute` are re-exported from `@feasibleone/blong`'s browser-safe root so realm
`lukaot/signal.ts` and `lukaot/error.ts` files stop naming `lukaot`; the server-only writer and UDP
framing helpers are exported from `@feasibleone/blong/node`. `lukaot` stays an image-internal
package and never appears in realm imports. Rejected: injecting writers through a new runtime
service or duplicating the UDP frame layout in `blong-log`.

### D-1444 — core/blong runtime source imports use .ts with rewriteRelativeImportExtensions

> _2026-12-20 · core/blong · active · sha256:eafd213612e8_

`core/blong`'s runtime source entry (`types.ts`) is imported directly under the `blong-dev`/`types`
conditions, so its new relative runtime re-exports use `.ts` extensions and
`core/blong/tsconfig.json` sets `rewriteRelativeImportExtensions: true`; the emitted `dist` still
carries `.js` specifiers. Rejected: inlining the model helpers into `types.ts` or adding runtime
files under a build-only condition.

### D-1545 — Channel title carries the state indicator, composed in one shared helper

> _2026-12-26 · core/blong · active · sha256:1dfa2d912099_

Planned in [the plan](https://github.com/feasibleone/blong/issues/630).

Slack keeps a channel's readable title in its purpose, and the topic already leads with the issue
link (`@@D-805`, `@@D-812`). One pure helper in `core/blong/chat.ts` maps ticket and session state
to an emoticon prefix (`📝` draft, `🗂️` planned, `⏳` todo, `⚙️` in progress, `⏸️` awaiting answer,
`👀` review, `✅` done, `❌` failed, `⏹️` stopped) and truncates to Slack's 250 characters, so plan
tooling, the chat realm and the agent realm cannot drift apart. Every update is best-effort; a
channel that refuses the purpose never blocks work.

## Superseded

### D-1006 — A perf run reports a distribution and attaches it through five separable pieces

> _2026-11-24 · core/blong · superseded · sha256:0c361cef3c2f_

`@feasibleone/blong/perf` keeps the measurement and the reporting apart: a sample set, a summary, a
histogram, a text report and an SVG chart, with `perfWrite` putting both files on disk and, when an
Allure results directory exists, under the `uuid-attachment` names that directory reads, referenced
by one result of its own. The split is what makes the next transport's measurement cheap: a test
times what it likes, hands the numbers over, and gets a distribution, a histogram a reader can scan
without the chart, and a picture the report shows. A perf report is written as its own Allure result
rather than an attachment of a step because the framework's result writer owns step results and a
perf run is not one; the tag `perf` is what groups them in the report.

the module moved to @feasibleone/blong-lib/perf so that blong stays the type surface

Superseded by `D-1016`.

### D-1441 — Pure `apiDocs` and `copilotSession` helpers move behind `@feasibleone/blong` subpaths

> _2026-12-20 · core/blong · superseded · sha256:2c4ddf4b10f2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/577).

`apiDocs` is a small JSON inventory reader/writer shared by `blong-realm` and `blong-kustomize`;
`copilotSession` is a pure renderer shared by `blong-agent` and `blong-dev`. Both have no dependency
on the realm layer and become `@feasibleone/blong/apiDocs` and `@feasibleone/blong/copilotSession`;
`blong-lib` may keep a compatibility re-export until callers move, then the runtime dependency is
removed. Rejected: duplicating the helpers in each realm and leaving `blong-lib` importable by
realms.

Superseded by `D-1446`.

apiDocs and copilotSession moved on to @feasibleone/blong-fn subpaths.

## Retired

- D-281 — retired 2026-11-15 — the id is held by core/semantic-log; re-added under the id the tool
  assigns
- D-1000 — renumbered to D-1006 (2026-11-24)
