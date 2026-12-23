# Todo — realm/blong-party

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`realm/blong-party`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-099 — Party suite: portal person-browse test is flaky on a cold page compile

> _2026-09-16 · realm/blong-party · open · sha256:f4e7dbffc9f7_

portal.play.ts 'open and close person browse tab' fails on the first attempt with locator.waitFor
5000ms exceeded and passes on retry (reported as 1 flaky in every run). Diagnosed as a cold
dev-server compile of the person browse page racing the shared BLONG_ELEMENT_TIMEOUT of 5s; the ACL
filter on party.person (extra correlated subquery) makes the query slower, so the margin is thinner.
Fix options: warm the route before the test, or raise BLONG_ELEMENT_TIMEOUT - a framework-wide
decision, so it was left as is.

### T-100 — Organization ACL rows in the party test seed are dropped silently

> _2026-09-16 · realm/blong-party · open · sha256:88da03f74c65_

Adding two deny rows (principal Admin, action party.organization.find / .get, target FinServe
Solutions Ltd, targetType organization, targetKind scope) next to the three person denies made the
person rows insert while the organization rows did not, with no error in the log - deleting all
non-wildcard rows and re-running recreated only the three person rows. The same row shape works when
written through access.acl.add at runtime (which is how test.acl.flow does it now). Worth
investigating: the seed dispatch path for a rule whose target type is not a person, and whether a
failing row aborts the rest silently.

### T-194 — Make the matrix fixture authoritative for role capabilities

> _2026-10-04 · realm/blong-party · open · sha256:1cdd81aa1825_

The ACL matrix roles cannot shed a capability they no longer declare: access.authorization.merge
adds hasCapability edges and never removes one, so the fixture depends on the database not carrying
an older iteration's grants. A stale matrixPersonView capability was found by the new fixture tables
and deleted by hand from the dev database. Either prune the fixture roles hasCapability edges before
the merge (the way partyHierarchyMerge deletes the belongsTo and isPartOf edges it owns), or state
in 21-aclMatrix-accessAuthorizationMerge.yaml that a dev database with an older matrix fixture may
need cleaning. A fresh database such as CI is unaffected.

### T-439 — Removing a person with graph edges fails on a foreign key

> _2026-10-26 · realm/blong-party · open · sha256:cd0fb89ceec2_

Deleting a party person fails when the record has graph edges: party.person.remove removes the
party_person row and then the core_resource row, and MySQL refuses the second with a foreign key
violation from core_triple.objectId. Reproduced by the person spec's cleanup test, which could not
remove the records earlier runs had created, and visible in the dev database after the attempt.
Either the handler must retract the triples (and any other edge tables) before the resource, or the
FK needs ON DELETE CASCADE; check the other party objects and the sport realm for the same pattern.
Until then, no spec that deletes a person can clean up after itself, and a user removing a person
with links sees an error.

## Done

### T-631 — The ACL matrix leaves gateway applications with git client secrets

> _2026-11-10 · realm/blong-party · done · sha256:9409319ba2df_

blong-sport still holds eight gateway.application resources (axis-app, axis-hq-app, north-app,
south-app, beta-app, east-app, any-app, none-app) whose clientSecret credentials come from the
dbTest seeds, 48 rows in total. They mint OAuth tokens through the client_credentials grant and
carry the fixture roles and scopes, so they are the same class of exposure as the fixture accounts
and were left alone only because the request named accounts. Delete the access_credential rows, the
hasRole edges and the applications themselves, or decide that the ACL matrix runs only against a
database that is thrown away.

Eight fixture gateway applications deleted from blong-sport and blong-sport-kalin with their 48 and
320 clientSecret credentials, seven subscriptions each, hasRole edges and paths; demo-app stays
because it holds no credential. Verified: zero client secrets in every schema, admin still
authenticates, axis-app answers User not found.

### T-674 — party: the photograph becomes a blob

