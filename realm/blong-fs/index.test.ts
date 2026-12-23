/**
 * index.test.ts — Tap test runner for `fs` integration tests.
 *
 * Loads the server platform and runs the groups wired in `index.ts` (`integration.watch.test`),
 * then exercises the real gateway routes (JWT and RBAC, filesystem round trips, shell streaming).
 * A fake Kubernetes API server and fake target pod are started before the suite loads so the two-pod
 * path is exercised through the pod proxy.
 *
 * Usage:
 *   node --run ci-test    (via blong-dev test, which uses this file)
 *   node index.test.ts    (direct tap invocation)
 */
import {spawn} from 'node:child_process';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {hostname} from 'node:os';
import {join} from 'node:path';

import load from '@feasibleone/blong-gogo';
import tap, {Test} from 'tap';

import {
    FS_TEST_GOGO_ROOT,
    FS_TEST_MAX_FILE_SIZE,
    FS_TEST_ROOT,
    FS_TEST_SUITE_ROOT,
    FS_TEST_TARGET_POD,
} from './server/tests/testConfig.ts';
import {
    FS_TEST_CLUSTER_TOKEN,
    freePort,
    loginToken,
    startFakeCluster,
} from './server/tests/testSupport.ts';

const gatewayPort = await freePort();
const cluster = await startFakeCluster();
const tokenDir = await mkdtemp(join(FS_TEST_ROOT, 'tokens-'));
const tokenFile = join(tokenDir, 'token');
await writeFile(tokenFile, FS_TEST_CLUSTER_TOKEN);
process.env['BLONG_FS_TEST_CLUSTER_URL'] = cluster.apiUrl;
process.env['BLONG_FS_TEST_TOKEN_FILE'] = tokenFile;
process.env['BLONG_FS_TEST_GATEWAY_PORT'] = String(gatewayPort);

const intents = ['microservice', 'integration', 'dev', ...(process.env.CI ? ['ci'] : [])];
const manifest: Record<string, unknown> = {};
const serverSuite = (await import('./index.ts')).default;
const serverPlatform = await load(serverSuite, 'blong-fs', 'blong-fs', intents, manifest);
await serverPlatform.start({});

await serverPlatform.test(undefined);

const port = await (manifest.gatewayPort as Promise<number> | number);
const baseUrl = `http://127.0.0.1:${port}`;
const localPod = hostname();

interface IFrame {
    type?: string;
    data?: string;
    code?: number;
    reason?: string;
    error?: {type?: string; statusCode?: number; message?: string};
}

const parseSse = (text: string): IFrame[] => {
    const frames: IFrame[] = [];
    for (const block of text.split(/\r?\n\r?\n/)) {
        const payload = block
            .split(/\r?\n/)
            .filter(line => line.startsWith('data:'))
            .map(line => line.slice(5).replace(/^\s/, ''))
            .join('\n');
        if (payload) frames.push(JSON.parse(payload) as IFrame);
    }
    return frames;
};

const fsCall = async (
    path: string,
    options: {
        token?: string;
        method?: string;
        body?: BodyInit;
        raw?: boolean;
        headers?: Record<string, string>;
    } = {},
): Promise<Response> => {
    const headers: Record<string, string> = {...options.headers};
    if (options.token) headers.authorization = `Bearer ${options.token}`;
    if (options.raw) {
        headers['content-type'] ??= 'application/octet-stream';
    } else if (options.body !== undefined) {
        headers['content-type'] ??= 'application/json';
    }
    return fetch(`${baseUrl}${path}`, {
        method: options.method ?? (options.body === undefined ? 'GET' : 'POST'),
        headers,
        ...(options.body !== undefined && {body: options.body}),
    });
};

const admin = await loginToken(baseUrl, 'testAdmin', 'testPassword');
const manager = await loginToken(baseUrl, 'testManager', 'testPassword');
const viewer = await loginToken(baseUrl, 'testViewer', 'testPassword');

