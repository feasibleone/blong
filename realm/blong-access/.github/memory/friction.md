# Frictions — realm/blong-access

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `realm/blong-access`; anything cross-cutting belongs in the repository-root
memory.

## Open

### F-167 — Seed ordering: dbTest assets run before another realms production seeds

> _2026-09-16 · realm/blong-access · open · sha256:b44fcb63a43f_

A dbTest seed in blong-party could not resolve the access Admin role (unknown access.role Admin)
even though the access realm loads first: the party realm dbTest batch is processed before the
access realms production meta/db seeds. Lesson: a dbTest seed may only reference what it creates
itself, or what a file it runs after creates. The ACL grants were moved into
realm/blong-party/meta/dbTest/accessAuthorizationMerge.yaml, which creates the role it grants to (9-
prefix for the hierarchy, a- for the RBAC/ACL file).

### F-169 — Errors matched via .expect lose params.reason in the ACL flow test

> _2026-09-16 · realm/blong-access · open · sha256:238e7274cd64_

The session tests read the failure reason from error.params.reason and pass, but in the new party
ACL flow the reason came back empty while the type was correct (the adapter-raised and realm-raised
errors both carry params.reason). The ACL test therefore asserts error types only. Worth
understanding before relying on reason-based branching in tests.

### F-170 — Second action resource for one action silently disabled the ACL rule

> _2026-09-16 · realm/blong-access · open · sha256:8ca4b88b6cad_

The ACL matrix wrote partyPersonEdit while the seeds had registered party.person.edit; the deny then
had no effect and the flow failed with 'the matrix rule denies the write'. The DB showed two action
rows for one logical action. Fixed by matching on the dot-stripped name (aclActionResourceId) and
reading both name shapes (aclActionParts). Lesson: never create a graph resource that a
pattern-based lookup resolves - reuse what exists.

### F-174 — The ACL matrix never rendered its stored rules

> _2026-09-16 · realm/blong-access · open · sha256:b21a95568beb_

The pivot matches a stored row to its dropdown option on the join fields, label included, so an
option labelled 'all: (all records)' never matched a read row carrying the bare
core_resource.resourceName '(all records)'. Every stored rule rendered as an empty row and the edit
phase could not even release it (the blank cell was already at the wanted state, so no click was
made). resourceLabel() is now shared by resourceOptions and aclMatrixRows; the -tab-matrix-open
capture proves load. A read handler must emit the joined label exactly as the dropdown builds it.

### F-312 — A pivot ticks whichever row the database happens to return first

> _2026-09-28 · realm/blong-access · open · sha256:8949e4536ef9_

The role spec's capability pivot ticks the `granted` cell of the first row, and the pivot renders
the whole dropdown in whatever order the database returns it: one run granted guestBasic and the
next granted accessModelAdmin, and the difference (5303 pixels of a 1.44M-pixel capture, 0.37%)
stayed inside the diff tolerance, so the baseline kept showing the wrong row while every run passed.
This is the same defect in its second instance; the fix is a filterable column plus a named row, and
a third instance is still open in capability.play.ts's action pivot. Lesson: a pivot capture is only
evidence when the spec names the row it toggles, because the tolerance that makes these captures
robust to fonts and antialiasing is far wider than a checkmark in the wrong row. Same shape as F-115
and F-298: a shared, ordered list where the spec assumed an order.

### F-315 — A rebuild that runs before the last delete leaves a grant behind

> _2026-09-29 · realm/blong-access · open · sha256:3a335023751b_

Removing a capability deleted its hasAction edges, rebuilt the paths, and only then deleted the
hasCapability edges that grant it to roles — so the roles that had been granted it kept the
capability's actions in their flattened paths until something else happened to rebuild, and nothing
recorded that they were stale. The direction matters: a stale path here grants an action whose
capability no longer exists. It stayed invisible because every deletion the specs perform is
followed by further writes that rebuild, and because the two statements sat next to each other
looking like one operation. The lesson is the ordering rule rather than the feature: when a write
and the rebuild that derives from it are not in one transaction, the rebuild goes last and covers
everything the write did — and 'a rebuild ran' is not the same claim as 'a rebuild covered this
change', which is the distinction the generation and covered counters exist to make.

### F-343 — A role held directly and inherited from the unit crashed the path refresh

> _2026-10-04 · realm/blong-access · open · sha256:bfeba84d31fb_

