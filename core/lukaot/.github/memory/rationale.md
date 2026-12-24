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
