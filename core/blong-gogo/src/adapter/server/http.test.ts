/**
 * The server HTTP adapter against a real local server.
 *
 * The non-stream path must keep returning got's response, the stream path must use `got.stream()`
 * (the `isStream` option was removed in got 15), and both must keep the `http.generic` mapping.
 */

import {createServer, type RequestListener, type Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {test} from 'tap';

import httpAdapter from './http.ts';

const errorMap = {
    'http.generic': (error: unknown) =>
        Object.assign(new Error(`HTTP Error: ${(error as Error)?.message ?? String(error)}`), {
            cause: error,
        }),
};

function adapter() {
    const definition = (httpAdapter as unknown as (api: unknown) => {
        exec: (
            params: Record<string, unknown>,
            $meta: Record<string, unknown>,
        ) => Promise<unknown>;
    })({utError: {register: () => errorMap}});
    return definition;
}

async function start(handler: RequestListener): Promise<{
    server: Server;
    url: URL;
    close: () => Promise<void>;
}> {
    const server = createServer(handler);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const {port} = server.address() as AddressInfo;
    return {
        server,
        url: new URL(`http://127.0.0.1:${port}/echo`),
        close: () => new Promise<void>(resolve => server.close(() => resolve())),
    };
}

test('the non-stream path returns the HTTP response', async t => {
    const {url, close} = await start((_req, res) => {
        res.writeHead(200, {'content-type': 'application/json'});
        res.end(JSON.stringify({ok: true}));
    });
    t.teardown(close);

    const {exec} = adapter();
    const response = await exec.call(
        {config: {url: url.origin}, error: (error: unknown) => error},
        {url, method: 'GET', responseType: 'json'},
        {mtid: 'request'},
    );

    t.equal((response as {statusCode: number}).statusCode, 200, 'the status is preserved');
    t.same((response as {body: unknown}).body, {ok: true}, 'and the parsed body');
    t.end();
});

test('$meta.stream returns a readable stream from got.stream()', async t => {
    const {url, close} = await start((_req, res) => {
        res.writeHead(200, {'content-type': 'text/plain'});
        res.write('first ');
        res.end('second');
    });
    t.teardown(close);

    const {exec} = adapter();
    const response = await exec.call(
        {config: {url: url.origin}, error: (error: unknown) => error},
        {url, method: 'GET', responseType: 'stream'},
        {mtid: 'request', stream: true},
    );

    const chunks: string[] = [];
    for await (const chunk of response as AsyncIterable<Uint8Array | string>) {
        chunks.push(Buffer.from(chunk).toString('utf8'));
    }
    t.equal(chunks.join(''), 'first second', 'the body arrives through the stream');
    t.end();
});

test('a got option failure keeps the http.generic mapping', async t => {
    const {exec} = adapter();
    await t.rejects(
        exec.call(
            {
                config: {url: 'http://127.0.0.1:1'},
                error: (error: unknown) => error,
            },
            {url: new URL('http://127.0.0.1:1/echo'), method: 'GET', responseType: 'bogus'},
            {mtid: 'request'},
        ),
        /HTTP Error/,
        'the failure is wrapped with the adapter error type',
    );
    t.end();
});
