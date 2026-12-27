# Todo — realm/blong-core

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`realm/blong-core`; anything cross-cutting belongs in the repository-root memory.

## Open

## Done

### T-416 — Add core.label table and extend core.translation

> _2026-10-25 · realm/blong-core · done · sha256:e68f28f6bd66_

Add core.label with labelId as an ulid primary key, labelKey, languageCode, labelText, editorId and
editedAt, unique on labelKey plus languageCode and indexed on both columns, and register the table
in meta/db with the core group. Extend core.translation with translationId as the primary key,
moving resourceId plus languageCode to a unique constraint, and add editorId and editedAt. Record
what an existing dev database needs for the upgrade intent and keep the schema additive apart from
the key. Files are meta/type/schema.ts and meta/db/db.ts.

core_label added and core_translation rebuilt with translationId; both carry editorId and editedAt.
Evidence: the tap test creates and queries both tables in blong-core-kalin.

### T-417 — Implement label and resource seed merges with ownership

> _2026-10-25 · realm/blong-core · done · sha256:ce4e66ccc3d5_

Implement coreLabelMerge and coreTranslationMerge in adapter/db, parsing the YAML block scalars one
pair per line and splitting on the first separator only. Resolve the seed actor through
core.resource.ensure with type core.seed and name core.seed, and replace a row only when editorId is
null or equals that actor, counting the rest as skipped. Skip lines with an empty value. Add tap
tests in server/test covering a seeded row, a user-edited row, an empty value and an unknown
resource name.

core.label.seed and core.translation.seed parse the block scalars, stamp the core.seed actor and
keep hand-edited rows. Evidence: test.translation.flow steps seedLabels, reseedLabels and
editThenReseed pass; the merge predicate was renamed to seed because the generic merge shadows an
early-child realm override (F-598).

### T-418 — Expose translation reads and translatable-resource dropdown

> _2026-10-25 · realm/blong-core · done · sha256:8b24ec43d0cf_

Add coreLabelList and coreTranslationList returning labelKey to text and base64 resourceId to
translatedName for a languageCode parameter, plus a core.dropdown.list override that delegates to
super.exec and adds core.translationResource over the type aliases listed in the core config
translation.resourceType, labelled with the type alias and the resource name. Add
browser/orchestrator/subject/init.ts with namespace core so the browser can dispatch core methods.

core.label.list, core.translation.list and the core.dropdown.list override are implemented;
translationResource is derived from the generic map so no suite config is needed. Evidence:
listLabels, resourceTranslations and translationResourceList pass.

### T-419 — Add translation editing pages and their permissions

> _2026-10-25 · realm/blong-core · done · sha256:ca5317cf10ab_

Add coreLabelModel and coreTranslationModel under meta/model with the columns listed in the plan,
filters on languageCode and the key, browser permissions on both specs, and the language column as
static options. Add the dev and test grant the way blong-sport grants its actions and leave the real
role seed to T-415. Glob meta/model and browser in browser.ts with meta, orchestrator and component
enabled.

coreLabelModel and coreTranslationModel under realm/blong-core/meta/model, with browser permissions
and the resource picker; core is now a browser child of blong-sport and its gateway exposes
core.label.list and core.translation.list. Evidence: the Bulgarian Playwright run shows the
Translations menu group and both pages open through the sport portal.

### T-692 — Decide whether core and access are carried by every process or only the ones that call them

> _2026-11-16 · realm/blong-core · done · sha256:37de4a1c168c_

A `both` realm is carried by every process today, and it can now name the realms it serves instead
(k8sNeeds, @@D-871) — the mechanism is in place and blob uses it. `core` and `access` are the
largest candidates: both are `both`, so both own a process and a Service, which means a process that
does not carry one still reaches it and pays a hop rather than a copy of the triple graph, the
schema cache and the handlers. The trade is memory and startup against that hop, and the answer
needs an inventory of which realms actually call `core.*` and `access.*` in every suite the
repository deploys — a missing name is not a failure but a silent hop, which is why the list has to
be derived rather than guessed. Do it suite by suite where the measurement exists, and leave the
default alone where it does not: the realm's declaration is the same in every suite, so a list that
is right for one deployment and wrong for another is worse than no list.

