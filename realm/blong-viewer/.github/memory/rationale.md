# Rationale — realm/blong-viewer

The problem a plan starts from and the design intent behind it, kept after the plan is released.
Entries here concern `realm/blong-viewer`; anything cross-cutting belongs in the repository-root
memory.

## Planned

## Implemented

### R-044 — viewer.entry.watch carries the records — implementation plan

> _2026-12-26 · realm/blong-viewer · implemented · sha256:e2046b438432_

Implemented: 2026-12-27

**The problem.** The watch route does not fulfil its role in production. `LogViewerPage`
(`realm/blong-viewer/src/pages/logViewerPage.tsx`) passes `details: false` to `viewer.entry.watch`
and calls `viewer.entry.find` on every wake; each find is a full MLE request/response, while the
watch route agrees one stream key and seals frames under it. Even if the page stopped asking for
`details: false`, `LogViewer` (`tools/blong-log/src/client/LogViewer.tsx`) ignores frame payloads
and unconditionally calls `loadOnce()` on every yielded frame, because `LogViewerSource.subscribe`
documents its values as nudges only. On the server side, `viewerEntryWatch` calls
`window.recent({after: seen})` whose default limit is 200 and advances the cursor to `last` anyway,
so a burst larger than 200 silently loses records; a reader whose cursor has been evicted from the
rolling buffer is not told that a gap exists; and a frame with many records can exceed the stream
frame cap and fail the stream.

**What we are building.** `viewer.entry.watch` becomes the record transport for the realm's page:
the handler emits frames that carry records with a cursor that never skips an undelivered entry,
splits bursts across frames under the stream cap, and reports a buffer gap with `reset` so a reader
can recover once with `viewer.entry.find`. The shared `LogViewerSource` contract in
`tools/blong-log` gains a record-carrying frame shape, and `LogViewer` merges frame entries directly
instead of calling `load()`; a frame without entries (a legacy nudge or cursor-only frame) still
falls back to `load()`. The viewer page subscribes in the default record-carrying mode and calls
`viewer.entry.find` only for its initial window and after a reset, proving the page's find count
stays at one while records arrive over watch.

Planned in [the plan](https://github.com/feasibleone/blong/issues/636).
