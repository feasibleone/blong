import {handler} from '@feasibleone/blong';
import type {IAssert} from '@feasibleone/blong';
import {readFile, stat} from 'node:fs/promises';
import {hostname} from 'node:os';
import {join} from 'node:path';

import {
    FS_TEST_GOGO_ROOT,
    FS_TEST_SUITE_ROOT,
    fsTestGatewayPort,
    FS_TEST_TARGET_POD,
} from '../../../testConfig.ts';
import {
    FS_TEST_CLUSTER_TOKEN,
    fakeProxyLog,
    loginToken,
} from '../../../testSupport.ts';

const baseUrl = (): string => `http://127.0.0.1:${fsTestGatewayPort()}`;

export default handler(({lib: {group}}) => ({
    testPod: () =>
        group('pod')([
            async function writesAndReadsThroughPodProxy(assert: IAssert) {
                const token = await loginToken(baseUrl(), 'testAdmin', 'testPassword');
                const suiteBytes = Buffer.alloc(1_500_000);
                for (let index = 0; index < suiteBytes.length; index += 1) {
                    suiteBytes[index] = (index * 37 + 11) % 256;
                }
                const before = fakeProxyLog.length;
                const suiteName = `two-pod-${Date.now()}-suite.bin`;
                const suiteWrite = await fetch(
                    `${baseUrl()}/rpc/fs/${FS_TEST_TARGET_POD}/write/suite/${suiteName}`,
                    {
                        method: 'POST',
                        headers: {
                            authorization: `Bearer ${token}`,
                            'content-type': 'application/octet-stream',
                        },
                        body: suiteBytes,
                    },
                );
                assert.equal(suiteWrite.status, 200, 'the write through the pod proxy succeeds');
                assert.equal(
                    suiteWrite.headers.get('x-blong-fs-pod'),
                    FS_TEST_TARGET_POD,
                    'the answer names the target pod',
                );
                const entry = fakeProxyLog[before];
                assert.ok(entry, 'the request reached the fake Kubernetes API server');
                assert.equal(entry?.podName, FS_TEST_TARGET_POD, 'the proxy path names the target pod');
                assert.equal(
                    String(entry?.port),
                    String(fsTestGatewayPort()),
                    'the proxy path carries the configured gateway port',
                );
                assert.match(
                    entry?.proxyPath ?? '',
                    new RegExp(
                        `^/rpc/fs/${FS_TEST_TARGET_POD}/write/suite/${suiteName}$`,
                    ),
                    'the forwarded path names the target and the suite root',
                );
                assert.equal(
                    entry?.headers.authorization,
                    `Bearer ${FS_TEST_CLUSTER_TOKEN}`,
                    'the API server call uses the service account',
                );
                assert.equal(
                    entry?.headers['x-blong-fs-authorization'],
                    `Bearer ${token}`,
                    'the suite bearer token travels beside it',
                );
                const onDisk = await readFile(join(FS_TEST_SUITE_ROOT, suiteName));
                assert.ok(onDisk.equals(suiteBytes), 'the suite root received every byte');

                const gogoName = `two-pod-${Date.now()}-gogo.txt`;
                const gogoWrite = await fetch(
                    `${baseUrl()}/rpc/fs/${FS_TEST_TARGET_POD}/write/gogo/${gogoName}`,
                    {
                        method: 'POST',
                        headers: {
                            authorization: `Bearer ${token}`,
                            'content-type': 'application/octet-stream',
                        },
                        body: 'gogo-content',
                    },
                );
                assert.equal(gogoWrite.status, 200, 'the gogo write through the proxy succeeds');
                assert.equal(
                    await readFile(join(FS_TEST_GOGO_ROOT, gogoName), 'utf8'),
                    'gogo-content',
                    'the gogo root received the text',
                );

                const readBack = await fetch(
                    `${baseUrl()}/rpc/fs/${FS_TEST_TARGET_POD}/read/suite/${suiteName}`,
                    {headers: {authorization: `Bearer ${token}`}},
                );
                assert.equal(readBack.status, 200, 'the forwarded read answers');
                assert.equal(
                    readBack.headers.get('x-blong-fs-pod'),
                    FS_TEST_TARGET_POD,
                    'the read names the target pod',
                );
                const bytes = Buffer.from(await readBack.arrayBuffer());
                assert.ok(bytes.equals(suiteBytes), 'the binary file crosses the proxy intact');
            },

            async function refusesUnknownRootsAndTargets(assert: IAssert) {
                const token = await loginToken(baseUrl(), 'testAdmin', 'testPassword');
                const unknownRoot = await fetch(
                    `${baseUrl()}/rpc/fs/${FS_TEST_TARGET_POD}/write/nope/anything.txt`,
                    {
                        method: 'POST',
                        headers: {
                            authorization: `Bearer ${token}`,
                            'content-type': 'application/octet-stream',
                        },
                        body: 'x',
                    },
                );
                assert.equal(unknownRoot.status, 404, 'the target refuses an unknown root');
                const body = (await unknownRoot.json()) as {error?: {type?: string}};
                assert.equal(body.error?.type, 'fs.rootUnknown', 'and names the root error');

                const before = fakeProxyLog.length;
                for (const target of ['missing-pod', 'not-eligible']) {
                    const refused = await fetch(
                        `${baseUrl()}/rpc/fs/${target}/info`,
                        {headers: {authorization: `Bearer ${token}`}},
                    );
                    assert.equal(refused.status, 404, `"${target}" is refused with 404`);
                }
                assert.equal(
                    fakeProxyLog.length,
                    before,
                    'an ineligible target is refused before the pod proxy is called',
                );
            },

            async function requiresAuthAndShellFollowsGrants(assert: IAssert) {
                const unauthenticated = await fetch(`${baseUrl()}/rpc/fs/targets`);
                assert.equal(unauthenticated.status, 401, 'a missing token is 401');
                const token = await loginToken(baseUrl(), 'testAdmin', 'testPassword');
                const targets = await fetch(`${baseUrl()}/rpc/fs/targets`, {
                    headers: {authorization: `Bearer ${token}`},
                });
                assert.equal(targets.status, 200, 'a token with fsRead reaches targets');
                const manager = await loginToken(baseUrl(), 'testManager', 'testPassword');
                const managerShell = await fetch(
                    `${baseUrl()}/rpc/fs/${FS_TEST_TARGET_POD}/shell`,
                    {
                        method: 'POST',
                        headers: {
                            authorization: `Bearer ${manager}`,
                            'content-type': 'application/json',
                            accept: 'text/event-stream',
                        },
                        body: JSON.stringify({root: 'suite', command: 'true'}),
                    },
                );
                assert.equal(managerShell.status, 403, 'Manager lacks fsShell and is refused');
                const localShell = await fetch(
                    `${baseUrl()}/rpc/fs/${hostname()}/shell`,
                    {
                        method: 'POST',
                        headers: {
                            authorization: `Bearer ${token}`,
                            'content-type': 'application/json',
                            accept: 'text/event-stream',
                        },
                        body: JSON.stringify({root: 'gogo', command: 'pwd'}),
                    },
                );
                assert.equal(localShell.status, 200, 'Admin may start a shell');
                const body = await localShell.text();
                assert.match(body, /gogo/, 'the shell starts in the gogo root');
                assert.match(body, /"type":"exit"/, 'the stream ends with an exit frame');
                const files = await stat(join(FS_TEST_GOGO_ROOT));
                assert.ok(files.isDirectory());
            },
        ]),
}));