await tap.test('gateway routes require a JWT and the seeded capability', async (test: Test) => {
    test.equal((await fsCall('/rpc/fs/targets')).status, 401, 'a missing token is 401');
    test.equal(
        (await fsCall('/rpc/fs/targets', {token: 'not-a-token'})).status,
        401,
        'an invalid token is 401',
    );
    test.equal(
        (await fsCall('/rpc/fs/targets', {token: viewer})).status,
        403,
        'Customer has no fs capability and is refused with 403',
    );
    test.equal(
        (await fsCall('/rpc/fs/targets', {token: manager})).status,
        200,
        'Manager holds fsRead and reaches targets',
    );
    const bridged = await fetch(`${baseUrl}/rpc/fs/targets`, {
        headers: {'x-blong-fs-authorization': `Bearer ${admin}`},
    });
    test.equal(
        bridged.status,
        200,
        'the target-pod token bridge installs the forwarded token before authentication',
    );
    const managerShell = await fetch(`${baseUrl}/rpc/fs/${localPod}/shell`, {
        method: 'POST',
        headers: {
            authorization: `Bearer ${manager}`,
            'content-type': 'application/json',
            accept: 'text/event-stream',
        },
        body: JSON.stringify({root: 'suite', command: 'true'}),
    });
    test.equal(managerShell.status, 403, 'Manager lacks fsShell and shell is refused');
});

await tap.test('targets, roots and info answer through the gateway', async (test: Test) => {
    const targets = await fsCall('/rpc/fs/targets', {token: admin});
    test.equal(targets.status, 200, 'targets answers');
    const targetBody = (await targets.json()) as {
        targets: Array<{
            podName: string;
            nodeName?: string;
            labels?: Record<string, string>;
            ready?: boolean;
        }>;
    };
    test.same(
        targetBody.targets.map(target => target.podName),
        [FS_TEST_TARGET_POD],
        'the eligible fs pod is listed and the plain pod is filtered out',
    );
    test.equal(targetBody.targets[0]?.nodeName, 'fake-node', 'the pod node is reported');

    const roots = await fsCall(`/rpc/fs/${localPod}/roots`, {token: admin});
    test.equal(roots.status, 200, 'the local pod answers roots');
    test.equal(roots.headers.get('x-blong-fs-pod'), localPod, 'the answer names the local pod');
    test.same(
        ((await roots.json()) as {roots: string[]}).roots,
        ['suite', 'gogo'],
        'both configured roots are listed',
    );

    const info = await fsCall(`/rpc/fs/${localPod}/info`, {token: admin});
    test.equal(info.status, 200, 'info answers');
    const infoBody = (await info.json()) as {
        podName: string;
        roots: string[];
        shellEnabled: boolean;
        enabled: boolean;
    };
    test.equal(infoBody.podName, localPod, 'info names the pod that answered');
    test.equal(infoBody.enabled, true, 'the realm reports itself enabled');
    test.equal(infoBody.shellEnabled, true, 'shell is enabled for the integration run');
    test.same(infoBody.roots, ['suite', 'gogo'], 'info names the configured roots');
});

