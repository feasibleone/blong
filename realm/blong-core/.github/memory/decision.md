# Decisions — realm/blong-core

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`realm/blong-core`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-186 — core.resource.ensure verifies the row, heals a ghost and can allocate a counter

> _2026-09-16 · realm/blong-core · active · sha256:5795ebeea041_

User decision (recorded in the retired semantic-log memory): the entity insert keeps INSERT IGNORE,
because merge() would overwrite any unique key (F-115), but the row is now read back and a missing
one raises an error, so no path can report success with no entity row. An existing resource whose
row is missing is healed instead of staying broken forever, and an allocate option (column/max)
fills a unique counter column the caller left blank. The allocation logic lives in core.nextCounter
(MAX + 1, never reused, ceiling enforced). Blast radius checked: access_role.roleBit is the only
unique non-PK key among the tables this helper writes to (gateway_bundle, gateway_subscription and
access_acl are inserted directly), so the verification only changes the role path plus ghost
healing.

### D-1123 — The record is the `schedule` object, so most of the store is the adapter's own vocabulary

> _2026-12-08 · realm/blong-core · active · sha256:4d33d1c7bebf_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

An object of `scheduleJob` would have made the wire name `core.scheduleJob.find` — a two-word object
in a three-part name, a primary key `scheduleJobId` on a table whose siblings key on `<object>Id`,
and a file `coreScheduleJobFind` that reads as four parts. As `schedule`, the table is
`core_schedule`, the key `scheduleId`, and `find`, `add`, `edit` and `remove` are answered by the
knex adapter from the schema entry with no handler at all. Only `claim` and `complete` are written,
because neither is expressible as a generic write.

### D-1125 — A claim advances `scheduleNextRunAt` in the same statement that takes the slot

> _2026-12-08 · realm/blong-core · active · sha256:eff06690cab3_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

A process that dies between claiming and completing would otherwise leave `scheduleNextRunAt` in the
past for ever and re-run the same occurrence on every start. Moving the next time with the claim
makes the schedule progress even when the run it started never reports. The outcome columns are then
only a report, and a lost report costs one unknown status, not the schedule.

### D-1127 — Liveness is a lease on the schedule row, not a run table

> _2026-12-08 · realm/blong-core · active · sha256:1daa9eac00c5_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

`scheduleRunningCount` and `scheduleRunningUntil` answer "may I start one now" in the same `UPDATE`
that takes the slot, which is the whole coordination. A run table answers the same question with a
count over rows and makes every claim a transaction with a read; it is the right home for history
and the wrong shape for a hot path. `claimId` is deliberately absent now: the run table adds it, and
the method payloads are objects, so adding it later breaks no caller.

### D-1130 — A row with no `scheduleNextRunAt` is scheduled by the orchestrator

> _2026-12-08 · realm/blong-core · active · sha256:7e547b0cf258_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

The realm that seeds a job knows its expression and nothing about the clock, so the seed writes no
cron math. The port computes `cronNext(now)` for a null `scheduleNextRunAt` and stores it through
`edit`, which also makes a freshly inserted row runnable without a restart.

### D-1131 — `blong-core` owns the first instance and the only table; no realm seeds a job yet

> _2026-12-08 · realm/blong-core · active · sha256:b3bedc0ce353_

