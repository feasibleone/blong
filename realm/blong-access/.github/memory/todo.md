# Todo — realm/blong-access

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`realm/blong-access`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-166 — Self-registration has no approval or verification step

> _2026-09-27 · realm/blong-access · open · sha256:fca8e49d7698_

access.registration.add creates an account that is active immediately with the Guest role: there is
no pending state, no email verification and no approval queue anywhere in blong-access or
blong-party. If the intended product behaviour is that a self-registered account waits for an
operator, the realm needs a state on access.user (or a credential policy) that the session gate
consults, plus a way for an operator to approve it - access.user.edit exists, but nothing marks such
accounts as awaiting approval, so an operator cannot tell a self-registered account from a seeded
one except by its creation time. Decided as D-300: the account must prove its email address before
the session gate will use it, skipped only for social logins whose verified email claim the provider
already vouches for. Delivery settled as D-302: expose access.registration.verify and let the suite
wire the sender, so the realm owns the state and the gate and not an SMTP client.

Sized on 2026-09-28, and deliberately left as one pass rather than started as a fragment:
access.user gains the verification state (a NOT NULL column needs a default, or existing rows fail
on the next schema sync, so it arrives with one and the seeds set it explicitly),
access.registration.add writes the unverified state and issues a token, a new
access.registration.verify consumes the token, and the refusal lands where the credential is checked
(access.credential.check, which login already calls) as a typed error. The blast radius is the
seeds: every seeded account in every suite must come out verified, or the integration suites stop
logging in - so the sequence is schema and seeds first, then the handler, then the refusal, with the
login flow test as the guard.

### T-176 — The capability spec's action pivot still ticks row one

> _2026-09-28 · realm/blong-access · open · sha256:a5d39940cc0e_

capability.play.ts declares its action detail pivot with no filters, so
`fields: {find: true, add: true}` lands on whichever action `access.action` lists first — a list
that grows with every test-created action, which makes the capture drift and its checkmark
meaningless. Apply the same treatment as role.play.ts's capability pivot: add `filter: true` to the
action name column in accessCapabilityModel.ts, name the action the spec means in the detail's
filters, and regenerate that spec's captures in the same run. Check the other pivots too:
matrix.play.ts filters targetName and user.play.ts filters roleName, so those two are the ones that
already name their row.

### T-177 — An edge with an unknown object id is dropped silently

> _2026-09-29 · realm/blong-access · open · sha256:191809d35087_

syncEdges inserts its edges with onConflict().ignore(), which MySQL turns into INSERT IGNORE, and
INSERT IGNORE downgrades a foreign-key violation to a warning: submitting a role id that does not
exist reports success and writes nothing. That is the same silent-skip shape as the ghost resource
of the same case, in the write direction, and it is worth closing — by resolving the submitted ids
before the insert and raising the realm's own typed error for an unknown one, rather than by
dropping the ignore (the ignore is what makes two edits racing on the same subject harmless). It
also means the rollback of a realm add or edit cannot be tested by submitting a bad id: the
statement that would have failed never raises, so a test for the transaction needs a different
injected failure — and while the point of T-177 was the transaction rather than this, a test that
proves a failure rolls the credentials back is still missing.

### T-179 — Three access handlers still write the ensure and the matrix separately

> _2026-09-29 · realm/blong-access · open · sha256:c174aac5b0d6_

accessRoleAdd, accessRoleEdit and accessCapabilityAdd call core.resource.ensure and then write their
edges or ACL matrix on the pool, with no transaction around either, so a failure between them leaves
a capability with no actions or a role with no rules — the shape T-177 closed everywhere else. The
blocker is that super cannot reach a member of the caller's own group, and accessRoleAdd's path goes
through accessRoleEnsure in the same realm, so a transaction there needs a mechanism other than
delegation — passing the transaction through the port in-process, which is safe only because every
realm's db layer is attached to the single srv.db port, or inlining the ensure into roleAdd with
super. Now that coreResourceEnsure takes a transaction, whichever is chosen is small.

### T-198 — The access short-type map must learn a new table's kind

> _2026-10-04 · realm/blong-access · open · sha256:63ddc136efd2_

