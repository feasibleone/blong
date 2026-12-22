import {test} from 'tap';

import loadDefinition from './load.ts';

type LoadApi = (
    config: object,
    pattern: RegExp | string,
    source: string,
) => Promise<Record<string, unknown>>;

const makeLoad = (bundles: Record<string, unknown>, seen: unknown[]) => {
    const definition = loadDefinition as unknown as (api: {
        lib: {request: (props: unknown) => unknown};
        apiSchema: {loadApi: (locations: unknown, source: string) => Promise<unknown>};
    }) => LoadApi;
    return definition({
        lib: {
            request: props => {
                seen.push(props);
                return (params: unknown) => ({props, params});
            },
        },
        apiSchema: {
            loadApi: async (locations: unknown) =>
                bundles[String(locations)] ?? bundles.default,
        },
    });
};

test('a swagger bundle builds handlers from http verbs with an operation id', async t => {
    const seen: unknown[] = [];
    const load = makeLoad(
        {
            default: {
                swagger: '2.0',
                schemes: ['https'],
                host: 'api.test',
                basePath: '/v2',
                paths: {
                    '/pets/{petId}': {
                        parameters: [{name: 'petId', in: 'path'}],
                        get: {
                            operationId: 'petGet',
                            parameters: [{name: 'expand', in: 'query'}],
                            requestBody: {
                                content: {
                                    'application/json': {schema: {type: 'object'}},
                                },
                            },
                            responses: {
                                '200': {
                                    content: {
                                        'application/json': {schema: {type: 'object'}},
                                    },
                                },
                            },
                        },
                        post: {
                            'x-blong-method': 'petAdd',
                            responses: {
                                '200': {content: {'text/plain': {schema: {type: 'string'}}}},
                                '404': {content: {'application/json': {schema: {type: 'object'}}}},
                            },
                        },
                        head: {responses: {}},
                        options: {responses: {}},
                        delete: {responses: {}},
                    },
                },
            },
        },
        seen,
    );
    const handlers = await load({demo: 'bundle'}, /./, '/tmp');
    t.same(Object.keys(handlers).sort(), ['demopetadd', 'demopetget'], 'only named verbs become handlers');
    const get = seen[0] as {
        method: string;
        url: string;
        responseType: string;
        schemas: Array<{name?: string}>;
    };
    t.equal(get.method, 'get');
    t.equal(get.url, 'https://api.test/v2/pets/{petId}');
    t.equal(get.responseType, 'json', 'one JSON content type selects json');
    t.ok(get.schemas.some(schema => schema.name === 'body'), 'requestBody schema is added');
    t.equal(get.schemas.length, 3, 'path, query and body schemas are collected');
    const post = seen[1] as {responseType: string; url: string};
    t.equal(post.responseType, 'json', 'mixed response types fall back to json');
    t.equal(post.url, 'https://api.test/v2/pets/{petId}');
});

test('an openapi bundle resolves servers and string patterns', async t => {
    const seen: unknown[] = [];
    const load = makeLoad(
        {
            default: {
                openapi: '3.0.0',
                servers: [{url: 'https://doc.test/api'}],
                paths: {
                    '/items': {
                        get: {
                            operationId: 'itemList',
                            servers: [{url: '/v3'}],
                            responses: {
                                '200': {content: {'text/plain': {schema: {type: 'string'}}}},
                            },
                        },
                        put: {
                            operationId: 'itemEdit',
                            servers: [{url: 'https://other.test'}],
                            responses: {},
                        },
                    },
                },
            },
        },
        seen,
    );
    const handlers = await load({demo: 'bundle'}, 'list', '/tmp');
    t.same(Object.keys(handlers), ['demoitemlist'], 'string pattern includes matching names only');
    const get = seen[0] as {url: string; responseType: string};
    t.equal(get.url, 'https://doc.test/api/v3/items', 'relative operation server joins doc server');
    t.equal(get.responseType, 'text', 'text/plain alone selects text');

    const all = await load({demo: 'bundle'}, /./, '/tmp');
    t.ok('demoitemedit' in all, 'RegExp pattern admits all named operations');
    t.equal(
        (seen[seen.length - 1] as {method?: string}).method,
        'put',
        'the HTTP verb travels on the descriptor',
    );
});
