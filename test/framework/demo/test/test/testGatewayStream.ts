import {type IAssert, handler} from '@feasibleone/blong';
import {
    STREAM_BINARY_TYPE,
    STREAM_TEXT_TYPE,
    createMleCrypto,
    openFrame,
    streamInfoOf,
} from '../../../../../core/blong-mle/index.ts';

const baseUrl = () => process.env.BLONG_TEST_GATEWAY_URL || 'http://127.0.0.1:8080';

type Key = Parameters<Awaited<ReturnType<typeof createMleCrypto>>['signEncrypt']>[1];
type StreamSession = Awaited<ReturnType<typeof mleSession>>;

/** Log in over MLE and keep the crypto instance so sealed streams can be opened. */
async function mleSession() {
    const crypto = await createMleCrypto({
        sign: {generate: {alg: 'EdDSA', use: 'sig'}},
        encrypt: {generate: {alg: 'ECDH-ES+A256KW', crv: 'P-384', use: 'enc'}},
    });
    const keysRes = await fetch(`${baseUrl()}/rpc/login/.well-known/mle`);
    const remote = (await keysRes.json()) as {sign: Key; encrypt: Key};
    const loginParams = await crypto.signEncrypt({username: 'test', password: 'test'}, remote.encrypt, {
        mlsk: crypto.keys.sign,
        mlek: crypto.keys.encrypt,
    });
    const loginRes = await fetch(`${baseUrl()}/rpc/login/token/create`, {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'login.token.create',
            params: loginParams,
        }),
    });
    const loginBody = (await loginRes.json()) as {result?: unknown};
    const auth = (await crypto.decryptVerify(loginBody.result as string, remote.sign)) as {
        access_token: string;
        sign?: Key;
        encrypt?: Key;
    };
    return {crypto, remote, auth};
}

