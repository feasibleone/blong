# Decisions — realm/blong-access

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`realm/blong-access`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-004 — Profile fields reuse party.person, core.property and access_user

> _2026-08-21 · realm/blong-access · active · sha256:12a96f5ede17_

The profile feature needed somewhere to keep a display name, a preferred language and an email
address, and new columns were rejected in favour of tables that already exist. The display name
reuses `party.person` when the user has one and falls back to a no-personal-data path when they do
not; `preferredLanguage` is a `core.property` row keyed `(resourceId='preferredLanguage')`;
`emailAddress` stays on `access_user` because that is where login already reads it. No schema
migration was needed, so the feature could be deployed against the existing databases instead of
rebuilding them.

### D-005 — Self-service profile actions skip the RBAC action-list check

> _2026-08-21 · realm/blong-access · active · sha256:e6e3d05cc954_

`access.profile.get/edit/password.change` must work for any logged-in user, but `access.*` handlers
normally require the caller to hold the matching action. Instead of seeding a role grant for every
user, the three handlers follow the `login.token.revoke` pattern: bearer authentication plus
`skipAuthorize`, so the RBAC action-list check is skipped. That keeps the self-service surface
independent of the role model — a user is not locked out of their own profile until an administrator
grants something — and it avoids role-grant seed changes.

### D-006 — Password change keeps the current session instead of revoking it

> _2026-08-21 · realm/blong-access · active · sha256:9c819751c6f9_

Changing your own password does not revoke the current session: the decision was to keep the user
logged in, and the only constraint attached is the active `access_policy` minimum length, which the
handler relies on rather than re-implementing. Revoking would have meant a re-login after every
password change and would have made the profile page's own submit flow fail against the session it
was using.

### D-007 — The Bulgarian language test lives only in blong-access

> _2026-08-21 · realm/blong-access · active · sha256:6537a1482356_

Rather than adding a translated Playwright test to every suite, the test lives in blong-access: it
sets `preferredLanguage='bg'` through the test hook, calls `page.reload()` to re-trigger the boot
restore (which returns the language), asserts that the menu and profile render in Bulgarian,
screenshots `profile-bg.png`, and restores `'en'` so the shared dev database and the other
screenshots stay stable.

### D-008 — Realm RBAC merges are additive, so their order does not matter

> _2026-08-23 · realm/blong-access · active · sha256:89b5dda5459e_

The merge handler is insert-only on conflict (`coreResourceEnsure`) and uses `core.triple.merge` for
edges, so the access file and a realm's own file can be applied in ANY order and repeatedly without
creating duplicates. Verified end to end by deleting commanderAdmin's 22 `hasAction` edges in the
dev database and restarting the backend: the commander merge file re-seeded all 22 plus the
`Admin → commanderAdmin` `hasCapability` grant, and testAdmin's `commander.source.list` still
returned all 8 sources with RBAC pruning intact, while the access `accessModelAdmin` (24 actions)
was untouched.

### D-041 — blong-access wires the switcher, blong-party stays unaffected

> _2026-08-21 · realm/blong-access · active · sha256:8f46fbfc29c1_

blong-access configures `languages: [{value:'en',label:'English'},{value:'bg',label:'Български'}]`
next to its existing `translations`. blong-party is intentionally left alone: with no `languages`
and no `translations` the switcher renders nothing, so the party menubar baselines are unchanged.

### D-042 — CRUD actions collapse to one entity row in the capability pivot

> _2026-08-19 · realm/blong-access · active · sha256:b5616485e773_

