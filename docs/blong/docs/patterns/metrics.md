# Metrics

See the [concept overview](../concepts/metrics.md) for the vocabulary and label table.

## Configuration

```yaml
# suite/blong-suite/.blong_devrc
metrics:
    enabled: true
    prefix: blong
    tag:
        environment: dev
        suite: blong-suite
        deployment: monolith
        node: dev-01
    capture: {intervalMs: 10000}
    ring:
        minute: {every: 6, points: 60}
        hour: {every: 360, points: 24}
    ringPerMethod: false
    maxSeries: 2000

rpcServer:
    metrics: {enabled: true, routePrefix: /metrics}
```

## Prometheus scraping

`realm/blong-kustomize` annotates every generated process Deployment's pod template so a Prometheus
configured for Kubernetes pod discovery scrapes the private API server on port 8091:

```yaml
# Deployment pod template
metadata:
    annotations:
        prometheus.io/scrape: 'true'
        prometheus.io/port: '8091'
        prometheus.io/path: '/metrics'
```

The asset server Deployment serves static files and no `/metrics` route, so it stays unannotated. A
`BlongDeployment` opts the whole declaration out by setting `spec.prometheus.scrape: false`;
omitting the field keeps the default `true`. The request travels through `IPlanOptions` and is
written back to the generated CR, so an operator reconcile preserves the opt-out.

```yaml
spec:
    prometheus:
        scrape: false
```

Prometheus itself can be deployed two ways:

- **Independent dev-cluster instance** — `test/integration/prometheus-deployment.yaml` sits beside
  the other integration backends in `blong-integration`, with its own ServiceAccount, pod-discovery
  ClusterRole/Binding, ConfigMap and 1Gi PVC. It uses a 1-minute scrape interval, 7-day retention
  and Kubernetes pod discovery for pods annotated `prometheus.io/scrape="true"`. The
  `test/integration/` kustomization applies it, and the host mapping `9090:30035` publishes it at
  `http://localhost:9090` (`realm/blong-agent/k3d-create.sh` and `k3d-up.sh` run that apply).
- **As part of a `BlongDeployment`** — opt the generated service in through the services key:

    ```yaml
    spec:
        services:
            prometheus: true
    ```

    The service descriptor and its workload live in `realm/blong-kustomize/services/prometheus.yaml`
    and `services/prometheus/base/deployment.yaml`. The generator writes the Deployment, Service,
    1Gi claim and `prometheus.yml` ConfigMap into the services namespace; `provision` writes the
    cluster-scoped pod-read grant (`blong-prometheus-pod-discovery`) when the declaration opts the
    service in.

## Measuring an adapter

The base adapter measures `calls`, `latency`, `in_flight` and `errors` automatically. A specialised
adapter registers its own metric through the facade on the port instance:

```ts
export default adapter<IConfig>(api => ({
    async start(this: Adapter<IConfig, AdapterContext>) {
        this.metrics?.gauge('connections').set(0);
        return super.start();
    },
    connect(this: Adapter<IConfig, AdapterContext>, stream: Socket) {
        this.metrics?.gauge('connections').inc(1);
        // ...
    },
}));
```

The facade turns the port's `r`/`a`/`t` labels into every series once, so a call site names only
what changed. Record custom method labels with `m`, and use `*` for the aggregate beside real
values.

A transport that sees its own bytes outside a packed loop increments the predefined counter itself:

```ts
this.metrics?.bytes.inc(count, {o: 'in'});
```

The port constructor receives `this.metrics` only when the process has metrics enabled; every call
is optional-chained. A metric beyond `maxSeries` is recorded under `m="other"` and counted in the
registry's `dropped` snapshot.

## Worked responses

`GET /metrics` returns `text/plain; version=0.0.4` and the `x-blong-metrics-seq` header:

```text
# HELP blong_calls_total Calls answered by adapters.
# TYPE blong_calls_total counter
blong_calls_total{r="demo",a="demo.http",t="http",m="*"} 2
# HELP blong_latency_seconds Call latency in seconds.
# TYPE blong_latency_seconds summary
blong_latency_seconds_sum{r="demo",a="demo.http",t="http",m="*"} 0.25
blong_latency_seconds_count{r="demo",a="demo.http",t="http",m="*"} 2
blong_latency_seconds_min{r="demo",a="demo.http",t="http",m="*"} 0.1
blong_latency_seconds_max{r="demo",a="demo.http",t="http",m="*"} 0.15
```

`GET /metrics?delta=1` emits only the series that changed since the previous render, with their
metadata. It is a single-consumer mode; Prometheus scrapes should use the full endpoint.

`GET /metrics/history` returns JSON with the capture interval, the ring descriptors and one entry
per series:

```json
{
    "capture": {"intervalMs": 10000},
    "rings": [{"name": "minute", "every": 6, "points": 60, "intervalMs": 60000}],
    "series": [
        {
            "key": "calls:r=\"demo\",a=\"demo.http\",t=\"http\",m=\"*\"",
            "name": "calls",
            "kind": "counter",
            "labels": {"r": "demo", "a": "demo.http", "t": "http", "m": "*"},
            "rings": {
                "minute": [
                    {
                        "at": 1767225600000,
                        "samples": 6,
                        "count": 6,
                        "min": 0,
                        "max": 3,
                        "sum": 8,
                        "rate": 0.13333333333333333
                    }
                ]
            }
        }
    ]
}
```

Rings are kept for the `*` series by default; set `ringPerMethod: true` to keep per-method rings.
