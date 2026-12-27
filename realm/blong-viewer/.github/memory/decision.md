# Decisions — realm/blong-viewer

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`realm/blong-viewer`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-947 — The viewer realm answers viewer.* and needs no ingress

> _2026-11-21 · realm/blong-viewer · active · sha256:48726061e72a_

The realm answers its own name: `viewer.entry.find` and `viewer.entry.search`, granted by one
capability `viewerRead`. The todos first wrote `log.entry.find` and a `log.viewer.open` capability;
that was withdrawn because `log` is already the framework's configuration namespace
(`log.destination`, `log.calls`, `log.capture`) and a realm's methods are named after the realm, so
a `log.*` route would have read as framework configuration and collided with it in a suite block.

No ingress and no proxy, which is the other half of D-946. The page is served by the process whose
gateway answers it, so the reader's calls go to the origin it was loaded from, carry the cookie and
the bearer token it already has, and are authorised by the same `access.authorization.list` step as
every other page. In a monolith profile — what every suite that publishes a portal does today — that
one process carries the realm, so nothing has to be routed. `k8sRealmRole: 'service'` says the realm
can own a process when a profile splits it out; a split deployment is then the one case that would
need the API reachable under a path on the portal's host, which the gateway does not serve yet and
no current suite asks for.

The buffer is memory and the realm has no database: the records a process wrote are what the buffer
holds since this process started, and a restart begins empty. The capability seed is the one `meta/`
file the realm keeps, and it is applied into blong-access's own tables by the deployment's
migration, not into a table of ours.

### D-953 — The viewer's UDP port is derived per package, 9999 where a dev rc exists

> _2026-11-21 · realm/blong-viewer · active · sha256:c0057f0129ff_

The viewer's UDP port cannot be one constant and cannot be the kernel's choice. Three suites load
the realm, CI runs their packages side by side, and each bound 9999 until all but the first died
with EADDRINUSE. A kernel-chosen port does not fit either: the realm installs the writer that sends
as well as the receiver that listens, and the writer needs the number while the realm is starting.
So the port is derived the way the Playwright runner derives its gateway pair: 9600 plus the
package's index in rush.json, read by both halves from the realm, so they agree by construction and
two packages never share a number. The same decision moves the destination into the realm: a process
that was not told where its records go gets the receiver beside it, published by the loader as
manifest.logDestination from installDestination, which is why a suite that loads the viewer names
the realm alone and says nothing about an address. A configured destination always wins — in a
deployment every process names the Service, and the realm's release activation says so. Two runs
keep the conventional 9999: a machine with a developer's .blong_devrc, which writes the destination
once for every package it runs, and a tree with no rush.json, which is a container where 9999 is
what the Service targets. The gate on the rc is what keeps a local CI=1 run working, since the
listener would otherwise move to a derived port the developer's own destination never sends to.

### D-1557 — The watch stream is the record transport; find is the initial window and gap recovery

> _2026-12-26 · realm/blong-viewer · active · sha256:a0adb38ec5cb_

Planned in [the plan](https://github.com/feasibleone/blong/issues/636).

`@@D-986` gives frames records by default and leaves the cursor-only mode as an opt-in for routes
that can afford a second call. The page is not such a caller: each find pays its own MLE envelope,
which is the cost this route exists to remove. The page therefore asks for the default and consumes
frame entries; a find remains only for the page's first load and when the server reports a buffer
gap.

### D-1559 — A frame advances its cursor only over records it actually carries

> _2026-12-26 · realm/blong-viewer · active · sha256:fb684565d7bf_

Planned in [the plan](https://github.com/feasibleone/blong/issues/636).

`recent({after})` defaults to 200 records; advancing `seen` to `last` while sending only that window
creates a permanent hole. The handler caps a frame by count and serialized byte budget below
`MAX_FRAME_BYTES`, sends the chunks over successive frames immediately while a backlog remains, and
sets `seen` to the last id it actually sent.

### D-1560 — A buffer gap is reported in the frame, not inferred by the reader

> _2026-12-26 · realm/blong-viewer · active · sha256:07d92ed9e7f9_

Planned in [the plan](https://github.com/feasibleone/blong/issues/636).

Only the store knows whether `after` is still in its rolling buffer. The frame schema gains an
optional `reset` flag; when `after` is behind the oldest retained record or unknown, the frame
carries `reset: true` with the current recent window and the component replaces its page instead of
merging. Without this a reader that paused past the buffer's capacity silently loses the difference.

### D-1561 — `details: false` stays an opt-in cursor-only mode

> _2026-12-26 · realm/blong-viewer · active · sha256:bdc0551242a7_

Planned in [the plan](https://github.com/feasibleone/blong/issues/636).

`@@D-986` and the flow tests describe this mode, and another caller may still want a wake without
record bytes. Removing it is not needed to fix the page, so it stays, documented as the exception
and exercised by a test.

### D-1570 — The watch frame carries records; D-948's cursor-only rule is inverted by D-986

> _2026-12-27 · realm/blong-viewer · active · sha256:d3dd73cca024_

The watch frame contract is now the record transport (`@@D-986` `@@D-1557`). `@@D-948`'s rule that a
frame carries a cursor and never a record is inverted for frame content by `@@D-986`; `@@D-948`
remains cited for the separate mechanics of a stream being a realm method with a sealed route.
Viewer comments and tests now cite `@@D-986`, `@@D-1560` and `@@D-1561` for what a frame carries,
while `@@D-948` stays for stream route mechanics.

## Superseded