SHORT_TYPE_ALIASES in realm/blong-access/adapter/db/accessModel.ts maps the short names an ACL
declaration may use (person, unit, organization, user, role, capability, action, all) to full
core_type aliases. A rule for any other table has to name the full alias, because an unmapped value
is taken verbatim and a short name like consent resolves to a type alias nobody registered, which
fails at seed time with 'references an unknown consent'. The workaround is documented in the party
matrix seed. The design question is whether a product realm should be able to extend the map, since
a shared realm cannot know the tables of the products it ships with, and the alternative — naming
the full alias everywhere — makes the ACL seeds the one place that already knows the realm's type
naming.

### T-450 — access.user.edit refuses an edit that only touches roles

> _2026-10-27 · realm/blong-access · open · sha256:c61f7af956c0_

access.user.edit cannot be used to change only a user's roles or credentials: it calls the generic
super.exec first, and with a user object that carries nothing but userId knex refuses with "Empty
.update() call detected". Granting a role therefore forces the caller to also send a column it did
not want to change (isActive, say), which the model screens always do and a scripted call does not.
The fix is to skip the generic update when the submitted user object has no columns beyond the id,
then run the credential, role and matrix sync as it does now; add a case to realm/blong-access tests
that edits roles alone.

### T-451 — No UI page calls access.profile.password.change

> _2026-10-27 · realm/blong-access · open · sha256:4d8f5b073685_

The portal ships no page that calls access.profile.password.change, so a deployed user cannot change
their own password: the handler and its policy enforcement exist in realm/blong-access
(currentPassword + newPassword, minLength from access.policy) but no model or component exposes it.
blong-dev user passwd is the operator-side workaround; the gap is a profile/password page or a
button on the user's own profile screen, wired to that method. Check first whether
core/blong-browser's profile page pattern already has a slot for it, and add a Playwright capture of
the flow so the page is proven to reach the handler.

### T-1598 — Add passkey and passkey-challenge schema to the access realm

> _2026-12-26 · realm/blong-access · open · sha256:58eb2a643f1d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/622).

In `realm/blong-access/meta/type/schema.ts` add a `passkey` object mapped to `access_passkey` with
`passkeyId` (uid primary key), `accessCredentialId` (bigint not null, foreign to
`access.credential.credentialId`, unique), `userId` (uid not null, foreign to `access.user.userId`),
`credentialId` (string not null, unique — the WebAuthn base64url credential id), `publicKey` (string
not null, base64url COSE), `signCount` (integer not null), `transportsJSON` (string null, JSON
array), `aaguid` (string null), `name` (string null), `isBackedUp` (boolean not null), `isActive`
(boolean not null), `createdAt` (dateTime not null) and `lastUsedAt` (dateTime null). Add a
`passkeyChallenge` object mapped to `access_passkey_challenge` with `challengeId` (string primary
key), `challenge` (string not null), `ceremony` (string not null), `userId` (uid null, foreign to
`access.user.userId`), `rpId` (string not null), `expiresAt` (dateTime not null), `consumedAt`
(dateTime null) and `createdAt` (dateTime not null). Update the `credential` schema comment to
mention `passkey`, add `'passkey'` to the credential type options in
`meta/model/accessUserModel.ts`, and make `adapter/db/accessUserRemove.ts` remove a user's passkey
rows before its credential rows (the session foreign key still forbids deleting credentials while
sessions exist, so keep the existing session-first order).

- verify: `cd realm/blong-access && blong-dev test && blong-dev lint`

### T-1599 — Add access handlers for passkey records and one-time challenges

> _2026-12-26 · realm/blong-access · open · sha256:e33895951eb7_

