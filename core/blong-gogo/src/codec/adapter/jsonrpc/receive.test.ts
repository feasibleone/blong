import {test} from 'tap';

import receiveDefinition from './receive.ts';

const errors = {
    jsonrpcHttp: (value?: unknown) => Object.assign(new Error('jsonrpcHttp'), {value}),
    jsonrpcEmpty: () => new Error('jsonrpcEmpty'),
};

const instance = (
    receiveDefinition as unknown as (api: {errors: typeof errors}) => {
        receive: (response: unknown, $meta?: unknown) => Promise<unknown>;
    }
)({errors});

const response = (body: unknown, statusCode = 200, request?: unknown) => ({
    body,
    statusCode,
    statusMessage: 'OK',
    httpVersion: '1.1',
    headers: {},
    request,
});

test('a result is returned and progress is appended to meta', async t => {
    const meta = {progress: [] as unknown[]};
    const result = await instance.receive(
        response({jsonrpc: '2.0', result: {ok: true}, progress: [{at: 1}]}),
        meta,
    );
    t.same(result, {ok: true});
    t.same(meta.progress, [{at: 1}], 'progress entries are collected on meta');
});

test('a JSON-RPC error object retains its type and request context', async t => {
    let thrown: (Error & {type?: string; req?: unknown; res?: unknown}) | undefined;
    try {
        await instance.receive(
            response(
                {jsonrpc: '2.0', error: {type: 'test.denied', message: 'denied', statusCode: 403}},
                403,
                {requestUrl: 'https://gateway.test/rpc/x', options: {method: 'POST'}},
            ),
        );
    } catch (error) {
        thrown = error as typeof thrown;
    }
    t.equal(thrown?.message, 'denied');
    t.equal(thrown?.type, 'test.denied');
    t.equal(thrown?.name, 'test.denied');
    t.equal((thrown?.res as {statusCode?: number})?.statusCode, 403);
});

test('a plain string error becomes an Error with the response context', async t => {
    let thrown: (Error & {req?: {url?: string}; res?: {statusCode?: number}}) | undefined;
    try {
        await instance.receive(
            response(
                {error: 'plain failure'},
                200,
                {requestUrl: 'https://gateway.test/rpc/x', options: {method: 'POST'}},
            ),
        );
    } catch (error) {
        thrown = error as typeof thrown;
    }
    t.equal(thrown?.message, 'plain failure');
    t.equal(thrown?.req?.url, 'https://gateway.test/rpc/x');
    t.equal(thrown?.res?.statusCode, 200);
});

test('a non-2xx response without a body error raises jsonrpcHttp', async t => {
    let thrown: Error | undefined;
    try {
        await instance.receive(
            response(
                {validation: ['bad'], debug: {trace: 1}},
                503,
                {requestUrl: 'https://gateway.test/rpc/x', options: {method: 'POST'}},
            ),
        );
    } catch (error) {
        thrown = error as Error;
    }
    t.equal(thrown?.message, 'jsonrpcHttp');
});

test('an empty successful response raises jsonrpcEmpty', async t => {
    let thrown: Error | undefined;
    try {
        await instance.receive(response({}));
    } catch (error) {
        thrown = error as Error;
    }
    t.equal(thrown?.message, 'jsonrpcEmpty');
});