await tap.test(
    'filesystem routes round-trip across both roots with typed errors',
    async (test: Test) => {
        const prefix = `http-${Date.now()}`;
        const mkdir = await fsCall(`/rpc/fs/${localPod}/mkdir/suite/${prefix}/nested`, {
            token: admin,
            method: 'POST',
        });
        test.equal(mkdir.status, 200, 'mkdir creates nested directories');

        const content = Buffer.alloc(64 * 1024);
        for (let index = 0; index < content.length; index += 1) {
            content[index] = (index * 17 + 3) % 256;
        }
        const write = await fsCall(`/rpc/fs/${localPod}/write/suite/${prefix}/nested/file.bin`, {
            token: admin,
            method: 'POST',
            body: new Uint8Array(content),
            raw: true,
        });
        test.equal(write.status, 200, 'write streams the binary body');
        test.equal(write.headers.get('x-blong-fs-pod'), localPod, 'write names the local pod');
        const writeBody = (await write.json()) as {success: boolean; size: number};
        test.equal(writeBody.size, content.length, 'write reports the byte count');

        const read = await fsCall(`/rpc/fs/${localPod}/read/suite/${prefix}/nested/file.bin`, {
            token: admin,
        });
        test.equal(read.status, 200, 'read answers');
        test.equal(
            read.headers.get('content-type'),
            'application/octet-stream',
            'read sets the binary content type',
        );
        test.equal(
            read.headers.get('content-length'),
            String(content.length),
            'and the content length',
        );
        test.ok(
            Buffer.from(await read.arrayBuffer()).equals(content),
            'the binary file survives the round trip',
        );

        const stat = await fsCall(`/rpc/fs/${localPod}/stat/suite/${prefix}/nested/file.bin`, {
            token: admin,
        });
        const statBody = (await stat.json()) as {type: string; size: number};
        test.equal(stat.status, 200, 'stat answers');
        test.equal(statBody.type, 'file', 'stat names the type');
        test.equal(statBody.size, content.length, 'stat names the size');

        const readdir = await fsCall(`/rpc/fs/${localPod}/readdir/suite/${prefix}/nested`, {
            token: admin,
        });
        test.equal(readdir.status, 200, 'readdir answers');
        test.same(
            ((await readdir.json()) as Array<{name: string}>).map(entry => entry.name),
            ['file.bin'],
            'readdir lists the file',
        );

        const gogoText = `gogo-${prefix}`;
        test.equal(
            (
                await fsCall(`/rpc/fs/${localPod}/write/gogo/${prefix}.txt`, {
                    token: admin,
                    method: 'POST',
                    body: gogoText,
                    raw: true,
                })
            ).status,
            200,
            'write works in the gogo root',
        );
        test.equal(
            await readFile(join(FS_TEST_GOGO_ROOT, `${prefix}.txt`), 'utf8'),
            gogoText,
            'the gogo file lands in the gogo root',
        );

        const renamed = await fsCall(`/rpc/fs/${localPod}/rename`, {
            token: admin,
            method: 'POST',
            body: JSON.stringify({
                root: 'suite',
                oldPath: `${prefix}/nested/file.bin`,
                newPath: `${prefix}/nested/moved.bin`,
                overwrite: false,
            }),
        });
        test.equal(renamed.status, 200, 'rename moves a file');

        await writeFile(join(FS_TEST_SUITE_ROOT, prefix, 'nested', 'existing.bin'), 'existing');
        const conflict = await fsCall(`/rpc/fs/${localPod}/rename`, {
            token: admin,
            method: 'POST',
            body: JSON.stringify({
                root: 'suite',
                oldPath: `${prefix}/nested/moved.bin`,
                newPath: `${prefix}/nested/existing.bin`,
                overwrite: false,
            }),
        });
        test.equal(
            conflict.status,
            409,
            'rename without overwrite refuses an existing destination',
        );
        test.equal(
            ((await conflict.json()) as {error: {type: string}}).error.type,
            'fs.exists',
            'the conflict is a typed fs.exists error',
        );
        const overwritten = await fsCall(`/rpc/fs/${localPod}/rename`, {
            token: admin,
            method: 'POST',
            body: JSON.stringify({
                root: 'suite',
                oldPath: `${prefix}/nested/moved.bin`,
                newPath: `${prefix}/nested/existing.bin`,
                overwrite: true,
            }),
        });
        test.equal(overwritten.status, 200, 'rename with overwrite replaces the destination');

        const copied = await fsCall(`/rpc/fs/${localPod}/copy`, {
            token: admin,
            method: 'POST',
            body: JSON.stringify({
                root: 'suite',
                source: `${prefix}/nested/existing.bin`,
                destination: `${prefix}/nested/copied.bin`,
                overwrite: false,
            }),
        });
        test.equal(copied.status, 200, 'copy duplicates a file');

        const nonEmpty = await fsCall(
            `/rpc/fs/${localPod}/delete/suite/${prefix}?recursive=false`,
            {token: admin, method: 'DELETE'},
        );
        test.equal(nonEmpty.status, 409, 'deleting a non-empty directory without recursive is 409');
        const deleted = await fsCall(`/rpc/fs/${localPod}/delete/suite/${prefix}?recursive=true`, {
            token: admin,
            method: 'DELETE',
        });
        test.equal(deleted.status, 200, 'recursive delete removes the tree');

        const missing = await fsCall(`/rpc/fs/${localPod}/read/suite/${prefix}/absent`, {
            token: admin,
        });
        test.equal(missing.status, 404, 'a missing file is 404');
        test.equal(
            ((await missing.json()) as {error: {type: string}}).error.type,
            'fs.notFound',
            'and names fs.notFound',
        );
        const unknownRoot = await fsCall(`/rpc/fs/${localPod}/read/unknown/file`, {token: admin});
        test.equal(unknownRoot.status, 404, 'an unknown root is 404');
        test.equal(
            ((await unknownRoot.json()) as {error: {type: string}}).error.type,
            'fs.rootUnknown',
            'and names fs.rootUnknown',
        );
        const escaped = await fsCall(`/rpc/fs/${localPod}/rename`, {
            token: admin,
            method: 'POST',
            body: JSON.stringify({
                root: 'suite',
                oldPath: `${prefix}/nested/copied.bin`,
                newPath: '../escaped.bin',
                overwrite: false,
            }),
        });
        test.equal(escaped.status, 422, 'a traversal is refused with 422');
        test.equal(
            ((await escaped.json()) as {error: {type: string}}).error.type,
            'fs.pathOutsideRoot',
            'and names fs.pathOutsideRoot',
        );

        const tooLarge = await fsCall(`/rpc/fs/${localPod}/write/suite/${prefix}-big.bin`, {
            token: admin,
            method: 'POST',
            body: new Uint8Array(FS_TEST_MAX_FILE_SIZE + 1),
            raw: true,
        });
        test.equal(tooLarge.status, 413, 'a body over the configured limit is 413');
        test.equal(
            ((await tooLarge.json()) as {error: {type: string}}).error.type,
            'fs.tooLarge',
            'and names fs.tooLarge',
        );
        const partial = await fsCall(`/rpc/fs/${localPod}/stat/suite/${prefix}-big.bin`, {
            token: admin,
        });
        test.equal(partial.status, 404, 'the partial file is removed after the refusal');
    },
);

