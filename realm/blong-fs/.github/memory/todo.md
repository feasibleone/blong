# Todo — realm/blong-fs

Work that is deferred, unfinished, or spotted and not done yet. Entries here concern
`realm/blong-fs`; anything cross-cutting belongs in the repository-root memory.

## Open

### T-1506 — Provide host-volume cloned source volumes and kustomize generation

> _2026-12-21 · realm/blong-fs · open · sha256:b9091ef40349_

Host-filesystem-backed cloned source volumes are not implemented, and kustomize generation does not
create volume declarations for them. Add a host-volume source path and generated kustomize volume
support so a suite can mount a clone or checkout as a named root without hand-editing the deployment
tree; the named-root contract is already the seam.

### T-1507 — Add git source clone, fetch and multi-repository routes

> _2026-12-21 · realm/blong-fs · open · sha256:97e84c507fea_

Git clone by tag or branch, fetch/checkout routes and the multi-repository case where blong-gogo and
a realm come from different repositories are deferred. Add git source provisioning above the named
roots, with a clone/fetch/branch/tag lifecycle and multiple repository support; the named-root
contract is the seam and gogo can point at a checkout instead of the image path.

### T-1508 — Persist the blong-gogo root across pod replacement

> _2026-12-21 · realm/blong-fs · open · sha256:d9a7419c7eb3_

The gogo root points at the framework package in the pod's writable image layer, so an edit lasts
only for the pod's lifetime and disappears when the pod is replaced. Provide a durable writable
volume for the framework package that survives pod replacement and is restored consistently by the
deployment.

### T-1509 — Add per-pod Service and ingress routing for `/rpc/fs/<pod>`

> _2026-12-21 · realm/blong-fs · open · sha256:a725540619f2_

Per-pod Service/EndpointSlice plus ingress routing is deferred behind the same `/rpc/fs/<pod>` path,
as is any StatefulSet change for stable pod ordinals. Add a controller that reconciles per-pod
Services and ingress routes as pod names change, or stable StatefulSet ordinals, so ingress can
route a target pod directly without the Kubernetes API server pod proxy.

## Done

### T-1251 — Scaffold blong-fs as a realm package with no database dependency

> _2026-12-17 · realm/blong-fs · done · sha256:1738c87ca4f6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

Scaffold `realm/blong-fs` with `kukum realm add --subject=fs --target=./realm/blong-fs --object=fs`,
then strip the generated CRUD tables, subject orchestrator and db adapter (this realm uses neither).
Keep package exports for `./server.ts` and `./index.ts`, the lint/tsconfig setup and a README stub.
Add the package to `rush.json` without reordering existing projects and run `rush update`. Verify
with `blong-dev lint --files realm/blong-fs/package.json` and a clean type-check.

- verify: `cd realm/blong-fs && npm run typecheck`

Scaffolded realm/blong-fs, added it to rush.json, ran rush update and verified npm run typecheck.

### T-1252 — Define the fs realm config and opt-in gate

> _2026-12-17 · realm/blong-fs · done · sha256:fcb19342e5e1_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

`server.ts` validates `enabled`, `roots` (a map of alias to absolute directory, defaulting to
`suite: /opt/deploy/suite` and `gogo: /opt/blong/common/deploy/core/blong-gogo`), `maxFileSize`,
`gatewayPort`, `targetScope` and `shell.{enabled,timeoutMs,maxOutputBytes}`, defaulting `enabled`
and `shell.enabled` to false. Reject an empty roots map, a root alias with a separator or traversal
segment, and a relative path. Declare the companion k8s role (`k8sRealmRole: 'companion'`) so every
process that carries the realm binds namespace `fs`, and have orchestrator entry points throw a
typed not-available error when `enabled` is false so production deployments loading the package
expose nothing useful. Add config validation tests for defaults and invalid values.

- verify: `cd realm/blong-fs && npm test` passes the config cases

Added fsConfig defaults, validation and opt-in gate under fs.fsDispatch with config tests.

### T-1253 — Implement confined filesystem operations as a pure library

> _2026-12-17 · realm/blong-fs · done · sha256:c6241f9e9a54_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