The capability editor's action tab should not list `accessCapabilityRemove` and its siblings as
separate rows, and the user confirmed the rule applies to ALL entities: any action whose name ends
in a standard CRUD suffix collapses to one entity row. It is implemented with a custom
`access.crudEntity` dropdown served by a new realm handler `adapter/db/accessDropdownList.ts` that
calls `super.exec` for the auto per-table dropdowns and adds the entity list derived from
`access_action` plus `core_resource` (the distinct `access<Entity>` prefixes of standard-CRUD
actions); the model pivot uses
`{dropdown:'access.crudEntity', join:{value:'entityName', label:'entityName'}}`, and
`crudActionParts`/`crudPivotActionIds` map ticked cells to ensure plus sync `access<Entity><Pred>`
action edges. Non-CRUD actions live in an `otherAction` card inside the Action tab. Trade-off
accepted: overriding `access.dropdown.list` means every access dropdown call pays the extra
`access_action` query, guarded by returning the base on a missing `qb`; the list reflects only
entities that have at least one registered CRUD action, which is correct because you can only grant
what exists. Verified live (entity rows with full CRUD for accessUser/accessRole/accessCapability,
Find for the others, plus the Other Actions card) and by Playwright 19/19, the tap flow and both
packages' lint.

### D-063 — Closing your own session needs no permission, another's does

> _2026-08-20 · realm/blong-access · active · sha256:4b2d5b04b092_

`access.session.close` closes your OWN session (`params.sessionId === $meta.auth.sessionId`, the JWT
`ses` claim) with no permission at all — a valid token suffices — so logout, revoke and
refresh-reuse detection keep working for every user. Closing ANY OTHER session requires the
`access.session.close` action in `$meta.auth.actions`, and a violation throws the new
`access.session.closeForbidden` (403) error. Callers that close another session (test seeds, token
exchange reuse) pass `{...$meta, auth: {...}}` to satisfy it, and refresh marks the session it
closes as its own through `auth.sessionId`. "Require the action always" was rejected because
self-close is a core logout primitive every logged-in user must have.

### D-173 — Record-level ACL: one access_acl table, explicit vs implicit by principal kind

> _2026-09-16 · realm/blong-access · active · sha256:ca5dfed78810_

access_acl(aclId ULID, principalId, actionId, targetId, targetKind record|scope, effect allow|deny,
isActive). Explicit = the row principal is the user; implicit = the principal is a role/unit the
user reaches through core_path (access.effectiveRole) and the record participates in a scope via the
tables declared scopes predicates (belongsTo/isPartOf). A deny always wins. The effective ACL is
evaluated in SQL at query time (EXISTS/NOT EXISTS) - no materialized effective table, so a change
takes effect immediately.

### D-174 — ACL narrows only records that participate in a scope

> _2026-09-16 · realm/blong-access · active · sha256:fde2534d4fa5_

A record with no scope membership falls back to RBAC alone. Without this rule, opting an entity into
mode scoped would hide every existing record that is not yet attached to a scope (it broke the party
Playwright specs immediately). Consequence: the ACL restricts records WITHIN scopes; a scope-less
record is RBAC-governed. Implicit grants: principal --hasScope--> scope, covering every action the
principal holds.

### D-176 — access.session.verify requires the record for guarded entities

> _2026-09-16 · realm/blong-access · active · sha256:91c60ab45df3_

verify({action?, record?, scope?}) re-validates the action against the live core_path
access.effectiveAction (not the per claim baked into the token) and then requires the record for
get/edit/remove and the scope for add when the entity opts into the ACL - a forgetful caller fails
with acl.notPermitted instead of passing silently. The declarative adapter path is what actually
guarantees coverage for generic CRUD; verify is the explicit gate for critical operations.

### D-177 — ACL action resources are matched with the dots ignored

> _2026-09-16 · realm/blong-access · active · sha256:8aaf4320eca9_

The runtime resolves the guarded action by comparing LOWER(REPLACE(resourceName,'.','')), so
'party.person.edit' (seed-written) and 'partyPersonEdit' (created on demand) are the same action -
but if BOTH rows exist the runtime's .first() picks an arbitrary one, and rules written against the
other row silently stop applying. aclActionResourceId() therefore matches by pattern before
ensuring, and aclActionParts() reads both shapes, so the ACL matrix reuses whatever the seeds
registered instead of creating a twin.

### D-183 — Pivot row filters are per-column and shared by browse and form tables