Decided, and the decision is that the declaration carries the reach: the only in-process callers of
either realm outside their own packages are blong-access (super.core*, 11 sites), blong-gateway (5,
the authorize check every request runs) and blong-feedback (2, the ensure a write path calls), and
each now says so — access needs core, feedback needs core, gateway needs core and access — while
blong-login, whose methods dispatch access.* per call, names access. A realm that reaches core only
through type names (core.resource.resourceId in meta/type/schema.ts), browser page names
(access.user.profile) or a gateway authorize string dials the Service instead, which is correct and
costs a hop; party's super.core*/super.access* sites are all in adapter/dbTest, which no deployed
process runs. Nothing names core or access that should not, so both are now carried by their
declarers plus their own processes rather than by every pod, and the defaults are untouched for the
realms nobody names.

### T-936 — Add `core.schedule` with its cron, lease and outcome columns

> _2026-12-08 · realm/blong-core · done · sha256:7a35bd561a72_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

`meta/type/schema.ts`: the table above, with `scheduleId` from `type.increment()`, `scheduleName`
unique, an index on `scheduleEnabled` plus `scheduleNextRunAt` (the refresh reads by it), booleans
as `type.booleanNotNull()` like `agent.persona`, JSON as `stringNotNull` text. `meta/db/db.ts`:
`'core.schedule': 1`, beside the other core tables. The schema entry is also what makes
`core.schedule.find`, `.add`, `.edit` and `.remove` exist — the knex adapter answers them with no
handler. Additive only, so a dev database syncs it and an existing one needs no special upgrade.

- verify: `cd realm/blong-core && node index.test.ts`, then
  `blong-dev sql "SHOW COLUMNS FROM core_schedule"`

core.schedule schema, table band and index added; blong-core tests pass

### T-937 — `core.schedule.claim` takes a due occurrence only when a slot is free

> _2026-12-08 · realm/blong-core · done · sha256:28c6b8b6a872_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

`adapter/db/scheduleClaim.ts`, wire `core.schedule.claim`: the single `UPDATE` from section 2,
answering `{claimed: affectedRows === 1}`. It advances `scheduleNextRunAt`, sets the lease and
starts the run count in the same statement, and rows that do not match are left untouched. The first
of the two handlers, because a conditional `UPDATE` is the one thing the generic `edit` cannot say.

- verify: `cd realm/blong-core && node index.test.ts`, then the group-4 assertions

core.schedule.claim handler and refusal/parallelism assertions pass

### T-938 — `core.schedule.complete` records the outcome and frees the slot

> _2026-12-08 · realm/blong-core · done · sha256:6f37af29475c_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

`adapter/db/scheduleComplete.ts`, wire `core.schedule.complete`: the `UPDATE` from section 2 with
`GREATEST(scheduleRunningCount - 1, 0)`, the left-to-right `scheduleRunningUntil` clear, and the
outcome columns. Answers `{ok: true}` when the row was found; a missing row is `{ok: false}` rather
than an error, because a completion for a row somebody deleted is not a fault. The second handler,
for the same reason as the first: it does arithmetic on a column a caller cannot read reliably.

- verify: `cd realm/blong-core && node index.test.ts`, then the group-4 assertions

core.schedule.complete handler and missing-row assertion pass

### T-939 — `blong-core` carries the schedule port, pointed at its own table

> _2026-12-08 · realm/blong-core · done · sha256:d32d8aac5f47_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

`orchestrator/schedule.ts`: `extends: 'orchestrator.schedule'`, `namespace: 'schedule'` — the port
answers its own verbs only, while the store names are `core.schedule.*` and reach `db` through the
realm's subject port — the four `state` names defaulted to `core.schedule.*`, plus `refreshMs`,
`leaseMs` and `heartbeatMs`; `integration: {start: false}` so a test run never fires a job behind
the suite's back, and `release`/`dev` keep `start: true`. Co-located, so no line moves into
`server.ts`.

- verify: `cd realm/blong-core && node index.test.ts`

