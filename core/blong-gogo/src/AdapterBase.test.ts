import t from 'tap';
import {adapterMetrics, createMetricsRegistry} from '@feasibleone/lukaot';
import adapterFactory, {AdapterBase} from './AdapterBase.ts';

const notConnectedMessage = (adapter: string) =>
    `Adapter ${adapter} is not connected: connect() was not called (call it in start(), or when a connection arrives)`;

function apiWith(start?: (this: AdapterBase<unknown, never>) => unknown) {
    return {
        adapter: () => undefined,
        utError: {
            register: () => ({
                'adapter.notConnected': ({params}: {params: {adapter: string}}) =>
                    new Error(notConnectedMessage(params.adapter)),
            }),
        },
        handlers: () => (start ? {start} : {}),
        register: () => undefined,
        subscribe: () => undefined,
        dispatch: () => true,
        methodId: (method: string) => method,
        getPath: (method: string) => method,
        attachHandlers: async () => undefined,
        attach: async () => undefined,
        createLog: () => undefined,
        attachCheckpoint: () => undefined,
        render: (what: object[] | object) =>
            Object.assign({}, ...(Array.isArray(what) ? what : [what])),
        platform: {},
        registry: {objectSchema: {}, thunks: new Map()},
        remote: {},
        rpc: {},
        local: {},
        type: {},
        schema: {},
    };
}

async function portWith(start?: (this: AdapterBase<unknown, never>) => unknown) {
    const port = await adapterFactory(apiWith(start) as never, 'demo.adapter');
    port.config = {id: 'demo.adapter', pkg: {version: '1.0.0'}} as never;
    return port;
}

t.test('a port that omits connect fails its start with an actionable error', async t => {
    const port = await portWith();

    await t.rejects(port.start(), {message: notConnectedMessage('demo.adapter')});
});

t.test('connect may be called after the base start finishes', async t => {
    const port = await portWith(async function (this: AdapterBase<unknown, never>) {
        await AdapterBase.prototype.start.call(this);
        this.connect();
    });

    await t.resolves(port.start());
});

t.test('a port that installs its loop on a connection passes the start guard', async t => {
    const port = await portWith(async function (this: AdapterBase<unknown, never>) {
        this.connectDeferred();
        await AdapterBase.prototype.start.call(this);
    });

    await t.resolves(port.start());
});

t.test('a request before the loop exists reports the missing connect', async t => {
    const port = await portWith(async function (this: AdapterBase<unknown, never>) {
        this.connectDeferred();
        await AdapterBase.prototype.start.call(this);
    });
    await port.start();

    await t.rejects(port.request!(), {message: notConnectedMessage('demo.adapter')});
    await t.rejects(port.publish!(), {message: notConnectedMessage('demo.adapter')});
});


function metricsHarness() {
    const registry = createMetricsRegistry({prefix: 'blong'});
    const facade = adapterMetrics(registry, {
        realm: 'demo',
        adapter: 'demo.adapter',
        type: 'http',
    });
    const base = {r: 'demo', a: 'demo.adapter', t: 'http'};
    return {
        registry,
        base,
        metrics: {enabled: true, forAdapter: () => facade} as never,
    };
}

function apiWithMetrics(metrics: unknown) {
    return {...apiWith(), metrics};
}

t.test('handle counts calls, latency and in-flight, and recovers after a thrower', async t => {
    const {registry, base, metrics} = metricsHarness();
    const port = await adapterFactory(
        apiWithMetrics(metrics) as never,
        'demo.adapter',
    );
    await port.init({id: 'demo.adapter', type: 'http', pkg: {version: '1.0.0'}});
    port.imported.exec = (() => 'ok') as never;

    await port.handle!({}, {method: 'exec', mtid: 'request'} as never);
    t.equal(registry.counter('calls').read({...base, m: 'exec'}).value, 1);
    t.equal(registry.counter('calls').read({...base, m: '*'}).value, 1);
    t.equal(registry.latency('latency').read({...base, m: 'exec'}).count, 1);
    t.equal(registry.latency('latency').read({...base, m: '*'}).count, 1);
    t.equal(registry.gauge('in_flight').read({...base, m: 'exec'}).value, 0);
    t.equal(registry.gauge('in_flight').read({...base, m: '*'}).value, 0);

    port.imported.exec = (() => {
        throw new Error('boom');
    }) as never;
    await t.rejects(
        port.handle!({}, {method: 'exec', mtid: 'request'} as never),
        /boom/,
    );
    t.equal(
        registry.gauge('in_flight').read({...base, m: 'exec'}).value,
        0,
        'a thrower still decrements in_flight',
    );
    t.equal(registry.gauge('in_flight').read({...base, m: '*'}).value, 0);
    t.end();
});

t.test('error counts by method and type with star aggregates', async t => {
    const {registry, base, metrics} = metricsHarness();
    const port = await adapterFactory(
        apiWithMetrics(metrics) as never,
        'demo.adapter',
    );
    await port.init({id: 'demo.adapter', type: 'http', pkg: {version: '1.0.0'}});
    const failure = Object.assign(new Error('failed'), {type: 'demo.failure'});
    port.error(failure as never, {method: 'demo.find'} as never);
    t.equal(
        registry.counter('errors').read({...base, m: 'demo.find', e: 'demo.failure'}).value,
        1,
    );
    t.equal(
        registry.counter('errors').read({...base, m: 'demo.find', e: '*'}).value,
        1,
    );
    t.equal(
        registry.counter('errors').read({...base, m: '*', e: '*'}).value,
        1,
    );
    t.end();
});

t.test('bytes hooks count both directions under the method aggregate', async t => {
    const {registry, base, metrics} = metricsHarness();
    const port = await adapterFactory(
        apiWithMetrics(metrics) as never,
        'demo.adapter',
    );
    await port.init({id: 'demo.adapter', type: 'http', pkg: {version: '1.0.0'}});
    port.bytesSent?.(10);
    port.bytesReceived?.(4);
    t.equal(
        registry.counter('bytes').read({...base, m: '*', o: 'out'}).value,
        10,
    );
    t.equal(
        registry.counter('bytes').read({...base, m: '*', o: 'in'}).value,
        4,
    );
    t.end();
});