> _2026-09-16 · realm/blong-access · active · sha256:31389650ef44_

The user chose per-column row filters (the input list tables already render under a header) over a
table-level search box, and wants the capability general rather than matrix-only. TableWidget now
drives both modes from one input with data-testid {table}-filter-{field}: list mode sends filterBy
to the server, form/pivot tables filter rows client-side with a case-insensitive contains.
PrimeReact's own filter row is no longer used, so filtering never touches the form value. The matrix
declares filter: true on Scope and Entity.

### D-184 — The matrix spec ends with its cells released

> _2026-09-16 · realm/blong-access · active · sha256:0d4b58bfb2a6_

The user accepted ending the run with the cells cleared to Not set, but requires intermediate
evidence of both saving and loading the persisted state. The captures give exactly that:
create -tab-matrix-filled (allow + deny clicked and saved) and edit -tab-matrix-open (the same rules
read back, after fixing the label join). Releasing them lets the suite cleanup delete the role, so
no leftover roles accumulate in the graph the matrix lists.

### D-185 — A role bit is allocated, never declared

> _2026-09-16 · realm/blong-access · active · sha256:bc1f6664ed7a_

User decision (recorded in the retired semantic-log memory): a new role takes MAX(roleBit) + 1,
monotonic and never reusing a bit freed by a deleted role, because a bit is the role's position in
the per mask of already-minted tokens - reusing one could silently hand a live token the new role's
actions. Every creation path (model add, registration, authorization merge, seed merge, gateway
bundles) now goes through the one door access.role.ensure: blank or omitted means allocate, an
explicit bit is honoured or refused with role.bitTaken (role.bitInvalid out of range), an existing
role always keeps its bit (role.bitImmutable on a change attempt), and the row is read back so the
caller learns the real bit. Seed files list roles by name only (1-accessRoleMerge.yaml lost its bit
table); a fresh database still numbers the seeded roles 0..5 in file order because MAX on an empty
table yields 0.

### D-300 — Self-registration requires email verification, social logins skip it

> _2026-09-28 · realm/blong-access · active · sha256:b50d13cc9478_

T-166 — an account created by access.registration.add must prove its email address before the
session gate will use it, except when the account arrives through a social login whose verified
email claim the identity provider already vouched for. The decision was needed before adding either
half because access.registration.add currently activates the account immediately with the Guest role
and nothing distinguishes it from a seeded one, so the realm needs a state the session gate consults
plus the flow that clears it, and a way for an operator to see which accounts are still waiting.

### D-302 — T-166 email delivery path is unspecified

> _2026-09-28 · realm/blong-access · active · sha256:7dd6df4c2d9d_

T-166 is settled for the behaviour (D-300: email verification, skipped for social logins with a
verified email claim) but not for delivery. blong-access has no mail adapter and no verification
token store, so the realm cannot send the email itself. The choice is whether to add a verification
token table plus a mail adapter, so the realm owns delivery, or to expose access.registration.verify
and let the suite wire the sender it has, so the realm owns only the state and the gate.
Recommendation: the second, because a realm that owns an SMTP client duplicates an integration the
adapter layer exists for, and a suite without mail can still verify by hand in a test. Add the
state, the token, the verify handler and the session-gate refusal once this is settled.

### D-319 — Test roles pin bits just above the seeds, not near the ceiling

> _2026-09-28 · realm/blong-access · active · sha256:c5433f2b35fe_

A role bit is the role's position in a minted token's permission mask, so the allocator never
reissues a freed value: it hands out max(high-water mark, MAX(roleBit)) + 1. The specs and the
model-flow test pinned 999, 998 and 997, and because they inserted rows at those values a single
allocation running while one existed lifted the mark to 1000, walked it towards the 1023 ceiling and
left the local database at 1022 with six roles in it (F-298). The pins are now 6 and 7 for the two
specs and 8 for the tap flow, which costs nothing the six seeded roles have not already spent; the
specs delete their roles, so the marks stay in the teens. A low pin can in principle collide with an
allocated bit and fails loudly with role.bitTaken rather than silently, which is the trade this
chooses over a capture that shows a different bit every run.

