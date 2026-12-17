# Decisions — ext/rest-fs

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`ext/rest-fs`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-544 — Remove the rest-fs spike test and the dead render path

> _2026-10-13 · ext/rest-fs · active · sha256:ca45ed01afea_

The ext/rest-fs memory cross-reference spike had its mechanism confirmed by hand, and only its
headless test was failing. The choice was to delete the spike test and the dead render path rather
than the whole feature, keeping the three navigable providers (hover, links, go-to-definition) that
the repository instructions advertise. The removed render path was dead because nothing in the
extension ever produced a memory: URI; every link already pointed at the real file. If the feature
itself is later judged unneeded, memoryReferences.ts and its call in extension.ts are what remain to
remove.

### D-1296 — The REST FS example server findings are handled in a separate issue

> _2026-12-17 · ext/rest-fs · active · sha256:c6d09362fad3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/536).

The owner asked for `ext/rest-fs` to be handled separately. Its 12 alerts (9
`js/missing-rate-limiting`, 2 `js/tainted-format-string`, 1 `js/command-line-injection` in
`ext/rest-fs/example-server/server.js`) are therefore excluded from this plan's tasks and closeout
and tracked as a memory todo. The rest of the batch is unaffected because no other package writes to
that example server.

### D-1305 — The target pod is the first path segment and the filesystem lists pods as directories

> _2026-12-17 · ext/rest-fs · active · sha256:df9942b4a6de_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

A path is `/rpc/fs/<pod>/<operation>/<root>/...`; there is no target header. `GET /rpc/fs/targets`
lists the eligible pods (name, node, labels), and `restfs://<workspace>/` returns those pods as
directories from the provider's `readDirectory`; `restfs://<workspace>/<pod>/` returns that pod's
`fs.roots` aliases (`suite`, `gogo`) as directories. Opening `restfs://<workspace>/<pod>/<root>`
mounts that root, with the remaining path relative to the root directory; shell tasks resolve in the
selected pod and root. A deployment pod restart changes its name, so a stale path gets an explicit
not-found and the root listing offers the new pod. This makes the target and source root explicit in
the URL, editor, logs and ingress rules, and lets a later transport route each pod path to its own
backend without changing the API.

## Superseded
