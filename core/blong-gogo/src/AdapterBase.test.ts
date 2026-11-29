import t from 'tap';
import adapterFactory, {AdapterBase} from './AdapterBase.ts';

function apiWith(start?: (this: AdapterBase<unknown, never>) => unknown) {
    return {
        adapter: () => undefined,
        utError: {
            register: () => ({
                'adapter.notConnected': ({params}: {params: {adapter: string}}) =>
                    new Error(`Adapter ${params.adapter} did not call connect() during start()`),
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

    await t.rejects(port.start(), {
        message: 'Adapter demo.adapter did not call connect() during start()',
    });
});

t.test('connect may be called after the base start finishes', async t => {
    const port = await portWith(async function (this: AdapterBase<unknown, never>) {
        await AdapterBase.prototype.start.call(this);
        this.connect();
    });

    await t.resolves(port.start());
});
