# Rationale — core/lukaot

The problem a plan starts from and the design intent behind it, kept after the plan is released.
Entries here concern `core/lukaot`; anything cross-cutting belongs in the repository-root memory.

## Planned

### R-036 — Basic metrics — a Prometheus surface with history rings

> _2026-12-12 · core/lukaot · planned · sha256:6998baabcc6f_

**The problem.** Blong emits records (lukaot) and call traces, and it has no numbers. `ut-port`'s
`pull.js` used to answer a TIBCO-style `pull` packet with counters, which is the shape this request
comes from, and it carried its own problems: the measurement was coupled to the transport, the
metric name was built from the method name and grew unbounded, and the output was a delta nobody
could scrape. The framework today has no answer at all, so an operator watching a deployment sees
logs and no rate, and cannot tell a slow adapter from a broken one.

**What we are building.** A metrics layer with three parts. **The vocabulary** is in
`core/lukaot/src/metrics.ts`: a registry holding metric instances of three kinds (`counter`,
`gauge`, `latency`), each with a fixed short name and one-letter labels, and each read by a capture
sampler the history rings are derived from. **The process registry** is a `metrics` infrastructure
component in `core/blong-gogo`, which resolves the process-level tags, registers the node.js process
metrics and hands every adapter a facade through the runtime api. **The measurement sites** are the
base adapter (`calls`, `errors`, `latency`, `in_flight`, `bytes`) and the fastify servers
(`requests`, `request_latency`, `request_in_flight`), with `RpcServer` (the private API, port 8091)
serving `/metrics` and `/metrics/history`.

Planned in [#503](https://github.com/feasibleone/blong/issues/503).

## Implemented

### R-041 — Liveness and readiness probes — HTTP health endpoints with metric thresholds

> _2026-12-26 · core/lukaot · implemented · sha256:85ae2601418f_

Implemented: 2026-12-27

**The problem.** A `tcpSocket` probe answers whether the port accepts a connection, which proves
almost nothing: it passes before the process has finished starting, while the gateway is not yet
listening, and it keeps passing while the process is saturated or every dependency is slow. Blong
already records `request_in_flight`, `requests`, `request_latency` and the node process gauges on
the private API server, but nothing exposes a readiness answer derived from them, so Kubernetes
cannot take an overloaded pod out of Service endpoints and operators have no liveness route to point
a probe at.

**What we are building.** Two unauthenticated routes on `RpcServer` (the private API server on the
`rpc` port): `/healthz`, which answers 200 whenever the event loop can answer and reads no metric or
dependency, and `/readyz`, which evaluates a configured map of metric thresholds against the lukaot
registry and answers 200 or 503 with each check's name, value and threshold. Readiness is also 503
until the platform has finished starting and is marked not-ready when it starts stopping. Probe
requests are excluded from the request metrics they are evaluated against. In
`realm/blong-kustomize`, the generator replaces the `tcpSocket` probes on suite process and operator
Deployments with `httpGet` calls to `/healthz` and `/readyz` on port `rpc`, matching the asset
server's existing probe timings, and the committed trees and snapshots are regenerated.

Planned in [the plan](https://github.com/feasibleone/blong/issues/627).
