# Health probes

Blong serves liveness and readiness on the private API server (`RpcServer`) beside `/metrics`, on
the `rpc` port (8091). `GET /healthz` answers as soon as the event loop responds and never reads
metrics or a dependency, so an overloaded process stays live and fails readiness instead. `GET
/readyz` answers ready only when the platform has finished starting and every configured metric
threshold passes.

Both routes are unauthenticated, send `cache-control: no-store`, and are excluded from the request
metrics so a probe never counts as a business request or moves `request_in_flight`. Setting
`rpcServer.probe.enabled: false` registers neither route.

## Routes

```text
GET /healthz
200 {"status":"ok"}

GET /readyz
200 {"status":"ready","checks":[{"metric":"request_in_flight","value":3,"max":100,"ok":true}]}
503 {"status":"not-ready","checks":[{"metric":"request_in_flight","value":104,"max":100,"ok":false}]}
503 {"status":"not-ready","checks":[{"metric":"request_in_flight","value":0,"ok":false,"reason":"unknown-metric"}]}
503 {"status":"starting","checks":[]}
200 {"status":"ready","checks":[]}
```

Each check names the metric, its current value, the configured `min` and `max` bounds when present,
`ok`, and a `reason` when it fails. A configured metric the registry does not know fails readiness
with `reason: 'unknown-metric'` rather than passing on a value that reads 0.

Readiness is gated on the platform lifecycle: the server starts not ready and answers 503 with
`status: 'starting'` until `Registry.start()` has started every component, the gateway and the
watcher; `Registry.stop()` marks it not ready again before stopping them.

## Configuration

```yaml
# A deployment's rc file (.blong_devrc / blong-releaserc)
rpcServer:
    probe:
        enabled: true # default true; false registers neither /healthz nor /readyz
        readiness:
            metrics: # omit for {request_in_flight: {max: 100}}; {} disables metric checks
                request_in_flight: {max: 100} # HTTP requests in flight, gateway + RPC, summed
                node_event_loop_lag_seconds: {max: 2} # example of an opt-in process gauge
                # in_flight: {max: 100} # adapter facade gauge, summed over adapters/methods
```

Each entry in `rpcServer.probe.readiness.metrics` is `{max?, min?}`; a check passes when
`value <= max` (when given) and `value >= min` (when given), and an entry with neither bound passes.
The value is the lukaot registry's family aggregate, summed over every label series of that metric;
long-lived streaming responses count toward `request_in_flight` until the stream closes.

When `readiness.metrics` is absent the default map `request_in_flight: {max: 100}` applies. When the
key is present it is the whole set of checks — it replaces the default rather than merging with it,
so `{}` turns metric checks off. The default is applied after config merge, so an operator-supplied
map is never combined with it.

When metrics are disabled (`metrics.enabled: false`) there is no registry to read: readiness skips
the metric checks, answers 200 with an empty `checks` array, and liveness is unaffected.

## Generated Deployment probes

`realm/blong-kustomize` generates HTTP probes on the `rpc` port for every suite process Deployment
and for the operator Deployment:

```yaml
livenessProbe:
    httpGet:
        path: /healthz
        port: rpc
    initialDelaySeconds: 3
    periodSeconds: 10
readinessProbe:
    httpGet:
        path: /readyz
        port: rpc
    initialDelaySeconds: 2
    periodSeconds: 5
    failureThreshold: 3
```

The paths and timings are fixed; a deployment cannot configure a different probe path. The asset
server Deployment keeps its own `/healthz` and `/readyz` probes on its `http` port, unchanged.

## See also

- [Metrics](./metrics.md) and the [metrics concept](../concepts/metrics.md) for the registry
  vocabulary the thresholds read.
- [Configuration](./configuration.md) for the `rpcServer` block.
- [Deployment](./deployment.md) for the generated trees.
