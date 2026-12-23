# Todo — realm/blong-gateway

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`realm/blong-gateway`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-147 — The gateway cleanup dialog baselines carry whatever the database held

> _2026-09-24 · realm/blong-gateway · open · sha256:1fe57690583a_

Sweeping the baselines showed gateway-bundle-cleanup-confirm (0.47% of the shot: the dialog list
rows) and gateway-application-cleanup-confirm (0.06%) differing from their baselines in the list the
dialog shows, not in the chrome the sweep was about. The dialog lists live rows, so the baseline
records the day it was written rather than a state the shot can reproduce. Filter the dialog to a
seeded row, or mask its list, the way the commander explore shots narrow every source to a stable
subset.

### T-640 — Give gateway.subscription a parent once applications can be labelled

> _2026-11-12 · realm/blong-gateway · open · sha256:188aedfba17e_

`gateway.application` and `gateway.bundle` rows carry no display name: their readable id is the
`core_resource.resourceName`, and `meta/db/db.ts` does not declare `resource` for those tables, so a
read returns no `<object>Name` and a navigator over them would list ids. The subscription page
therefore declares no `parent`, even though a subscription belongs to an application. When the
application page can label its rows — by declaring `resource`/`nameColumn` for the table, or by
joining the resource name — give `gateway.subscription` a parent so its browse page navigates
applications, and re-baseline the page.

## Done

### T-492 — Move the gatewayManagement grant out of the gateway test seed

> _2026-10-29 · realm/blong-gateway · done · sha256:86cdd7cb42ec_

realm/blong-gateway/meta/dbTest/gatewayBundleMerge.yaml declares the gatewayManagement capability
and grants it to the production Admin role, so a release or upgrade process holds no such grant and
nobody can register an application or manage bundles and subscriptions there. The dispatcher
gateway.bundle.merge lives in adapter/db (a production handler) and already accepts capability and
role maps, so the split needs no new handler: move the capability and role blocks to a new
meta/db/accessAuthorizationMerge.yaml — that name is what dispatches access.authorization.merge, as
it does in kopi, party, sport and feedback — and leave the demo bundle rows, roleBit 100 included,
in the dbTest file. Not done together with the dbTest placement fix because it widens what an
administrator may do in a deployed gateway, which is the user's decision rather than a mechanical
move.

Done: the gatewayManagement capability and the Admin grant now live in
meta/db/accessAuthorizationMerge.yaml, the demo bundles and subscriptions stay in meta/dbTest, and
the gateway tap suite passes 21/21 from a clean database.

### T-617 — The gateway merge flow no longer announces its checkpoints

> _2026-11-06 · realm/blong-gateway · done · sha256:6995be4f8af0_

test/observedMergeFlow.play.ts fails at HEAD: the run produces no checkpoint notes (the diagram says
nothing observed yet), so docs/observedMergeFlow.md is stale and blong-dev docs check exits
non-zero. Confirmed by reverting core/blong-gogo/src/adapter/server/knex.ts to HEAD and running the
spec — two failures, identical. Something between the merge handler and the progress capture stopped
announcing its points; regenerating the artefact from the current code would delete four notes it
should still show, so do not run docs generate until the capture is fixed.

Not reproducible: spec green in dev and CI shape, artefact carries the four notes, docs check
reports it up to date. The spec now captures after its assertions so a failing run cannot rewrite
the artefact (F-700).

### T-1036 — Renumber the gateway tables into the bands

> _2026-12-12 · realm/blong-gateway · done · sha256:9404ac9a78d6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/490).

`meta/db/db.ts`: `application` 370 and `bundle` 370 (two each); `subscription` 371 (two, above the
`application` and `bundle` it points at). The dropdown override on `gateway.bundle` is unchanged.

- verify: `grep -nE "': [0-9]+|order: [0-9]+" realm/blong-gateway/meta/db/db.ts` shows only 370 and
  371; `blong-dev lint --files meta/db/db.ts` from realm/blong-gateway

application and bundle 370, subscription 371 above both.

### T-975 — Add the audit columns to the gateway seed tables

> _2026-12-10 · realm/blong-gateway · done · sha256:a6e8a445b079_

Planned in [the plan](https://github.com/feasibleone/blong/issues/479).

`gateway_bundle` and `gateway_subscription` take `...type.audit('bundle')` and
`...type.audit('subscription')` in `realm/blong-gateway/meta/type/schema.ts`. `gateway_application`
is resource-backed (PK = FK to `core.resource`) and declares nothing; `gateway_subscription` already
has a bare `createdAt`, which stays and is mirrored until it is dropped.

- verify: `cd realm/blong-gateway && node --run ci-test`

Gateway bundle and subscription declare type.audit; custom create and merge paths stamp them and
preserve the created pair.

### T-1152 — Add report actions to the gateway capability seed

> _2026-12-14 · realm/blong-gateway · done · sha256:ce867532c61e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/515).

Add `gateway.application.report`, `gateway.bundle.report` and `gateway.subscription.report` to
`gatewayManagement` in `realm/blong-gateway/meta/db/accessAuthorizationMerge.yaml`. The `.dev`
groups' four methods are out of scope by the dev-only rule.

- verify: `node core/blong-kukum/bin/kukum.ts gateway check --target=realm/blong-gateway`

Added application, bundle and subscription report actions to gatewayManagement.

## Retired

- T-626 — retired 2026-11-12 — id collides with realm/blong-chat's T-626; re-added under the next
  free id