> _2026-11-14 · realm/blong-party · done · sha256:558f594548f0_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`meta/model/partyPersonModel.ts` keeps `photoUrl` and gives it
`widget: {type: 'asset', namespace: 'party', accept: 'image/*', variant: 'thumb'}`, so the column
holds `blob://party/<key>` or an external URL and nothing migrates (`@@D-842`). The model's cards
and columns are unchanged, and `meta/type/schema.ts` is untouched.

### T-682 — Playwright: the profile avatar

> _2026-11-14 · realm/blong-party · done · sha256:470cde0d4538_

Planned in [#261](https://github.com/feasibleone/blong/issues/261).

`test/profile.play.ts` gains the photograph: upload a small PNG through the widget, save, assert the
account-menu avatar is the picture rather than the initials, then restore the earlier state so the
shared dev database stays stable — the discipline the spec already applies to the name and the
language. A second case discards an upload and asserts the blob is gone from `blob.blob.find`.

- verify: `npm run playwright -- --update-snapshots` once, then `npm run playwright` green.

Both cases are in test/profile.play.ts: the photograph is chosen through the widget, saved, and
drawn on the avatar; a refused .png-as-jpeg leaves no record and no value. Finding the path needed
the five fixes recorded in F-740.

### T-1030 — Renumber the party tables into the bands

> _2026-12-12 · realm/blong-party · done · sha256:9a9bacbcb378_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

`meta/db/db.ts`: all seven take 360 — `person`, `organization`, `unit`, `consent`, `contact`,
`address` and `identifier` each carry exactly one foreign key (`…Id` → `core.resource.resourceId`)
and none relates to another, so the number repeats. The comments about the hierarchy and the ACL
stay; the 300-band sentence goes.

- verify: `grep -nE "order: [0-9]+" realm/blong-party/meta/db/db.ts` shows 360 seven times;
  `blong-dev lint --files meta/db/db.ts` from realm/blong-party

All seven party tables 360, matching their single foreign key to core.resource; header explains the
repetition.

### T-1205 — Harden the Google mock server redirect and error responses

> _2026-12-17 · realm/blong-party · done · sha256:f6c237891088_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

Fix `js/server-side-unvalidated-url-redirection` (line 118) and `js/stack-trace-exposure` (line 92
via catch at line 157) in `realm/blong-party/sim/google/mockServer.ts`. Validate `redirect_uri` with
`new URL`: accept only `http:`/`https:` loopback hosts (`localhost`, `127.0.0.1`, `[::1]`) and
reject anything else with 400 `invalid_request`. In the catch block log the error server-side and
answer `{error: 'internal_error'}` without `String(error)`. Add unit coverage for the redirect
validation helper and run the package tests.

- verify:
  `cd realm/blong-party && ../../test/integration/wait.sh mysql && blong-dev test --timeout=420`

Validated loopback http(s) redirect_uri and removed error detail from mock response; party tests
pass with redirect coverage.

### T-976 — Add the audit columns to the party tables the seeds and profiles write

> _2026-12-10 · realm/blong-party · done · sha256:83a2ba782976_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`party_person`, `party_organization`, `party_unit`, `party_contact`, `party_address`,
`party_identifier` and `party_consent` in `realm/blong-party/meta/type/schema.ts`. All are
resource-backed (PK = FK to `core.resource`), so the declaration is a comment pointing at
`core_resource` plus the schema test that proves no duplicate column is declared.

- verify: `cd realm/blong-party && node --run ci-test`

Party schemas document resource-backed audit reuse and non-resource detail tables declare
type.audit; profile test seed stamps core_triple.

### T-1149 — Add report and dropdown actions to the party capability seed

> _2026-12-14 · realm/blong-party · done · sha256:79c6272edfce_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

Add the four party models' `${subject}.${object}.report` actions beside their `find` grants and add
`party.dropdown.list` to the party read capabilities in
`realm/blong-party/meta/db/accessAuthorizationMerge.yaml`. Leave the `meta/dbTest` fixture route
grant (`matrixFixtureRead: partyFixtureGet`) in place; the scanner accepts a test-only method from a
test seed.

- verify: `node core/blong-kukum/bin/kukum.ts gateway check --target=realm/blong-party`

Added report actions to party view capabilities and party.dropdown.list to the read capabilities.
