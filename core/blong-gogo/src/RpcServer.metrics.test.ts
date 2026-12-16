import {test} from 'tap';

import LukaotLog from './LukaotLog.ts';
import Metrics from './Metrics.ts';
import RpcServer from './RpcServer.ts';

test('the RPC server serves /metrics and /metrics/history', async t => {
    const log = new LukaotLog({level: 'silent', writer: {write: () => undefined}});
    const metrics = new Metrics(
        {
            enabled: true,
            prefix: 'blong',
            capture: {intervalMs: 1000},
            ring: {minute: {every: 2, points: 3}},
        },
        {log},
    );
    await metrics.init();
    const calls = metrics.forAdapter({
        realm: 'demo',
        adapter: 'demo.http',
        type: 'http',
    })!.calls;
    calls.inc(2, {m: 'demo.find'});
    calls.inc(1, {m: '*'});
    metrics.registry!.capture();
    calls.inc(1, {m: '*'});
    metrics.registry!.capture();
    const extra = metrics.forAdapter({
        realm: 'demo',
        adapter: 'demo.extra',
        type: 'http',
    })!;
    for (let i = 0; i < 12; i += 1) extra.calls.inc(i + 1, {m: `m${i}`});

    const server = new RpcServer({port: 0, host: '127.0.0.1'}, {log, metrics});
    await server.start();
    try {
        const address = (server.info() as {address: {port: number}}).address;
        const base = `http://127.0.0.1:${address.port}`;
        await fetch(`${base}/metrics/history`);
        const first = await fetch(`${base}/metrics`);
        t.equal(first.status, 200);
        t.match(
            first.headers.get('content-type') ?? '',
            /text\/plain; version=0\.0\.4/,
            'the scrape answers the Prometheus text content type',
        );
        t.ok(first.headers.get('x-blong-metrics-seq'), 'the sequence header is present');
        const full = await first.text();
        t.match(full, /# TYPE blong_calls_total counter/);
        t.match(full, /# TYPE blong_requests_total counter/);
        t.match(full, /# TYPE blong_request_latency_seconds summary/);
        t.match(full, /# TYPE blong_request_in_flight gauge/);

        const second = await fetch(`${base}/metrics?delta=1`);
        t.equal(second.status, 200);
        const delta = await second.text();
        t.ok(delta.length < full.length, 'the delta response is shorter than the full one');

        const historyResponse = await fetch(`${base}/metrics/history`);
        t.equal(historyResponse.status, 200);
        t.match(historyResponse.headers.get('content-type') ?? '', /application\/json/);
        const history = (await historyResponse.json()) as {
            capture?: {intervalMs?: number};
            rings?: Array<{name?: string; every?: number; points?: number; intervalMs?: number}>;
            series?: Array<{name?: string; rings?: Record<string, unknown[]>}>;
        };
        t.equal(history.capture?.intervalMs, 1000);
        t.same(history.rings?.[0], {
            name: 'minute',
            every: 2,
            points: 3,
            intervalMs: 2000,
        });
        const callHistory = history.series?.find(item => item.name === 'calls');
        t.ok(callHistory, 'history carries one entry per series');
        t.ok(
            (callHistory?.rings?.minute?.length ?? 0) > 0,
            'and a closed slot per ring',
        );
    } finally {
        await server.stop();
        await metrics.stop();
    }
    t.end();
});
