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
