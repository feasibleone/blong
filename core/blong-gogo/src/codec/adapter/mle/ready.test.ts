import {exportJWK, generateKeyPair} from 'jose';
import {test} from 'tap';

import joseFactory from '../../../jose.ts';

type TokenError = Error & {
    type?: string;
    statusCode?: number;
    auth?: boolean;
};

async function key(alg: string, crv: string): Promise<Record<string, unknown>> {
    const {privateKey} = await generateKeyPair(alg, {crv, extractable: true});
    return {alg, ...(await exportJWK(privateKey))};
}

/** A localStorage stand-in so `ready()` uses the client pair we know. */
function memoryStorage() {
    const entries = new Map<string, string>();
    return {
        getItem: (name: string) => entries.get(name) ?? null,
        setItem: (name: string, value: string) => void entries.set(name, value),
        removeItem: (name: string) => void entries.delete(name),
    };
}

/**
 * `ready()` reads the client key pair from localStorage in a browser context.
 * The test runs in Node, so it provides the small browser shape the codec
 * checks before importing it — then stores a known pair so both sides of the
 * sealed exchange are built here.
 */
async function browserDefinition() {
    const windowStub = {
        document: {},
        crypto: globalThis.crypto,
        Blob: globalThis.Blob,
        FormData: globalThis.FormData,
        localStorage: memoryStorage(),
    };
    Object.defineProperty(globalThis, 'window', {
        configurable: true,
        writable: true,
        value: windowStub,
    });
    const {default: definition} = await import('./ready.ts');
    return {definition, windowStub};
}

async function sealedInvalidRefresh(
    errorPayload: {type?: string; message?: string; statusCode?: number},
) {
    const serverPair = {
        sign: await key('ES384', 'P-384'),
        encrypt: await key('ECDH-ES+A256KW', 'P-384'),
    };
    const clientPair = {
        sign: await key('ES384', 'P-384'),
        encrypt: await key('ECDH-ES+A256KW', 'P-384'),
    };
    const server = await joseFactory(serverPair as never);
    const client = await joseFactory(clientPair as never);

    const {definition, windowStub} = await browserDefinition();
    windowStub.localStorage.setItem(
        'mle-jose',
        JSON.stringify({serverKey: server.keys, clientKey: clientPair}),
    );

    let execCalls = 0;
    const sent: Array<Record<string, unknown>> = [];
    const base = {
        async send(params: Record<string, unknown>) {
            sent.push(params);
            return {statusCode: 200, body: {}};
        },
        async receive(result: unknown) {
            return result;
        },
        async exec() {
            execCalls += 1;
            return {
                statusCode: 401,
                body: {
                    jsonrpc: '2.0',
                    id: 1,
                    error: await server.signEncrypt(errorPayload, client.keys.encrypt),
                },
            };
        },
    };
    type HandlerInstance = Record<string, (...args: unknown[]) => Promise<unknown>>;
    const instance = (
        definition as unknown as (api: {
            config: {token: unknown; tokenExpire: number};
        }) => HandlerInstance
    )({
        config: {token: 'expired-access', tokenExpire: 0},
    });
    Object.setPrototypeOf(instance, base);
    await instance.ready();

    const token = await server.signEncrypt(
        {
            access_token: 'expired-access',
            expires_in: 1,
            refresh_token: 'refresh-token',
            refresh_token_expires_in: 3600,
        },
        client.keys.encrypt,
    );
    await instance.loginTokenCreateResponseReceive({body: {result: token}}, {});

    return {instance, execCalls: () => execCalls, sent};
}

test('a refused refresh keeps the server error type and message across MLE encryption', async t => {
    const {instance, execCalls, sent} = await sealedInvalidRefresh({
        type: 'login.refreshTokenExpired',
        message: 'Refresh token has expired',
        statusCode: 401,
    });

    let thrown: TokenError | undefined;
    try {
        await instance.send({$http: {headers: {}}}, {});
    } catch (error) {
        thrown = error as TokenError;
    }

    t.ok(thrown, 'the send rejects when the renewal is refused');
    t.equal(thrown?.type, 'login.refreshTokenExpired', 'the server error type survives');
    t.equal(thrown?.message, 'Refresh token has expired', 'the server error message survives');
    t.equal(thrown?.statusCode, 401, 'the error carries the refusal status');
    t.equal(thrown?.auth, true, 'the error stays auth-classified');
    t.equal(execCalls(), 1, 'the refresh endpoint was called once');

    await instance.send({$http: {headers: {}}}, {});
    t.equal(sent.length, 1, 'the subsequent call reaches the transport');
    t.equal(
        (sent[0].$http as {headers?: Record<string, unknown>})?.headers?.authorization,
        undefined,
        'tokens were cleared, so no Authorization header is sent',
    );
    t.equal(execCalls(), 1, 'no second refresh runs after the tokens were cleared');
});

test('a refused refresh without a server type falls back to rpc.refreshFailed', async t => {
    const {instance} = await sealedInvalidRefresh({message: 'Refresh refused'});

    let thrown: TokenError | undefined;
    try {
        await instance.send({}, {});
    } catch (error) {
        thrown = error as TokenError;
    }
    t.equal(thrown?.type, 'rpc.refreshFailed', 'a missing type falls back');
    t.equal(thrown?.message, 'Refresh refused', 'the server message survives');
    t.equal(thrown?.statusCode, 401, 'a missing status falls back to 401');
    t.equal(thrown?.auth, true, 'the fallback stays auth-classified');
});
