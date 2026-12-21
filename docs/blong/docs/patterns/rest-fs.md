# A realm's filesystem over REST

The framework can expose a watched deployment's filesystem and an opt-in shell over the public
gateway, and a VS Code extension implements a filesystem on top of it: the editor's explorer lists
the suite's pods as directories, mounts each pod's named roots (`suite`, `gogo`) as folders, edits
files in place, and runs commands whose output streams back into the task terminal. The server half
is the `realm/blong-fs` realm (`fs` namespace); the extension is `ext/rest-fs/`.

`core/blong-gogo/src/RestFs.ts` remains the local `/api/fs` plugin for a process that turns it on
itself (a developer's machine, not a deployment). A Kubernetes deployment uses the realm instead: it
adds the public route, JWT/RBAC, target routing through the Kubernetes API server and typed errors.

## Enabling the realm

The realm is a companion: every process that carries it answers the `fs` namespace for itself, and a
request naming another pod is forwarded. `enabled` and `shell.enabled` default to false, so a
production deployment that loads the package exposes nothing useful. The settings live in the
realm's dispatch port block (`fs.fsDispatch`, following Blong's per-port config convention):

```yaml
# realm/blong-fs configuration in a suite default or release rc
fs:
    fsDispatch:
        enabled: true # false in production
        roots:
            suite: /opt/deploy/suite # artifact volume; a host clone or checkout can replace/add this root
            gogo: /opt/blong/common/deploy/core/blong-gogo # framework package in the image (pod-lifetime edits)
        maxFileSize: 52428800 # bytes per read/write stream
        gatewayPort: 8080 # target pod's gateway port for the Kubernetes API server pod proxy
        targetScope: suite # only pods behind fs in this suite's namespace
        shell:
            enabled: false # must be true and caller must hold fsShell
            timeoutMs: 600000
            maxOutputBytes: 5242880
```

The realm rejects an empty roots map, a root alias with a separator or traversal segment, and a
relative root path when its port starts. The `k8s.k8sRealmRole: companion` declaration makes the
tree carry the realm in every process, give the `fs` namespace its generic Service and route
`/rpc/fs` to it with no new ingress declaration.

## The routes

Every path begins with `/rpc/fs`, then the target pod name, then the operation. The wildcard
remainder starts with the root alias (`suite/...` or `gogo/...`).

| Route                                           | Method   | Purpose                                                           |
| ----------------------------------------------- | -------- | ----------------------------------------------------------------- |
| `/rpc/fs/targets`                               | `GET`    | eligible suite fs pods (`podName`, `nodeName`, `labels`, `ready`) |
| `/rpc/fs/<pod>/roots`                           | `GET`    | that pod's root aliases                                           |
| `/rpc/fs/<pod>/info`                            | `GET`    | pod, node, roots, `shellEnabled`, `enabled`                       |
| `/rpc/fs/<pod>/stat/<root>/<path>`              | `GET`    | type, size, created and modified times                            |
| `/rpc/fs/<pod>/readdir/<root>/<path>`           | `GET`    | directory entries with their type                                 |
| `/rpc/fs/<pod>/read/<root>/<path>`              | `GET`    | streamed file bytes                                               |
| `/rpc/fs/<pod>/write/<root>/<path>`             | `POST`   | raw streamed body, bounded by `fs.maxFileSize`                    |
| `/rpc/fs/<pod>/mkdir/<root>/<path>`             | `POST`   | recursive directory create                                        |
| `/rpc/fs/<pod>/delete/<root>/<path>?recursive=` | `DELETE` | delete a file or directory                                        |
| `/rpc/fs/<pod>/rename`                          | `POST`   | `{root, oldPath, newPath, overwrite}`                             |
| `/rpc/fs/<pod>/copy`                            | `POST`   | `{root, source, destination, overwrite}`                          |
| `/rpc/fs/<pod>/shell`                           | `POST`   | `{root, command, cwd?}`, streamed as SSE                          |

`targets`, `roots` and `info` are reserved before the pod-as-target parse. `write` declares
`rawBody: true` so it accepts a binary body regardless of content type, and streams it through a
byte limiter. A path outside its named root answers `422`; a missing file, root, pod or disabled
realm `404`; an overwrite conflict or non-empty directory `409`; a body above `maxFileSize` `413`.

## Authentication and grants

Every route defaults to the gateway's JWT authentication, and authorization runs through the suite's
`gateway.authorize` (`access.authorization.list`). The realm seeds three capabilities in
`realm/blong-fs/meta/db/accessAuthorizationMerge.yaml`:

| Capability | Methods                                                                                   |
| ---------- | ----------------------------------------------------------------------------------------- |
| `fsRead`   | `fs.fs.stat`, `fs.fs.readdir`, `fs.fs.read`, `fs.fs.info`, `fs.fs.targets`, `fs.fs.roots` |
| `fsWrite`  | `fs.fs.write`, `fs.fs.mkdir`, `fs.fs.delete`, `fs.fs.rename`, `fs.fs.copy`                |
| `fsShell`  | `fs.fs.shell`                                                                             |

`Admin` receives read, write and shell; `Manager` receives read and write; the lower roles receive
none, because editing a running deployment is an administrative act. Tokens come from the login
realm (`login.token.create`, or the MLE-aware `blong-dev` session); every pod verifies with the
shared suite gateway keys already mounted as the suite secret, so a token minted by one process is
accepted by another.

## Target pods and the Kubernetes API server pod proxy