blong-core schedule port configured for core.schedule and integration clock off

### T-940 — `schedule.tick`, `schedule.refresh` and `schedule.run` drive the port by hand

> _2026-12-08 · realm/blong-core · done · sha256:4f33d0be407f_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

`orchestrator/schedule/scheduleTick.ts`, `scheduleRefresh.ts`, `scheduleRun.ts`: each reaches the
port it answered on (`this as unknown as ISchedulePort`) and calls `tick()`, `refresh()` or
`run(name)`, forwarding `$meta`. `run` answers the outcome of the dispatch it made, so an operator
can prove a job works without waiting for its hour, and the test group drives all three — no
assertion waits on a real timer.

- verify: `cd realm/blong-core && node index.test.ts`

schedule.tick/refresh/run handlers drive the port and pass in schedule flow

### T-941 — A core test group runs a due job and asserts what the row remembers

> _2026-12-08 · realm/blong-core · done · sha256:fc6b851c2ffa_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

`server/test/test/testScheduleRecord.ts` (wire `test.schedule.record`, answering its params so the
recorded result is checkable) and `server/test/test/testScheduleFlow.ts` (wire
`test.schedule.flow`): add a row through `core.schedule.add` with `scheduleNextRunAt: null` — the
generic insert, which is how any realm will seed a job — call `schedule.refresh` then
`schedule.run`, and assert the record method was called with its params,
`scheduleLastStatus: 'success'`, a `scheduleLastDurationMs`, `scheduleLastResult` holding the
answer, `scheduleRunningCount: 0` and a `scheduleNextRunAt` in the future. Wire the group into
`index.ts`'s `integration.watch.test` — a group missing there never runs.

- verify: `cd realm/blong-core && node index.test.ts`

test.schedule.flow proves run outcome, params, duration, result, slot and next time

### T-942 — The same group proves a missed occurrence is skipped unless the job opts in

> _2026-12-08 · realm/blong-core · done · sha256:739b80dc1f21_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

Two rows with the same `*/1 * * * *` expression: one with `scheduleNextRunAt` three minutes past and
`scheduleCatchUp: false`, one with `scheduleCatchUp: true`. After a `tick`, the first records no run
and only a new `scheduleNextRunAt`; the second records exactly one run despite three missed
occurrences — the "at least once, not once per miss" rule.

- verify: `cd realm/blong-core && node index.test.ts`

test.schedule.flow proves missed occurrences skip unless catch-up runs once

### T-943 — The same group proves a claim is refused while the job's slot is taken

> _2026-12-08 · realm/blong-core · done · sha256:4a4bca4c9c31_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

Call `core.schedule.claim` directly for one occurrence twice: the second answers `{claimed: false}`
and the row's `scheduleNextRunAt` is unchanged. Then a row with `scheduleParallelism: 2` and
`scheduleRunningCount: 1`, `scheduleRunningUntil` in the future, claims once and refuses the third.
Deleting the row at the end keeps the group re-runnable.

- verify: `cd realm/blong-core && node index.test.ts`

test.schedule.flow proves claim refusal, parallelism slots and missing-row completion

### T-1028 — Renumber the core tables into the bands

> _2026-12-12 · realm/blong-core · done · sha256:0bee16bf116d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

`meta/db/db.ts`: `core.type` 350 and `core.counter` 350 (no foreign key); `core.resource` 360 (one,
to `core.type`); `core.property` 361 and `core.label` 361 (one each, above `core.resource`);
`core.triple` 370, `core.translation` 370 and `core.path` 370 (two each). Add the header sentence:
numbers are local to this realm, follow the 350/360/370 bands and may repeat between tables that do
not relate; core loads before every realm that references it.

- verify: `grep -nE "': [0-9]+|order: [0-9]+" realm/blong-core/meta/db/db.ts` shows only 350, 360,
  361 and 370; `blong-dev lint --files meta/db/db.ts` from realm/blong-core

core.type/counter 350, resource 360, property/label 361, triple/translation/path 370; header states
the band rule.

### T-1102 — Add `core.config` and `core.configProperty` with their bands

