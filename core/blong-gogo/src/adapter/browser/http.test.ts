/**
 * The browser HTTP adapter against a real local server.
 *
 * ky 2 merges `searchParams` with the input URL's own query instead of replacing it, and its body
 * parsing throws on an empty or non-JSON answer; the adapter's JSON response type must still hand
 * back `null` for those rather than failing the call.
 */

import {createServer, type RequestListener, type Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {test} from 'tap';

import browserHttpAdapter from './http.ts';

const errorMap = {
    'http.generic': (error: unknown) =>
        Object.assign(new Error(`HTTP Error: ${(error as Error)?.message ?? String(error)}`), {
            cause: error,
        }),
};

function adapter() {
    return (browserHttpAdapter as unknown as (api: unknown) => {
        exec: (
            params: Record<string, unknown>,
            $meta: Record<string, unknown>,
        ) => Promise<{
            statusCode: number;
            statusMessage: string;
            headers: Record<string, string>;
            body: unknown;
        }>;
    })({utError: {register: () => errorMap}, manifest: undefined});
}

async function start(handler: RequestListener): Promise<{
    server: Server;
    base: string;
    close: () => Promise<void>;
}> {
    const server = createServer(handler);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const {port} = server.address() as AddressInfo;
    return {
        server,
        base: `http://127.0.0.1:${port}`,
        close: () => new Promise<void>(resolve => server.close(() => resolve())),
    };
}

test('ky 2 merges searchParams with a query already on the input URL', async t => {
    const {base, close} = await start((request, response) => {
        response.writeHead(200, {'content-type': 'application/json'});
        response.end(JSON.stringify({url: request.url}));
    });
    t.teardown(close);

    const {exec} = adapter();
    const result = await exec.call(
        {config: {url: base}, error: (error: unknown) => error},
        {
            url: new URL(`${base}/echo?keep=1`),
            query: {added: '2'},
            method: 'GET',
            responseType: 'json',
        },
        {mtid: 'request'},
    );

    t.same(
        result.body,
        {url: '/echo?keep=1&added=2'},
        'the existing query is kept beside the new parameters',
    );
    t.end();
});

test('an empty 204 JSON answer resolves to null', async t => {
    const {base, close} = await start((_request, response) => {
        response.writeHead(204);
        response.end();
    });
    t.teardown(close);

    const {exec} = adapter();
    const result = await exec.call(
        {config: {url: base}, error: (error: unknown) => error},
        {url: new URL(`${base}/empty`), method: 'GET', responseType: 'json'},
        {mtid: 'request'},
    );

    t.equal(result.statusCode, 204, 'the status is kept');
    t.equal(result.body, null, 'and the empty body is answered as null');
    t.end();
});

test('a non-JSON JSON answer resolves to null', async t => {
    const {base, close} = await start((_request, response) => {
        response.writeHead(200, {'content-type': 'text/plain'});
        response.end('not json');
    });
    t.teardown(close);

    const {exec} = adapter();
    const result = await exec.call(
        {config: {url: base}, error: (error: unknown) => error},
        {url: new URL(`${base}/text`), method: 'GET', responseType: 'json'},
        {mtid: 'request'},
    );

    t.equal(result.statusCode, 200, 'the status is kept');
    t.equal(result.body, null, 'and the unparseable body is answered as null');
    t.end();
});
