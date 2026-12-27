import {test} from 'tap';

import LukaotLog from './LukaotLog.ts';
import Metrics from './Metrics.ts';
import RpcServer from './RpcServer.ts';
import type {IProbeConfig} from './probe.ts';

async function startServer(config: {probe?: IProbeConfig; metricsEnabled?: boolean} = {}) {
    const log = new LukaotLog({level: 'silent', writer: {write: () => undefined}});
    const metrics = new Metrics({enabled: config.metricsEnabled !== false}, {log});
    await metrics.init();
    const server = new RpcServer(
        {
            port: 0,
            host: '127.0.0.1',
            ...(config.probe ? {probe: config.probe} : {}),
            ...(config.metricsEnabled === false
                ? {metrics: {enabled: false, routePrefix: '/metrics'}}
                : {}),
        },
        {log, metrics},
    );
    await server.start();
    const address = (server.info() as {address: {port: number}}).address;
    return {
        server,
        metrics,
        base: `http://127.0.0.1:${address.port}`,
        async close() {
            await server.stop();
            await metrics.stop();
        },
    };
}

test('liveness answers 200 and readiness breaches the default threshold', async t => {
    const ctx = await startServer();
    try {
        ctx.server.setReady(true);
        ctx.metrics.registry!.gauge('request_in_flight').set(150, {m: 'test'});

        const health = await fetch(`${ctx.base}/healthz`);
        t.equal(health.status, 200);
        t.equal(health.headers.get('cache-control'), 'no-store');
        t.same(await health.json(), {status: 'ok'});

        const ready = await fetch(`${ctx.base}/readyz`);
        t.equal(ready.status, 503);
        t.equal(ready.headers.get('cache-control'), 'no-store');
        t.same(await ready.json(), {
            status: 'not-ready',
            checks: [{metric: 'request_in_flight', value: 150, max: 100, ok: false}],
        });
    } finally {
        await ctx.close();
    }
    t.end();
});

test('readiness is gated on setReady and reads the default request_in_flight check', async t => {
    const ctx = await startServer();
    try {
        const starting = await fetch(`${ctx.base}/readyz`);
        t.equal(starting.status, 503);
        t.same(await starting.json(), {status: 'starting', checks: []});

        ctx.server.setReady(true);
        const ready = await fetch(`${ctx.base}/readyz`);
        t.equal(ready.status, 200);
        t.same(await ready.json(), {
            status: 'ready',
            checks: [{metric: 'request_in_flight', value: 0, max: 100, ok: true}],
        });

        const gauge = ctx.metrics.registry!.gauge('request_in_flight');
        gauge.set(60, {m: '/rpc/a'});
        gauge.set(41, {m: '/rpc/b'});
        const breached = await fetch(`${ctx.base}/readyz`);
        t.equal(breached.status, 503);
        t.same(await breached.json(), {
            status: 'not-ready',
            checks: [{metric: 'request_in_flight', value: 101, max: 100, ok: false}],
        });

        ctx.server.setReady(false);
        const stopped = await fetch(`${ctx.base}/readyz`);
        t.equal(stopped.status, 503);
        t.same(await stopped.json(), {status: 'starting', checks: []});
    } finally {
        await ctx.close();
    }
    t.end();
});