await tap.test('shell streams frames, exit status and refusals', async (test: Test) => {
    const shell = async (
        body: Record<string, unknown>,
        token = admin,
    ): Promise<{status: number; frames: IFrame[]}> => {
        const response = await fetch(`${baseUrl}/rpc/fs/${localPod}/shell`, {
            method: 'POST',
            headers: {
                authorization: `Bearer ${token}`,
                'content-type': 'application/json',
                accept: 'text/event-stream',
            },
            body: JSON.stringify(body),
        });
        const text = await response.text();
        return {
            status: response.status,
            frames: response.status === 200 ? parseSse(text) : [],
        };
    };

    const exited = await shell({
        root: 'suite',
        command: 'printf hello; printf err >&2; exit 3',
    });
    test.equal(exited.status, 200, 'shell starts a stream');
    test.ok(
        exited.frames.some(frame => frame.type === 'stdout' && frame.data?.includes('hello')),
        'stdout text arrives as a text chunk',
    );
    test.ok(
        exited.frames.some(frame => frame.type === 'stderr' && frame.data?.includes('err')),
        'stderr text arrives as a text chunk',
    );
    test.equal(
        exited.frames.find(frame => frame.type === 'exit')?.code,
        3,
        'the terminal frame carries the real exit code',
    );

    const gogo = await shell({root: 'gogo', command: 'pwd'});
    test.equal(gogo.status, 200, 'shell starts in the gogo root');
    test.ok(
        gogo.frames.some(
            frame => frame.type === 'stdout' && frame.data?.includes(FS_TEST_GOGO_ROOT),
        ),
        'the working directory is the gogo root',
    );
    test.equal(
        gogo.frames.find(frame => frame.type === 'exit')?.code,
        0,
        'a successful command exits 0',
    );

    const missingCwd = await shell({root: 'suite', command: 'true', cwd: 'no-such-dir'});
    test.equal(missingCwd.status, 200, 'a missing cwd ends the stream with an error frame');
    test.equal(
        missingCwd.frames.find(frame => frame.error)?.error?.type,
        'fs.notFound',
        'the error frame names the missing path',
    );
    const escape = await shell({root: 'suite', command: 'true', cwd: '../..'});
    test.equal(
        escape.frames.find(frame => frame.error)?.error?.type,
        'fs.pathOutsideRoot',
        'a cwd outside the root is refused',
    );
});

