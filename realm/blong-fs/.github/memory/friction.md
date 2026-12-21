# Frictions — realm/blong-fs

Things that took unexpected effort to implement or fix, and the lesson that came out of them.
Entries here concern `realm/blong-fs`; anything cross-cutting belongs in the repository-root memory.

## Open

## Resolved

### F-1011 — MLE credentials broke plain /rpc/fs REST responses

> _2026-12-21 · realm/blong-fs · resolved · sha256:25920a0c89c3_

Tokens minted through the MLE login carry `mlek`/`mlsk`, and the gateway preSerialization hook tried
to seal plain REST `/rpc/fs` responses, failing with FST_ERR_MISSING_SERIALIZATION_FN on error
replies. `orchestrator/fs/fsPlugin.ts` strips those credentials and deletes `request.mleKeys` for
`/rpc/fs` after JWT verification while keeping RBAC actions, so the route answers ordinary JSON and
streams.

fsPlugin strips mlek/mlsk and request.mleKeys for /rpc/fs after JWT verification; plain REST
responses and SSE streams pass.

### F-1012 — Kubernetes namespace key collided with the Blong port namespace

> _2026-12-21 · realm/blong-fs · resolved · sha256:639964c2f1b2_

The Kubernetes cluster client originally read a `namespace` config key, but Blong reserves
`namespace` for a port's namespace, so the value was swallowed. The client reads `kubeNamespace`
instead and the standalone test suite sets `kubeNamespace: 'test'`; the k8s adapter also had to
import its handler group by the folder-ending regex `/\.k8s$/` rather than a dotted path, because
the dotted import left `k8s.pod.find` unattached.

Cluster client reads kubeNamespace; k8s adapter imports its handler group with /\.k8s$/; tests pass.

### F-1013 — k3d watch-mode smoke had no deployed suite to edit

> _2026-12-21 · realm/blong-fs · resolved · sha256:4c4e7744c9eb_

The dev k3d cluster is reachable but carries only the blong-integration infrastructure and
kube-system; no Blong CRD, operator or suite deployment exists, and suite/blong-suite neither
depends on nor loads blong-fs. The watch-mode smoke therefore could not run and is recorded as not
executed in plans/blong-restfs/evidence.md, with T-1264 left open rather than claimed as passing.

Smoke executed on dev-cluster following operator and suite deployment; see
plans/blong-restfs/evidence.md. No code blocker remained once suite volume write/ownership and
artifact permissions were fixed.
