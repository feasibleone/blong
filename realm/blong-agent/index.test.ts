/**
 * index.test.ts — Tap runner for the `agent` realm.
 *
 * Loads the server platform only: the realm has no browser layer. Every group wired in `index.ts`
 * (`integration.watch.test`) runs through `platform.test`, and the runner exists so the realm can
 * say what it registers before any ticket is claimed.
 *
 * Usage:
 *   node --run ci-test    (via blong-dev test, which uses this file)
 *   node index.test.ts    (direct tap invocation)
 */
import {randomUUID} from 'node:crypto';

import {createMleCrypto} from '@feasibleone/blong-mle';
import load from '@feasibleone/blong-gogo';
import tap, {Test} from 'tap';

// The ticket realm's mirror is exercised by the MVP group, so its driver is pointed at the fake
// before the suite loads — through the configuration system, the way a deployment names the real
// address (`@@doc:patterns/ticket#plan-tickets` `@@D-1086`).
const intents = ['microservice', 'integration', 'dev', ...(process.env.CI ? ['ci'] : [])];
const github = await import('@feasibleone/blong-ticket/testPorts.ts');
const fakeGithub = await github.startFakeGithub();
github.pointTicketConfigAt(intents.at(-1)!, {'ticket.github.baseUrl': fakeGithub.url});
const serverSuite = (await import('./index.ts')).default;
const manifest: Record<string, unknown> = {};

const serverPlatform = await load(serverSuite, 'blong-agent', 'blong-agent', intents, manifest);
await serverPlatform.start({});

await tap.test('agent realm starts', async (test: Test) => {
    const platform = serverPlatform as unknown as {methods?: Map<string, unknown>};
    const names = platform.methods ? Array.from(platform.methods.keys()) : [];
    // The boot lists components, not handlers: the adapter proves the fixture pool is attached and
    // `agent.db` proves the persistence group that the four tables arrive with (`@@D-707`).
    test.ok(names.includes('agent.task'), 'the task adapter is attached');
    test.ok(names.includes('agent.db'), 'the persistence group is attached');
});

// The realm's own groups, through the same runner a deployment uses (`integration.watch.test`). The
// boot check above is not enough: `blong-dev test` ran no group at all, so a ticket test that had
// drifted since it was written stayed green because nothing executed it (@@F-778).
await serverPlatform.test(undefined);

/**
 * Call `core.counter.next` through the real gateway, encrypted the way an MLE client does.
 *
 * Returns the HTTP status alongside the range, so a refused role asserts the gateway's 403 rather
 * than only the error sentence.
 */
async function gatewayCounterCall(
    url: string,
    username: string,
    password: string,
    counterName: string,
): Promise<{status: number; first?: number; last?: number}> {
    const crypto = await createMleCrypto({
        sign: {generate: {alg: 'EdDSA', use: 'sig'}},
        encrypt: {generate: {alg: 'ECDH-ES+A256KW', crv: 'P-384', use: 'enc'}},
    });
    type Key = Parameters<typeof crypto.signEncrypt>[1];
    const keysRes = await fetch(`${url}/rpc/login/.well-known/mle`);
    const remoteKeys = (await keysRes.json()) as {sign: Key; encrypt: Key};
    const loginParams = await crypto.signEncrypt({username, password}, remoteKeys.encrypt, {
        mlsk: crypto.keys.sign,
        mlek: crypto.keys.encrypt,
    });
    const loginRes = await fetch(`${url}/rpc/login/token/create`, {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'login.token.create',
            params: loginParams,
        }),
    });
    const loginBody = (await loginRes.json()) as {result?: string; error?: unknown};
    if (loginBody.error || !loginBody.result) {
        throw new Error(`login failed for ${username}: ${JSON.stringify(loginBody.error)}`);
    }
    const auth = (await crypto.decryptVerify(loginBody.result, remoteKeys.sign)) as {
        access_token: string;
        sign?: Key;
        encrypt?: Key;
    };
    const params = await crypto.signEncrypt(
        {counterName, count: 1},
        auth.encrypt ?? remoteKeys.encrypt,
    );
    const response = await fetch(`${url}/rpc/core/counter/next`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${auth.access_token}`,
        },
        body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'core.counter.next',
            params,
        }),
    });
    if (response.status !== 200) return {status: response.status};
    const body = (await response.json()) as {result?: string; error?: unknown};
    if (!body.result) throw new Error(`counter call failed: ${JSON.stringify(body.error)}`);
    const range = (await crypto.decryptVerify(
        body.result,
        auth.sign ?? remoteKeys.sign,
    )) as {first: number; last: number};
    return {status: response.status, ...range};
}

await tap.test('Agent CLI and Admin may allocate, a role without the capability gets 403', async test => {
    const port = await (manifest.gatewayPort as Promise<number> | number);
    const url = `http://127.0.0.1:${port}`;
    const counterName = `core.test.authorization.${randomUUID()}`;

    const agentCli = await gatewayCounterCall(
        url,
        'testAgentCli',
        'testPassword',
        counterName,
    );
    test.equal(agentCli.status, 200, 'Agent CLI calls the route');
    test.equal(agentCli.first, 1, 'and receives the first value');
    test.equal(agentCli.last, 1, 'of a single-value range');

    const admin = await gatewayCounterCall(url, 'testAdmin', 'testPassword', counterName);
    test.equal(admin.status, 200, 'Admin calls the route');
    test.equal(admin.first, 2, 'and draws the next value from the same mark');

    const denied = await gatewayCounterCall(url, 'testViewer', 'testPassword', counterName);
    test.equal(denied.status, 403, 'a role without the capability is refused with 403');
    test.equal(denied.first, undefined, 'and no value is reserved');
});

await serverPlatform.stop();
await fakeGithub.stop();
