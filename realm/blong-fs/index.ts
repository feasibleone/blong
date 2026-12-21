import {server} from '@feasibleone/blong';

import {
    FS_TEST_GOGO_ROOT,
    FS_TEST_MAX_FILE_SIZE,
    FS_TEST_SUITE_ROOT,
    fsTestGatewayPort,
} from './testConfig.ts';

const gatewayPort = process.env['BLONG_FS_TEST_GATEWAY_PORT'];
const gatewayPortNumber = gatewayPort ? fsTestGatewayPort() : undefined;
const k8s = {
    ...(process.env['BLONG_FS_TEST_CLUSTER_URL'] && {
        apiServerUrl: process.env['BLONG_FS_TEST_CLUSTER_URL'],
    }),
    ...(process.env['BLONG_FS_TEST_TOKEN_FILE'] && {
        tokenFile: process.env['BLONG_FS_TEST_TOKEN_FILE'],
    }),
    kubeNamespace: 'test',
    podSelector: 'blong.feasible.one/namespace-fs=true',
};

/**
 * index.ts — standalone server bootstrap for `fs` integration tests.
 *
 * Only the `fs` realm and the test runner are children. The framework realms it reuses — blong-server
 * (`srv`), login, core, access and blong — are loaded by the loader before any suite child. RBAC is
 * enforced on the gateway: the access realm resolves the caller's allowed actions, and a call
 * without one is answered 403.
 */
export default server(() => ({
    url: import.meta.url,
    children: [
        /** the `fs` realm */
        async function fs() {
            return import('./server.ts');
        },
        /** Server-hosted test runner (test intents only) */
        async function testRealm() {
            return import('@feasibleone/blong-test/server.ts');
        },
    ],
    config: {
        default: {
            // Enforce RBAC on the gateway — resolves allowed actions for the authenticated user.
            gateway: {
                authorize: 'access.authorization.list',
                ...(gatewayPortNumber && {port: gatewayPortNumber}),
            },
        },
        dev: {
            srv: {},
            core: {},
            access: {},
            login: {},
            fs: {
                fsDispatch: {
                    enabled: true,
                    roots: {suite: FS_TEST_SUITE_ROOT, gogo: FS_TEST_GOGO_ROOT},
                    maxFileSize: FS_TEST_MAX_FILE_SIZE,
                    gatewayPort: fsTestGatewayPort(),
                    shell: {enabled: true, timeoutMs: 2000, maxOutputBytes: 64 * 1024},
                },
                k8s,
            },
        },
        integration: {
            watch: {
                test: [
                    'test.config',
                    'test.library',
                    'test.routing',
                    'test.pod',
                ],
            },
            fs: {
                fsDispatch: {
                    enabled: true,
                    roots: {suite: FS_TEST_SUITE_ROOT, gogo: FS_TEST_GOGO_ROOT},
                    maxFileSize: FS_TEST_MAX_FILE_SIZE,
                    gatewayPort: fsTestGatewayPort(),
                    shell: {enabled: true, timeoutMs: 2000, maxOutputBytes: 64 * 1024},
                },
                k8s,
            },
            testRealm: {
                testRun: {
                    serverGroups: [],
                },
            },
        },
        playwright: {
            watch: {test: []},
        },
        'test-ui': {
            testRealm: {
                testRun: {serverGroups: []},
            },
        },
    },
}));
