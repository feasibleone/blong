# Metrics

Blong exposes a small, fixed set of metrics in the Prometheus text format from the private API
server (`RpcServer`, port 8091). Metric names are stable per deployment; the realm, adapter, method,
error and direction travel in one-letter labels so a dashboard query is written once.

| Label | Meaning                |
| ----- | ---------------------- |
| `r`   | realm                  |
| `a`   | adapter id             |
| `t`   | adapter type           |
| `m`   | method                 |
| `e`   | error type             |
| `o`   | direction (`in`/`out`) |
| `c`   | HTTP status code       |
| `k`   | process metric kind    |
| `s`   | suite                  |
| `p`   | deployment/process     |
| `n`   | host/node              |
| `v`   | environment            |

The vocabulary covers `calls`, `errors`, `latency`, `in_flight`, `bytes`, the fastify `requests`,
`request_latency` and `request_in_flight`, and the node process facts (`node_uptime_seconds`,
`node_memory_bytes`, `node_cpu_seconds_total`, `node_event_loop_lag_seconds`, `node_handles`). The
`*` value is an aggregate beside the real method or error value.

`/metrics` always renders full state for Prometheus. `?delta=1` is the opt-in single-consumer
incremental mode and emits only series that changed since the last render. The private API server
answers `/metrics` as `text/plain; version=0.0.4` and `/metrics/history` as JSON.

History is a best-effort exemplar capture on its own clock, unrelated to scraping. The registry
takes one capture every 10 seconds; a ring consumes whole numbers of captures per slot, so intervals
are multiples of the capture frequency. A slot carries its actual `samples` count — a missed capture
is not interpolated — and a slot the process had nothing for is present with `samples: 0`.

Inside a Kubernetes pod the scraper already knows the namespace, pod and node, so the process tags
(`s`, `p`, `n`, `v`) are omitted there and emitted only outside a cluster.

The generated Deployments carry the `prometheus.io/*` scrape annotations by default; see
[Prometheus scraping](../patterns/metrics.md#prometheus-scraping) for the annotation contract, the
`spec.prometheus.scrape: false` opt-out and the dev-cluster Prometheus at `http://localhost:9090`.

Liveness and readiness live beside `/metrics` on the same port and read this registry's family
aggregates; see the [probes pattern](../patterns/probes.md) for the routes, thresholds and generated
Deployment probes.

See the [pattern guide](../patterns/metrics.md) for configuration, registering an adapter metric and
a worked scrape and history response.