Planned in [#451](https://github.com/feasibleone/blong/issues/451).

The store is core's because core is the library realm every process already carries, so the table
exists wherever a scheduler could run. Seeding belongs to the realm that owns the job, and that is
the next plan.

### D-1152 — A resource-backed table reuses `core_resource`'s columns

> _2026-12-10 · realm/blong-core · active · sha256:bfb28b830fa0_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`party_person`, `party_organization`, `access_user`, `access_role`, `gateway_application` and the
named sport classifiers all have a PK that is an FK to `core.resource.resourceId`. They gain no
columns of their own: `core_resource` gains the four, the adapter writes the resource row when it
writes the entity row, and the generic read joins it (it already joins for `resourceName`). This is
the instruction that keeps one audit trail per node rather than two that can disagree.

### D-1226 — Configuration is stored as a realm row and one row per leaf property

> _2026-12-13 · realm/blong-core · active · sha256:d7cb4955f8e5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

The realm row is the realm's identity, its version and its audit stamp; the property row is the
value, addressed by `(realmName, propertyPath)`. That is what makes "the property at this path in
this realm" a join — `core_config` to `core_config_property` on `configId` — rather than a JSON path
a database cannot index. The alternative, one JSON document per realm, is smaller but answers no
query the plan's requirement asks for; a later per-property index would have to re-read and rewrite
the whole document.

### D-1227 — The public API is two gateway methods, and the private API is a handler no validation publishes

> _2026-12-13 · realm/blong-core · active · sha256:69347b038291_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

The editor needs a read and a write, and both are authenticated and guarded by a capability. A realm
needs a read in-process, with no route and no session. In Blong the gateway is built from
validations, so one file per public method and no validation for the private one is the whole
distinction; no second mechanism is invented.

### D-1231 — The store holds non-secret configuration; secrets stay in the rc file or the vault

> _2026-12-13 · realm/blong-core · active · sha256:57a02301b55a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

The page renders values as fields, the API returns them to an authenticated operator, and the store
is a plain table in a database backup. A credential, a private key or a token does not go in it; the
long-term goal's "infrastructure only in the rc" is about startup access, not about moving secrets
into a form.

### D-1232 — Each realm's row carries a version now, so a change subscription needs no migration

> _2026-12-13 · realm/blong-core · active · sha256:f1d18c6baf4b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

The future goal is a realm reacting to a configuration change. `configVersion` and `editedAt` are
written by every edit today, so a poller or a publisher reads a fact the store already keeps; a
store without them would need a schema change and a backfill before the first subscriber.

### D-1237 — The public route is the generic `core.counter.next`, and the ACL is the only scope control

> _2026-12-13 · realm/blong-core · active · sha256:1f08fac61a5c_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

The owner chose a generic allocator over a memory-specific route: the route takes a counter name and
answers a range, and who may call it is the permission the gateway checks. The consequence a later
reader needs is stated rather than hidden: the method-level capability cannot see the name a caller
passes, so a holder may name any counter in `core.counter`, including `access_role.roleBit`. The
capability is granted to two roles only, and the risk is recorded in [Risks](#risks). A name-scoped
ACL does not exist in this gateway, so "control the scope with ACL" means controlling who allocates,
not what they may name.

### D-1238 — The counter name is `core.memory.<kind>`, one per kind

> _2026-12-13 · realm/blong-core · active · sha256:70fffa4faa87_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

Ids are already unique per kind across the workspace, because `highestId` scans every file of the
kind. One counter per kind reproduces that namespace exactly, and the kind word is what the tool
appends to the prefix it owns. The route stays generic; the naming convention lives in the tool.

### D-1239 — Allocation reserves a range atomically from the caller's local floor

> _2026-12-13 · realm/blong-core · active · sha256:f2de2eb66560_

Planned in [the plan](https://github.com/feasibleone/blong/issues/510).

The payload is `{counterName, count = 1, atLeast = 0}` and the answer `{first, last}`. `atLeast` is
the caller's `highestId(root, kind)`, so a workspace whose tree is ahead of the shared mark — a
fresh deployment, a branch with legacy ids — cannot be handed a number it already holds. `count`
lets a batch writer reserve its whole block in one round trip. The row is read `FOR UPDATE`, the
value is `max(mark ?? 0, atLeast) + 1`, and the mark is raised with `GREATEST` inside the same
transaction, matching `writeCounter`'s rule that a loser must not lower the mark. A crash after
allocation leaves a gap, which is acceptable because numbers are never reused.

### D-1271 — The configuration editor stores the authenticated actor id through Crockford decoding

> _2026-12-15 · realm/blong-core · active · sha256:14d4aca7fecc_

$meta.auth.actorId is a 26-character Crockford ULID string, while editorId is binary(16) with a
foreign key to core.resource.resourceId. Because coreConfigEdit writes inside a knex transaction
rather than through the generic typed write path, it converts the actor id with the framework
crockfordDecode; the matching toBinary16 fallback now decodes the same way.

### D-1348 — Core-schema bookkeeping is delegated to private helper procedures in `blong-core`

> _2026-12-18 · realm/blong-core · active · sha256:5e5d5042aba9_

Planned in [the plan](https://github.com/feasibleone/blong/issues/555).

Generated multi-crud procedures call `_core_typeEnsure`, `_core_resourceEnsure`,
`_core_resourceRename` and `_core_tripleSync` from `realm/blong-core/meta/db/schema/*.sql` instead
of inlining `core_type`/`core_resource`/`core_triple`/`core_counter` writes. `core` is a library
realm carried by every process that writes to the database (the core schema exists in each such
database), so the helpers are present wherever a generated procedure runs and sync through core's
`procedurePaths` before generated model procedures. This keeps resource/edge and path-generation
rules in one place and keeps generated `.sql` smaller and readable; `add`/`edit` call only the
helpers the model's table shape needs (resource-backed, `resource.nameColumn`, declared `edges`),
and plain detail tables stay free of core bookkeeping. The helpers are private (`_` prefix) and
never bound as API handlers.

### D-1571 — A cleared configuration leaf is omitted when the document is flattened

> _2026-12-27 · realm/blong-core · active · sha256:5e98eed21e30_

A configuration field the editor clears arrives at `core.config.edit` as `null` (the text widget
writes `null` for an emptied input). `flattenConfig` now omits `null` leaves as it already omits
`undefined`, so the property row is not written and the absent stored property leaves the rc and
build-time layers in force (`@@D-1568`). Storing `null` would let the cleared value win the merge
and hide the fallback; the browser merge still treats an explicit `null` in a document as a value.

## Superseded
