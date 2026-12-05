/**
 * index.test.ts — Tap test runner for `ticket` integration tests.
 *
 * Loads both the server and browser platforms, then runs tests on each:
 *  - server: `test.ticket` — add a `ticket` then find it
 *  - browser: `test.ticket.flow` — HTTP-level access control (401/403/200)
 *
 * Usage:
 *   node --run ci-test    (via blong-dev test, which uses this file)
 *   node index.test.ts    (direct tap invocation)
 */
import load from '@feasibleone/blong-gogo';
import tap, {Test} from 'tap';

import browserSuite from './browser-test.ts';
import {pointTicketConfigAt, startFakeGithub} from './server/test/githubFake.ts';

// `tap` activates the mirror test groups, which this entry runs against a fake: the backend's own
// `integration` block deliberately does not list them, because a normal dev start points at the real
// GitHub (`@@D-1104`). It is inserted before the trailing intent, whose name is the rc/env prefix.
const intents = ['microservice', 'integration', 'tap', 'dev', ...(process.env.CI ? ['ci'] : [])];

// The mirror's driver is the real Octokit and the hook's secret is the run's, so both are named
// through the configuration system before the suite loads: the fake's address, and the secret the
// deliveries in `testWebhook` sign themselves with (`@@T-872` `@@D-1086`).
const github = await startFakeGithub();
pointTicketConfigAt(intents.at(-1)!, {
    'ticket.github.baseUrl': github.url,
    'ticket.githubWebhook.secret': 'test-secret',
});
const serverSuite = (await import('./index.ts')).default;
const manifest: Record<string, unknown> = {};

const [serverPlatform, browserPlatform] = await Promise.all([
    load(serverSuite, 'blong-ticket', 'blong-ticket', intents, manifest),
    load(browserSuite, 'blong-ticket', 'blong-ticket', intents, manifest),
]);
await Promise.all([serverPlatform.start({}), browserPlatform.start({})]);
await tap.test('ticket flow (server)', async (test: Test) => {
    await serverPlatform.test(test);
});
await tap.test('ticket flow (browser)', async (test: Test) => {
    await browserPlatform.test(test);
});
await Promise.all([serverPlatform.stop(), browserPlatform.stop()]);
await github.stop();
