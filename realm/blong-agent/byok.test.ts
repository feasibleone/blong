/**
 * byok.test.ts — the isolated end-to-end plan lifecycle, against the real local runtime.
 *
 * The run owns a temporary repository, state directories and MySQL database; the real
 * `copilot-runtime` is pointed at a scripted BYOK provider, and the chat realm's Slack listener and
 * simulator carry the channel workflow. Nothing reaches production Slack, GitHub, Hindsight or the
 * production counter. A machine without the runtime binary skips explicitly outside CI, and fails
 * in CI so a runner that lost the binary cannot pass silently (`@@D-1372`).
 */
import load from '@feasibleone/blong-gogo';
import tap from 'tap';

import {createByokScenario} from './server/test/byokScenario.ts';
import {startByokSim} from './server/test/byokSim.ts';
import {createByokStage, setByokRun, verifyStageIsolation} from './server/test/byokStage.ts';
import {
    runtimeBinary,
    runtimeBinarySkip,
    startCopilotRuntime,
} from './server/test/copilotRuntime.ts';

const binary = runtimeBinary();
if (!binary) {
    await tap.test('agent byok lifecycle', {skip: runtimeBinarySkip(binary)}, t => {
        t.ok(binary, 'a copilot-runtime binary must resolve in CI');
        t.end();
    });
} else {
    const intents = ['microservice', 'integration', 'dev', 'byok'];
    const stage = await createByokStage();
    let runtime: Awaited<ReturnType<typeof startCopilotRuntime>> | undefined;
    let sim: Awaited<ReturnType<typeof startByokSim>> | undefined;
    let platform: Awaited<ReturnType<typeof load>> | undefined;
    try {
        const scenario = createByokScenario();
        sim = await startByokSim({turns: scenario.turns, state: scenario.state});
        runtime = await startCopilotRuntime({
            workspace: stage.repo,
            stateRoot: stage.root,
            binary: binary as string,
        });
        const overrides: Record<string, string> = {
            ...stage.env,
            blong_byok_agent__engine__accounts__byok__kind: 'copilot',
            blong_byok_agent__engine__accounts__byok__runtimeUrl: runtime.runtimeUrl,
            blong_byok_agent__engine__accounts__byok__runtimeToken: runtime.token,
            blong_byok_agent__engine__accounts__byok__workspaceRoot: stage.repo,
            blong_byok_agent__engine__accounts__byok__modelName: sim.model,
            blong_byok_agent__engine__accounts__byok__baseUrl: sim.url,
            blong_byok_agent__engine__accounts__byok__apiKey: 'byok-test',
            blong_byok_agent__engine__accounts__byok__githubLogin: 'blong-e2e',
            blong_byok_agent__engine__accounts__byok__timeoutMs: '120000',
        };
        for (const [key, value] of Object.entries(overrides)) process.env[key] = value;
        const serverSuite = (await import('./index.ts')).default;
        const manifest: Record<string, unknown> = {};
        platform = await load(serverSuite, 'blong-agent', 'blong-agent', intents, manifest);
        await platform.start({});
        const gatewayPort = await (manifest['gatewayPort'] as Promise<number> | number);
        stage.writeCallRc(gatewayPort);
        const isolation = await verifyStageIsolation(stage, gatewayPort);
        if (!isolation.ok)
            throw new Error(`the byok stage is not isolated: ${isolation.problems.join('; ')}`);
        setByokRun({stage, sim, runtime, gatewayPort});
        await tap.test('agent byok lifecycle', async test => {
            await platform!.test(test);
        });
    } finally {
        setByokRun(undefined);
        await platform?.stop?.();
        await runtime?.stop();
        await sim?.stop();
        await stage.teardown();
    }
}
