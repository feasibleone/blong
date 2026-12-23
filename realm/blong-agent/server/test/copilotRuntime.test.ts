import {createRequire} from 'node:module';
import {existsSync, mkdirSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

import {test} from 'tap';

import {startByokSim} from './byokSim.ts';
import {
    runtimeBinary,
    runtimeBinarySkip,
    runtimeBinarySkipFor,
    sdkRuntimeBinary,
    startCopilotRuntime,
} from './copilotRuntime.ts';

interface ISdk {
    CopilotClient: new (options: Record<string, unknown>) => {
        start: () => Promise<void>;
        ping: (message: string) => Promise<{message?: string}>;
        createSession: (options: Record<string, unknown>) => Promise<{
            sessionId?: string;
            sendAndWait: (prompt: {prompt: string}, timeoutMs: number) => Promise<unknown>;
            disconnect: () => Promise<void>;
        }>;
        stop: () => Promise<void>;
    };
    RuntimeConnection: {
        forTcp: (host: string, port: number, options?: Record<string, unknown>) => unknown;
    };
}

const loadSdk = async (): Promise<ISdk> => {
    const sdk = createRequire(
        join(process.cwd(), '../../core/blong-gogo/package.json'),
    ).resolve('@microsoft/copilot-sdk');
    return (await import(pathToFileURL(sdk).href)) as ISdk;
};

test('a missing runtime skips locally and fails in CI', t => {
    t.equal(
        runtimeBinarySkipFor(undefined, false),
        'no copilot-runtime binary is installed',
        'a developer machine skips with the reason',
    );
    t.equal(runtimeBinarySkipFor(undefined, true), false, 'CI does not skip');
    t.equal(runtimeBinarySkipFor('/bin/runtime', true), false, 'or a resolved binary does not either');
    t.end();
});

test('the runtime binary resolves when one is installed', {skip: runtimeBinarySkip()}, async t => {
    const binary = runtimeBinary();
    if (!binary) {
        t.ok(binary, 'a copilot-runtime binary must resolve in CI');
        t.end();
        return;
    }
    t.match(binary, /copilot-runtime$/, 'the resolved path names the runtime binary');
    t.end();
});

test(
    'the SDK platform prebuild resolves through the SDK dependency',
    {skip: runtimeBinarySkip(sdkRuntimeBinary())},
    t => {
        const binary = sdkRuntimeBinary();
        if (!binary) {
            t.ok(binary, 'an SDK copilot-runtime prebuild must resolve in CI');
            t.end();
            return;
        }
        t.match(binary, /copilot-runtime$/, 'the SDK prebuild is the runtime binary');
        t.ok(existsSync(binary), 'and it exists on disk');
        t.end();
    },
);

test('a spawned runtime answers a session over BYOK', {skip: runtimeBinarySkip()}, async t => {
    const binary = runtimeBinary();
    if (!binary) {
        t.ok(binary, 'a copilot-runtime binary must resolve in CI');
        t.end();
        return;
    }
    const root = mkdtempSync(join(tmpdir(), 'blong-copilot-runtime-'));
    t.teardown(() => rmSync(root, {recursive: true, force: true}));
    const workspace = join(root, 'repo');
    mkdirSync(workspace, {recursive: true});
    const sim = await startByokSim({turns: [() => ({text: 'ready'})]});
    t.teardown(() => sim.stop());
    const runtime = await startCopilotRuntime({workspace, stateRoot: root, binary});
    t.teardown(() => runtime.stop());
    t.match(runtime.runtimeUrl, /^127\.0\.0\.1:\d+$/, 'it listens on a loopback port');

    const sdk = await loadSdk();
    const client = new sdk.CopilotClient({
        mode: 'coding-agent',
        runtime: sdk.RuntimeConnection.forTcp('127.0.0.1', runtime.port, {
            connectionToken: runtime.token,
        }),
    });
    await client.start();
    t.teardown(async () => {
        await Promise.resolve(client.stop()).catch(() => undefined);
    });
    const pong = await client.ping('blong');
    t.match(String(pong.message ?? ''), /pong: blong/, 'the runtime answers a ping');
    const session = await client.createSession({
        model: sim.model,
        github: {capi: {enabled: false}},
        inference: {
            defaultProvider: 'byok',
            providers: [
                {
                    name: 'byok',
                    type: 'openai',
                    baseUrl: sim.url,
                    apiKey: 'byok-test',
                    wireApi: 'completions',
                },
            ],
        },
        workingDirectory: workspace,
    });
    t.ok(session.sessionId, 'the runtime created a session');
    const result = await session.sendAndWait({prompt: 'say ready'}, 20_000);
    t.match(
        JSON.stringify(result),
        /"content":"ready"/,
        'the runtime drove one turn through the BYOK simulator',
    );
    t.equal(sim.requests.length, 1, 'and the model saw exactly one completion request');
    await session.disconnect();
    t.end();
});