Add `realm/blong-fs/fs/` with root resolution and operations (stat, readdir, read, write, mkdir,
remove, rename, copy). Resolve each `fs.roots` entry once and expose its alias list; reject any path
whose root alias is unknown or whose resolved form or nearest existing ancestor's realpath leaves
that root, and open files without following escaping symlinks. Stream reads/writes with a byte
limit, honour `overwrite` for rename/copy and `recursive` for delete, and map
ENOENT/EACCES/ENOTEMPTY/EEXIST to typed realm errors. Reuse the confinement reasoning from
`core/blong-gogo/src/RestFs.ts` but do not import the runtime. Unit-test traversal (`../`, absolute
paths), root-alias escapes (`gogo/../suite`), symlinked directories, overwrite and copy/delete edge
cases across two roots, and streaming limits.

- verify: `cd realm/blong-fs && npm test` passes the fs library cases

Added pure fsPath, fsOps and fsShell confinement/streaming/shell library and tests.

### T-1254 — Resolve target pods and forward through the Kubernetes API server pod proxy

> _2026-12-17 · realm/blong-fs · done · sha256:9234de65f6c6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

Add an `adapter/k8s` cluster adapter and orchestrator routing helpers: parse the target pod from the
first path segment, compare with `os.hostname()` for local execution, and validate a remote target
against the eligible suite pods in `BLONG_NAMESPACE` (reject another namespace, a pod without the fs
realm, or no matching pod). Forward the request through the Kubernetes API server's pod proxy at
`/api/v1/namespaces/<ns>/pods/<pod>:<gatewayPort>/proxy/rpc/fs/<pod>/<operation>...` using the
in-cluster service account, preserving method, path, query, streaming body and the original
`Authorization`; stream and propagate status and response headers back, setting `X-Blong-Fs-Pod`.
There is no endpoint list, pod-IP lookup or internal hop header: because the forwarded path names
the target, the target pod sees itself and executes, so a loop cannot form. Use `fetch` with a
duplex body stream and never buffer a file in memory. Test with a fake pod-proxy endpoint and a
local HTTP target for self, remote forward, non-member target, missing pod, missing fs realm and
streaming/binary bodies.

- verify: `cd realm/blong-fs && npm test` passes the routing cases

Added k8s adapter, cluster client pod list/proxy, selector checks and forwarding tests.

### T-1256 — Add target discovery and serving-pod identity routes

> _2026-12-17 · realm/blong-fs · done · sha256:e36cba5e64ff_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

Add `GET /rpc/fs/targets` returning eligible suite fs pods as `{podName, nodeName, labels, ready}`,
`GET /rpc/fs/<pod>/roots` returning the target pod's configured root aliases, and
`GET /rpc/fs/<pod>/info` returning the pod that answered (`podName`, `nodeName`, `roots`,
`shellEnabled`, `enabled`). All require auth and the `fs.fs.targets`/`fs.fs.info` actions, filter to
the suite namespace, and report the local pod and its roots for a process without k8s configuration.
Tests cover permission checks and a mocked pod list.

- verify: `cd realm/blong-fs && npm test` passes the discovery cases

Added targets, roots and info routes and X-Blong-Fs-Pod diagnostic response header.

### T-1257 — Run shell commands with bounded streaming and cancellation

> _2026-12-17 · realm/blong-fs · done · sha256:531e1c10b240_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

Add `POST /rpc/fs/<pod>/shell` with `{root, command, cwd?}` (forwarded like any other operation when
`<pod>` is another pod). Refuse unless `fs.shell.enabled` and the caller holds `fsShell`; require a
known `root` and resolve `cwd` inside it; spawn the command through the configured shell, stream
stdout and stderr as text chunks followed by a terminal exit-status frame, enforce timeout and
output ceiling, and kill the child process group when the request aborts. Do not inherit a writable
environment beyond what the process already has; log a structured audit record per command. Test
success in both `suite` and `gogo`, non-zero exit, missing cwd, timeout/ceiling kill, abort kill,
disabled refusal and path escape.

- verify: `cd realm/blong-fs && npm test` passes the shell cases

Added opt-in SSE shell with fsShell grant, cwd confinement, timeout/output/abort process-group kills
and audit log; tests pass.

### T-1258 — Seed fs RBAC capabilities and wire gateway authorisation

> _2026-12-17 · realm/blong-fs · done · sha256:3a68ca371124_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

