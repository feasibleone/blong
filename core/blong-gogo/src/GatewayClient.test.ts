import {createServer, type Server} from 'node:http';
import {test} from 'tap';

import GatewayClientImpl from './GatewayClient.ts';

const registered: Record<string, string> = {};

const errors = {
    register: (map: Record<string, string>) => {
        for (const [key, message] of Object.entries(map)) registered[key] = message;
        return new Proxy(
            {},
            {
                get: (_target, key) => (params?: {params?: object}) =>
                    Object.assign(new Error(String(key)), params),
            },
        );
    },
};

class Probe extends GatewayClientImpl {
    public send(...params: unknown[]): Promise<unknown> {
        return (this as unknown as {
            sender: () => (...args: unknown[]) => Promise<unknown>;
        }).sender()(...params);
    }
}

const startServer = async (
    answer: (request: {url?: string; method?: string; body: unknown}) => {
        status: number;
        body: unknown;
    },
): Promise<{url: string; server: Server; seen: Array<{method?: string; body: unknown}>}> => {
    const seen: Array<{method?: string; body: unknown}> = [];
    const server = createServer(async (request, response) => {
        let raw = '';
        for await (const chunk of request) raw += chunk;
        const body = raw ? JSON.parse(raw) : undefined;
        seen.push({method: request.method, body});
        const result = answer({url: request.url, method: request.method, body});
        response.statusCode = result.status;
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify(result.body));
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    return {url: `http://127.0.0.1:${port}/rpc`, server, seen};
};

const build = (url: string) =>
    new Probe(
        {url, debug: true, latency: 25},
        {
            log: {logger: () => ({})} as never,
            error: errors as never,
            local: {get: () => undefined, register: () => undefined} as never,
            platform: {
                timing: {now: () => [1, 0], spare: () => 777},
            } as never,
        },
    );

test('GatewayClient sends JSON-RPC and decorates a service.get answer', async t => {
    const {url, server, seen} = await startServer(() => ({
        status: 200,
        body: {jsonrpc: '2.0', id: 1, result: {ok: true}},
    }));
    t.teardown(() => new Promise<void>(resolve => server.close(() => resolve())));
    const client = build(url);
    const result = (await client.send(
        {query: 'value'},
        {
            method: 'demo.service.get',
            mtid: 'request',
            timeout: [1, 500],
            headers: {'x-test': 'yes'},
            forward: {},
        },
    )) as {ok?: boolean; protocol?: string; hostname?: string; port?: string; path?: string};
    t.equal(result.ok, true, 'the result is returned');
    t.equal(result.protocol, 'http:', 'service.get carries the transport protocol');
    t.equal(result.hostname, '127.0.0.1', 'and the host it reached');
    t.equal(result.path, '/demo/service/get', 'and the path the method resolved to');
    const sent = seen[0]?.body as {
        jsonrpc?: string;
        method?: string;
        params?: unknown[];
        timeout?: number;
    };
    t.equal(sent.jsonrpc, '2.0');
    t.equal(sent.method, 'demo.service.get');
    t.same(sent.params, [{query: 'value'}]);
    t.equal(sent.timeout, 777, 'meta timeout asks the platform for the spare budget');
    t.equal(seen[0]?.method, 'POST', 'the default verb is POST');
});

test('GatewayClient honours $http.method', async t => {
    const {url, server, seen} = await startServer(() => ({
        status: 200,
        body: {jsonrpc: '2.0', result: 'ok'},
    }));
    t.teardown(() => new Promise<void>(resolve => server.close(() => resolve())));
    const client = build(url);
    const result = await client.send(
        {$http: {method: 'PUT'}},
        {method: 'demo.item.find'},
    );
    t.equal(result, 'ok');
    t.equal(seen[0]?.method, 'PUT', 'the HTTP verb comes from $http.method');
});

test('GatewayClient rethrows JSON-RPC error objects with type and request context', async t => {
    const {url, server} = await startServer(() => ({
        status: 200,
        body: {
            jsonrpc: '2.0',
            id: 1,
            error: {type: 'demo.denied', message: 'denied', statusCode: 403},
        },
    }));
    t.teardown(() => new Promise<void>(resolve => server.close(() => resolve())));
    const client = build(url);
    let thrown: (Error & {type?: string; req?: {url?: string}; res?: {statusCode?: number}}) | undefined;
    try {
        await client.send({}, {method: 'demo.item.find', mtid: 'request'});
    } catch (error) {
        thrown = error as typeof thrown;
    }
    t.equal(thrown?.message, 'denied', 'the server message is kept');
    t.equal(thrown?.type, 'demo.denied', 'the error type is kept');
    t.equal(thrown?.name, 'demo.denied', 'the name is the type');
    t.match(String(thrown?.req?.url), /\/demo\/item\/find$/, 'the request URL is attached');
    t.equal(thrown?.res?.statusCode, 200, 'the response status is attached');
});

test('GatewayClient handles a string error and an empty answer', async t => {
    const {url, server} = await startServer(request => {
        const body = request.body as {method?: string} | undefined;
        if (body?.method === 'demo.item.edit') {
            return {status: 200, body: {error: 'plain refusal'}};
        }
        return {status: 200, body: {jsonrpc: '2.0', id: 1}};
    });
    t.teardown(() => new Promise<void>(resolve => server.close(() => resolve())));
    const client = build(url);
    let stringError: Error | undefined;
    try {
        await client.send({}, {method: 'demo.item.edit', mtid: 'request'});
    } catch (error) {
        stringError = error as Error;
    }
    t.equal(stringError?.message, 'plain refusal', 'a string error becomes an Error');
    let emptyError: (Error & {name?: string}) | undefined;
    try {
        await client.send({}, {method: 'demo.item.find', mtid: 'request'});
    } catch (error) {
        emptyError = error as typeof emptyError;
    }
    t.ok(emptyError, 'an empty response throws');
    t.match(String(emptyError?.message), /gw\.jsonRpcEmpty/);
    t.equal(registered['gw.jsonRpcEmpty'], 'JSON RPC response without response and error');
});
