# Frictions — realm/blong-core

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `realm/blong-core`; anything cross-cutting belongs in the repository-root
memory.

## Open

### F-971 — The core tap suite runs directly because the tap loader rejects the package.json import attribute

> _2026-12-15 · realm/blong-core · open · sha256:3bca59ceedfc_

blong-dev test in realm/blong-core fails before loading index.test.ts with
ERR_IMPORT_ATTRIBUTE_MISSING for ./package.json with {type: 'json'} under the tap TypeScript loader,
and naming a test file path alone reports no tests. node index.test.ts works because Node strips
types, and ran all 16 tests including test.config.flow. The loader failure is pre-existing and
untouched; T-1107 verification used the direct command.

## Resolved

### F-115 — A test-only roleBit silently overwrote the Admin role row

> _2026-08-21 · realm/blong-core · resolved · sha256:deef6928c9b1_

The blong-access test seed (`meta/dbTest/accessAuthorizationMerge.yaml`) creates the test-only
`NoLogin` role through `accessAuthorizationMerge`, which hardcodes `extraColumns: {roleBit: 0}`.
`access_role` has `UNIQUE KEY access_role_ux_roleBit(roleBit)`, and `coreResourceEnsure`
(`realm/blong-core/adapter/db/coreResourceEnsure.ts`) inserted the entity row with
`.onConflict(keyName).merge()` — MySQL `ON DUPLICATE KEY UPDATE`, which fires on ANY unique-key
conflict — so the `NoLogin` insert overwrote the existing `Admin` row (also roleBit 0), removing
Admin from `access_role` while its `core_resource` row survived.

Tests that join `access_role` (`accessAuthorizationList`, `accessProfileGet`, and gateway's authz /
kopi's HTTP auth) then failed, while login passed because it reads the materialized `core_path`. On
the second run the prod seed `1-accessRoleMerge.yaml` re-inserted Admin (roleBit 0, overwriting
NoLogin's row back), so tests passed — 'first run fails, second succeeds'. Fix: pre-seed `NoLogin`
with a free `roleBit: 5` in `meta/db/1-accessRoleMerge.yaml` (the documented 'pre-seed roles' rule),
and harden `coreResourceEnsure` to use `.onConflict(keyName).ignore()` (`INSERT IGNORE`) so a
secondary unique-key conflict can never clobber an existing row. Debug technique that worked:
reproduce on a fresh database, then query `access_role`/`core_resource` mid-run — the missing Admin
row plus NoLogin owning bit 0 was the smoking gun.

### F-298 — A high-water mark must be committed only for a value that is actually used

> _2026-09-28 · realm/blong-core · resolved · sha256:6f7e8ab834f6_

Implementing the role-bit high-water mark turned up two defects that were invisible while the
allocator was MAX + 1. The first was mine: nextCounter wrote the mark as it allocated, so an attempt
that lost a race burned a value, and so did every call that allocated without inserting anything —
three attempts per ensure, and the mark walked from 999 to the 1023 ceiling within a few runs and
left the realm unable to create a role at all ("No free access_role.roleBit left"). The fix is to
return a commit with the value and call it only once the row exists. The second was already in the
code: coreResourceEnsure allocated before checking whether the entity row existed, so an idempotent
ensure — a seed merge re-applied on every start — took a fresh roleBit for a row that already had
one and could never carry it. Both are one lesson from opposite sides: an allocator that never
reuses has to be told exactly which values were issued, and both the commit and the existence check
belong on the path that knows. Verifying it also required repairing the dev database: the mark was
reset after it hit the ceiling, and the stale Playwright roles ACC-PLAY-Matrix and ACC-PLAY-Role
were removed before the access model flow could run at all. Resolved 2026-09-28: the specs and the
model-flow test no longer pin bits in the hundreds, so a mark in the teens is what a full tap plus
Playwright run now leaves behind — 15, where the local database used to sit close to the ceiling
with six roles in it.

### F-598 — A generic CRUD method shadows an early-child realm override

> _2026-10-25 · realm/blong-core · resolved · sha256:bae811ba99ca_

Naming the seed handler coreLabelMerge registered the file, the factory ran, but every call still
reached the auto-bound generic merge, which crashed on params[object] being absent. Converting the
handler to the object-literal form did not help: blong-core is an early child, so its handlers are
registered before the srv.db adapter binds the generic CRUD, and the later group wins. The fix was
to name the predicate core.label.seed, which has no generic counterpart. Before overriding any
auto-bound method from an early-child or library realm, check that the predicate is not add, edit,
find, get, remove or merge; a new predicate always works.

Resolved by naming the predicate core.label.seed and core.translation.seed.

### F-599 — blong-test seeds pull the access realm assumptions into any suite

> _2026-10-25 · realm/blong-core · resolved · sha256:d1504c8ed10f_

Adding blong-test as a child of blong-core made the core test entry crash inside the generic merge
during the seed phase: the realm ships meta/dbTest/accessAuthorizationMerge.yaml, which dispatches
access.authorization.merge, and access is not part of the core process. The core test entry
therefore loads only its own realm, which is enough for platform.test to run the group. A realm that
wants the real test console has to attach access as well.

Resolved by loading only the core realm in its test entry.

### F-600 — An adapter handler needs a validation to have an RPC route

> _2026-10-25 · realm/blong-core · resolved · sha256:2270093e9d82_

core.label.list existed and the tap test called it, but the browser got 404 at /rpc/core/label/list:
a method is only routed when a validation declares it, which is what the gateway builds its surface
from. Adding gateway/core/coreLabelList.ts with a validation made the route exist, and the next call
answered 403 because the gateway authorize resolves the caller allowed actions and the test seed did
not grant the method. Both steps are needed before a handler is reachable from the page, and neither
failure names the missing piece clearly: 404 says Not Found and 403 says method not allowed.

Resolved by adding the gateway validations and the seed grants.

### F-606 — A tap flow that leaves rows behind is not re-runnable

> _2026-10-26 · realm/blong-core · resolved · sha256:f113691ad270_

The core realm's translation tap flow wrote under the fixed language zz and ended by hand-editing a
row a seed must not overwrite. It passed on a fresh database and failed on every later run: the row
the previous run had re-edited made the first step insert 0 instead of 2. A flow test that leaves
rows behind must write under a language of its own (zz plus a per-run suffix, inside the column's
ten characters) and delete what it wrote in its last step; it now runs twice in a row green.

RUN_LANGUAGE per run plus a cleanup step; the flow passes twice in a row.

### F-970 — An increment foreign key column must be bigint

> _2026-12-15 · realm/blong-core · resolved · sha256:061cb3856d9e_

type.increment() in schema.ts syncs to bigint unsigned, so core.configProperty.configId declared as
type.integerNotNull() failed the foreign key to core.config.configId. It is now type.bigIntNotNull()
and T-1102 was corrected. The dev database needed its stale core_config and core_configProperty
tables dropped so schema sync could recreate them.

Corrected core.configProperty.configId to type.bigIntNotNull() and recreated the dev tables.