### D-351 — A service account is a user profile on the organization or unit resource

> _2026-10-04 · realm/blong-access · active · sha256:22d35801e677_

A service account for an organization or a unit is an access_user profile attached to that resource
itself, so the profile userId IS the resourceId. access.user.merge writes the profile, and a new
nullable unique clientId column on access_user carries the client id, which is a distinct string
because the resource name belongs to the party hierarchy. access.credential.add writes the
clientSecret, and access.credential.checkClient resolves a subject by access_user.clientId first and
by a gateway application resource name second, so the gateway realm keeps working. The token minted
from it carries the subject resource id as sub, so the record-level ACL narrows a service account
exactly as it narrows a user.

### D-575 — The Test runs page loads its catalog and groups directly

> _2026-10-18 · realm/blong-access · active · sha256:4f1c8d494a06_

The handler proxy from useBlong routes access methods to the gateway, which does not host the
browser test groups, so a page call to test.session.flow returned Not Found. The page therefore
imports the catalog constant and each test group dynamically, invoking the group definition with the
portal proxy for its login and access calls. blong-browser exports createTestRunCatalogHandler for a
host that wants a catalog endpoint, but access does not register one; the static catalog is the
display guard. Reconsider if the browser platform ever exposes a local test-layer proxy to
components.

### D-576 — Access Playwright stops the server watch test groups

> _2026-10-18 · realm/blong-access · active · sha256:95985205ad25_

The shared Playwright server starts the access suite with the integration intent, which also ran
every watch.test group on boot. The server-hosted Test runs console then ran the same DB-backed
group, and the two runs raced on sessions. The access server config now sets watch.test to an empty
list under the playwright intent; the UI specs do not need the server test groups, while blong-dev
test still runs them under integration. Reconsider if a Playwright spec ever needs a server test
group to run at boot.

### D-636 — Translation grants live in blong-access, not in the realm

> _2026-10-26 · realm/blong-access · active · sha256:e5cc58238520_

The gateway methods that read the translation dictionary are granted by blong-access, not by the
realm whose pages show them. A realm that ships no adapter/db cannot process its own seed asset: the
boot dispatched it to the generic knex merge, which expects an array of rows under the object key
and killed the process (the same reason blongRealmRead lives in blong-access). blong-core is exactly
such a library realm, so the grants sit beside it, in the shared seed whose method they dispatch to.
The reads (core.label.list, core.translation.list) ride on loginCapability, because every screen a
caller with a session reaches is rendered through the same dictionary and a caller refused the list
sees the whole UI in English; the writes are a translationManage capability that only the Admin role
holds, since editing the dictionary is a privilege. A suite's own seed therefore names no core.*
method, and its test seed uses replace so that shortening a list retracts the methods it dropped on
a database already seeded.

### D-648 — A role asked for by name is resolved, an unknown one is an error

> _2026-10-27 · realm/blong-access · active · sha256:90c14f45852b_

access.user.add and access.user.edit accept a role by name as well as by id, and the name used to be
dropped: role: [{roleName: 'Admin'}] wrote no edge at all and the caller saw a success, which
surfaced later as "User is not allowed to log in" because no role reached the accessLogin action.
The resolution now lives in one helper of the group's library (resolveRoleIds) and an unknown name
throws instead of granting nothing. Throwing is the deliberate part: a name that does not resolve is
a caller mistake, and a silent skip is indistinguishable from a grant that worked until the user
tries to log in. The property decision stays as it was, resourceName is still the email address when
the caller supplies one, because the New user screen submits exactly that pair and its users log in
with their email address.

### D-649 — access.user.remove refuses a missing id instead of succeeding

> _2026-10-27 · realm/blong-access · active · sha256:fd5993cf4556_