access_pathRefresh failed at startup with a duplicate primary key on core_path when a subject held a
role that its unit also held: access_effectiveRolePath reports that (subject, role) pair twice, once
at depth 1 and once at depth 2, and core_path is keyed by originId, destinationId and pathType, so
the second row cannot be inserted. The rebuild now groups by that key and takes MIN(pathDepth), as
its scope CTE already did. An additive test seed that only inserts edges makes this easy to hit,
because a stale edge left by an earlier run is enough — the fixture seeds now delete the edges they
own before merging.

### F-428 — Three traps on the way to a local login leak test

> _2026-10-08 · realm/blong-access · open · sha256:4541758ef8e5_

Adding a local leak assertion for the login answer took three failed runs, each a different trap. A
test group's dotted name resolves in the realm whose platform config lists it, so declaring
`login.token.shape` in the access realm's `index.ts` while the file lived in
`realm/blong-login/server/test/test/` made the harness read a name off undefined and failed the
whole host run (`chain.ts:332`, `steps.name`). Inside a group the assertion object is not tap's:
`IAssert` offers `equal` and `ok`, so `assert.same` is not a function. And a chained step is not
handed the previous step's result in the shape it was returned, so an assertion that destructured
`login` from its arguments inspected `undefined` and therefore passed against everything; the step
now performs its own login. The working recipe needs no cluster:
`cd realm/blong-access && blong-dev test` runs the access realm's groups in about eighteen seconds
against the local database, with the group wired in `realm/blong-access/index.ts`. That is where the
leak assertion lives (`server/test/test/testLoginFlow.ts`), and its sensitivity is proven rather
than assumed — injecting a `d` into the published pair fails the run with
`not ok 1 - the login answer carries no private key material`.

### F-618 — A login is a resource name the user record does not hold

> _2026-10-27 · realm/blong-access · open · sha256:2240c9676a75_

Creating an admin user with access.user.add and then logging in as admin failed with "User not
found": the login lookup joins core_resource.resourceName with access_user, and the handler names
the resource user.emailAddress || user.userName, so a user created with both could only log in with
its email address. access_user has no user name column at all. Two traps sit on the same path:
access.user.add and access.user.edit declare roleName in their schema and then map only roleId, so a
role asked for by name is silently not granted, and the next login answer is "User is not allowed to
log in" because no role reaches the accessLogin action. Nothing about a login is discoverable from
the user record: the name, the role edge and the login-eligibility action live in three tables, and
each missing one answers with a different error. tools/blong-dev/src/commands/user.ts now writes the
whole set and reports whether the granted roles reach accessLogin.

### F-723 — The ACL browse picture showed an error, then undefined names

> _2026-11-12 · realm/blong-access · open · sha256:4296952bdf87_

The ACL Rules browse picture carried an error dialog, and untangling it needed three separate
defects seen one layer at a time. The order clause named `targetName`, which the model declares as
its name field but the read joins in rather than stores, so MySQL failed the statement; the fix is a
guard in the generic find that drops an unorderable term. Underneath that, `access.acl.find`
attached the joined principal/action/target names to whatever `super.exec` returned — an array in
the old shape, and the paginated `{items, pagination}` envelope the browse table asks for with
`paging.count`, so no rows were ever named and every display column rendered empty.

The lesson is that a browse page's picture is the cheapest end-to-end assertion of these reads: the
error dialog was visible in a baseline nobody read, and once the error was gone the picture showed
`undefined` in a cell that no test asserted. Baselines get re-recorded mechanically, so a picture
that pictures a failure is worth a glance before it is committed. The spec also searched a joined
action name, which the generic search can never match — it searches the table's own columns — so the
picture had been an empty state since it was written.

### F-734 — The access profile Playwright spec inherits the tap suite's language

> _2026-11-14 · realm/blong-access · open · sha256:0fcd354a3388_

The access realm's Playwright profile spec depends on the database row that the tap suite writes:
`test.profile.flow` sets the caller's preferred language to `bg` and leaves it, and the spec's first
test logs in as the same `testAdmin` and expects the English labels — so after any `npm test` the
spec fails on `menu.getByText('Profile')` while the labels are Bulgarian, with a screenshot diff to
match. Resetting `core_property.preferredLanguage` to `en` before the run is what makes it green
locally; CI starts from a fresh database and never sees it. Either the tap flow restores the
language it found, or the spec sets the language it needs, and the second is the one that survives a
database with more than one test in it.

## Resolved

### F-296 — The gateway does not read the paths the RBAC pages say it reads

> _2026-09-27 · realm/blong-access · resolved · sha256:535ca3c09f16_

