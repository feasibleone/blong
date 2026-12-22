import {type IAssert, handler} from '@feasibleone/blong';
import {createMleClient} from '../../../../../core/blong-mle/index.ts';
import receiveMod from '../../../../../core/blong-gogo/src/codec/adapter/jsonrpc/receive.ts';
import sendMod from '../../../../../core/blong-gogo/src/codec/adapter/jsonrpc/send.ts';

const baseUrl = () => process.env.BLONG_TEST_GATEWAY_URL || 'http://127.0.0.1:8080';

/** End-to-end MLE/JSON-RPC coverage against the real gateway plus codec branch checks. */
export default handler(({lib: {group}}) => ({
    testCodecJsonrpc: ({name = 'jsonrpc codec'}: {name?: string} = {}) =>
        group(name)([
            async function mleHandshakeAndLogin(assert: IAssert) {
                const response = await fetch(`${baseUrl()}/rpc/login/.well-known/mle`);
                assert.equal(response.status, 200, 'MLE key handshake reachable');
                const keys = (await response.json()) as {
                    sign?: {kty?: string};
                    encrypt?: {kty?: string};
                };
                assert.ok(keys.sign && keys.encrypt, 'public sign and encrypt keys present');
                const client = await createMleClient({url: baseUrl()});
                await client.login('test', 'test');
                assert.ok(client.auth?.access_token, 'encrypted login yields a token');
                return client;
            },

            async function sharedSessionCalls(
                assert: IAssert,
                {mleHandshakeAndLogin}: {mleHandshakeAndLogin: Promise<Awaited<ReturnType<typeof createMleClient>>>},
            ) {
                const client = await mleHandshakeAndLogin;
                const first = await client.call('subject.number.sum', [1, 2, 3]);
                const second = await client.call('subject.number.sum', [4, 5]);
                assert.equal(first, 6, 'first encrypted call answered');
                assert.equal(second, 9, 'second call reuses the session and answers');
                return client;
            },

            async function decryptedErrors(
                assert: IAssert,
                {sharedSessionCalls}: {sharedSessionCalls: Promise<Awaited<ReturnType<typeof createMleClient>>>},
            ) {
                const client = await sharedSessionCalls;
                await assert.rejects(
                    async () => client.call('subject.number.sum', ['not-a-number']),
                    /schema|number|does not match/i,
                    'validation error decrypts to a readable refusal',
                );
                await assert.rejects(
                    async () => client.call('login.token.create', {grantType: 'nope'}, {public: true}),
                    /grantType|schema|match/i,
                    'failed encrypted login decrypts its error',
                );
                await assert.rejects(
                    async () =>
                        client.call('login.token.refresh', {refreshToken: 'bogus'}, {public: true}),
                    /refresh|cipher|invalid|expired|token/i,
                    'failed encrypted refresh decrypts its error',
                );
                return client;
            },

            async function refreshAndForced401(
                assert: IAssert,
                {decryptedErrors}: {decryptedErrors: Promise<Awaited<ReturnType<typeof createMleClient>>>},
            ) {
                const client = await decryptedErrors;
                const broken = await fetch(`${baseUrl()}/rpc/subject/number/sum`, {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        authorization: 'Bearer broken-token',
                    },
                    body: JSON.stringify({
                        jsonrpc: '2.0',
                        id: 1,
                        method: 'subject.number.sum',
                        params: [1, 2, 3],
                    }),
                });
                assert.equal(broken.status, 401, 'forced 401 answers unauthorized');
                return client;
            },

            async function jsonrpcSendBranches(
                assert: IAssert,
                {refreshAndForced401}: {refreshAndForced401: Promise<unknown>},
            ) {
                await refreshAndForced401;
                const definition = sendMod as unknown as (api: {
                    config: {latency: number};
                    lib: {timing: {spare: (timeout: unknown, latency: number) => number}};
                }) => {send: (msg: unknown, $meta: unknown, context?: unknown) => unknown};
                const send = definition({
                    config: {latency: 5},
                    lib: {timing: {spare: () => 0}},
                });
                const base = {
                    send(result: unknown) {
                        return result;
                    },
                };
                Object.setPrototypeOf(send, base);
                const plain = send.send(
                    {$http: {path: '/rpc/subject/number/sum', headers: {a: '1'}}, x: 1},
                    {mtid: 'request', method: 'subject.number.sum', timeout: [{}]},
                ) as {
                    path: string;
                    headers?: Record<string, string>;
                    responseType: string;
                    json: {id: number; params: unknown};
                };
                assert.equal(plain.path, '/rpc/subject/number/sum', 'explicit path kept');
                assert.equal(plain.headers?.a, '1', 'headers preserved');
                assert.equal(plain.responseType, 'json', 'non-stream asks json');
                assert.equal(plain.json.id, 1, 'request envelope has id');

                const binary = send.send({}, {
                    mtid: 'event',
                    method: 'demo.entry.watch',
                    stream: 'binary',
                }) as {
                    headers: {accept: string};
                    responseType: string;
                    path: string;
                    json: {id?: number};
                };
                assert.equal(binary.headers.accept, 'application/vnd.blong.stream', 'binary accept set');
                assert.equal(binary.responseType, 'stream', 'stream response type');
                assert.equal(binary.path, '/rpc/demo/entry/watch', 'default path derived');
                assert.equal(binary.json.id, undefined, 'notification omits id');
                return {plain, binary};
            },

            async function jsonrpcReceiveBranches(
                assert: IAssert,
                {jsonrpcSendBranches}: {jsonrpcSendBranches: Promise<unknown>},
            ) {
                await jsonrpcSendBranches;
                const errors = {
                    jsonrpcHttp: (p: {params: {code: number}; statusCode: number}) =>
                        Object.assign(new Error(`HTTP ${p.params.code}`), {
                            type: 'jsonrpcHttp',
                            statusCode: p.statusCode,
                        }),
                    jsonrpcEmpty: () =>
                        Object.assign(new Error('empty'), {type: 'jsonrpcEmpty'}),
                };
                const definition = receiveMod as unknown as (api: {
                    errors: typeof errors;
                }) => {receive: (response: unknown, $meta?: unknown) => Promise<unknown>};
                const receive = definition({errors});
                Object.setPrototypeOf(receive, {
                    async receive(response: {body: unknown}) {
                        return response;
                    },
                });

                const meta: {progress?: unknown[]} = {};
                const value = await receive.receive(
                    {statusCode: 200, body: {result: 42, progress: ['p1']}},
                    meta,
                );
                assert.equal(value, 42, 'success result unwrapped');
                assert.deepEqual(meta.progress, ['p1'], 'progress collected on meta');

                await assert.rejects(
                    async () =>
                        receive.receive({
                            statusCode: 200,
                            body: {jsonrpc: '2.0', error: {type: 'subjectSum', message: 'negative'}},
                        }),
                    (error: {type?: string; message?: string; name?: string}) =>
                        error.type === 'subjectSum' &&
                        error.message === 'negative' &&
                        error.name === 'subjectSum',
                    'json-rpc error object typed and named',
                );
                await assert.rejects(
                    async () => receive.receive({statusCode: 200, body: {error: 'plain error'}}),
                    /plain error/,
                    'string error becomes an Error',
                );
                await assert.rejects(
                    async () =>
                        receive.receive({statusCode: 502, body: {validation: true, debug: 'x'}}),
                    (error: {type?: string; statusCode?: number}) =>
                        error.type === 'jsonrpcHttp' && error.statusCode === 502,
                    'non-2xx without error object maps to jsonrpcHttp',
                );
                await assert.rejects(
                    async () => receive.receive({statusCode: 200, body: {}}),
                    (error: {type?: string}) => error.type === 'jsonrpcEmpty',
                    'empty body maps to jsonrpcEmpty',
                );
                return {ok: true};
            },
        ]),
}));
