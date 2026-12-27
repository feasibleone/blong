# Todo — realm/blong-viewer

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`realm/blong-viewer`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-751 — Move the viewer read API into an orchestrator

> _2026-11-21 · realm/blong-viewer · open · sha256:079ac2f6ae97_

The viewer realm owns the viewer namespace from its adapter, which is why the plan derives the
realm's Service from the adapter's k8sPorts and the deployment runs --viewer.adapter
and --viewer.gateway and no orchestrator. Give the realm a real orchestrator: move the three
handlers and their handlerGroup from adapter/log to orchestrator, leave the UDP receiver and the
store in the adapter, add orchestrator/viewerDispatch.ts with extends orchestrator.dispatch,
namespace viewer and imports viewer.log, and drop namespace and imports from adapter/log.ts so
exactly one port claims viewer. It is a move and not an addition: the plan renders one flag per
handler group (layerSelectors to deployment.layers to --realm.layer), so a dispatch port with no
group beneath it is activated by nothing and the namespace would lose its claimant. The store stays
a library in the adapter's group and the orchestrator group imports it, because a library is
group-private. Then regenerate the tree and run a deploy cycle: the viewer pod
gains --viewer.orchestrator. This does not touch the ingress path loop, which is about a Service
address and not about which layer answers. Watch the stream: viewer.entry.watch crosses the dispatch
port, so a forwarded iterable has to keep the caller's abort signal if the adapter is ever split
into a process of its own.

## Done

### T-794 — blong-view keeps its cursor and gains the record-carrying option

> _2026-11-24 · realm/blong-viewer · done · sha256:8041c7cbb47e_

Planned in [#307](https://github.com/feasibleone/blong/issues/307).

`viewer.entry.watch` sends records when the caller asks for them and a cursor otherwise, so the
convention has a second consumer and the old path stays tested. Its page keeps using the cursor (a
log line is not worth a stream frame), but the mode is exercised by a test.

- verify: `blong ./index.ts integration` in `realm/blong-viewer` passes with both modes covered.

Done in realm/blong-viewer. viewer.entry.watch now carries the records by default (entries since the
cursor, plus last and size) and answers {last,size} alone for details:false (D-986); the page passes
details:false because it reads records through viewer.entry.find. The suite was broken before this
change: the integration block never named viewer:{}, so the realm's adapters never attached and
test.viewer.flow resolved to nothing (the run failed with undefined.name inside the chain). With the
block added and both modes asserted, CI=1 blong ./index.ts integration in realm/blong-viewer
exits 0.

### T-1519 — Type viewer gateway entries from the lukaot record shape

> _2026-12-21 · realm/blong-viewer · done · sha256:cf7209725ef8_

Replace the three `type.Unknown()` entries arrays in `realm/blong-viewer/gateway/viewer/*.ts` with a
typed log-record envelope matching lukaot's public `LogRecord` fields while leaving record
properties open for newer producers. If lukaot's type is not exported through a stable package path,
declare the envelope in the realm and cite the source. Add tests that a record with an added field
still passes validation.

- verify: `node --run ci-test` in `realm/blong-viewer`

Added realm/blong-viewer/logEntrySchema.ts for the lukaot record with open properties and typed the
three viewer entry routes; 11 tap tests including added-field acceptance pass and lint passes.

### T-1660 — Watch frames report a reset when the cursor left the buffer

> _2026-12-26 · realm/blong-viewer · done · sha256:bd345459bae3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/636).

Add `oldest(): string | undefined` to `IViewerStore`/`ViewerStore` and expose the oldest id from
`CircularBuffer` in `tools/blong-log/src/buffer.ts`. In
`realm/blong-viewer/adapter/log/viewerEntryWatch.ts`, when `params.after` is given and is older than
the oldest retained id (or the buffer is empty), emit a frame with `reset: true`, the recent window
and `last`. Add `reset?: boolean` to `gateway/viewer/viewerEntryWatch.ts`'s result schema and
document it. This must not change the cursor-only `details: false` `{last, size}` frame shape.

- verify: `blong-dev test` in `realm/blong-viewer` and `tools/blong-log`; a test asserts a cursor
  behind a wrapped buffer gets `reset: true`, while a live cursor gets `reset` absent.

Added CircularBuffer.oldest/after and ViewerStore.oldest/entriesAfter; watch emits reset with the
recent window when after is stale or unknown; schema accepts reset.

### T-1661 — Watch chunks bursts by count and bytes without skipping records

> _2026-12-26 · realm/blong-viewer · done · sha256:502f53e356b1_