function rpcStream(
    method: string,
    params: unknown,
    accept: string,
    token: string,
    signal?: AbortSignal,
): Promise<Response> {
    return fetch(`${baseUrl()}/rpc/${method.replaceAll('.', '/')}`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${token}`,
            accept,
        },
        body: JSON.stringify({jsonrpc: '2.0', id: 1, method, params}),
        signal,
    });
}

async function readBinaryFrames(
    response: Response,
    key?: CryptoKey | null,
    info?: string,
): Promise<unknown[]> {
    const body = response.body as ReadableStream<Uint8Array>;
    const reader = body.getReader();
    let buffer = new Uint8Array(0);
    const frames: unknown[] = [];
    let seq = 0;
    for (;;) {
        const {value, done} = await reader.read();
        if (done) break;
        const merged = new Uint8Array(buffer.length + value.length);
        merged.set(buffer);
        merged.set(value, buffer.length);
        buffer = merged;
        for (;;) {
            if (buffer.length < 4) break;
            const length = new DataView(buffer.buffer, buffer.byteOffset, 4).getUint32(0, false);
            if (buffer.length < 4 + length) break;
            const flags = buffer[4];
            const payload = buffer.subarray(5, 4 + length);
            buffer = buffer.subarray(4 + length);
            if (flags & 0x08) continue; // keepalive
            const decoded =
                key && flags & 0x01
                    ? new TextDecoder().decode(await openFrame(key, seq++, payload, info!))
                    : new TextDecoder().decode(payload);
            const parsed = JSON.parse(decoded) as unknown;
            if (flags & 0x04 && Array.isArray(parsed)) frames.push(...parsed);
            else frames.push(parsed);
        }
    }
    return frames;
}

/** The streaming protocol over a real HTTP connection. */
export default handler(({lib: {group}}) => ({
    testGatewayStream: ({name = 'gateway stream'}: {name?: string} = {}) =>
        group(name)([
            async function initializeStreamContext(assert: IAssert) {
                const session = await mleSession();
                assert.ok(session.auth.access_token, 'stream tests signed in');
                return session;
            },

            async function refusalWithoutAccept(
                assert: IAssert,
                {initializeStreamContext}: {initializeStreamContext: Promise<StreamSession>},
            ) {
                const {auth} = await initializeStreamContext;
                const response = await rpcStream(
                    'subject.stream.watch',
                    {count: 1},
                    'application/json',
                    auth.access_token,
                );
                const body = await response.text();
                assert.equal(response.status, 200, 'non-stream caller gets an ordinary reply: ' + body);
                return {status: response.status, body};
            },

            async function plainTextStream(
                assert: IAssert,
                {refusalWithoutAccept, initializeStreamContext}: {refusalWithoutAccept: Promise<unknown>; initializeStreamContext: Promise<StreamSession>},
            ) {
                await refusalWithoutAccept;
                const {auth} = await initializeStreamContext;
                const response = await rpcStream(
                    'subject.stream.watch',
                    {count: 3},
                    STREAM_TEXT_TYPE,
                    auth.access_token,
                );
                assert.equal(response.status, 200, 'text stream opens');
                assert.match(
                    response.headers.get('content-type') ?? '',
                    /text\/event-stream/,
                    'SSE content type',
                );
                const text = await response.text();
                const values = text
                    .split('\n')
                    .filter(line => line.startsWith('data: '))
                    .map(line => JSON.parse(line.slice(6)) as unknown);
                assert.deepEqual(values, [{n: 1}, {n: 2}, {n: 3}], 'text frames carry values');
                return text;
            },

            async function binaryPlainStream(
                assert: IAssert,
                {plainTextStream, initializeStreamContext}: {plainTextStream: Promise<unknown>; initializeStreamContext: Promise<StreamSession>},
            ) {
                await plainTextStream;
                const {auth} = await initializeStreamContext;
                const response = await rpcStream(
                    'subject.stream.watch',
                    {count: 2},
                    STREAM_BINARY_TYPE,
                    auth.access_token,
                );
                assert.equal(response.status, 200, 'binary stream opens');
                assert.match(
                    response.headers.get('content-type') ?? '',
                    /application\/vnd\.blong\.stream/,
                    'binary content type',
                );
                const frames = await readBinaryFrames(response);
                assert.deepEqual(frames, [{n: 1}, {n: 2}], 'binary frames carry values');
                return frames;
            },

            async function sealedStream(
                assert: IAssert,
                {binaryPlainStream, initializeStreamContext}: {binaryPlainStream: Promise<unknown>; initializeStreamContext: Promise<StreamSession>},
            ) {
                await binaryPlainStream;
                const {crypto, remote, auth} = await initializeStreamContext;
                const response = await rpcStream(
                    'subject.stream.sealed',
                    {count: 2},
                    STREAM_BINARY_TYPE,
                    auth.access_token,
                );
                assert.equal(response.status, 200, 'sealed stream opens');
                const salt = response.headers.get('x-blong-stream-salt');
                assert.ok(salt, 'server announces the stream salt');
                const info = streamInfoOf('subject.stream.sealed');
                const key = await crypto.streamKey({
                    peerPublicJwk: (auth.encrypt ?? remote.encrypt) as unknown as Record<
                        string,
                        unknown
                    >,
                    salt: new Uint8Array(Buffer.from(salt, 'base64url')),
                    info,
                });
                const frames = await readBinaryFrames(response, key, info);
                assert.deepEqual(
                    frames,
                    [{secret: 'value-1'}, {secret: 'value-2'}],
                    'sealed frames open with the agreed key',
                );
                return frames;
            },

            async function nonIterableProducer(
                assert: IAssert,
                {sealedStream, initializeStreamContext}: {sealedStream: Promise<unknown>; initializeStreamContext: Promise<StreamSession>},
            ) {
                await sealedStream;
                const {auth} = await initializeStreamContext;
                const response = await rpcStream(
                    'subject.stream.broken',
                    {},
                    STREAM_TEXT_TYPE,
                    auth.access_token,
                );
                assert.equal(response.status, 200, 'stream opens before producer type is known');
                const text = await response.text();
                assert.match(text, /gateway\.streamNotIterable/, 'error frame names refusal');
                assert.match(text, /not iterable|object/i, 'error frame explains what arrived');
                return text;
            },

            async function coalescedBatch(
                assert: IAssert,
                {nonIterableProducer, initializeStreamContext}: {nonIterableProducer: Promise<unknown>; initializeStreamContext: Promise<StreamSession>},
            ) {
                await nonIterableProducer;
                const {auth} = await initializeStreamContext;
                const response = await rpcStream(
                    'subject.stream.batch',
                    {},
                    STREAM_TEXT_TYPE,
                    auth.access_token,
                );
                const text = await response.text();
                const values = text
                    .split('\n')
                    .filter(line => line.startsWith('data: '))
                    .map(line => JSON.parse(line.slice(6)) as {id: string});
                assert.deepEqual(
                    values.map(value => value.id),
                    ['a', 'b', 'c'],
                    'batched values arrive in order',
                );
                const binary = await rpcStream(
                    'subject.stream.batch',
                    {},
                    STREAM_BINARY_TYPE,
                    auth.access_token,
                );
                const binaryValues = (await readBinaryFrames(binary)) as {id: string}[];
                assert.deepEqual(
                    binaryValues.map(value => value.id),
                    ['a', 'b', 'c'],
                    'binary batch frame carries every value',
                );
                return {values, binaryValues};
            },

            async function abortStopsProducer(
                assert: IAssert,
                {coalescedBatch, initializeStreamContext}: {coalescedBatch: Promise<unknown>; initializeStreamContext: Promise<StreamSession>},
            ) {
                await coalescedBatch;
                const {auth} = await initializeStreamContext;
                (globalThis as {__gatewayStreamAborted?: boolean}).__gatewayStreamAborted = false;
                const controller = new AbortController();
                const response = await rpcStream(
                    'subject.stream.watch',
                    {count: 1, hang: true},
                    STREAM_TEXT_TYPE,
                    auth.access_token,
                    controller.signal,
                );
                const reader = (response.body as ReadableStream<Uint8Array>).getReader();
                const first = await reader.read();
                assert.ok(first.value && first.value.length > 0, 'first frame arrives');
                controller.abort();
                await reader.cancel().catch(() => undefined);
                let aborted = false;
                for (let attempt = 0; attempt < 30; attempt++) {
                    if ((globalThis as {__gatewayStreamAborted?: boolean}).__gatewayStreamAborted) {
                        aborted = true;
                        break;
                    }
                    await new Promise(resolve => setTimeout(resolve, 50));
                }
                assert.ok(aborted, 'reader leaving aborts the producer');
                return {aborted};
            },
        ]),
}));
