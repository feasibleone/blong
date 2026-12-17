# Frictions — realm/blong-gateway

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `realm/blong-gateway`; anything cross-cutting belongs in the repository-root
memory.

## Open

### F-227 — The flow list did not contain the execution its own call had just served

> _2026-09-21 · realm/blong-gateway · open · sha256:bfcae07a70d9_

`realm/blong-gateway`'s diagram spec flaked in CI and locally on `blong.flow.find`: the flow page's
table still showed "Nothing observed yet" seven seconds after the spec had served
`gateway.bundle.find` — the very execution it then looked for. Measured with a probe inside the
spec: `executionsInDom: 0`, `emptyMessages: 1`, `errorText: null`, so the read had not failed — it
was an answer that simply did not contain the row. The page reads once (`useRealmRead` re-reads only
when its parameters change) and nothing re-reads, so a second answer has to be asked for; a reload
keeps the session and the permissions (`token/restore`), which is how the spec asks for one. Two
wrong diagnoses were ruled out with the same probe: the filter is not the problem (once the answer
is in the table the kind's row appears), and the first row being another spec's execution was the
older failure (`gateway.subscription.find`), not this one.

The spec now retries producing-and-reading as a pair (`expect(...).toPass`) — five clean suite runs
where it had been two in three flaking.

Still open, and the real defect: the service's list lags the call that produced the entry, or the
read is served from a snapshot, so a caller cannot rely on "I called it, therefore it is listed".
Worth looking at when the ledger publishes and how `blong.flow.find` assembles its answer, and at
whether a page that lists executions should re-read when it is shown rather than only when it is
first opened.

### F-246 — Finding why a realm handler's progress is invisible

> _2026-09-23 · realm/blong-gateway · open · sha256:be9edc5ff765_

Four turns went into answering "why is the diagram empty" for a handler that announces five
checkpoints and one decision. What unblocked it: asserting on **records**, not on `$meta`. Three
traps, each of which cost a run: - A test handler's `$meta` is **not** the object the called handler
receives (`assert` on `$meta.checkpoints` after calling through `handler()` reported `[]` while the
handler had been given its own). Assert on the handler's effect, not on the caller's object. - The
framework's retention cache is the fastest witness for "did this reach the log": a 15-line node
script over `cacheRecordIds` + `openCache` from `core/semantic-log/src/cache.ts` scanned 5056
records in a second and proved 0 carried `progress` — faster and more decisive than any browser
rerun. - The browser page's handler hook (`window.__blongHandler`) is installed when the app
_mounts_, not when the document loads, so `page.evaluate` straight after `reload()` reads
`undefined`; wait for the portal menubar first. And the hook is off unless the suite's
`index.browser.ts` sets `integration.ui.portal.portal.testHook` — the gateway suite did not.

### F-250 — A capture that pins the first execution it finds is flaky

> _2026-09-23 · realm/blong-gateway · open · sha256:49270c47fe31_

observedMergeFlow pins rows.filter({hasText: REALM_KIND}).first() after triggering a merge, but the
retry loop runs the merge repeatedly and the list may hold several executions from the same process,
so the row it reads is not necessarily the one it just made: the artifact compare then fails with a
diagram produced by another execution (or by an older shape). Pin the execution explicitly - the
highest ULID id, which is the newest - instead of taking the first row.

### F-346 — gateway.application.register mints a random secret

> _2026-10-04 · realm/blong-gateway · open · sha256:8fde3659d0a8_

A matrix fixture needs a secret it can write into a feature file, and the register handler generates
a random one and rotates the previous active credential, so the application matrix could not be
seeded through it. Added adapter/dbTest/gatewayApplicationMerge.ts (gateway.application.merge), a
dev-only bulk merge that takes the clientId and secret and writes the resource, the application row
and the clientSecret credential.

### F-595 — The gateway bundle cleanup loops on a row a foreign key will not let it delete

> _2026-10-25 · realm/blong-gateway · open · sha256:90a0021ce632_

The `cleanup gateway bundle` spec fails with a waitForFunction timeout whenever a bundle row left by
an aborted run survives the delete: the row stays in the table, the visible count never drops below
the count before the delete, and every later run fails the same way. The surviving row is a bundle
whose role no longer exists — its roleId is absent from access_role, a role the gateway suite's own
cleanup removes — so the row cannot be resolved or removed and the failure reads as a slow table
rather than as a dangling reference. The check the spec needs is whether the row is still there
after a delete that reported an error, not merely that the count is unchanged; and the suite should
remove its bundles before its roles.

### F-636 — The gateway tap flow collides with the role bit its own Playwright demo takes

> _2026-10-29 · realm/blong-gateway · open · sha256:d30ebc3f98cb_

Running blong-dev test in realm/blong-gateway on this machine failed five tap assertions that had
nothing to do with the change under review: mergeBundles died with role.bitTaken, "Role bit 102 is
already used by the role Playwright Merge Demo", and the subscription insert, the vision and the
meter probes fell over behind it. The cause is the dev database, not the code. The tap flow's
mergeBundles step declares role bits 100 to 103 for its probe bundles, while
test/observedMergeFlow.play.ts merges a bundle with no bit at all, so accessRoleEnsure hands it the
next free one — 102 after the Playwright suite has run once — and the two collide on the next tap
run. The same run passes when the database is dropped first, which the derived per-user dev database
makes cheap: drop it through blong-dev sql and the next command recreates it. Before attributing a
gateway failure to a seed change, check whether the run would pass on a fresh database.

### F-700 — A capture written before its assertions left a wrong artefact

> _2026-11-06 · realm/blong-gateway · open · sha256:9bed033386f4_

T-617 reported the gateway merge capture as a regression: the diagram lost its four checkpoint notes
and `blong-dev docs check` exited non-zero. It did not reproduce. Four runs of the spec (dev shape
and CI shape, alone and inside the full realm suite) were green, the committed artefact still
carries the four notes, `docs check --only gateway.observed-merge-flow` reports it up to date, and a
hand-started server with the same intents reports `registry.checkpointMode` as `debug`, so the
`checkpoint` handle is attached. The likely trigger is a run whose frontend was the hand-started
vite server on port 5173: `defineBlongConfig` passes `reuseExistingServer: !process.env.CI`, so a
server left listening there is reused silently and the capture can be produced by a build and a
backend other than the one the spec intends.

The cost was not the false alarm itself but that a failing run also left the artefact wrong.
`captureDiagram` writes the committed file, and the spec called it _before_ asserting what the
diagram should contain, so a diagram that failed every assertion had already been committed to the
working tree, and the artefact a reviewer then had to revert was the failure's own output. The merge
spec now captures last, which is the rule the other capture specs should follow: a capture is
written only for a diagram the spec has already accepted.

## Resolved

### F-454 — The rate probe window rolled under its own three calls

> _2026-10-10 · realm/blong-gateway · resolved · sha256:6a98a99bffca_

The gateway rate probe asserts that of three metered calls the third is blocked. The counter is
keyed by the window it falls in, `Math.floor(now / rateWindowSec)`, so three calls that straddle a
boundary read a fresh counter and the third is allowed: CI failed while the same test passed
locally, and a wall-clock window is the only nondeterminism in the path. The fixture now declares
`rateWindowSec: 3600`, a window that cannot roll during a probe; the window length is not what the
test asserts.

The fixture now declares rateWindowSec 3600, so the three calls of the probe cannot straddle a
window boundary; the gateway suite passes 21/21.