The first segment after `/rpc/fs/` is the target pod. If it equals the receiving pod's
`os.hostname()`, the operation runs locally; otherwise the pod validates the target against the
eligible suite pods (the suite namespace's pods carrying `blong.feasible.one/namespace-fs=true`) and
calls the Kubernetes API server pod proxy at
`/api/v1/namespaces/<ns>/pods/<pod>:<gatewayPort>/proxy/rpc/fs/<pod>/<operation>...` with the same
method, query, streaming body and suite bearer token. The API server resolves the current pod by
name on every request, so there is no endpoint list, pod-IP lookup, cache or custom loop header; a
missing pod is a clear `404`. Because the forwarded path names the target, the target sees itself
and executes, so a loop cannot form.

The suite service account therefore needs the `pods/proxy` rule (`get`, `create`, `delete` for the
GET/POST/DELETE HTTP methods) in its suite Role, which `blong-kustomize` renders from
`SUITE_JOBS_ROLE_RULES` and `bin/provision.ts` writes into every namespace's provisioned Role. The
realm does not use `pods/exec` or port-forward.

## Named-root confinement

Every request names a root alias mapped to an absolute directory. The path is resolved lexically
first and then against the filesystem's real paths: the nearest existing ancestor is resolved with
`realpath` and must stay inside the root's own real path, so a symlink inside a root that points
outside is refused even when the final file does not exist yet. Reads and writes stream within
`maxFileSize`; rename/copy honour `overwrite`, and delete honours `recursive`. The default `gogo`
root is the framework package path `/opt/blong/common/deploy/core/blong-gogo`, the same path the
suite image runs from.

## Shell

Shell is opt-in twice: `fs.shell.enabled` must be true in the realm configuration, and the caller
must hold the `fsShell` capability (so `Manager` cannot run commands). The command runs
`/bin/sh -c <command>` in a working directory resolved inside the named root, streams stdout and
stderr as SSE text frames followed by an exit-status frame, enforces `timeoutMs` and
`maxOutputBytes`, and kills the child's process group when a limit is hit or the client aborts. The
root confinement guards the initial working directory and the file routes; a shell process is not
sandboxed to the root once started, so enabling shell is a deliberate decision. Each command writes
a structured audit record naming the pod, root, cwd, command and actor.

## Watch-mode workflow

A dev deployment sets `node.watch: true` and enables the fs realm with the container's actual paths.
`node.watch` makes the kustomize generator mount the suite artifact volume writable (otherwise it
stays read-only), and the fill Job hands a hostPath artifact to the suite's `node` user
(uid/gid 1000) so the process can write to it. Editing under `suite` (`/opt/deploy/suite`) through a
pod on a node changes that node's volume; editing under `gogo` changes the framework package in that
pod's writable image layer. `node --watch` restarts the processes that import either file. A
`nodeLocal` volume is one directory per node, so target the pod/node whose volume is the one being
edited (the target list carries `nodeName`); a `shared` volume is the same on every node. The `gogo`
edit is pod-lifetime: it lasts until the pod is replaced, which reverts to the image copy until the
framework is mounted from a writable volume or rebuilt into an image. If a `gogo` edit breaks the
framework before it can be reverted over `/rpc/fs`, recover without shell: replace the pod (which
reverts the image layer) or restore the file with `kubectl cp`, then confirm the route and watched
process come back.

## Pointing an editor at it

The extension (`ext/rest-fs/`) provides the `restfs` scheme; the authority in the URI is the
workspace name, so one editor can mount several suites:

```jsonc
// settings.json
{
    "restfs.workspace": {
        "ops": {
            "baseUrl": "https://suite.example/rpc/fs",
            "headers": {"Authorization": "Bearer <token>"},
        },
    },
}
```

`restfs://<workspace>/` lists `/rpc/fs/targets` as pod directories; `restfs://<workspace>/<pod>/`
lists that pod's roots; `restfs://<workspace>/<pod>/<root>/...` maps to the operation routes. The
provider sends the configured headers (including `Authorization`) on every request and maps the
realm's status codes to editor errors (`NoPermissions` for 401/403, `FileNotFound` for 404,
`FileExists` for 409, `FileNotADirectory` for 422, `Unavailable` for 413 and transport failures).

A shell task names the workspace and target pod/root:

```jsonc
{
    "label": "run realm tests",
    "type": "restfs-shell",
    "workspace": "ops",
    "target": "pod-a/suite",
    "command": "node --run ci-test",
}
```

## What is deferred

- **Per-pod ingress routing.** An Ingress maps a path to a Service, never to a pod; routing
  `/rpc/fs/<pod>` straight from ingress waits for a controller reconciling a per-pod Service and
  route as pod names change (or for StatefulSets with stable ordinals). The same `/rpc/fs/<pod>`
  path can later be split at ingress without changing clients.
- **`core/blong-asset` is not a proxy.** It is a static, read-only bundle server with no realm, API
  token or write path; the Kubernetes API server pod proxy already provides deterministic pod-name
  resolution.
- **Host-volume and git sources.** A suite may add a root for a host-filesystem clone or git
  checkout without changing path handling; the git clone/fetch/branch/tag lifecycle and multiple
  repositories are provisioning above the roots and stay deferred.

## Related

- [REST patterns](./rest.md)
- [Kubernetes deployment](./deployment.md) and [kustomize](./kustomize.md)
- `realm/blong-fs/README.md`, `ext/rest-fs/README.md` and `ext/rest-fs/QUICKSTART.md`
- `core/blong-gogo/src/RestFs.ts` — the local `/api/fs` plugin for non-deployment use