access.user.remove now refuses a missing id instead of answering success. It took a flat {userId}
while access.user.add and access.user.edit take {user: {userId}}, and binHex of undefined returned
nothing, which the handler turned into a plain success: a caller that guessed the shape saw a clean
removal and the user was still there, roles removed but the row alive, which is what a first attempt
to delete a test user left behind in the deployed database. The shape is not being unified: the
screens and the model's remove call send {userId}, and the sibling add/edit handlers carry the
nested form because they submit a whole form, while the id-shaped one is a single value. What
changes is that an unusable id is an error, so the wrong shape surfaces at the call instead of as a
row that would not die.

### D-738 — Self-service profile methods ride on loginCapability

> _2026-11-02 · realm/blong-access · active · sha256:4d8bcd673f2c_

`access.profile.get`, `.edit` and `.password.change` are granted by `loginCapability`, so every role
that may log in can open the self-service page the account menu publishes. They are not privileges
over anybody else's record (each acts on the caller's own), and `guestBasic` already carried the
read, which is what made the gap visible: the menu item appeared and the tab answered 403. A role
that can log in but cannot read its own profile is a deployment with no way to change a password or
a language.

### D-782 — Fixture role bits are pinned from a reserved band above 500

> _2026-11-06 · realm/blong-access · active · sha256:f57abbb5e1d1_

Fixtures that need a deterministic `roleBit` now pin one from the band **500 and up**, and the seeds
keep allocating from 0. The pin used to sit just above the seeded roles (6, 7, 8) on the reasoning
that it costs nothing the seeds had not already spent, which is true only while the seed set is
frozen: every realm now contributes four roles of its own,
`Access Admin`/`Manager`/`Customer`/`Guest` took 6, 7 and 8, and three specs failed in CI with
`role.bitTaken` while the branch was green locally (the local database had the old seed).

A pin far from the low range is what makes it stable, and 500 is chosen above 200 for a second
reason: a pin lifts the allocation high-water mark, so an ever-higher value walks the space towards
the 1023 ceiling that F-298 describes. Keeping the pins in a documented band also keeps them from
colliding with each other — the three fixtures that need one are the two Playwright role specs and
the access model flow.

### D-804 — Purging a seeded account keeps the party record it profiled

> _2026-11-10 · realm/blong-access · active · sha256:e96871292707_

An account is four rows and one relation: core_resource carries the login name, access_user and the
access_credential rows hold the profile and the secrets, and the hasRole edges grant the roles; a
session, a record-level ACL rule and a feedback session hang off the user id and have to go first,
because a session names the credential it was opened with and a feedback item names its session. A
person, unit or organization that a service account profiled keeps its party row: the resource is
the party record and the account is the profile on it, so the purge deletes the account rows and the
edges but leaves core_resource where a party row names it, and rebuilds the paths with
access_pathRefresh afterwards. The account that stays is copied between schemas by its credential
hashes rather than re-created, so one password works everywhere and no secret is written down.

### D-814 — a user is removed by its id or its login

> _2026-11-11 · realm/blong-access · active · sha256:2fb3d3d80379_

`access.user.remove` takes a `userId` or a `userName`, and the login is what an operator has: a list
of accounts shows names, the id is a base64 of a binary column, and a cleanup of provisioned test
accounts should not require decoding anything. The name is resolved to its `core_resource` row
inside the removal transaction rather than before it, so a rename cannot slip between the lookup and
the delete, and the lookup is scoped by type alias (`access.user`) because a role and a user may
carry the same name.

A name nobody holds is refused with `user.notFound` instead of answering `success`: the handler used
to answer success while removing nothing when the id was missing, which is how a typo passes for a
completed cleanup. The removal also widened to every reference, not just `hasRole` — edges in both
directions, ACL rules, sessions, credentials and the resource row — because a principal id left
behind in an ACL rule is a row no reader can name.

### D-853 — The access suite does not carry the blob store

> _2026-11-14 · realm/blong-access · active · sha256:3583499317a3_

