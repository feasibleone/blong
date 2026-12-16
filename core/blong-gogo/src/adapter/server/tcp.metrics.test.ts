import {test} from 'tap';
import net from 'node:net';

import {adapterMetrics, createMetricsRegistry} from '@feasibleone/lukaot';

import adapterFactory from '../../AdapterBase.ts';
import tcpFactory from './tcp.ts';

class JsonCodec {
    public encode(data: unknown, $meta: unknown): Buffer {
        return Buffer.from(JSON.stringify({data, method: ($meta as {method?: string})?.method}));
    }
    public decode(buffer: Buffer): unknown {
        return JSON.parse(buffer.toString());
    }
    public frameBuilder({data}: {data: Buffer}): Buffer {
        const header = Buffer.alloc(4);
        header.writeUInt32BE(data.length);
        return Buffer.concat([header, data]);
    }
    public frameReducer(buffer: Buffer): false | {data: Buffer; rest: Buffer} {
        if (buffer.length < 4) return false;
        const size = buffer.readUInt32BE(0);
        if (buffer.length < size + 4) return false;
        return {data: buffer.subarray(4, 4 + size), rest: buffer.subarray(4 + size)};
    }
}

function apiWith(metrics: unknown, handlers: unknown) {
    return {
        adapter: () => undefined,
        utError: {
            register: () =>
                new Proxy(
                    {},
                    {
                        get: (_target, key) => (params?: unknown) => {
                            const error = new Error(String(key)) as Error & {
                                type: string;
                                params?: unknown;
                            };
                            error.type = String(key);
                            error.params = params;
                            return error;
                        },
                    },
                ),
        },
        handlers,
        register: () => undefined,
        subscribe: () => undefined,
        dispatch: () => [{ok: true}, {mtid: 'response'}],
        methodId: (method: string) => method,
        getPath: (method: string) => method,
        attachHandlers: async (target: {imported?: object}) => {
            target.imported = {};
            Object.setPrototypeOf(target.imported, target);
            return target;
        },
        attach: async () => undefined,
        attachCheckpoint: () => undefined,
        createLog: () => ({
            info: () => undefined,
            debug: () => undefined,
            warn: () => undefined,
            error: () => undefined,
        }),
        render: (what: object[] | object) =>
            Object.assign({}, ...(Array.isArray(what) ? what : [what])),
        platform: {},
        registry: {objectSchema: {}, thunks: new Map()},
        remote: {},
        rpc: {},
        local: {},
        type: {},
        schema: {},
        metrics,
    };
}

async function makePort(metrics: unknown, config: object) {
    const port = await adapterFactory(
        apiWith(metrics, tcpFactory) as never,
        'demo.tcp',
        ['default'],
    );
    await port.init({id: 'demo.tcp', type: 'tcp', pkg: {version: '1.0.0'}, ...config});
    return port;
}

function harness(type = 'tcp') {
    const registry = createMetricsRegistry({prefix: 'blong'});
    const facade = adapterMetrics(registry, {
        realm: 'demo',
        adapter: 'demo.tcp',
        type,
    });
    return {
        registry,
        base: {r: 'demo', a: 'demo.tcp', t: type},
        metrics: {enabled: true, forAdapter: () => facade},
    };
}

async function freePort(): Promise<number> {
    const server = net.createServer();
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as net.AddressInfo;
    const port = address.port;
    await new Promise<void>(resolve => server.close(() => resolve()));
    return port;
}

async function waitFor(check: () => boolean, timeoutMs = 2000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (!check()) {
        if (Date.now() > deadline) throw new Error('timed out waiting for condition');
        await new Promise(resolve => setTimeout(resolve, 10));
    }
}

test('the tcp adapter connection gauge follows connects and disconnects', async t => {
    const {registry, base, metrics} = harness();
    const port = await makePort(metrics, {
        logLevel: 'silent',
        listen: true,
        port: await freePort(),
        format: {size: null, codec: null, id: null, sizeAdjust: 0, prefix: ''},
    });
    await port.start();
    try {
        const portNumber = (port.config as unknown as {port: number}).port;
        const read = () => registry.gauge('connections').read(base).value;
        await waitFor(() => read() === 0);
        const first = net.connect({host: '127.0.0.1', port: portNumber});
        const second = net.connect({host: '127.0.0.1', port: portNumber});
        await waitFor(() => read() === 2);
        t.equal(read(), 2, 'two live sockets are reported');
        first.destroy();
        await waitFor(() => read() === 1);
        t.equal(read(), 1, 'disconnecting one leaves one');
        second.destroy();
        await waitFor(() => read() === 0);
        t.equal(read(), 0, 'and no socket is reported when both are gone');
    } finally {
        await port.stop();
    }
    t.end();
});

test('the tcp adapter byte counters move in both directions over a socket', async t => {
    const {registry, base, metrics} = harness();
    const echo = net.createServer(socket => {
        let answered = false;
        socket.on('data', data => {
            if (answered) return;
            answered = true;
            socket.write(data);
        });
    });
    await new Promise<void>(resolve => echo.listen(0, '127.0.0.1', resolve));
    const echoPort = (echo.address() as net.AddressInfo).port;
    const port = await makePort(metrics, {
        logLevel: 'silent',
        listen: false,
        host: '127.0.0.1',
        port: echoPort,
        format: {size: null, codec: JsonCodec, id: null, sizeAdjust: 0, prefix: ''},
    });
    let sent = 0;
    let received = 0;
    port.msgSent = (count: number) => {
        sent += count;
    };
    port.msgReceived = (count: number) => {
        received += count;
    };
    await port.start();
    try {
        await waitFor(() => Boolean((port as unknown as {_portLoop?: unknown})._portLoop));
        void port
            .request!(
                {hello: 'world'},
                {
                    method: 'demo.ping',
                    mtid: 'request',
                    forward: {'x-b3-traceid': 'trace', 'x-ut-stack': ''},
                },
            )
            .catch(() => undefined);
        const bytes = (direction: 'in' | 'out') => () =>
            registry
                .counter('bytes')
                .read({...base, m: '*', o: direction}).value;
        await waitFor(() => bytes('out')() > 0 && bytes('in')() > 0);
        t.ok(bytes('out')() > 0, 'bytes out are counted by the loop');
        t.ok(bytes('in')() > 0, 'bytes in are counted by the loop');
        t.ok(sent > 0, 'msgSent reported the packet');
        t.ok(received > 0, 'msgReceived reported the packet');
    } finally {
        await port.stop();
        await new Promise<void>(resolve => echo.close(() => resolve()));
    }
    t.end();
});
