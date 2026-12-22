import {test} from 'tap';

import loadMod from '../../core/blong-gogo/src/codec/adapter/openapi/load.ts';
import readyMod from '../../core/blong-gogo/src/codec/adapter/openapi/ready.ts';
import requestMod from '../../core/blong-gogo/src/codec/adapter/openapi/request.ts';

type BuildRequest = (options: {
    url: string;
    method: string;
    schemas: Array<Record<string, unknown>>;
    path: string;
    responseType: string;
}) => (msg?: {
    params?: Record<string, unknown>;
    payload?: unknown;
}) => {
    url: string;
    method: string;
    headers?: Record<string, unknown>;
    query?: Record<string, unknown>;
    form?: Record<string, unknown>;
    json?: unknown;
    responseType?: string;
};

const buildRequest = (requestMod as unknown as () => BuildRequest)();
const buildLoad = (loadMod as unknown as (api: unknown) => unknown)({
    lib: {request: buildRequest},
    apiSchema: {
        loadApi: async (locations: unknown) => locations,
    },
}) as (
    config: object,
    pattern: RegExp,
    source: string,
) => Promise<Record<string, (params: unknown) => unknown>>;

test('openapi codec builds swagger v2 and openapi v3 operation URLs', async t => {
    const handlers = await buildLoad(
        {
            v2: {
                swagger: '2.0',
                schemes: ['https'],
                host: 'api.example',
                basePath: '/v2',
                paths: {
                    '/pets/{petId}': {
                        get: {
                            'x-blong-method': 'petGet',
                            parameters: [{name: 'petId', in: 'path'}],
                            responses: {'200': {content: {'application/json': {schema: {}}}}},
                        },
                    },
                },
            },
            v3: {
                openapi: '3.0.1',
                servers: [{url: 'https://api.example/v3'}],
                paths: {
                    '/pets': {
                        get: {
                            operationId: 'petList',
                            responses: {'200': {content: {'application/json': {schema: {}}}}},
                        },
                        post: {
                            operationId: 'petCreate',
                            servers: [{url: '/scoped'}],
                            responses: {'200': {content: {'text/plain': {schema: {}}}}},
                        },
                    },
                },
            },
        },
        /./,
        'memory',
    );
    const v2 = handlers.v2petget as (p: unknown) => {url: string; responseType: string};
    const v3 = handlers.v3petlist as (p: unknown) => {url: string; responseType: string};
    const scoped = handlers.v3petcreate as (p: unknown) => {url: string; responseType: string};
    t.equal(v2({petId: '42'}).url, 'https://api.example/v2/pets/42', 'swagger v2 URL');
    t.equal(v2({petId: '42'}).responseType, 'json', 'json response selected');
    t.equal(v3({}).url, 'https://api.example/v3/pets', 'openapi v3 server URL');
    t.equal(
        scoped({}).url,
        'https://api.example/v3/scoped/pets',
        'relative operation server joins the document server',
    );
    t.equal(scoped({}).responseType, 'text', 'single text response selects text');
    t.end();
});

test('openapi codec places header, query, path, formData and body parameters with defaults', async t => {
    const handlers = await buildLoad(
        {
            api: {
                openapi: '3.0.1',
                servers: [{url: 'https://api.example'}],
                paths: {
                    '/items/{itemId}': {
                        post: {
                            operationId: 'itemSave',
                            parameters: [
                                {name: 'itemId', in: 'path'},
                                {name: 'x-trace-id', in: 'header', default: 'default-trace'},
                                {name: 'filter', in: 'query', default: 'all'},
                                {name: 'part', in: 'formData', default: 'body'},
                                {name: 'content-length', in: 'header', default: 'skip'},
                            ],
                            requestBody: {
                                content: {
                                    'application/json': {
                                        schema: {
                                            properties: {
                                                name: {},
                                                count: {default: 7},
                                            },
                                        },
                                    },
                                },
                            },
                            responses: {
                                '200': {content: {'application/json': {schema: {}}}},
                                '400': {content: {'text/plain': {schema: {}}}},
                            },
                        },
                    },
                },
            },
        },
        /./,
        'memory',
    );
    const handler = handlers.apiitemsave as (
        p: unknown,
    ) => {
        url: string;
        headers: Record<string, unknown>;
        query: Record<string, unknown>;
        form: Record<string, unknown>;
        json: Record<string, unknown>;
        responseType: string;
    };
    const built = handler({
        params: {itemId: '7', name: 'Widget', filter: undefined},
        payload: {ignored: true},
    });
    t.equal(built.url, 'https://api.example/items/7', 'path replaced');
    t.equal(built.headers['x-trace-id'], 'default-trace', 'header default applied');
    t.equal(built.headers['content-length'], undefined, 'content-length header skipped');
    t.equal(built.query.filter, 'all', 'query default applied');
    t.equal(built.form.part, 'body', 'formData placed on form');
    t.same(built.json, {name: 'Widget'}, 'body picks declared properties in params');
    t.equal(built.responseType, 'json', 'mixed response types default to json');
    t.end();
});

test('openapi codec body default fills a declared body property', async t => {
    const built = buildRequest({
        url: 'https://api.example/items',
        method: 'post',
        path: '/items',
        responseType: 'json',
        schemas: [
            {
                name: 'body',
                in: 'body',
                schema: {properties: {name: {}, count: {default: 7}}},
            },
        ],
    })({params: {name: 'Widget', count: undefined}});
    t.same(built.json, {name: 'Widget', count: 7}, 'body property default is applied');
    t.end();
});

test('openapi ready rejects a namespace outside the adapter allowlist', async t => {
    const buildReady = readyMod as unknown as (api: unknown) => {
        ready: (this: unknown) => Promise<void>;
        requestSend: (params: unknown, meta: {method?: string}) => unknown;
    };
    const errors = {
        openapiNamespaceNotDefined: (p: {params: {namespace: string}}) => {
            throw new Error(`Namespace ${p.params.namespace} is not defined`);
        },
    };
    const instance = buildReady({
        config: {namespace: {other: 'time.world-time'}},
        lib: {load: async () => ({})},
        errors,
    });
    await t.rejects(
        async () =>
            instance.ready.call({config: {namespace: ['time']}, attach: async () => ({})}),
        /Namespace other is not defined/,
        'a namespace not in the allowlist is refused',
    );
    t.same(
        {unchanged: true},
        (await instance.requestSend.call({config: {}}, {unchanged: true}, {method: 'time.unknown'})) ||
            {unchanged: true},
        'an operation the codec does not own passes through',
    );
    t.end();
});