Verification for two posts caught three claims that had been repeated across the RBAC documentation.
The authorization hook queries core_triple directly, joining hasCapability and hasAction, and never
reads the materialized core_path paths - those are read at login, where the per bitmask is built
from access.effectiveRole, and by access.session.verify from access.effectiveAction. So 'a decision
is one indexed lookup instead of a recursive walk' describes login rather than the per-request
check. 'No database round-trip on the hot path' holds only while a 30-second per-caller cache is
warm. And 'a freed bit is never reused' is false for the highest bit in use, because allocation is
MAX + 1: deleting that role hands its bit to the next one. The lesson is that a claim about where a
query happens is as testable as a claim about its result, and it is the kind of claim that survives
review because it reads like a summary.

Corrected the stale claims wherever they were repeated: realm/blong-access/README.md, the RBAC
rationale, the gateway concept, the 2026-07-05 post, the blong-core skill, and the role-bit comments
in error.ts, accessRoleEnsure.ts and 1-accessRoleMerge.yaml. Verified against the code:
accessAuthorizationList joins core_triple with a 30s per-bit cache, accessPermissionList and
accessSessionVerify read core_path, and allocation is MAX + 1.

### F-297 — The ACL documentation promised a deny that the guard can ignore

> _2026-09-27 · realm/blong-access · resolved · sha256:5ea7a4b10795_

The record-level ACL is documented as 'a deny always wins', but the combined filter is (unscoped OR
guarded) and the unscoped term short-circuits for a record that participates in no scope, so a
record-targeted deny on such a record is not applied. The same term is what makes mode scoped safe
to adopt, so the two properties are one mechanism described twice, once as a guarantee and once as a
convenience. Three other statements were wrong in the same area: a capability cannot be a principal
because the filter resolves the caller, their effective roles and their units and never a
capability, so such a rule is inert; targetKind 'all' exists in code and in the seeded data but was
missing from the README field list; and 'no materialized table to invalidate' ignored that the
verdict reads access.effectiveScope and access.effectiveRole, so a hierarchy change still needs
access_pathRefresh(). Corrected in the concept, pattern and rationale pages, the realm README and
the schema comments.

The concept and pattern pages already carried the hole; brought the realm README, the ACL rationale,
the ACL schema comments, the gogo acl comments (server/acl.ts, schema/knex/types.ts) and the
blong-core skill in line, and dropped the capability-as-principal wording. mode explicit's
deny-by-default and targetKind all are now stated everywhere.

### F-357 — The dbTest seed merge appends, so a stale edge survives a seed edit

> _2026-10-04 · realm/blong-access · resolved · sha256:59c2d7992118_

Removing two actions from a capability in a dbTest YAML left them in the dev database:
access.authorization.merge adds graph edges with onConflict ignore and appends to a rule's action
list instead of replacing it, so the capability kept the old actions plus the new ones and every
fixture table that expands a capability failed against a list nobody had written. The repository
state was right and the local database was stale, so the fix is a one-off DELETE through blong-dev
sql (join core_triple to core_resource on subject and object, filter predicateName hasAction and the
resource names) rather than a seed change. The same merge behaviour decides where a harness allow
belongs: a rule targeted at the role lands on the role's existing wildcard allow and rewrites a list
that belongs to another realm, while the same rule targeted at the harness user stays its own row.

A test seed now declares replace, so access.authorization.merge retracts the edges of the
capabilities and users that seed names before merging — the manual DELETE the entry prescribed is no
longer needed, because the next boot repairs the database (verified: accessModelAdmin holds 30
hasAction edges, exactly the list in meta/dbTest/accessAuthorizationMerge.yaml). A tap step
(checkReplaceRetractsDroppedAction) shrinks and restores testManagement's list and reads the effect
through a fresh login, so a changed list can no longer leave an orphan action behind.

### F-553 — The login flow test fails with credentials.mismatch on HEAD

> _2026-10-17 · realm/blong-access · resolved · sha256:518e34561cde_

Running the package suite here fails in access.credential.check with credentials.mismatch, and it
fails identically with every file of this change stashed, so it is the environment rather than the
refactor: the dev database holds 26 active password credentials for testUser, and all of them verify
against testPassword with their stored salt and 100000 iterations, so the check is receiving
different parameters at run time (the dev and integration config set password iterations to 1, which
is what a string credentialParamsJSON would fall back to). The consequence for this session is that
the suite cannot confirm a handler change; the realm was verified by loading it instead (kukum CLI,
no load errors) plus tsc and lint. Worth fixing before the suite is trusted again: either the
adapter should parse the JSON column on this query path, or the check should read the stored params
explicitly.