The plan had `realm/blong-access/index.ts` gain a `blob` child for the profile payload. It cannot:
`realm/blong-blob`'s browser tap suite imports `@feasibleone/blong-access/browser.ts` for login and
authorization, so access depending on blob closes a dev-dependency cycle and Rush refuses to link it
(TS2307 on `@feasibleone/blong-blob/server.ts`, with the run warning about decoupling). Nothing is
lost by leaving it out: the payload stores a `blob://` string, which access's profile flow already
covers with the documented no-person fallback, and the suite that actually serves a photograph is
`party` — which carries `srv`, access, blob and party together, and whose new `test.photo` group
proves the cookie mints through the real gateway. A suite that wants the access profile page to show
a picture attaches blob the way party does.

### D-874 — A profile edit creates the person an account never had, through the party realm

> _2026-11-16 · realm/blong-access · active · sha256:c15e6dbc10b9_

The self-service profile had one hole in the middle of it: `access.profile.edit` wrote the name
fields to the `party_person` row the user's `hasProfile` edge points at, and stored nothing when
there was no edge. Registration creates the person, so a self-registered account is fine — but an
account whose profile was never filled in (seeded, imported, or registered before the party realm
was part of the suite) has a user node and no profile, and the first name a person typed was
silently discarded. The screen said "saved". So an edit that carries profile data and finds no
`hasProfile` edge now creates the person and links it. Through the party realm's own API —
`party.person.add`, the call `access.registration.add` already makes — rather than an insert into
`party_person`: the resource row, the `personName` label every list and ACL target reads (`@@D-602`)
and the party's validation all stay where they belong, and the access adapter keeps only the edge.
The edge goes through `core.triple.merge`, which refreshes the materialized paths, so the new
profile is visible to the ACL walk and not only to the page. **Both names are required**, because
they are not a preference of this handler: `party_person.firstName` and `lastName` are `NOT NULL`,
so a person cannot exist without them. A photograph on its own therefore creates nothing and the
edit stores nothing, exactly as before — the alternative was writing `''` into the columns, which
would put a nameless person in every dropdown and in every ACL target list. The realm boundary is
kept by the direction of the call rather than by a shared table: access asks the party realm for a
person, and a suite that has no party realm answers the same way it always did — the edit succeeds,
the names are not kept, and nothing throws (the catch that was already there for the missing
`party_person` table covers an unreachable party realm too). The update path took the same rule
afterwards: a rename recomposes `personName` from the row the edit leaves behind, and a clear that
would leave the person nameless is refused with `profile.nameRequired` instead of reaching the
`NOT NULL` columns (`@@T-694`).

### D-946 — The viewer becomes a realm, and auth and deployment come with it

> _2026-11-21 · realm/blong-access · active · sha256:b7fa339bd6aa_