Planned in [the plan](https://github.com/feasibleone/blong/issues/622).

Add `adapter/db/accessPasskeyAdd.ts` (`access.passkey.add`): in one transaction insert an
`access_credential` row (`credentialType: 'passkey'`, `credentialHash` a SHA-256 of the WebAuthn
credential id so the registry never stores a secret, `credentialSalt: ''`,
`credentialParamsJSON: {function: 'passkey'}`) and the `access_passkey` row; return
`{passkeyId, accessCredentialId, credentialId}`. Add `accessPasskeyGet.ts` (`access.passkey.get`)
reading by WebAuthn `credentialId` with joins to `access_credential`, `access_user` and
`core_resource`, returning the passkey fields plus the numeric `accessCredentialId`, `userId` as
UUID, `userKey` as base64 of the binary key, and `userIsActive`; return not found when the passkey
or credential row is inactive. `accessPasskeyFind.ts` (`access.passkey.find`) lists a user's
passkeys by `userId` (metadata plus WebAuthn credential id for `excludeCredentials`; never the
public key). `accessPasskeyEdit.ts` (`access.passkey.edit`) updates `name`, `signCount`,
`lastUsedAt` or `isActive` as supplied. `accessPasskeyRemove.ts` (`access.passkey.remove`)
deactivates the passkey and its credential row and throws `passkey.lastCredential` when the user
would be left with no active passkey and no active password. Add `accessPasskeyChallengeAdd.ts`
(`access.passkey.challenge.add`, pruning expired rows best-effort before insert) and
`accessPasskeyChallengeConsume.ts` (`access.passkey.challenge.consume`, performing the conditional
`consumedAt IS NULL AND expiresAt > now` update and returning the row only when one row changed).
Add `passkey.notFound`, `passkey.lastCredential` and `passkey.userNotFound` errors to
`realm/blong-access/error/error.ts`.

- verify: `cd realm/blong-access && blong-dev test && blong-dev lint`

### T-1600 — Expose self-service passkey management on the access gateway

> _2026-12-26 · realm/blong-access · open · sha256:902b4c9c8ade_

Planned in [the plan](https://github.com/feasibleone/blong/issues/622).

Add gateway validation files `accessPasskeyFind.ts`, `accessPasskeyEdit.ts` and
`accessPasskeyRemove.ts` with `skipAuthorize: true` (the actor comes from `$meta.auth.actorId`, like
`access.profile.password.change`). `find` takes no account id and returns the caller's own passkeys;
`edit` accepts only `passkeyId` and `name`; `remove` accepts only `passkeyId` and relies on the
adapter guard. Do not add gateway validation for `access.passkey.add`, `access.passkey.get` or the
challenge methods: those are internal calls made by `blong-login` through the handler proxy and must
not become public HTTP methods.

- verify: `cd realm/blong-access && blong-dev test && blong-dev lint`

### T-1608 — Add passkey enrollment and management to the access profile page

> _2026-12-26 · realm/blong-access · open · sha256:a4c5965c680a_

Planned in [the plan](https://github.com/feasibleone/blong/issues/622).

Extend `src/pages/accessUserProfilePage.tsx` with a Passkeys card: list the caller's passkeys
through `handler.accessPasskeyFind`, add one through `handler.authPasskeyRegister` (hidden when
`isPasskeySupported()` is false or the server refuses the feature), rename through
`handler.accessPasskeyEdit`, and remove through `handler.accessPasskeyRemove` with a confirmation
step; show the last-credential refusal message from the server. Use the page's `tr` helper for
labels, add styles to `accessUserProfilePage.css`, and update any page test fixture that enumerates
the handler calls it makes.

- verify: `cd realm/blong-access && blong-dev lint`

### T-1609 — Add a software authenticator and passkey tap flow to the access integration suite

> _2026-12-26 · realm/blong-access · open · sha256:017966c337ce_

Planned in [the plan](https://github.com/feasibleone/blong/issues/622).

Add `realm/blong-access/server/test/test/passkeyAuthenticator.ts`, a test-only WebAuthn
authenticator: generate an EC P-256 key pair, build registration attestation with `fmt: 'none'` and
the COSE public key in authenticator data, and sign assertions over
`authenticatorData || SHA-256(clientDataJSON)` with `node:crypto`; support overriding origin, rpId,
counter, userHandle and flags to drive negative cases. Add `server/test/test/testPasskeyFlow.ts`
covering registration through the login endpoints, discoverable login producing a session that
verifies and restores, audit entries with `credentialType: 'passkey'`, permission-driven login
refusal, duplicate registration, replayed and expired challenges, ceremony/user binding mismatch,
wrong origin/rpId, counter regression refusal, list/rename/remove and the last-credential guard.
Enable `login.passkey` in the integration config of `realm/blong-access/index.ts` with a
deterministic rpId and origin (`passkey.test`, `https://passkey.test`) and register the
`test.passkey.flow` group in its `integration.watch.test` list.

- verify: `cd realm/blong-access && blong-dev test`

### T-1610 — Exercise passkey login, enrollment and removal in Playwright with a virtual authenticator

> _2026-12-26 · realm/blong-access · open · sha256:ebb0619aef93_

Planned in [the plan](https://github.com/feasibleone/blong/issues/622).

Add `realm/blong-access/test/passkey.play.ts`: attach a CDP virtual authenticator
(`WebAuthn.enable`, `WebAuthn.addVirtualAuthenticator` with `protocol: 'ctap2'`,
`transport: 'internal'`, `hasResidentKey: true`, `isUserVerified: true`), seed/sign in a user with a
password, enroll a passkey from the profile page, sign out, sign in with the passkey button and
assert the authenticated shell, then remove the passkey and assert the list updates. Enable the
browser config `login.passkey` for the access test suite and clear the virtual authenticator at the
end of the spec.

- verify: `cd realm/blong-access && blong-dev playwright test/passkey.play.ts`

## Done

### T-370 — Make the authorization flow runnable from the Test runs page

> _2026-10-18 · realm/blong-access · done · sha256:9c5d567ccb07_

The console catalog first listed only the session flow. testAuthorizationFlow.ts used Buffer, which
a browser page does not have, and its first step assumed no MLE token and expected a 401, which a
signed-in portal makes impossible. It was made browser-safe with Uint8Array and atob and host-aware
for the pre-login assertions, then added back to accessTestRunCatalog and the testGroups map. Both
flows are browser-safe and host-aware; the access spec captures the session and authorization runs.

### T-371 — Give the server test runner a gateway dispatch port

> _2026-10-18 · realm/blong-access · done · sha256:f00466fe4758_

The server runner lives in realm/blong-test (orchestrator/testRun/testRunner.ts,
orchestrator/testDispatch.ts, gateway/test validations, server/testRunController.ts). The blocker
was on the browser side: the remote.bindingFailed error was created by core/blong-gogo/src/Remote.ts
in sender(), reached from _getMethod/busMethod and the browser handlerProxy; the ui realm Remote
used by useBlong().handler had no sender for test.run.start. The resolution is the backend route:
the browser page calls backend/test.run.*, the backend adapter strips the prefix, the gateway
validations expose the methods, and the blong-test testDispatch port runs the group. Access
Playwright captures the server-hosted run.

### T-675 — access: the profile payload carries the photograph

> _2026-11-14 · realm/blong-access · done · sha256:6bfc3910cdfe_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`adapter/db/accessProfileGet.ts` selects `p.photoUrl` and returns it on `person`;
`adapter/db/accessProfileEdit.ts` writes `photoUrl` beside the name fields, with the same
best-effort guard for a suite without `party_person`. The gateway validations of both handlers gain
the field.

- verify: `server/test/test/testProfileFlow.ts` edits a `blob://` photograph and reads it back.

accessProfileGet selects and returns person.photoUrl, accessProfileEdit writes it beside the names
through the same best-effort person patch (renamed from namePatch), and both gateway validations
accept the field. The access suite has no party_person table, so its profile flow proves what it
can: the edit with a blob:// photograph succeeds and the person stays null (the documented fallback)
— 70/70, ci-lint clean. The real round trip wants a person, and the party suite's keepPhotograph
step asserts it.

### T-676 — access: the profile page shows and replaces the avatar

> _2026-11-14 · realm/blong-access · done · sha256:b1df2a20e79f_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`src/pages/accessUserProfilePage.tsx` gains an avatar block above the personal details: the
photograph at `thumbnail` size when there is one, the initials when there is not, and the
`AssetWidget` to replace it. Saving sends `photoUrl` with the rest of the form, and the top-right
account menu picks up the new picture because `setProfile` is already called there.

- verify: `npm run ci-test` in `realm/blong-access` renders the page with and without a photograph.

accessUserProfilePage gains an avatar block above the details: BlobImage at 96px (the stored thumb
when the record has one, the initials otherwise) and the AssetWidget that replaces it, with photoUrl
in the form state, sent on save and pushed to setProfile so the menubar avatar updates without a
reload. The menubar itself learned to draw the picture: IUserProfile.photoUrl, AccountMenu reads
person.photoUrl from the profile payload and renders BlobImage in the same circle as the initials,
falling back to them when the picture fails. Access's profile Playwright spec passes on the fallback
path and its five screenshots were regenerated for the new block; blong-browser 867 tests, both
packages' ci-lint clean. The with-a-photograph case is T-682's, in a suite that has a person.

### T-694 — A renamed person keeps the old label, and a cleared name writes null into a NOT NULL column

> _2026-11-16 · realm/blong-access · done · sha256:fe7dd5172def_

Two gaps the profile edit still has, both about the name fields. The first is the label:
`party_person.personName` is what every list and ACL target reads (`@@D-602`) and it is set when the
person is created, but an edit of `firstName`/`middleName`/`lastName` writes the row only — the
label stays as it was, so a person renamed after registration is listed under the old name.
Composing the new one needs the merged name, which means reading the row the edit is about to write
(a partial edit names one field). The second is the clear: `party_person.firstName` and `lastName`
are `NOT NULL`, and the handler passes `null` straight through, so a form that clears one of them
fails as a database error rather than as a validation message — either refuse the null where it is
read, or treat an empty value as "unchanged" and say so. Both belong to the same pass over
`@@D-874`: the create path now requires both names, so the update path should hold the same rule.

Both halves closed. The label: updatePerson composes personName from the row the patch leaves behind
and writes it only when a name column was in the patch, so a rename is listed under the new name —
the resource's own resourceName is deliberately left alone, because renaming a graph node is a
different operation (lookups by name hang off it) and this handler edits a person, not the graph.
The clear: the merged row is judged before the write, and a first or last name that would end up
empty is refused with profile.nameRequired (400) instead of reaching NOT NULL as a constraint error
— the profile page sends an emptied field as null, so this was a 500 a user could actually hit. The
page now shows the name fields whether or not a person exists, which is also what makes the creation
path of D-874 reachable from the UI, and it sends the names and the photograph on every save. Pinned
in test.profile.create: the rename recomposes the label ('Nina P Returning'), both clears are
refused with the message and store nothing, and a photograph alone still creates no person.

### T-740 — Put the log viewer behind the portal's authentication

> _2026-11-20 · realm/blong-access · done · sha256:f481724076e2_

The viewer stops being a task of its own and becomes part of the viewer realm (D-946): the realm's
gateway verifies the bearer token and resolves log.viewer.open like any other page, so nothing has
to be proxied and nothing has to be checked by a second component. What this todo still owns is the
capability itself and the things around it that the framework does not give for free:

- register log.viewer.open with a seed, so a role can be granted it (realm/blong-access/meta/db),
  and grant it to the role the portal's readers already hold, which is the same merge every other
  page's capability takes;
- decide what an unauthorised reader sees. The portal answers a refused page with its own error
  dialog and a menu entry that is not offered, so the viewer realm's component inherits that; the
  decision left is only whether the entry is hidden by the capability (preferred, once) or shown and
  refused on open;
- the ingress: the viewer realm answers on the portal's host under its own path, so the tree needs a
  path rule beside the portal's rather than a second host, and no proxy in front of it.

The proxy route the first version of this todo asked for is withdrawn: it would have had to carry a
WebSocket upgrade, which nothing in core/blong-gogo speaks, and a viewer whose HTTP is proxied while
its socket is not looks authenticated and can be bypassed.

### T-1029 — Renumber the access tables into the bands

> _2026-12-12 · realm/blong-access · done · sha256:82f977d4dad1_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

`meta/db/db.ts`: `access.audit` 350 (no foreign key); `access.user`, `credential`, `action`,
`capability`, `role`, `access`, `policy` and `flow` 360 (one each, to `core.resource` — they do not
relate to each other, so the number repeats); `access.session` 370 (two) and `access.acl` 370
(three). Update the comment that explains the order.

- verify: `grep -nE "': [0-9]+|order: [0-9]+" realm/blong-access/meta/db/db.ts` shows only 350, 360
  and 370; `blong-dev lint --files meta/db/db.ts` from realm/blong-access

access.audit 350, the eight one-FK tables 360, session and acl 370; comment explains the bands.

### T-1106 — Grant the Admin role the configuration read and write actions

> _2026-12-13 · realm/blong-access · done · sha256:ccba987b05e2_

Planned in [the plan](https://github.com/feasibleone/blong/issues/507).

`realm/blong-access/meta/db/accessAuthorizationMerge.yaml` gains a `configManage` capability
carrying `core.config.get,core.config.edit`, and `Admin` carries it beside `translationManage`. The
dictionary reads the page needs come from `loginCapability`, so no second grant is required for a
dropdown.

- verify: the sport spec signs in as an admin and opens the page; a session without the capability
  does not see the menu entry.

Added configManage capability for core.config.get/core.config.edit and granted it to Admin in
accessAuthorizationMerge.yaml.

### T-1275 — Grant `blong.doc.find` with the realm read capability

> _2026-12-17 · realm/blong-access · done · sha256:36566c4966d1_

Planned in [the plan](https://github.com/feasibleone/blong/issues/542).

Add `blong.doc.find` to the `blongRealmRead` capability in
`realm/blong-access/meta/db/accessAuthorizationMerge.yaml` beside the existing `blong.*` reads, and
extend the relevant capability assertion if one enumerates that list. The page's model browse
permission will name the same dotted method, so a role with the Observe reads gets the new page and
`Admin` keeps its existing access.

- verify: `cd realm/blong-access && blong-dev test`

blong.doc.find added to blongRealmRead capability in
realm/blong-access/meta/db/accessAuthorizationMerge.yaml; capability flow test asserts it reaches
the paths

### T-971 — Seed the credential-less migration user

> _2026-12-10 · realm/blong-access · done · sha256:94c334cbffee_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

A TS seed handler `adapter/db/accessMigrationUserMerge.ts` (`access.migrationUser.merge`) that
ensures the `core_resource` with `MIGRATION_ACTOR_ID`, type `access.user`, name `migration`, and the
`access_user` row (`isActive: 1`, `emailAddress: null`), idempotently, in one transaction. It
writes **no** `access_credential` and no `hasRole` edge. Wire it as
`meta/db/0-accessMigrationUserMerge.yaml` with an empty body, sorted before `0-coreTypeMerge.yaml`
so it runs first in the access realm, which is an early child of every seeded process.

- verify: `cd realm/blong-access && node --run ci-test -- server/test/test/testMigrationUser.ts`

Added accessMigrationUserMerge handler and 0-accessMigrationUserMerge.yaml seed with the fixed id,
no credential and no role edge.

### T-972 — Verify the migration user cannot log in

> _2026-12-10 · realm/blong-access · done · sha256:4820bdb21e42_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

Extend the new test: the user exists after a seed run with the fixed id; `access_credential` has no
row for it; `access.credential.check` refuses it; a second seed run changes no column but keeps the
row. Assert that no role grants it `accessLogin`.

- verify: `cd realm/blong-access && node --run ci-test -- server/test/test/testMigrationUser.ts`

test.migration.user verifies the fixed user exists, has no credential or role grant,
access.credential.check refuses it and re-seeding keeps the row and its provenance.

### T-974 — Add the audit columns to the access tables the seeds write

> _2026-12-10 · realm/blong-access · done · sha256:b0ff34903b89_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`access.capability`, `access.action`, `access.access`, `access.policy`, `access.flow`, `access.acl`
and `access.audit` in `realm/blong-access/meta/type/schema.ts` take `...type.audit('<object>')`.
`access.user` and `access.role` are resource-backed — they declare nothing and reuse
`core_resource`'s `resource*` columns; `access.audit` is append-only and already carries
`occurredAt`, so it takes only the actor pair if anything. Assert the final set per table in the
realm's test.

- verify: `cd realm/blong-access && node --run ci-test`

Access seed tables declare type.audit and custom ACL/profile/registration writes stamp their audit
columns.

### T-1496 — Return `granted: true` for the roles returned by `access.user.get`

> _2026-12-21 · realm/blong-access · done · sha256:1e225a8f990f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/584).

In `realm/blong-access/adapter/db/accessUserGet.ts`, map the `edgeRowsWithNames` role rows to
`{...row, granted: true}` so the `role` pivot overlay ticks assigned roles. Keep `roleId` and
`roleName` serialized exactly as today and keep unassigned dropdown slots absent from the response
(they remain unticked). Extend `server/test/test/testAccessModelFlow.ts` so `getUserDetails` asserts
every returned role has `granted === true`.

- verify: `cd realm/blong-access && blong-dev test "server/test/test/testAccessModelFlow.ts"`

accessUserGet maps hasRole rows to granted:true; testAccessModelFlow asserts every returned role is
granted; access integration tests pass.

### T-1497 — Put Credential below User Details and Role to its right in the first user tab

> _2026-12-21 · realm/blong-access · done · sha256:3ba8b665c429_

Planned in [the plan](https://github.com/feasibleone/blong/issues/584).

Change `realm/blong-access/meta/model/accessUserModel.ts` `layouts.edit`: make the first item
`{id: 'edit', label: 'User', widgets: [['edit', 'details-credential'], 'details-role']}` and remove
the separate `credential` and `role` tab items, leaving `access` and `matrix` tabs unchanged. Keep
`details: [{object: 'credential'}, {object: 'role'}]` so both arrays remain in the save payload, and
keep the generated `details-credential` / `details-role` cards. The grouped widgets render User
Details and Credential stacked in the left column and Role in the next column.

- verify: `blong-dev lint --files realm/blong-access/meta/model/accessUserModel.ts`

accessUserModel layouts.edit first tab uses [['edit','details-credential'],'details-role'];
credential/role tabs removed; access/matrix tabs kept.

### T-1498 — Update the access user Playwright spec and card-detail handling

> _2026-12-21 · realm/blong-access · done · sha256:bdf1b9c48e5f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/584).

Update `realm/blong-access/test/user.play.ts` for the new layout: both `credential` and `role`
details live on the first tab (`tab: 'User'` when the helper needs a label), and add an assertion
that the loaded granted role row is checked after the role pivot renders. Update the generic
Playwright model helper in `core/blong-browser/src/playwright/model.ts` if necessary so a
card-presented detail does not click a non-existent tab (stay on the current tab when no matching
TabMenu item exists), and refresh the affected `access-user-*` snapshots. Run the spec after the
`accessUserGet` and layout changes so the granted tick and card placement are both captured.

- verify: `cd realm/blong-access && blong-dev playwright test/user.play.ts --update-snapshots`

user.play.ts details on User tab, seeded Admin role tick assertion, Playwright model helper stays on
current tab when no matching tab and scopes detail rows to their table; snapshots updated and spec
passes.

### T-1146 — Stop browse-only access models publishing generated CRUD writes

> _2026-12-14 · realm/blong-access · done · sha256:1c939b4c3b90_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

Set `public: false` on `accessAccessModel.ts`, `accessActionModel.ts`, `accessAuditModel.ts`,
`accessFlowModel.ts` and `accessSessionModel.ts`. Add explicit gateway validation files under
`realm/blong-access/gateway/access/` for the read routes those pages use: `access.access.find`,
`access.action.find`, `access.action.get`, `access.audit.find`, `access.flow.find`,
`access.session.find`, `access.session.get` (the generic handlers already exist; the existing
capabilities already list these actions). Verify the browse pages and ACL tests still pass;
`access.dropdown.list` stays generated by the remaining public models.

- verify: `cd realm/blong-access && node --run ci-test`
- verify: `node core/blong-kukum/bin/kukum.ts gateway check --target=realm/blong-access`

Set five browse-only access models public:false and added explicit read validations for
access.access.find, access.action.find/get, access.audit.find, access.flow.find and
access.session.find/get.

### T-1147 — Add report actions to the access and core model capabilities

> _2026-12-14 · realm/blong-access · done · sha256:122c4fa2c083_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

In `realm/blong-access/meta/db/accessAuthorizationMerge.yaml` add `${subject}.${object}.report`
beside every access model's `find` grant (all ten access models, including the now explicit-read
ones whose report page still uses the `.report` permission key) and add `core.label.report` and
`core.translation.report` beside the `core.label`/`core.translation` grants in `translationManage`.
Keep the capability role maps unchanged.

- verify: `node core/blong-kukum/bin/kukum.ts gateway check --target=realm/blong-access`
- verify: `node core/blong-kukum/bin/kukum.ts gateway check --target=realm/blong-core`

Added report actions for all ten access models to accessModelAdmin/Maintain/View and
core.label.report/core.translation.report to translationManage.

### T-1517 — Type access authorization and user validations

> _2026-12-21 · realm/blong-access · done · sha256:237ba6d411a3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Replace `permissionMap: type.Unknown()` in
`realm/blong-access/gateway/access/accessAuthorizationList.ts` with the wire representation the
route actually receives (a string codec/base64 form or the validated binary shape; verify the
handler's `Buffer` contract before narrowing) and add the explicit validation override for
`access.user.remove` (or the shared rule from the audit task) with its
`{success, userId, userName?}` result. Check `accessUserAdd`/`accessUserEdit` detail shapes keep
their open extra-property behavior.

- verify: `node --run ci-test` in `realm/blong-access` and its authorization flow tests

access.authorization.list uses the serialized Buffer shape; browse reads use table-derived
params/results and user/capability remove have explicit typed overrides; 24 tap tests and lint pass.
