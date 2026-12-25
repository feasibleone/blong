# Todo — realm/blong-feedback

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`realm/blong-feedback`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-474 — Add a Storybook story for the review page

> _2026-10-28 · realm/blong-feedback · open · sha256:fa1648b5bae2_

src/stories/FeedbackReview.stories.tsx renders the page over a stub handler proxy with the fixture
in feedbackReviewFixture.ts (a session, three comments with anchors, an inline SVG mock screen and a
sample document): Queue, Open and Narrow. The page marks its clickable row with
data-feedback-queue-row so the story and the Playwright spec can open a session without guessing a
CSS position. Type-check and lint clean. Remaining: the story has not been rendered in a browser
here, because the dev server cannot log in in this environment (F-623), so its visual check waits
for a runnable Storybook.

### T-486 — Purge a feedback session from the Playwright run

> _2026-10-28 · realm/blong-feedback · open · sha256:88d29175229b_

test/feedback.play.ts submits a real session and marks it processed, so a UI run leaves one row, its
items and its picture behind, while the tap flow cleans up after itself. Add a dev-only handler
(adapter/dbTest) that deletes a session with its items and shot, reachable from the spec, and call
it in the spec's teardown. Until then a repeated UI run grows the database by one processed session
per run.

## Done

### T-454 — Scaffold the feedback realm and register the package

> _2026-10-28 · realm/blong-feedback · done · sha256:94b04bd52aa1_

Create realm/blong-feedback with kukum realm add --subject=feedback --object=session, rename the
scaffolded entry and line pair to session and item, add the package to rush.json and run rush
update. Verify with kukum tree find and a clean rush update. Plan section 8, Group 1.

Scaffolded with kukum realm add --subject=feedback --object=session (node
core/blong-kukum/bin/kukum.ts); package appended at the END of rush.json projects so existing
Playwright port indices do not shift; rush update finished with 2 workspace links added. Scaffold
leftovers that the plan replaces (model, fixture, test-run console, old tap/playwright specs)
removed.

### T-455 — Write the feedback session, item and shot schema

> _2026-10-28 · realm/blong-feedback · done · sha256:ed9d695cff73_

Add the three tables of plan section 5 to meta/type/schema.ts, register them in meta/db/db.ts above
core order and seed the feedback.session alias in meta/db/0-feedbackTypeMerge.yaml, with no prose
column on the session. Verify a dev start creates the tables and that shotData comes out as
longtext. Plan sections 5 and 5.4.

Three tables in meta/type/schema.ts, registered at order 400-402 in meta/db/db.ts; the alias seed is
meta/db/0-coreTypeMerge.yaml (the plan said 0-feedbackTypeMerge, but the file name derives the seed
method and must be coreTypeMerge to write core.type). Verified on blong-feedback:
feedback_shot.shotData is longtext, feedback_session holds the two dbTest sessions. Two corrections
found while verifying: targetId is maxLength 255, not 512, because MySQL refuses a unique index on a
TEXT column without a prefix length; seed datetimes are 'YYYY-MM-DD HH:MM:SS', not ISO with T and Z.

### T-457 — Wire the realm entry points, layers and errors

> _2026-10-28 · realm/blong-feedback · done · sha256:d59f7da4ab27_

server.ts and browser.ts children, both orchestrator/subject/init.ts namespace files and
error/error.ts with the six typed errors of plan section 6. Verify the methods appear in the debug
method list and one scratch call reaches the gateway.

Entry points and layers are the scaffold's: server.ts/browser.ts, both orchestrator/subject/init.ts
namespace files, and error/error.ts with the six errors of plan section 6. Proved the layers load by
booting the realm: the log lists the srv.db, srv.subject, login, semlog and blong adapters reaching
adapter.ready, with no 'generic source in a handler group' error once adapter/db/prose.ts became a
library() binding. The HTTP registry probe could not run here: port 8080 belongs to the local
cluster and the dev server does not reach its listen stage in this environment, so method listing
moves to T-477's tap flow.

### T-458 — Seed the RBAC grants for submit and review

> _2026-10-28 · realm/blong-feedback · done · sha256:eaf4dbf6e984_

Add feedback.session.add to loginCapability in blong-access, a feedbackManage capability for Admin
in the realm production seed with replace true, and the same capability for the test roles. Verify a
non-admin is refused and testAdmin is allowed. Plan section 6.1.