The viewer is going to be a realm, and that choice replaces three ideas that were being built around
it: a proxy route in the portal's gateway (T-740 as written), a token check inside the standalone
tools/blong-log server, and a Deployment and an image of its own in the deployment tree (the
logViewer field's first shape, D-944).

What the realm buys, one for one. Authentication and authorisation are the framework's: the realm's
gateway verifies the same bearer token and resolves the same capabilities as every other page, so
there is no second check to write, no sign key to ship to a program, and no capability to seed
twice. Deployment is the realm's: a namespace, a Service, a Deployment and the portal registration
come from the same tree that writes every other process, so there is no second image and no second
Dockerfile stage. The page is the realm's browser layer: a portal entry and a component that renders
the existing LogViewer, reached from the menu, with the capability deciding whether the entry
appears (T-741, which stops being a separate task).

Two things have to be designed rather than inherited, and they are the reason this is a decision and
not a rename. The adapter is a UDP receiver and its buffer is memory, so the realm has no database:
the scaffold's models, seeds and db adapter are all wrong for it, and the buffer's lifetime becomes
the realm process's. And the streaming half: the standalone viewer pushes entries over a WebSocket,
where a realm is asked questions over JSON-RPC, so the page reads log.entry.find on an interval
instead. That is less immediate and it is the right trade for a deployment, because it makes the
reader an ordinary authenticated request and leaves no second protocol surface to guard.

What stands from the earlier work: the destination every process is started with (log.destination,
written by the tree) and the CR field that asks for a viewer at all. What goes: the viewer image
target, the viewer Deployment and Service the tree emits, and any token handling inside
tools/blong-log, which stays the standalone tool it was.

### D-1255 — Browse-only access models publish explicit read validations instead of generated writes

> _2026-12-14 · realm/blong-access · active · sha256:95063841ebd8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

`public: true` promises find/get/add/edit/remove/report/scan/dropdown.list. For `access.access`,
`access.action`, `access.audit`, `access.flow` and `access.session` (browse-only by their own spec
comments) the generated write routes are not wanted; granting them would let a role write the
append-only audit log or sessions. Set `public: false` on those specs and add explicit
`gateway/access/` validation files for the read routes their pages use, keeping the existing
capability lists. The alternative — adding the writes to `accessModelAdmin` and friends — is
refused.

### D-1260 — Browse-only access models publish explicit read validations instead of generated writes

> _2026-12-14 · realm/blong-access · active · sha256:e5cf2e7d97a4_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

`public: true` promises find/get/add/edit/remove/report/scan/dropdown.list. For `access.access`,
`access.action`, `access.audit`, `access.flow` and `access.session` (browse-only by their own spec
comments) the generated write routes are not wanted; granting them would let a role write the
append-only audit log or sessions. Set `public: false` on those specs and add explicit
`gateway/access/` validation files for the read routes their pages use, keeping the existing
capability lists. The alternative — adding the writes to `accessModelAdmin` and friends — is
refused.

### D-1456 — A user's assigned role rows carry `granted: true` from `access.user.get`

> _2026-12-21 · realm/blong-access · active · sha256:4db4aab8b1a8_

Planned in [the plan](https://github.com/feasibleone/blong/issues/584).

The role pivot overlays stored rows onto dropdown slots and reads `row.granted` for the boolean
cell. `accessUserGet` returns `edgeRowsWithNames` rows with only `roleId` and `roleName`; mapping
those rows to `{...row, granted: true}` matches what the generic role/capability edge config
produces and makes assigned roles render ticked.

### D-1457 — Credential and Role become cards in the first user tab, not tabs of their own

> _2026-12-21 · realm/blong-access · active · sha256:3965f2223b1f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/584).

The edit layout's first tab uses a grouped widget list:
`[['edit', 'details-credential'], 'details-role']`. `useLayout`/`Deck` stack the first group in one
grid column (User Details above Credential) and render the second group in the next column (Role on
the right). The `details` declarations stay on the model so the credential and role arrays still
travel in the save payload.

### D-1458 — The same first-tab card layout serves New and Edit

> _2026-12-21 · realm/blong-access · active · sha256:57a02ef736ad_

Planned in [the plan](https://github.com/feasibleone/blong/issues/584).

`subjectObjectNew` and `subjectObjectOpen` both use `layouts.edit`; keeping one layout means a newly
created user sees the same credential/role placement during creation and later editing. If only the
opening/edit form should change, the follow-up is a separate `layouts.new` key.

### D-1519 — A passkey is an access credential row plus a WebAuthn detail row

> _2026-12-26 · realm/blong-access · active · sha256:7b2dd45c79d5_

Planned in [the plan](https://github.com/feasibleone/blong/issues/622).

`access_session.credentialId` has a foreign key to `access_credential.credentialId`, and the audit
and user-removal paths already treat `access_credential` as the credential registry. Each passkey
therefore inserts one `access_credential` row (`credentialType: 'passkey'`, no secret hash to
verify) and one `access_passkey` row keyed by `accessCredentialId` that holds the WebAuthn
credential id, public key (base64url COSE), signature counter, transports, AAGUID, backup state and
label. The passkey add handler writes the pair in one transaction and does not use
`accessCredentialAdd`, whose rotate-by-type behaviour would deactivate the user's other passkeys.
The numeric `access_credential.credentialId` is what sessions and audit reference, so no session
schema change is needed.

### D-1522 — Passkey challenges are single-use database rows consumed atomically

> _2026-12-26 · realm/blong-access · active · sha256:62aa14fe710f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/622).

`access_passkey_challenge` stores a random `challengeId`, the WebAuthn challenge bytes, the ceremony
(`authentication` or `registration`), the optional bound user id, the relying-party id, an expiry
(default 300 seconds) and `consumedAt`. Consumption is a conditional update
(`consumedAt IS NULL AND expiresAt > now`) and succeeds only when one row changed, so a replayed
assertion is refused even across login replicas. Expired challenges are pruned best-effort when a
new one is issued.

### D-1525 — Removing a user's last passkey is refused unless an active password remains

> _2026-12-26 · realm/blong-access · active · sha256:8ec153c19e88_

Planned in [the plan](https://github.com/feasibleone/blong/issues/622).

Self-service removal deactivates the passkey row and its credential row (rows are deactivated, not
deleted, because existing `access_session` rows reference the credential id) and refuses the change
when it would leave the user with no active password credential and no other active passkey. This
prevents a passwordless user from locking themselves out with one click; existing sessions issued
from the removed passkey expire by the normal session rules.

## Superseded

### D-064 — A role that collided on roleBit silently overwrote Admin

> _2026-08-21 · realm/blong-access · superseded · sha256:324079a4ec79_

On a fresh database blong-access, gateway and kopi failed their tests while a second run succeeded.
The blong-access test seed creates the test-only `NoLogin` role through `accessAuthorizationMerge`,
which hardcodes `extraColumns: {roleBit: 0}`; `access_role.roleBit` is a UNIQUE key and
`coreResourceEnsure` inserted with `.onConflict(key).merge()` (MySQL `ON DUPLICATE KEY UPDATE`),
which fires on ANY unique-key conflict — so the `NoLogin` insert overwrote the `Admin` row and
deleted Admin from `access_role`, breaking every downstream join until the next run's prod seed
re-inserted it. Two changes: `NoLogin` is pre-seeded with the free `roleBit: 5` in
`core/blong-access/meta/db/1-accessRoleMerge.yaml` (following the documented rule that a new role
must be pre-seeded there because the merge handler hardcodes bit 0), and `coreResourceEnsure` was
hardened to `.onConflict(key).ignore()` (`INSERT IGNORE`) so a secondary unique-key conflict can
never silently overwrite an existing row. Pre-seeding was chosen over making
`accessAuthorizationMerge` auto-assign roleBits (a bigger contract change) and over `.ignore()`
alone (which would have silently orphaned the entity row). Verified by dropping the database: the
first run passes for all four packages and the database shows Admin(0) through Guest(4), then
NoLogin(5); the second run is idempotent.

Superseded by `D-185`.

Superseded: the NoLogin pre-seed with a free bit 5 was a workaround for the hardcoded roleBit 0 and
the merge overwrite. Bits are no longer declared at all - they are allocated on creation, so no role
needs a pre-seeded bit and the NoLogin entry is now just another name in 1-accessRoleMerge.yaml.

### D-485 — Seed replace is scoped to capabilities and users

> _2026-10-10 · realm/blong-access · superseded · sha256:6a0d20f8df90_

A test seed may set replace on access.authorization.merge, which retracts the edges of the
capabilities and users the file declares before merging, so shortening a list takes effect (F-357).
Roles are deliberately left additive even then: a shared role's capability list is a union several
files contribute to (the production Admin seed plus every realm that grants Admin), and the graph
carries no marker saying which contribution is a given file's, so retracting a role list would
delete another realm's grants. A realm that needs an exhaustive role list must own that role.

Superseded by `D-487@ROOT`.

The seed policy now recorded at D-487 makes a test seed authoritative for every row it names, so the
shared-role caution here is a limitation of the current implementation rather than the intended
semantics: replace still retracts only the capabilities and users a test seed declares, and
extending it to shared rows waits for the ownership tracking D-487 requires.
