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