> _2026-12-13 · realm/blong-core · done · sha256:742e89d755a4_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

`meta/type/schema.ts`: `config` with `configId: type.increment()`, `realmName` a unique
`stringNotNull({maxLength: 100})`, `configVersion: type.integerNotNull()`,
`editorId: type.uidNull()` and `editedAt: type.dateTimeNull()`, the foreign key to
`core.resource.resourceId`; `configProperty` with `configId: type.bigIntNotNull()` pointing at
`core.config.configId` (the parent increment is `bigint unsigned`, so a narrower FK column is
incompatible), `propertyPath: type.stringNotNull({maxLength: 255})` and
`propertyValue: type.stringNull({maxLength: 8000})`, a composite primary key and an index on
`propertyPath`. `meta/db/db.ts` numbers them `361` and `362` (local bands, above `core.resource`).

- verify: `cd realm/blong-core && blong-dev test` syncs the schema, then
  `blong-dev sql "SHOW COLUMNS FROM core_config"` from the package names the columns.

Added core.config (361) and core.configProperty (362) tables with FK to core.resource.resourceId and
bigInt configId FK; dev schema synced.

### T-1103 — Read the whole configuration and one realm's path from the store

> _2026-12-13 · realm/blong-core · done · sha256:428906994d48_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

`adapter/db/coreConfigRead.ts` (`coreConfigRead`) is the private read: `{realmName, path?}`,
answering the realm's object when `path` is absent and the value at the dotted path when it is
present; the query joins `core_config` to `core_config_property` on `configId` and filters
`realmName` (and `propertyPath`), and the rows are reassembled with `JSON.parse` per leaf.
`adapter/db/coreConfigGet.ts` (`coreConfigGet`) is the public whole-document read: one query for the
realm rows, one for their properties, assembled into `{<realmName>: {...}}`. Both read
`this.config.context.queryBuilder` and forward `$meta`.

- verify: the group's tap assertions read a nested value and an array back unchanged.

coreConfigRead returns realm object or dotted path via join; coreConfigGet returns whole document;
tap assertions pass.

### T-1104 — Write a configuration document in one transaction, bumping each realm's version

> _2026-12-13 · realm/blong-core · done · sha256:0383c141b1b3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

`adapter/db/coreConfigEdit.ts` (`coreConfigEdit`) takes the realm-keyed document. For each named
realm it upserts the row — insert at version `1` with `editorStamp($meta)`, or update the version by
one and the stamp — deletes that realm's property rows, and inserts one row per leaf
(`JSON.stringify` for arrays, scalars and `null`). The whole document is one transaction; a realm
the document does not name is untouched; the answer is the re-read document.

- verify: the tap assertions cover a removed property, a version increment and a serialized array.

coreConfigEdit upserts per named realm in one transaction, bumps version, replaces leaves with JSON
encoding, returns re-read document; tap passes.

### T-1105 — Publish `core.config.get` and `core.config.edit` with their validations

> _2026-12-13 · realm/blong-core · done · sha256:122fb2b01401_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

`gateway/core/coreConfigGet.ts` and `coreConfigEdit.ts` are `validation` handlers that make the
routes exist: `params` is `type.Object({})` for the read and
`type.Object({}, {additionalProperties: true})` for the write, and both answer a record. `auth`
stays at its default, so the gateway's `authorize` list decides. `core.config.read` deliberately
gets no validation, which is what keeps it off the gateway.

- verify: `cd realm/blong-core && blong-dev test` and the sport spec's call through the gateway.

Published core.config.get and core.config.edit gateway validations; one-config flow and sport
Playwright call succeed through gateway.

### T-1107 — Prove the store round-trips nested values and answers a property read

> _2026-12-13 · realm/blong-core · done · sha256:25701fe225de_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

`server/test/test/testConfigFlow.ts` (wire `test.config.flow`) joins `test.translation.flow` in
`index.ts`'s `integration.watch.test`. It writes
`{core: {...}, sport: {competition: {defaultRoundCount: 3}, flags: [true, false]}}`, reads the whole
document and `core.config.read {realmName: 'sport', path: 'competition.defaultRoundCount'}`, edits
again to change one property and remove another, and asserts the version moved once and the removed
property is absent. It removes the rows it wrote, so a re-run starts clean.

