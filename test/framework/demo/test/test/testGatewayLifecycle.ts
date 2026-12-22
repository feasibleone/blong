import {type IAssert, handler} from '@feasibleone/blong';
import {createMleClient} from '../../../../../core/blong-mle/index.ts';

const baseUrl = () => process.env.BLONG_TEST_GATEWAY_URL || 'http://127.0.0.1:8080';

type RpcAnswer = {
    status: number;
    headers: Headers;
    body: Record<string, unknown>;
};

async function rpc(
    method: string,
    params: unknown,
    token?: string,
    extra: {expect?: string | string[]; headers?: Record<string, string>} = {},
): Promise<RpcAnswer> {
    const response = await fetch(`${baseUrl()}/rpc/${method.replaceAll('.', '/')}`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            ...(token && {authorization: `Bearer ${token}`}),
            ...(extra.headers || {}),
        },
        body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method,
            params,
            ...(extra.expect && {expect: extra.expect}),
        }),
    });
    const text = await response.text();
    let body: Record<string, unknown>;
    try {
        body = JSON.parse(text) as Record<string, unknown>;
    } catch {
        body = {text};
    }
    return {
        status: response.status,
        headers: response.headers,
        body,
    };
}

/** Full-stack gateway lifecycle over the real server's HTTP boundary. */
export default handler(({lib: {group}}) => ({
    testGatewayLifecycle: ({name = 'gateway lifecycle'}: {name?: string} = {}) =>
        group(name)([
                async function wellKnownMle(assert: IAssert) {
                    const response = await fetch(`${baseUrl()}/rpc/login/.well-known/mle`);
                    assert.equal(response.status, 200, 'public MLE key route answers');
                    const body = (await response.json()) as {
                        sign?: {kty?: string; d?: unknown};
                        encrypt?: {kty?: string; d?: unknown};
                    };
                    assert.ok(body.sign?.kty, 'signing key published');
                    assert.ok(body.encrypt?.kty, 'encrypting key published');
                    assert.equal(body.sign?.d, undefined, 'no private signing material');
                    assert.equal(body.encrypt?.d, undefined, 'no private encrypt material');
                    return body;
                },

                async function missingBearer(assert: IAssert, {wellKnownMle}: {wellKnownMle: Promise<unknown>}) {
                    await wellKnownMle;
                    const answer = await rpc('subject.number.sum', [1, 2, 3]);
                    assert.equal(answer.status, 401, 'missing bearer refused');

                    return answer;
                },

                async function invalidBearer(assert: IAssert, {missingBearer}: {missingBearer: Promise<unknown>}) {
                    await missingBearer;
                    const answer = await rpc('subject.number.sum', [1, 2, 3], 'not-a-valid-token');
                    assert.equal(answer.status, 401, 'invalid bearer refused');
                    return answer;
                },

                async function login(assert: IAssert, {invalidBearer}: {invalidBearer: Promise<unknown>}) {
                    await invalidBearer;
                    const client = await createMleClient({url: baseUrl()});
                    await client.login('test', 'test');
                    assert.ok(client.auth?.access_token, 'access token returned over MLE login');
                    return client;
                },

                async function authenticatedCall(
                    assert: IAssert,
                    {login}: {login: Promise<Awaited<ReturnType<typeof createMleClient>>>},
                ) {
                    const client = await login;
                    const answer = await client.call('subject.number.sum', [1000, 200, 30, 4]);
                    assert.equal(answer, 1234, 'authenticated MLE call returns the handler result');
                    return client;
                },

                async function validationFailure(
                    assert: IAssert,
                    {authenticatedCall}: {
                        authenticatedCall: Promise<Awaited<ReturnType<typeof createMleClient>>>;
                    },
                ) {
                    const client = await authenticatedCall;
                    await assert.rejects(
                        async () => client.call('subject.age', {}),
                        /does not match the schema/i,
                        'schema mismatch is refused with a typed validation message',
                    );
                    return client;
                },

                async function expectedAndUnexpected(
                    assert: IAssert,
                    {validationFailure}: {
                        validationFailure: Promise<Awaited<ReturnType<typeof createMleClient>>>;
                    },
                ) {
                    const client = await validationFailure;
                    await assert.rejects(
                        async () => client.call('subject.number.sum', [-1]),
                        /Numbers must be positive/,
                        'domain refusal reaches the caller decrypted',
                    );
                    const expected = await client.call('subject.number.sum', [-2]).catch(
                        (error: Error) => error,
                    );
                    assert.ok(expected instanceof Error, 'expected error still rejects the client');
                    return client;
                },

                async function unknownRoute(assert: IAssert, {expectedAndUnexpected}: {expectedAndUnexpected: Promise<unknown>}) {
                    await expectedAndUnexpected;
                    const response = await fetch(`${baseUrl()}/rpc/does/not/exist`, {
                        method: 'POST',
                        headers: {'content-type': 'application/json'},
                        body: JSON.stringify({jsonrpc: '2.0', id: 1, method: 'does.not.exist', params: {}}),
                    });
                    assert.equal(response.status, 404, 'unknown path is 404');
                    return {status: response.status};
                },

                async function documentationAndSystemDebug(
                    assert: IAssert,
                    {unknownRoute}: {unknownRoute: Promise<unknown>},
                ) {
                    await unknownRoute;
                    const docs = await fetch(`${baseUrl()}/documentation/json`);
                    assert.equal(docs.status, 200, 'openapi document served');
                    const spec = (await docs.json()) as {paths?: Record<string, unknown>};
                    assert.ok(spec.paths?.['/rpc/subject/number/sum'], 'RPC route documented');
                    const ports = await fetch(`${baseUrl()}/api/sys/ports`);
                    assert.equal(ports.status, 200, 'system ports endpoint answers');
                    const body = (await ports.json()) as {ports?: string[]};
                    assert.ok(Array.isArray(body.ports) && body.ports.length > 0, 'ports listed');
                    return body;
                },

                async function corsAndStatic(assert: IAssert, {documentationAndSystemDebug}: {documentationAndSystemDebug: Promise<unknown>}) {
                    await documentationAndSystemDebug;
                    const preflight = await fetch(`${baseUrl()}/rpc/subject/number/sum`, {
                        method: 'OPTIONS',
                        headers: {
                            origin: 'http://example.test',
                            'access-control-request-method': 'POST',
                            'access-control-request-headers': 'authorization,content-type',
                        },
                    });
                    assert.ok(preflight.status < 400, 'CORS preflight allowed');
                    assert.equal(
                        preflight.headers.get('access-control-allow-origin'),
                        'http://example.test',
                        'preflight names the origin',
                    );
                    const asset = await fetch(`${baseUrl()}/s/ca.crt`);
                    assert.equal(asset.status, 200, 'static asset served');
                    const root = await fetch(`${baseUrl()}/`, {redirect: 'manual'});
                    assert.equal(root.status, 308, 'bare host redirects to the static bundle');
                    return {status: asset.status};
                },
        ]),
}));