Root cause confirmed and fixed in the password library rather than the environment.
credentialParamsJSON is a stringNull column, so the row hands back JSON text; the knex adapter
converts binary columns only, and verifyPassword treated the text as an object with no members,
falling back to config.password (iterations 1) while the rows were hashed at 100000. CI never saw it
because a fresh database hashes every row with the config in force, so the fallback and the stored
document agree there. The library now parses the stored document (tolerating an object too, and a
corrupt one falls back), which also makes profile password change and client-secret verification
honour the row. The access suite passes locally: 70/70, including a new password.test.ts that pins a
stored count differing from the config.

### F-569 — A handler in an unactivated group folder is never loaded

> _2026-10-18 · realm/blong-access · resolved · sha256:d7f8e1f0cb46_

The catalog handler was first placed in browser/orchestrator/testRun, a new group folder the access
browser realm config did not activate, so the module never loaded and the page call fell through to
the server and returned Not Found. Moving it into the active component group fixed it. A test prefix
on the basename is not the cause: a later testRunCatalogGet.ts in component loaded and logged
normally. Check the handler-group activation before suspecting the filename.

The catalog handler lives in the active component group; the lesson is to check handler-group
activation before the filename.

### F-570 — The portal fixture must be requested to navigate and log in

> _2026-10-18 · realm/blong-access · resolved · sha256:a07ea8adc219_

A Playwright spec that destructures only page never runs the portal fixture, so the page stays
about:blank and every selector times out. Destructure portal and use portal.page; the fixture is
lazy and the extra argument is what triggers navigation and login.

The access TestRun spec requests the portal fixture and uses portal.page, so navigation and login
run.

### F-713 — removing a signed-in user refused the credential delete

> _2026-11-11 · realm/blong-access · resolved · sha256:65726441bb68_

The first removal of a _signed-in_ user failed with a foreign key error: `access_credential` was
deleted before `access_session`, and every session holds a `credentialId` that points at the
credential it was issued for. The handler had that order from the beginning and it worked for the
test accounts because none of them had a session; the admin being removed last is the one the
operator had just used, so it is the one that always has one.

The lesson is to read the foreign keys before choosing an order rather than trusting an order that
happened to work: `information_schema.KEY_COLUMN_USAGE` answers the whole dependency set in one
query, and it also shows that `access_session.userId` points at `access_user` while
`core_path.originId` and `core_path.destinationId` point at `core_resource`. The order that holds is
triples, ACL rows, sessions, credentials, user rows, path rebuild, resource row.

A second cost is the deploy: a realm handler is proved only in the deployed artifact, so a two-line
reorder meant rebuilding the chat artifact, republishing it under the name the deployment reads (the
runbook publishes it as `suite.zip` unless `ARTIFACT_NAME` says otherwise, which is why the file the
tenant fetches was untouched), patching the digest on the `BlongDeployment` and restarting the pods.

Sessions are now deleted before credentials; the removal of a signed-in admin succeeded on the
redeployed artifact.

### F-896 — The access test seed adds a credential on every boot

> _2026-12-03 · realm/blong-access · resolved · sha256:55f1dbae2f46_

The access test seed inserts a password credential for every seeded user on every boot, with
`onConflict().ignore()` but no unique constraint to conflict on, because the user ids are freshly
generated. A development database collected 192 credential rows and several generations of test
users in a day.

The visible symptom is a login that inserts a session whose user id no longer exists:
`credentialCheck` finds the user through `core_resource`, the credential it picks belongs to an
older generation, and the `access_session` foreign key refuses the row. Anything that reads "the
credential for this user" must not assume the table holds one generation.

Until the seed is made idempotent (a stable user id, or a unique key on user and credential type), a
polluted development database is repaired by deleting the users that have no resource row and their
credentials, or by recreating the database.

The seed rewrites the oldest password credential of the stable userId instead of inserting a second
one, so a boot keeps both the row count and the password. Verified against blong-agent-kalin: 1698
rows for 6 users before the change and exactly 1698 after a full boot. The duplicate rows already
stacked in existing databases are left in place; removing them is a one-off delete of all but the
oldest per user.

### F-1029 — blong-dev test on an access flow handler file reports no tests found

> _2026-12-22 · realm/blong-access · resolved · sha256:adb044527d57_

The plan verify line for T-1496 named `server/test/test/testAccessModelFlow.ts`, but that file is a
handler group whose steps are registered through `integration.watch.test` and run by
`index.test.ts`; invoking `blong-dev test` on the file alone reports no tests and exits zero after
skipping. Running `blong-dev test index.test.ts` exercises the group and passed all sixty-six
assertions.

Verified the access flow by running index.test.ts, which exercises the integration.watch.test
groups.