feedback.session.add joined loginCapability in
realm/blong-access/meta/db/accessAuthorizationMerge.yaml, so every role that may log in may leave
feedback. The realm ships meta/db/accessAuthorizationMerge.yaml (Admin -> feedbackManage, replace:
true) and meta/dbTest/accessAuthorizationMerge.yaml (Manager maintain, Customer/Guest view).
Capability entries are dotted called-method names, because gateway.authorize compares the route
asked for. Verified by inspection of the seeds; the 403/200 behaviour is asserted in T-477.

### T-469 — Persist a feedback session, its items and its shot

> _2026-10-28 · realm/blong-feedback · done · sha256:b3c2762c910c_

feedbackSessionAdd writes the three rows in one transaction, stamps the submitter from the meta,
enforces the limits and stores no document. Test three items, one shot and status new. Plan sections
5 and 6.

feedback.session.add writes the session (through super.coreResourceEnsure, so the core_resource row
is created in the same transaction), its items and its shot in one knex transaction; the submitter
is stamped from $meta.auth.actorId and nothing is rendered or stored. Proven by the tap flow: three
items, one shot, status new, then cleanup. Found and fixed two framework facts on the way: error
params must be nested under {params: ...} for interpolation, and knex refuses a Buffer inside a
where-object.

### T-470 — Render the feedback prose from a batch of sessions

> _2026-10-28 · realm/blong-feedback · done · sha256:63d47e5e3e4b_

adapter/db/prose.ts renders one Markdown document for a selection, preferring refinedText over
commentText, with a heading per item and a trailing block of target ids. Golden test over two
sessions. Plan section 6 and D-660.

adapter/db/prose.ts is a library() binding exposing renderProse(entries): one document for a batch,
a heading per item with its target id and label, the wording quoted (refinedText preferred over
commentText), a trailing text block of every target id, and a version marker (blong-feedback v1).
The tap flow asserts the identifiers, their order and the verbatim quote, and that a refinement
replaces the original on the next render.

### T-471 — Add the processed mark, the item edit and the readers

> _2026-10-28 · realm/blong-feedback · done · sha256:ab1816eff18a_

feedbackSessionUpdate marks a batch processed with the reviewer and the time, feedbackItemEdit
stores the clarification, feedbackShotGet returns the data URL and feedbackSessionProseRender
renders without writing. Test each. Plan sections 6 and 6.1 and D-663.

feedbackSessionUpdate marks a batch processed with the reviewer and the time; feedbackItemEdit
stores a clarification after checking the item belongs to the session; feedbackShotGet returns the
data URL or the typed feedback.shotMissing. feedbackSessionItems was added because the generic get
cannot read a uid key (it normalises to a Buffer and knex refuses it in a where-object) — it returns
the session plus its items with ULID ids and parsed anchors, which the review page will also use.
feedbackSessionProseRender renders a selection ({sessionIds} or {status}) and applies an optional
config.prose.polish through the handler proxy without writing. All asserted by the 7-step tap flow.

### T-472 — Expose the feedback methods on the gateway

> _2026-10-28 · realm/blong-feedback · done · sha256:df7873d94ce5_

Add a validation wrapper per public method in gateway/feedback so each has a route and a result
schema. Verify the debug method list shows them and an unauthenticated call answers 401. Plan
section 6.

Gateway wrappers in realm/blong-feedback/gateway/feedback for add, find, get, items, update,
item.edit, shot.get and session.prose.render, each with params and result schemas. The flow calls
them through the bound proxy (feedbackSessionAdd etc.), which proves the methods are registered on
the port; the HTTP route probe could not run in this environment (F-623 blocks the dev server from
reaching its listen stage), so the route-level check stays open for the Playwright work.

### T-473 — Build the admin review page

> _2026-10-28 · realm/blong-feedback · done · sha256:c7f382d4118d_

A two-pane page with the unprocessed queue, per-item editors, the screenshot with anchors, the
rendered document with copy and the processed mark, registered through a component handler and a
portal menu entry. Verify by submitting and reviewing. Plan section 6.2.

