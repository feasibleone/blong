import t from 'tap';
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
