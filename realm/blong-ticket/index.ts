import {server} from '@feasibleone/blong';

/**
 * index.ts — standalone server bootstrap for `ticket` integration tests.
 *
 * Only the `ticket` realm and the test runner are children. The framework
 * realms it reuses — blong-server (`srv`), login, core, access and blong — are
 * loaded by the loader before any suite child, so `testRealm.testDispatch` is
 * the last port to claim the `test` namespace and serves `test.run.*`. The
 * `dev` blocks below still name them, because a config block is where a realm
 * is configured and not a child declaration.
 *
 * RBAC is enforced on the gateway: the access realm resolves the caller's allowed
 * actions, and a call without one is answered 403.
 */
export default server(() => ({
    url: import.meta.url,
    children: [
        /** `ticket` management realm */
        async function ticket() {
            return import('./server.ts');
        },
        /** Server-hosted test runner (test intents only) */
        async function testRealm() {
            return import('@feasibleone/blong-test/server.ts');
        },
    ],
    config: {
        default: {
            // Enforce RBAC on the gateway — resolves allowed actions for the
            // authenticated user (access realm), 403 when not authorized.
            gateway: {authorize: 'access.authorization.list'},
        },
        dev: {
            srv: {},
            core: {},
            access: {},
            ticket: {
                // What the mirror dials. Nothing here is the run's own secret: a deployment seals
                // `github.auth` and `githubWebhook.secret` in its rc file, and a test names its fake
                // through the same mechanism — the rc env convention
                // (`blong_<trailing intent>_ticket__github__baseUrl`), which merges over this block
                // (`@@D-1086`).
                github: {baseUrl: 'https://api.github.com'},
                // GitHub's hook: a test signs a delivery itself and reads the chain's answer, so the
                // port replies synchronously and listens on a port the kernel picks (`@@T-875`).
                githubWebhook: {
                    // `reply` makes the answer follow the pull, which is what a test observes; a
                    // deployment keeps the default `server` ack.
                    mode: 'reply',
                    server: {port: 18096},
                },
            },
            login: {},
            testRealm: {
                // Only this realm's server groups may be started from the Test
                // runs console; the runner refuses every other method.
                testRun: {
                    serverGroups: [
                        'test.ticket',
                        'test.sprint',
                        'test.event',
                        'test.transition',
                        'test.claim',
                        'test.mirror',
                        'test.push',
                        'test.pull',
                        'test.webhook',
                        'test.board',
                    ],
                },
            },
        },
        integration: {
            watch: {
                test: [
                    'test.ticket',
                    'test.sprint',
                    'test.event',
                    'test.transition',
                    'test.claim',
                    'test.mirror',
                    'test.push',
                    'test.pull',
                    'test.webhook',
                    'test.board',
                ],
            },
            testRealm: {
                testRun: {
                    serverGroups: [
                        'test.ticket',
                        'test.sprint',
                        'test.event',
                        'test.transition',
                        'test.claim',
                        'test.mirror',
                        'test.push',
                        'test.pull',
                        'test.webhook',
                        'test.board',
                    ],
                },
            },
        },
        // Playwright drives the UI; the server does not need to run every test
        // group on boot, and those runs share the database with the console.
        playwright: {
            watch: {test: []},
        },
        'test-ui': {
            testRealm: {
                testRun: {
                    serverGroups: [
                        'test.ticket',
                        'test.sprint',
                        'test.event',
                        'test.transition',
                        'test.claim',
                    ],
                },
            },
        },
    },
}));