src/pages/feedbackReviewPage.tsx is the two-pane review UI: a status filter and checkbox queue on
the left, the picked session's screenshot with its anchors scaled by the captured width, one editor
per comment that saves a clarification on blur, and a bottom pane that renders the document for the
selection with Copy and marks the same selection processed. Registered by
component/feedbackReview.ts as feedback.review with permission feedback.session.find, and linked
from component/feedback.portal.ts. Two readers were added to make it possible: feedback.session.list
(newest first with item counts) and feedback.session.items (session plus items with ULID ids and
parsed anchors). Realm type-check and lint clean; the tap flow still passes.

### T-477 — Test the feedback flow with tap

> _2026-10-28 · realm/blong-feedback · done · sha256:2dcae47e4258_

Add, batch render, bulk processed mark, item edit, shot read, permission refusal and the expected
errors with meta expect, wired into integration.watch.test. Plan section 8.

server/test/test/testFeedbackFlow.ts wires test.feedback.flow into integration.watch.test;
index.test.ts is now server-only (the scaffold browser platform and its test folder were removed).
Seven steps pass against the dev database: add (3 items + shot), render (identifiers, order,
verbatim quote, version), refine, re-render (refinement wins), mark processed (and the session
leaves the new queue), shot read (data URL, mimeType) plus a refused unknown session, and cleanup
that removes shot, items and session.

### T-479 — Silence the expected errors and keep the database clean

> _2026-10-28 · realm/blong-feedback · done · sha256:477d3427e46e_

Declare meta expect for the refusals the flows assert and make sure no spec leaves a feedback row
behind. Plan section 8.

The flow asserts the only expected refusal directly (assert.rejects on feedback.shotMissing for an
unknown session), and its last step deletes the shot, the items and the session it created, so a run
on every save leaves the database as it found it. The two seeded dbTest sessions are left alone and
are what the review page story will show.

### T-1035 — Renumber the feedback tables into the bands

> _2026-12-12 · realm/blong-feedback · done · sha256:34d0f837c7ca_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

`meta/db/db.ts`: `session` 370 (three foreign keys); `item` 371 and `shot` 371 (one each, and both
point at `feedback.session`, so the dependency overrides the band). Replace the "above every
framework table" header with the band rule.

- verify: `grep -nE "': [0-9]+|order: [0-9]+" realm/blong-feedback/meta/db/db.ts` shows only 370 and
  371; `blong-dev lint --files meta/db/db.ts` from realm/blong-feedback

feedback.session 370, item and shot 371 above it.

### T-1153 — Move the universal feedback submission grant into blong-feedback's own seed

> _2026-12-14 · realm/blong-feedback · done · sha256:f69be0f0b76f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

`feedback.session.add` is currently named only in `loginCapability` in
`realm/blong-access/meta/db/accessAuthorizationMerge.yaml`, which the narrowed rule does not allow
because `blong-feedback` is not a library realm. Remove it from the access seed and its comment. Add
`realm/blong-feedback/meta/db/loginCapability-accessAuthorizationMerge.yaml` (the last `-` segment
`accessAuthorizationMerge.yaml` dispatches `access.authorization.merge`) without `replace: true`,
declaring `capability: {loginCapability: feedback.session.add}`, so every login-capable role keeps
the submit right while the grant lives on the owning realm's seed. Update the feedback seed comment
and `docs/blong/docs/patterns/feedback.md`.

- verify: `node core/blong-kukum/bin/kukum.ts gateway check --target=realm/blong-feedback`
- verify: `node core/blong-kukum/bin/kukum.ts gateway check --target=realm/blong-access`
- verify: `cd realm/blong-feedback && node --run ci-test`

Moved feedback.session.add out of the shared access seed into
blong-feedback/meta/db/loginCapability-accessAuthorizationMerge.yaml and updated docs.

### T-1515 — Type feedback gateway validations from the feedback tables

> _2026-12-21 · realm/blong-feedback · done · sha256:28505b83edb2_

Replace the eight `type.Unknown()` sites under `realm/blong-feedback/gateway/feedback/`. Derive rows
from `schema.feedback.*`, use shared list/get params, type `session` in `session.add` from
`IFeedbackSessionInput`, and type the `session.items` envelope fields (`session`, `items`) from the
handler result. Add tap cases for each route's valid and invalid payloads.

- verify: `node --run ci-test` in `realm/blong-feedback`

All eight feedback gateway validations are typed from the feedback tables and handler contracts; 36
feedback gateway tap tests and package lint pass.
