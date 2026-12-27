# Todo — tools/blong-log

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`tools/blong-log`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-742 — Test that the CLI serves the page

> _2026-11-20 · tools/blong-log · open · sha256:1f96a21690e2_

`F-773`'s remaining half: nothing starts the CLI and asks for `/`. Add a test that runs
`node src/cli.ts --http-port <free> --udp-port <free>` as a child process, waits for `/health`, and
asserts that `/` answers 200 with the shell and that `/app.js` answers 200 — the failure this would
have caught was a `public/index.html` that did not exist, which no unit test can see because the
server answers 404 by design for a missing asset.

Keep it cheap: the child is killed in a teardown, the ports are fixed to the range the other server
tests use rather than chosen, and the assertions stop at the HTTP status and one marker in the body.
The bundle itself is a build artefact, so skip `/app.js` when `public/app.js` is absent rather than
failing a checkout that never ran `node build-client.js`.

## Done

### T-354 — The FilteredServer snapshot depends on stream timing

> _2026-10-16 · tools/blong-log · done · sha256:485d38b3f36c_

The `LogViewer` `FilteredServer` story streams a log entry on a `setInterval` (up to 50 entries) and
`.storybook/test-runner.cjs` screenshots in `postVisit` without waiting for that stream to settle,
so the committed image snapshot depends on how many ticks fired before the shot: it passed in 771ms
on one run and failed at 0.527% differing pixels (4857 pixels) in 3310ms on the next. Freeze the
stream for the shot — stop the interval, or drive the count from a fixed seed — rather than widening
the snapshot threshold, which would hide a real render change.

FilteredServer streams ten bounded messages and the runner waits eight seconds before its shot; the
regenerated baseline shows the settled table and reproduced on a second run.

### T-743 — The viewer's package name does not resolve in this repository

> _2026-11-20 · tools/blong-log · done · sha256:5081aea66431_

`log.destination.module` resolves from the working directory, which is what lets a deployment
install the viewer beside its process and name it as `@feasibleone/blong-log/writer`. In this
repository that name does not resolve: nothing depends on `tools/blong-log`, so the local rc has to
spell the file out (`./tools/blong-log/src/writer.ts`). That is documented, but it is the one thing
a reader gets wrong first.

Make the name work in the dev loop: either give a dev-facing package a `devDependency` on
`@feasibleone/blong-log` so the workspace link exists at the root, or have `blong-dev` learn a
`memory`-style token the rc can use. Decide which before changing the resolution rule, and keep the
path form working — a test's fixture module depends on it.

Obsolete: the sink is lukaot's and log.destination takes {host, port}, so no package name has to
resolve anywhere.

### T-744 — The viewer draws none of flow, decision, progress, intent or lineage

> _2026-11-20 · tools/blong-log · done · sha256:5419ef2606d6_

The viewer now draws what else a record says: `RecordPanels.tsx` renders an intent, flow/leg,
status, parent and decision strip above an expanded row, a decision panel with the candidates in
evaluation order and the chosen one marked, and an exchange panel that reads both spellings
(`operation`/`target` with `status`/`elapsedMs`, and the pre-conversion `method`/`url` with
`statusCode`/`responseTime`). The accessors are `decisionOf`, `flowOf`, `intentOf`, `parentOf`,
`recordRefOf` and `exchangeOf` in `src/record.ts`, each with a case in `record.test.ts`, and a story
(`LukaotRecordContext`) plus its snapshot. The trace cell and the trace filter read `traceOf` rather
than `row.traceId`, so an entry handed straight to the viewer — a story, a fixture — shows its trace
too.

What remains, and why it is not done here: nothing in `realm/` produces a decision, a flow or an
intent, so the panels are only fed by fixtures. The next step is a producer — see the recommendation
recorded beside this: `blong-kustomize`'s reconcile run (a flow with plan/apply steps, granularity
and prune decisions, and an operator's intent) or `blong-agent`'s ticket run (a flow whose legs
cross into an engine and a model). Until one adopts them the chips stay empty in a real run.

Deliberately not built: server-side `flow`/`intent` query parameters. A chip filters by setting the
search text, which is client-side over the whole record, so it finds the run without a new round
trip; a `flowId` parameter belongs with the producer work, when there is something to ask for.

Viewer side complete and reviewed on sport records; intent now stated by the framework at the entry;
flow was already produced; first realm decision in sport's nomenclature merge.

### T-755 — blong-log's standalone page has no tracked source, and no font

> _2026-11-21 · tools/blong-log · done · sha256:d60e6aaff2c6_

tools/blong-log serves its standalone page from public/, which .gitignore excludes, and nothing in
the repository generates it: build-client.js writes only app.js, and there is no index.html.ts as
the other packages have. A fresh checkout therefore has no shell to serve at /, and the one on a
developer's machine is hand-made — which is also why the font fix for the standalone page could not
be committed: the page names no font-family, so the grid renders in a serif there for the same
reason the Storybook did (the theme blanks its family when mounted with fonts={false}, see the
friction entry about the serif shots). Create the shell where the build can see it — an
index.html.ts generator or a tracked template copied into public/ — and give its body the portal's
stack, var(--font-family, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial,
sans-serif). Check that the page still loads app.js and app.css from the same paths the server
already serves.

Done: the shell is a tracked index.html at the package root and build-client.js copies it beside the
bundle it writes, so an empty public/ rebuilds into a served page (verified: from a deleted folder,
the server answers / with text/html carrying #root and the font stack, and /app.css and /app.js
both 200). Its body names the portal's stack with var(--font-family) first, which is the same rule
the Storybook preview needed; the package's 135 tests and tsc/cspell/eslint are clean.

### T-1662 — LogViewerSource frames may carry entries and LogViewer merges them

> _2026-12-26 · tools/blong-log · done · sha256:94f738d77900_

Planned in [the plan](https://github.com/feasibleone/blong/issues/636).

Define an exported `LogViewerFrame` type (`entries?: LogEntry[]`, `last?: string`, `size?: number`,
`reset?: boolean`) beside `LogViewerSource` in `tools/blong-log/src/client/LogViewer.tsx` and let
`subscribe` yield `LogViewerFrame | unknown`. Add a shared merge helper used by both `loadOnce` and
the subscription loop (dedupe by id, sort by id, apply the existing 10000/5000 rolling cap, advance
`lastIdRef`). In `watch()`, a frame with `entries` merges them without calling `loadOnce`; a frame
with `reset` replaces entries and updates the cursor; a frame without entries keeps the current
nudge behaviour of one `loadOnce()`. Reconnect and initial `load` stay as they are.

- verify: `blong-dev test` in `tools/blong-log` with unit tests for the merge helper and a
  component/source test asserting a record-carrying frame renders rows without calling `load`, a
  nudge frame calls `load` once, and `reset` replaces rather than appends.

Added LogViewerFrame and sourceFrame helpers (merge, apply) used by loadOnce and watch; record
frames merge without load, nudges load once, reset replaces and reloads on cursor-only reset.
