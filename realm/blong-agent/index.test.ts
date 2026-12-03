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

await serverPlatform.stop();
await fakeGithub.stop();