await tap.test('a token minted here verifies on another process carrying the suite', async test => {
    const childPort = await freePort();
    const script = `
        import load from '@feasibleone/blong-gogo';
        const suite = (await import('./index.ts')).default;
        const manifest = {};
        const platform = await load(suite, 'blong-fs', 'blong-fs', ['microservice', 'integration', 'dev'], manifest);
        await platform.start({});
        console.log('FS_CHILD_READY ' + String(await manifest.gatewayPort));
    `;
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
        cwd: process.cwd(),
        env: {
            ...process.env,
            BLONG_FS_TEST_GATEWAY_PORT: String(childPort),
            BLONG_FS_TEST_CLUSTER_URL: cluster.apiUrl,
            BLONG_FS_TEST_TOKEN_FILE: tokenFile,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const ready = new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`child did not start: ${output}`)), 20000);
        child.stdout.on('data', (chunk: Buffer) => {
            output += chunk.toString();
            const match = /FS_CHILD_READY (\d+)/.exec(output);
            if (match) {
                clearTimeout(timer);
                resolve(match[1] ?? '');
            }
        });
        child.stderr.on('data', (chunk: Buffer) => {
            output += chunk.toString();
        });
        child.once('exit', code => {
            clearTimeout(timer);
            reject(new Error(`child exited ${code}: ${output}`));
        });
    });
    try {
        const childGatewayPort = Number(await ready);
        const response = await fetch(`http://127.0.0.1:${childGatewayPort}/rpc/fs/targets`, {
            headers: {authorization: `Bearer ${admin}`},
        });
        test.equal(
            response.status,
            200,
            'the second process accepts the token minted by the first',
        );
        const body = (await response.json()) as {targets: Array<{podName: string}>};
        test.same(
            body.targets.map(target => target.podName),
            [FS_TEST_TARGET_POD],
            'and answers from its own configured pod list',
        );
    } finally {
        child.kill('SIGTERM');
        await new Promise<void>(resolve => {
            if (child.exitCode !== null) resolve();
            else child.once('exit', () => resolve());
        });
        await rm(tokenDir, {recursive: true, force: true}).catch(() => undefined);
    }
});

await tap.test('the gateway from the first process only listens on the shared port', async test => {
    test.equal(port, gatewayPort, 'the run listens on the port the fake pod proxy names');
    test.ok(FS_TEST_TARGET_POD.length > 0, 'the target pod fixture is named');
});

await serverPlatform.stop();
await cluster.stop();
await rm(tokenDir, {recursive: true, force: true});
await rm(FS_TEST_ROOT, {recursive: true, force: true});