Add `meta/db/accessAuthorizationMerge.yaml` following the blob realm's seed style: capability
`fsRead` over the read/targets/roots/info methods, `fsWrite` over the mutating methods, and
`fsShell` over `fs.fs.shell`, with `Admin` receiving all three and `Manager` receiving read/write.
Write the code comments as method names (dotted, not handler names), because the gateway authorises
the route's method. Exercise the seed in an integration test that logs in, calls fs routes with a
token and asserts `401` without one and `403` without the action; also prove the shared suite
gateway keys let a token minted by one process verify in another.

- verify: `cd realm/blong-fs && npm test` and `blong-dev test` pass the RBAC cases

Seeded fsRead/fsWrite/fsShell roles, wired JWT plus gateway authorize and MLE response bypass;
cross-process token test passes.

### T-1263 — Cover the two-pod path and editor protocol end to end

> _2026-12-17 · realm/blong-fs · done · sha256:5600421609c0_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

Add a server test group that starts two realm instances (or the gateway plus a fake Kubernetes API
server pod-proxy endpoint and target server), sends a write through the non-target pod at
`/rpc/fs/<target>/write/suite/...` and another at `/rpc/fs/<target>/write/gogo/...`, and asserts the
request reaches the target by name, each file lands in the correct root, an unknown root is refused,
the response names the target pod, a missing or non-member target is refused, and a binary file
above the small test limit is streamed through the pod proxy without truncation. Include an auth
case through the real gateway and a shell case when enabled. Register the group in the package's
test wiring (`index.ts`/`server.ts` `integration.watch.test`).

- verify: `cd realm/blong-fs && npm test` passes all new groups

Added test.pod with fake Kubernetes API server and target pod, binary streaming, auth/shell checks
and cross-process token verification; 24 tests pass.

### T-1255 — Expose filesystem operations under the public `/rpc/fs/<pod>` path

> _2026-12-17 · realm/blong-fs · done · sha256:af1315fc544d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

Add gateway `validation` declarations under `gateway/fs/` for stat, readdir, read, write, mkdir,
delete, rename and copy with `basePath: '/rpc/fs'`, `:pod` in every path and the root alias as the
first wildcard segment (or in the JSON body for rename/copy), default JWT auth and typed operation
parameters for the API docs. Reserve the exact `/rpc/fs/targets`, `/rpc/fs/<pod>/info` and
`/rpc/fs/<pod>/roots` paths before the pod-as-target parse. `write` declares `rawBody: true` and
`bodyLimit` from `fs.maxFileSize`; `read` streams bytes with content type/length; JSON endpoints
validate their bodies. Route handlers call the realm orchestrator through the proxy with `$meta`,
and errors go through the realm error layer (`401` missing/invalid token, `403` missing action,
`404` missing file/disabled/pod/root, `409` overwrite conflict, `422` path outside root, `413` body
too large). Add gateway tests with the Fastify injector for every route, including both roots,
binary round trips, streaming, reserved-path handling and refusal when the realm is disabled.

Exposed all `/rpc/fs/<pod>/...` gateway and orchestrator routes, verified through gateway tests.

### T-1264 — Smoke-test a watch-mode edit on the dev k3d deployment

> _2026-12-17 · realm/blong-fs · done · sha256:04bb21db41a6_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

Deploy `suite/blong-suite` to the dev cluster with `node.watch: true`, the fs realm enabled and the
dev cluster's fs config. Use a suite token and a target pod from `/rpc/fs/targets` to read a known
handler file over `/rpc/fs/<pod>/read/suite/...`, write a harmless temporary string change over
`/rpc/fs/<pod>/write/suite/...`, observe the node `--watch` restart and changed behaviour, then
restore the file through the same route and confirm the original behaviour returns. Repeat for a
`blong-gogo` source file under `/rpc/fs/<pod>/read/gogo/...` and `/rpc/fs/<pod>/write/gogo/...`,
confirming the framework process restarts from the edited file; restore it and record that the
image-layer edit is pod-lifetime (gone after pod replacement) in the evidence. Record the commands,
pod/node names and observed restart and pod-proxy streaming evidence in
`plans/blong-restfs/evidence.md` and leave the deployment clean. If the cluster is unavailable, say
so in the evidence file rather than claiming the smoke passed.

- verify: evidence recorded and both touched files restored byte-for-byte

Smoke passed on dev-cluster: targets/ingress auth, cross-node suite read/write/restore with
node --watch restart and changed /info behavior, gogo load.ts edit/restore with config.load-smoke
log, both files restored byte-for-byte, temp user removed, CR Ready; full transcript in
plans/blong-restfs/evidence.md.