Planned in [the plan](https://github.com/feasibleone/blong/issues/636).

In `realm/blong-viewer/adapter/log/viewerEntryWatch.ts`, replace the implicit
`recent({after: seen})` 200-record window with explicit chunking: collect entries after the current
cursor, cap a frame by a conservative count and serialized byte budget well below the stream frame
cap, and yield successive frames while entries remain, advancing the cursor only to the last id
carried. A record arriving while the backlog drains must not be lost or duplicated; ordering must be
strictly ascending by id. Handle a single entry larger than the budget without taking down the
stream (emit it alone if it fits the stream cap, or report a reset path that the client can recover
from).

- verify: a tap test writes a burst well over 200 records into the store and reads the stream until
  drained, asserting every id arrives exactly once in order and the final cursor equals the buffer's
  last id; another asserts frames stay below the configured byte budget.

Watch chunks pending records by 200 entries and 64 KiB serialized budget, advances cursor only over
carried entries, drains back-to-back and reports an oversized record with a reset frame.

### T-1663 — The viewer page consumes watch records and finds only on open or reset

> _2026-12-26 · realm/blong-viewer · done · sha256:0e96c660be51_

Planned in [the plan](https://github.com/feasibleone/blong/issues/636).

In `realm/blong-viewer/src/pages/logViewerPage.tsx`, stop passing `details: false`; have the
source's `subscribe` yield the watch frames themselves after setting the cursor from `last`.
Increment a `data-finds` diagnostic in `load` beside the existing `data-stream`/`data-wakes`, and
keep `load` for the first page load and after a reset frame (or let the component's reset path call
it once). Do not add a find on ordinary frames, and do not break the existing reconnect cursor
behaviour.

- verify: `blong-dev test` in `realm/blong-viewer`; the page compiles and its Playwright spec opens
  it with `data-stream=open`, `data-wakes` stable, `data-finds` at 1 after the initial load.

Page subscribes with default record-carrying frames, updates cursor from last, tracks data-finds in
load; initial find stays one and ordinary frames do not find.

### T-1664 — Tap tests cover watch bursts, gaps, chunking and cursor-only mode

> _2026-12-26 · realm/blong-viewer · done · sha256:4ac555990175_

Planned in [the plan](https://github.com/feasibleone/blong/issues/636).

Extend `realm/blong-viewer/server/test/test/testViewerFlow.ts` and/or add
`realm/blong-viewer/adapter/log/viewerEntryWatch.test.ts` for: the default frame carries entries and
`last` equals the last carried id; a burst over 200 arrives completely; a wrapped-old cursor returns
`reset: true`; `details: false` still returns only `{last, size}`; resume with a current `after`
stays quiet. Keep `gateway/viewer/viewerGateway.test.ts` accepting records with added fields and the
new optional `reset` member.

- verify: `blong-dev test` in `realm/blong-viewer` exits 0; `CI=1 blong ./index.ts integration`
  passes with the extended group.

Added viewerEntryWatch.test.ts and buffer tests covering bursts, chunking, reset, cursor-only,
oversized records; extended gateway schema test.

### T-1665 — Prove the page renders a watch-delivered record without a find

> _2026-12-26 · realm/blong-viewer · done · sha256:8e9ae05f5e70_

Planned in [the plan](https://github.com/feasibleone/blong/issues/636).

Extend `realm/blong-viewer/test/viewer.play.ts`: after the page is open with `data-stream=open` and
its initial `data-finds` count recorded, cause the served process to log a real record (for example
the process log written by the page's own authorized gateway call) and assert a new row appears,
`data-wakes` increases, and `data-finds` does not increase. Keep the existing subscription-stability
and font assertions intact.

- verify: `blong-dev playwright` in `realm/blong-viewer` exits 0.

Playwright spec triggers a server gateway error record and asserts a new row and higher data-wakes
with data-finds unchanged; enabled integration testHook for viewer browser config.

### T-1666 — Correct the comments and memory that describe watch as a cursor-only nudge

> _2026-12-26 · realm/blong-viewer · done · sha256:539fc23761c6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/636).

Update the header comments in `realm/blong-viewer/src/pages/logViewerPage.tsx`,
`realm/blong-viewer/adapter/log/store.ts` (`onRecord` says the frame never carries a record),
`realm/blong-viewer/adapter/log/viewerEntryWatch.ts`,
`realm/blong-viewer/gateway/viewer/viewerEntryWatch.ts` and `LogViewerSource` in
`tools/blong-log/src/client/LogViewer.tsx` to state that frames carry records by default and
`details: false` is the opt-in exception. Record the decision in `realm/blong-viewer` memory and
retarget/supersede the cursor-only reading of `@@D-948` where `@@D-986` already inverts it.

- verify: `blong-dev memory check --refs`; `blong-dev lint --files` on the touched files.

Updated comments/test docs to cite record-carrying default and details:false exception; recorded
D-1570 on D-948 cursor-only rule inversion by D-986.
