# blong-fs

A realm that serves a watched suite pod's filesystem and an opt-in shell over the public gateway.

The realm is a `companion` (`k8s.k8sRealmRole: companion`): every process that carries it answers
the `fs` namespace for itself, and a request naming another pod is validated against the suite's
eligible fs pods and forwarded through the Kubernetes API server pod proxy. The settings live in the
dispatch port block `fs.fsDispatch` (Blong's per-port config convention).

## Configuration

```yaml
fs:
    fsDispatch:
        enabled: true # false by default; false in production
        roots:
            suite: /opt/deploy/suite
            gogo: /opt/blong/common/deploy/core/blong-gogo
        maxFileSize: 52428800
        gatewayPort: 8080
        targetScope: suite
        shell:
            enabled: false
            timeoutMs: 600000
            maxOutputBytes: 5242880
```

The realm rejects an empty roots map, a root alias with a separator or traversal segment, and a
relative root path. `k8s` carries `k8sRealmRole: companion`; the suite's namespace Service `fs` and
the `/rpc/fs` ingress prefix are generated from that declaration with no new ingress rule. The suite
Role needs the `pods/proxy` rule (`get`, `create`, `delete`) rendered by `blong-kustomize`.

## Routes

- `GET /rpc/fs/targets` — eligible suite fs pods (`podName`, `nodeName`, `labels`, `ready`).
- `GET /rpc/fs/<pod>/roots` — the pod's root aliases.
- `GET /rpc/fs/<pod>/info` — pod, node, roots, `shellEnabled`, `enabled`.
- `/rpc/fs/<pod>/{stat,readdir,read,mkdir}/<root>/<path>` and `POST write/<root>/<path> (raw body)`,
  `DELETE delete/<root>/<path>?recursive=`.
- `POST /rpc/fs/<pod>/rename` — `{root, oldPath, newPath, overwrite}`.
- `POST /rpc/fs/<pod>/copy` — `{root, source, destination, overwrite}`.
- `POST /rpc/fs/<pod>/shell` — `{root, command, cwd?}`, streamed as server-sent events.

Every route requires a suite bearer JWT and a seeded capability: `fsRead` (stat, readdir, read,
info, targets, roots), `fsWrite` (write, mkdir, delete, rename, copy) and `fsShell` (shell). `Admin`
holds all three and `Manager` read and write. Shell is also gated by `fs.shell.enabled`; it runs
`/bin/sh -c`, bounds output and time, and kills the child process group on timeout, ceiling or
client abort. If a `gogo` edit breaks the framework before it can be reverted over `/rpc/fs`,
recover without shell by replacing the pod (which reverts the image layer) or restoring the file
with `kubectl cp`.

## Tests

```bash
npm run typecheck
node index.test.ts # or `blong-dev test`
```

The integration run starts a fake Kubernetes API server and target pod, covers both roots, the
two-pod path and streaming binary bodies, checks JWT/RBAC and typed errors, runs the shell, and
starts a second process to prove a token minted by one verifies on the other.

## Deferred

Host-volume and git-source provisioning above the named roots (git clone/fetch/branch/tag lifecycle
and multiple repositories) is deferred; a suite can already add a root for a host checkout without
changing path handling. Per-pod ingress routing is deferred behind the same `/rpc/fs/<pod>` path;
`core/blong-asset` is a static bundle server and is not a proxy.

See [the REST filesystem pattern](../../docs/blong/docs/patterns/rest-fs.md) for the full contract,
confinement, shell safety and watch-mode workflow.
