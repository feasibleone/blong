# Rationale — realm/blong-fs

The problem a plan starts from and the design intent behind it, kept after the plan is released.
Entries here concern `realm/blong-fs`; anything cross-cutting belongs in the repository-root memory.

## Planned

### R-022 — blong-fs — a watched deployment's filesystem on the public gateway

> _2026-12-17 · realm/blong-fs · planned · sha256:dc3d0e829be6_

**The problem.** `core/blong-gogo/src/RestFs.ts` mounts one `baseDir` on a process's own gateway at
`/api/fs`. That path is not one the kustomize ingress routes to a namespace Service — ingress rules
exist for `/rpc/<namespace>` — so a deployed suite cannot reach it from outside. Even if a route
existed, a Service in front of several pods would pick a pod at random, while `nodeLocal` suite
volumes and `node --watch` are per node and per process. Auth defaults to `false` in the component,
there is no RBAC action for a filesystem call, and no way to say "edit the files in this pod, not
another". The extension already exists and speaks a simple file API plus a shell stream, so the gap
is the realm that gives that API a public, authenticated, targeted home.

**What we are building.** `realm/blong-fs` (package `@feasibleone/blong-fs`, namespace `fs`), a
companion realm every process may carry when `fs.enabled` is true. It implements the filesystem and
shell routes under `/rpc/fs/<pod>/<operation>`, authenticates with the suite's bearer JWT and RBAC
actions, and resolves the target pod from the first path segment: a serving pod that is not the
target forwards the request through the Kubernetes API server pod proxy by pod name, so operations
run where the files actually are without a custom endpoint cache or HTTP-to-pod-IP forwarder. The
realm serves a map of named roots (`fs.roots`) and confines every path to the root it names: by
default `suite` is `/opt/deploy/suite` and `gogo` is `/opt/blong/common/deploy/core/blong-gogo`, the
running framework package in the image, so a watch-mode fix can edit the runtime beside the realm.
`ext/rest-fs` lists target pods as directories and each pod's roots as directories, maps the first
path segment to the target in the request URL, and aligns its status handling, overwrite and shell
stream with the realm.

Planned in [#541](https://github.com/feasibleone/blong/issues/541).

## Implemented