- verify: `cd realm/blong-core && blong-dev test "server/test/test/testConfigFlow.ts"` and
  `blong-dev sql` from the package — the join returns the property by realm and path.

Added and wired test.config.flow tap group; 16/16 core tap tests pass via node index.test.ts,
including config flow.

### T-1108 — Add the `core.config` model that composes the realms' config cards

> _2026-12-13 · realm/blong-core · done · sha256:bc32539560db_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

`meta/model/coreConfigModel.ts`: `subject: 'core'`, `object: 'config'`, `pages: 'single'`,
`objectTitle: 'Configuration'`, `menu: {group: 'Setup', title: 'Configuration', icon: 'pi pi-cog'}`,
`browser.permission` naming `core.config.get` and `core.config.edit`, and
`compose: {orientation: 'left', parts: ['sport.config']}`. Its own `schema.properties.config` and
cards carry core's settings, which the composer namespaces to `core.`. It is not `public: true`,
because the store's validations are the two explicit ones, not a generated CRUD set. The core
browser glob (`./meta/model/**/*.ts`) already loads it.

- verify: `cd realm/blong-core && blong-dev test`, and the sport spec opens
  `component/core.config.open`.

Added coreConfigModel with pages single, Setup/Configuration menu, permissions and compose
sport.config; sport Playwright opens core.config.open.

Revised after review (D-1273): coreConfigModel names no realm; it declares its own Core tab in
layouts.edit and the aggregator auto-discovers every loaded config model. Its schema root is core.

### T-1117 — Add `allocateCounter` to the core db library

> _2026-12-13 · realm/blong-core · done · sha256:97815f73defd_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

In `realm/blong-core/adapter/db/core.ts`, add an
`allocateCounter(qb, counterName, {count, atLeast})` that locks the `core_counter` row, computes the
range, raises the mark with `GREATEST`, and returns `{first, last}`; export it in `CoreLib`. Keep
`nextCounter` and its three-attempt table-column contract unchanged. Reuse `writeCounter`'s upsert
rule, not a plain overwrite.

- verify: a tap case in the core realm allocates 1, then a range of 5, then a range with `atLeast`
  above the mark and receives the expected contiguous values.

allocateCounter added to realm/blong-core/adapter/db/core.ts and exported in CoreLib; locked, atomic
range from the caller floor; core test covers 1/range/floor.

### T-1118 — Expose `core.counter.next` through the core gateway

> _2026-12-13 · realm/blong-core · done · sha256:adc236de316a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

Add `realm/blong-core/adapter/db/coreCounterNext.ts` implementing the name-agnostic allocator and
the caps on `count` and `atLeast`; add `realm/blong-core/gateway/core/coreCounterNext.ts` with the
TypeBox params/result so the method has an RPC route. The method must work in-process (the library
realm) as well as through the gateway. It must not interpret the counter name.

- verify: the core test group calls the handler in-process with a name of its own and gets
  `{first, last}`; two names have independent marks; `count: 0` and `atLeast: -1` are refused.

core.counter.next handler and gateway validation added; generic name, caps on count/atLeast;
in-process core test covers independent names and refusals.

### T-1120 — Prove concurrent allocations never repeat a number

> _2026-12-13 · realm/blong-core · done · sha256:10ff411be92c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

Add a `server/test/test/testCounterAllocation.ts` group and wire it in `realm/blong-core/index.ts`
under `integration.watch.test`. Start N concurrent allocations for one name, collect their ranges,
and assert that the union has no duplicate and that a following allocation continues above the
highest. Also assert that a second call after a simulated restart (a fresh transaction) still
continues, because the mark is in the table.

- verify: `blong-dev test` in `realm/blong-core` (or `node index.test.ts`) passes the new group
  against the dev database.

test.counter.allocation group added and wired under integration.watch.test; concurrent allocations
and fresh-transaction continuation pass.

### T-1325 — Add core-schema helper procedures for generated multi-crud bookkeeping