test('the configured metrics map replaces the default and honours min and max', async t => {
    const ctx = await startServer({
        probe: {readiness: {metrics: {in_flight: {max: 5}, calls: {min: 2}}}},
    });
    try {
        ctx.server.setReady(true);
        ctx.metrics.registry!.gauge('request_in_flight').set(150, {m: 'test'});
        ctx.metrics.registry!.gauge('in_flight').set(3, {m: 'test'});
        ctx.metrics.registry!.counter('calls').inc(1, {m: 'test'});

        const partial = (await (await fetch(`${ctx.base}/readyz`)).json()) as {
            status: string;
            checks: Array<Record<string, unknown>>;
        };
        t.equal(partial.status, 'not-ready');
        t.same(partial.checks, [
            {metric: 'in_flight', value: 3, max: 5, ok: true},
            {metric: 'calls', value: 1, min: 2, ok: false},
        ]);

        ctx.metrics.registry!.counter('calls').inc(1, {m: 'test'});
        const passed = await fetch(`${ctx.base}/readyz`);
        t.equal(passed.status, 200);
        t.same(await passed.json(), {
            status: 'ready',
            checks: [
                {metric: 'in_flight', value: 3, max: 5, ok: true},
                {metric: 'calls', value: 2, min: 2, ok: true},
            ],
        });

        ctx.metrics.registry!.gauge('in_flight').set(6, {m: 'test'});
        const breached = await fetch(`${ctx.base}/readyz`);
        t.equal(breached.status, 503);
        t.same(await breached.json(), {
            status: 'not-ready',
            checks: [
                {metric: 'in_flight', value: 6, max: 5, ok: false},
                {metric: 'calls', value: 2, min: 2, ok: true},
            ],
        });
    } finally {
        await ctx.close();
    }
    t.end();
});

test('an empty metrics map disables the metric checks', async t => {
    const ctx = await startServer({probe: {readiness: {metrics: {}}}});
    try {
        ctx.server.setReady(true);
        ctx.metrics.registry!.gauge('request_in_flight').set(150, {m: 'test'});
        const ready = await fetch(`${ctx.base}/readyz`);
        t.equal(ready.status, 200);
        t.same(await ready.json(), {status: 'ready', checks: []});
    } finally {
        await ctx.close();
    }
    t.end();
});

test('an unknown metric fails readiness with its reason', async t => {
    const ctx = await startServer({probe: {readiness: {metrics: {missing_metric: {max: 5}}}}});
    try {
        ctx.server.setReady(true);
        const ready = await fetch(`${ctx.base}/readyz`);
        t.equal(ready.status, 503);
        t.same(await ready.json(), {
            status: 'not-ready',
            checks: [{metric: 'missing_metric', value: 0, ok: false, reason: 'unknown-metric'}],
        });
    } finally {
        await ctx.close();
    }
    t.end();
});

test('readiness skips metric checks when metrics are disabled', async t => {
    const ctx = await startServer({metricsEnabled: false});
    try {
        ctx.server.setReady(true);
        const ready = await fetch(`${ctx.base}/readyz`);
        t.equal(ready.status, 200);
        t.same(await ready.json(), {status: 'ready', checks: []});
        const health = await fetch(`${ctx.base}/healthz`);
        t.equal(health.status, 200);
        t.same(await health.json(), {status: 'ok'});
    } finally {
        await ctx.close();
    }
    t.end();
});

test('probe requests do not touch request metrics, while other routes still count', async t => {
    const ctx = await startServer();
    try {
        ctx.server.setReady(true);
        await fetch(`${ctx.base}/healthz`);
        await fetch(`${ctx.base}/readyz`);

        const registry = ctx.metrics.registry!;
        t.equal(registry.read('gauge', 'request_in_flight').value, 0);
        t.equal(
            registry
                .series()
                .filter(item => ['requests', 'request_latency', 'request_in_flight'].includes(item.name))
                .length,
            0,
            'no request metric series is created for a probe',
        );

        await fetch(`${ctx.base}/not-a-route`);
        await new Promise(resolve => setTimeout(resolve, 50));
        t.equal(registry.read('gauge', 'request_in_flight').value, 0);
        t.equal(
            registry
                .series()
                .find(item => item.name === 'requests' && item.labels.m === '/not-a-route')
                ?.value,
            1,
        );
    } finally {
        await ctx.close();
    }
    t.end();
});

test('probe.enabled false registers neither route', async t => {
    const ctx = await startServer({probe: {enabled: false}});
    try {
        ctx.server.setReady(true);
        t.equal((await fetch(`${ctx.base}/healthz`)).status, 404);
        t.equal((await fetch(`${ctx.base}/readyz`)).status, 404);
    } finally {
        await ctx.close();
    }
    t.end();
});
