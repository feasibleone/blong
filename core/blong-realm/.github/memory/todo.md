# Todo — core/blong-realm

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`core/blong-realm`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-121 — A page that lists what it observed never re-reads it

> _2026-09-21 · core/blong-realm · open · sha256:423b4d95377f_

Reported as F-227 (realm/blong-gateway): a read taken moments after a call can come back without the
execution that call produced, and the page only reads when it is first opened, so the list a reader
sees is the answer from that moment and nothing refreshes it.

Two things to decide, and they are separate. First, the page: the Flow page — and every page built
on `useRealmRead` without parameters — shows the answer it got on mount, forever. Re-reading when
the page is shown is the behaviour a reader expects from a live list, and it needs the portal to
tell a page that it became active; `Portal.tsx` renders every page with `renderActiveOnly={false}`
and passes only `tabId` and the tab's params, so that is a small addition to the page contract plus
a reason to re-read in the pages that want it. Second, the service: whether `blong.flow.find` lags
the ledger or is served from a snapshot decides whether a caller may assume "I called it, therefore
it is listed"; if it is a snapshot, its interval is what a caller has to wait out, and that belongs
where the read is declared.

The spec no longer depends on either: it retries the produce-and-read pair (`expect(...).toPass`).

## Done

### T-709 — Re-point the `blong.realm` reader at lukaot and drop the incident surface

> _2026-11-18 · core/blong-realm · done · sha256:591e06ba33f9_

Planned in [#277](https://github.com/feasibleone/blong/issues/277).

Rename `adapter/semlog` to `adapter/observer` with its parameter substitution; keep the
`blong.template.find`, `blong.flow.find`, `blong.flow.get`, `blong.search.find` and
`blong.digest.get` gateway names. Remove `gateway/blong/blongIncidentFind.ts`, the incident
component and its browser wiring, and update the portal config and the Playwright coverage of the
pages that remain.

- verify: `cd core/blong-realm && blong-dev test && blong-dev playwright` passes, and the templates,
  flows and search pages show what a run produced.

adapter/semlog renamed to adapter/observer with its namespace, imports and conversions;
gateway/blong/blongIncidentFind.ts, component/blong.incident.component.ts, pages/Incident.tsx and
the incident conversion deleted, with the portal menu entry, the coverage list, the flow-test step,
the access capability grant and the orphaned baseline; the regenerated diagrams name the observer
participant. blong-realm ci-test 6 assertions and 7 Playwright tests pass.

### T-1274 — Answer `blong.doc.find` from the generated inventory

> _2026-12-17 · core/blong-realm · done · sha256:3155481c4916_

Planned in [the plan](https://github.com/feasibleone/blong/issues/542).

Add the local `blong.doc` handler group and import it from `orchestrator/blong.ts` so the dispatch
orchestrator answers this method locally while forwarding the rest of `blong.*` to the observer
port. `orchestrator/doc/blongDocFind.ts` reads the mounted inventory through
`core/blong-lib/apiDocs`, returning `{items, total}` with one row per namespace carrying `docId`,
`docName`, `docDeployment`, `docRealm`, `docVersion` and `docUrl`; a missing or unreadable inventory
falls back to one `Local` row with `/documentation`, and a malformed inventory is logged as a
warning while falling back. Declare the method in `gateway/blong/blongDocFind.ts` with the standard
result shape. Allow the path to be overridden by `blong.doc.inventoryPath` in the realm/orchestrator
config for tests and non-kustomize deployments. Add a server test covering rows for several
namespaces of one Deployment, realm package version propagation, local fallback, malformed input and
the gateway route.

- verify: `cd core/blong-realm && blong-dev test`

orchestrator/doc/blongDocFind.ts reads core/blong-lib/apiDocs inventory with optional
blong.doc.inventoryPath config, filters/sorts/pages, falls back to Local /documentation row, warns
on malformed input and returns {items,total}; orchestrator/blong.ts imports blong.doc while still
forwarding other blong.* to observer; gateway/blong/blongDocFind.ts declares standard result; unit
and server tests added

### T-1277 — Declare the `blong.doc` model for the API docs browse page

> _2026-12-17 · core/blong-realm · done · sha256:b4b34136d6fe_

Planned in [the plan](https://github.com/feasibleone/blong/issues/542).

Add `meta/model/blongDocModel.ts` returning a model with `subject: 'blong'`, `object: 'doc'`,
`objectTitle: 'API docs'`, `subjectTitle`/`menu` placing it in `Observe` with title `API docs` and
icon `pi pi-book`, `keyField: 'docId'`, `nameField: 'docName'`, `browser.detail: false`,
`browser.permission.browse: 'blong.doc.find'`, and no CRUD toolbar. The `doc` schema carries
`docName` (namespace name, filter/sort), `docRealm`, `docDeployment`, `docVersion` (the serving
realm's package version) and `docUrl` as a `link` widget labelled `Open API docs`; its table widget
sets `view: 'grid'` with those columns, so each namespace is shown as a card showing its basic info
— namespace, realm, Deployment, realm version and link. Enable the model layer and glob
`./meta/model/**/*.ts` in `browser.ts` (both DOM and Node branches). Keep the existing hand-written
`Observe` pages; `portalConfigMerge` must merge the model's group with the realm's manual group
rather than replace it.

- verify: `cd core/blong-realm && blong-dev test`

Added blongDocModel.ts, enabled meta layer and model globbing in browser.ts, and covered the spec
and Observe menu merge in blongDocModel.test.ts.

### T-1279 — Cover the API docs page end to end

> _2026-12-17 · core/blong-realm · done · sha256:98f9adb9977b_

Planned in [the plan](https://github.com/feasibleone/blong/issues/542).

Add the `blong.doc.browse` page to the realm's Playwright coverage and a spec that opens the menu,
sees the `Observe` group and `API docs` page, and checks that the page renders one card per
namespace from the inventory with its realm, Deployment, realm package version and `Open API docs`
link (or the `Local` card in the dev deployment). Assert the link has the expected same-host `href`
and opens a new tab; verify the model browse permission matches `blong.doc.find`, and assert a role
without `blongRealmRead` is not offered the page. Update the realm's committed page baselines
because the new menu entry changes the portal shell; check other suites loading `blong-realm` for
now-unmatched baselines and update only captures that include the menu.

- verify: `cd core/blong-realm && blong-dev playwright`

Added blong.doc.browse to blong.play.ts with inventory/local card, link href/new-tab, permission and
refusal checks; updated suite portalMerge menu selector and portal-merged baseline; realm, gateway
and suite Playwright all pass.

### T-1520 — Type blong realm gateway validations from lukaot responses

> _2026-12-21 · core/blong-realm · done · sha256:d3bd1812c08e_

Planned in [the plan](https://github.com/feasibleone/blong/issues/587).

Replace the seven `type.Unknown()` sites in `core/blong-realm/gateway/blong/*.ts`. Use the shared
list params for `blongDocFind`'s `orderBy`/`paging`; type `blongFlowFind`, `blongFlowGet`,
`blongTemplateFind`, `blongDigestGet` and `blongSearchFind` from the lukaot service response types
where exported (or from the observer contract with an open object and a recorded exception when the
service owns forward-compatible fields). Add tap cases asserting the typed query/response shapes.

- verify: `node --run ci-test` in `core/blong-realm`

Typed the six blong realm gateway validations from lukaot/observer response contracts with open
records where the service owns future fields; 24 tap tests and lint pass.