> _2026-12-18 · realm/blong-core · done · sha256:d8d0a260f395_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

Add private helper procedures under `realm/blong-core/meta/db/schema/` (`_core_typeEnsure.sql`,
`_core_resourceEnsure.sql`, `_core_resourceRename.sql`, `_core_tripleSync.sql`) and declare
`procedurePaths` for that folder in `realm/blong-core/meta/db/db.ts`. `_core_typeEnsure` gets or
creates `core_type` by `typeAlias` and returns the id via an OUT parameter; `_core_resourceEnsure`
is idempotent and no-ops when the resource id or `(type, name)` already exists;
`_core_resourceRename` updates only `core_resource.resourceName`; `_core_tripleSync` reconciles
subject/predicate edges from a JSON array of object ids and bumps the
`access_pathRefresh.generation` counter in `core_counter` inside the caller's transaction so the
durable rebuild covers them. Keep the procedures private (`_` prefix) and deterministic, and make
their sync order precede generated model procedures. Add tap/integration coverage proving idempotent
ensure, rename, empty/full edge reconciliation and the generation bump.

- verify: `cd test/blong-int-adapter && blong-dev test "mysql.test.ts"`

Added _core_typeEnsure, _core_resourceEnsure, _core_resourceRename and _core_tripleSync in
realm/blong-core/meta/db/schema/ and wired procedurePaths; real-MySQL probe covers helper behavior.

### T-970 — Let core.resource.ensure take a fixed resource id

> _2026-12-10 · realm/blong-core · done · sha256:67ac18662719_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

Add an optional `resourceId` to the params of `adapter/db/coreResourceEnsure.ts`: when given, the
insert uses it instead of `newUuid()`, and the existing by-name lookup still runs first so a second
call finds the row. Refuse an id that is already bound to a different resource name. This is what
makes the migration actor's identity deterministic across databases.

- verify: `cd realm/blong-core && node --run test`

core.resource.ensure accepts a fixed resourceId, refuses an id bound to another name and stamps
core_resource and entity rows when the adapter context provides auditStamp.

### T-973 — Give core_resource the audit columns for every resource-backed table

> _2026-12-10 · realm/blong-core · done · sha256:89c35c64476a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`...type.audit('resource')` on the `resource` table in `realm/blong-core/meta/type/schema.ts` (it is
the one table the others reuse), and make sure `meta/db/db.ts` still declares it. `core_triple`,
`core_type`, `core_property`, `core_label` and `core_translation` are written by seeds too: give
each `...type.audit('<object>')` except `core_path`/`core_counter`, which are derived aggregates
rebuilt in bulk — record that exception in the decision entry rather than the code.

- verify: `cd realm/blong-core && node --run test`

core_resource declares type.audit('resource') and resource-backed tables reuse it through the join.

### T-1667 — Add a public realm-filtered read of the configuration store

> _2026-12-27 · realm/blong-core · done · sha256:523b4853a9a1_

Planned in [the plan](https://github.com/feasibleone/blong/issues/641).

Add `realm/blong-core/adapter/db/coreConfigPublic.ts`, a private handler like `coreConfigRead.ts`
with no gateway validation, so no route is published (`@@D-1227`). Its params are
`{realms?: string[]}`; it reads through the injected core library (`readConfigDocument` /
`assembleConfig`; extend `readConfigDocument` in `adapter/db/core.ts` with an optional realm list if
one query is cheaper than per-realm reads) and returns only the realm slices named in `realms`. A
missing, empty or non-string list answers `{}`; a realm absent from the store is omitted; a realm
present in the store but not named is never returned. Extend
`realm/blong-core/server/test/test/testConfigFlow.ts` with a group that writes `core`, `sport` and
`login` slices and asserts the named realms come back, an unnamed realm never does, and `{}` params
answer `{}`.

- verify: `cd realm/blong-core && blong-dev test` (the `test.config.flow` group)

Added core.config.public private realm-filtered read, realm list support in readConfigDocument, and
test.config.flow assertions for named/unnamed/empty/non-list and cleared null leaves; direct node
index.test.ts passes (tap loader issue is F-971).
