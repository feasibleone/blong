# Decisions — realm/blong-fs

Decisions that were taken, with the reasoning the code does not show. Entries here concern
`realm/blong-fs`; anything cross-cutting belongs in the repository-root memory.

## Active

### D-1303 — A real realm replaces the plugin as the deployed filesystem back end

> _2026-12-17 · realm/blong-fs · active · sha256:668cc61bb510_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

`RestFs` stays for a process that turns it on locally, but a k8s deployment uses the realm so it
gets the public route, JWT/RBAC, target routing and typed errors. The pure filesystem and
confinement code lives in the realm and is tested directly; the runtime component is not imported
into the realm (a realm cannot import `blong-gogo`).

### D-1304 — Target pod runs operations, reached through Kubernetes API server pod proxy

> _2026-12-17 · realm/blong-fs · active · sha256:5e230f47dec1_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

Every process carrying `fs` answers the same routes. The first path segment names the target pod. If
the receiving pod is the target it executes locally; otherwise it calls the Kubernetes API server's
pod proxy for that name (`/api/v1/namespaces/<ns>/pods/<pod>:<port>/proxy/rpc/fs/<pod>/...`) with
the pod's service account, preserving method, path, body stream and the suite bearer token. The API
server resolves the pod name on every request, so there is no endpoint or pod-IP cache, no custom
loop-prevention hop and no extra controller; a missing pod is a clear `404`. The target is validated
against the suite's eligible fs pods before forwarding, so a name outside the suite is refused. This
grants the suite service account `pods/proxy`, reviewed with the other suite grants. The realm does
not use pods/exec or port-forward.

### D-1306 — The public path is `/rpc/fs/<pod>/<operation>`

> _2026-12-17 · realm/blong-fs · active · sha256:6f755512e91f_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

The kustomize ingress already sends every `/rpc/<namespace>` to the namespace Service, so a route
whose `basePath` is `/rpc/fs` is public with no new ingress rule. Operations are `stat`, `readdir`,
`read`, `write`, `mkdir`, `delete`, `rename`, `copy`, `shell`, plus `targets` and per-pod `info`;
the first path segment is the target pod, the operation follows it, and the wildcard remainder
starts with a root alias (`suite/...` or `gogo/...`). The target is a path segment so the route is
visible to access logs and can later be split at ingress without changing clients. Writes and shell
output stream; `write` is declared `rawBody: true` and a body limit, and the forwarded path is
identical at the target.

### D-1307 — Authentication is the suite bearer JWT plus RBAC actions, never `auth: false`

> _2026-12-17 · realm/blong-fs · active · sha256:df614111ece3_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

Every route defaults to the gateway's `jwt` auth and is authorised through the suite's
`gateway.authorize` (`access.authorization.list`). The realm seeds capabilities `fsRead`
(`fs.fs.stat`, `fs.fs.readdir`, `fs.fs.read`, `fs.fs.info`, `fs.fs.targets`), `fsWrite`
(`fs.fs.write`, `fs.fs.mkdir`, `fs.fs.delete`, `fs.fs.rename`, `fs.fs.copy`) and `fsShell`
(`fs.fs.shell`); `Admin` receives read, write and shell, `Manager` read and write, and the lower
roles receive none, because editing a running deployment is an administrative act. Tokens come from
the login realm (`login.token.create` or `blong-dev user`); every pod verifies with the shared suite
gateway keys already mounted as the suite secret.

### D-1308 — The filesystem exposes named roots, including the framework's `blong-gogo` package

> _2026-12-17 · realm/blong-fs · active · sha256:9c3023c24a3d_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

The realm serves `fs.roots`, a map from a root alias to an absolute directory, and confines each
request to the root named at the start of its path using the nearest-existing-ancestor realpath
check and refusing symlink escapes. Defaults are `suite: /opt/deploy/suite` (the node's artifact
volume, `hostPath` when `nodeLocal`) and `gogo: /opt/blong/common/deploy/core/blong-gogo` (the
framework runtime shipped in the image). A suite deployment can add a root for a host-filesystem
clone or a git checkout without changing path handling; git clone/fetch/branch/tag lifecycle and
multiple repositories are provisioning work above the roots and stay deferred. The image layer is
writable inside the running suite pod (not `readOnlyRootFilesystem`), so editing `gogo` reaches
`node --watch`; because it is the container overlay, the edit lasts for the pod's lifetime and a
replacement pod returns to the image copy until a writable volume or rebuilt image is used.

### D-1309 — Shell is opt-in, requires its own grant, and is bounded

> _2026-12-17 · realm/blong-fs · active · sha256:29c1d093e5b9_

Planned in [the plan](https://github.com/feasibleone/blong/issues/541).

`fs.shell.enabled` defaults to false and the route refuses when it is false; when enabled it
requires `fsShell` in addition to a JWT. It runs `/bin/sh -c <command>` with the working directory
confined inside the root, streams combined output as text chunks with an exit-status frame, has a
timeout and output ceiling, and kills the process group when the client aborts. A shell process is
not sandboxed to the root once started — that limitation is stated in the docs; the root confinement
guards file routes and the initial cwd.

### D-1464 — blong-fs settings live in the fsDispatch port block

> _2026-12-21 · realm/blong-fs · active · sha256:f7eec2f17e98_

The realm reads its settings from the `fs.fsDispatch` port block rather than a top-level `fs` block.
Blong hands a port only its own config slice (`@@F-641`), so a top-level `fs` object never reaches
the dispatch orchestrator; the handlers merge the `fs.fs` group slice with the `fs.fsDispatch`
block. The docs, README and test configs use the working shape.

## Superseded
