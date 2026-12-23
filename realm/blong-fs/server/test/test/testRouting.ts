import type {IAssert, IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import http, {type IncomingMessage, type ServerResponse} from 'node:http';
import type {AddressInfo} from 'node:net';
import {join} from 'node:path';
import {Readable} from 'node:stream';

import {
    clusterListPods,
    clusterPodProxy,
    clusterProxyPath,
    clusterSettings,
} from '../../../cluster/clusterClient.ts';
import {
    fsForward,
    fsForwardAnswer,
    fsOperationPath,
    fsRequireTarget,
} from '../../../fs/fsDispatch.ts';
import {
    fsEligiblePods,
    fsPodMatchesSelector,
    fsSelectorPairs,
    fsSseFrames,
    type IFsPod,
} from '../../../fs/fsForward.ts';
import {FS_TEST_ROOT} from '../../../server/tests/testConfig.ts';

const readAll = async (stream: NodeJS.ReadableStream): Promise<Buffer> => {
    const chunks: Buffer[] = [];
    for await (const chunk of stream as AsyncIterable<Buffer | string>) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    return Buffer.concat(chunks);
};

const startServer = async (
    fn: (request: IncomingMessage, response: ServerResponse, body: Buffer) => void,
): Promise<{
    url: string;
    close: () => Promise<void>;
    requests: Array<{
        method?: string;
        url?: string;
        headers: IncomingMessage['headers'];
        body: Buffer;
    }>;
}> => {
    const requests: Array<{
        method?: string;
        url?: string;
        headers: IncomingMessage['headers'];
        body: Buffer;
    }> = [];
    const server = http.createServer((request, response) => {
        const chunks: Buffer[] = [];
        request.on('data', chunk => chunks.push(chunk as Buffer));
        request.on('end', () => {
            const body = Buffer.concat(chunks);
            requests.push({
                method: request.method,
                url: request.url,
                headers: request.headers,
                body,
            });
            fn(request, response, body);
        });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    return {
        url: `http://127.0.0.1:${port}`,
        requests,
        close: () => new Promise<void>(resolve => server.close(() => resolve())),
    };
};

const podList = {
    items: [
        {
            metadata: {name: 'pod-a', labels: {'blong.feasible.one/namespace-fs': 'true'}},
            spec: {nodeName: 'node-1'},
            status: {conditions: [{type: 'Ready', status: 'True'}]},
        },
        {
            metadata: {name: 'pod-b', labels: {'blong.feasible.one/namespace-fs': 'true'}},
            spec: {nodeName: 'node-2'},
            status: {conditions: [{type: 'Ready', status: 'True'}]},
        },
        {
            metadata: {name: 'pod-not-ready', labels: {'blong.feasible.one/namespace-fs': 'true'}},
            status: {conditions: [{type: 'Ready', status: 'False'}]},
        },
        {
            metadata: {name: 'pod-plain', labels: {}},
            status: {conditions: [{type: 'Ready', status: 'True'}]},
        },
    ],
};

export default handler(({lib: {group}}) => ({
    testRouting: () =>
        group('routing')([
            async function selectorAndEligibility(assert: IAssert) {
                assert.deepEqual(
                    fsSelectorPairs('a=1,b = two'),
                    [
                        ['a', '1'],
                        ['b', 'two'],
                    ],
                    'selector pairs are parsed',
                );
                const pods: IFsPod[] = [
                    {
                        podName: 'a',
                        labels: {'blong.feasible.one/namespace-fs': 'true'},
                        ready: true,
                    },
                    {podName: 'b', labels: {}, ready: true},
                    {
                        podName: 'c',
                        labels: {'blong.feasible.one/namespace-fs': 'true'},
                        ready: false,
                    },
                    {
                        podName: 'd',
                        labels: {'blong.feasible.one/namespace-fs': 'true', scope: 'other'},
                        ready: true,
                    },
                ];
                assert.ok(
                    fsPodMatchesSelector(pods[0]!, 'blong.feasible.one/namespace-fs=true'),
                    'the fs label matches',
                );
                assert.ok(
                    !fsPodMatchesSelector(pods[1]!, 'blong.feasible.one/namespace-fs=true'),
                    'a plain pod does not',
                );
                assert.deepEqual(
                    fsEligiblePods(pods, 'blong.feasible.one/namespace-fs=true', 'suite').map(
                        p => p.podName,
                    ),
                    ['a', 'd'],
                    'every ready labelled pod is eligible in suite scope',
                );
                assert.deepEqual(
                    fsEligiblePods(pods, 'blong.feasible.one/namespace-fs=true', 'other').map(
                        p => p.podName,
                    ),
                    ['d'],
                    'a named scope filters by its label',
                );
            },

            async function listPodsThroughApiServer(assert: IAssert) {
                const dir = await mkdtemp(join(FS_TEST_ROOT, 'routing-list-'));
                const tokenFile = join(dir, 'token');
                await writeFile(tokenFile, 'sa-token\n');
                const api = await startServer((_request, response) => {
                    response.writeHead(200, {'content-type': 'application/json'});
                    response.end(JSON.stringify(podList));
                });
                try {
                    const settings = clusterSettings({
                        apiServerUrl: api.url,
                        kubeNamespace: 'suite-ns',
                        tokenFile,
                        podSelector: 'blong.feasible.one/namespace-fs=true',
                    });
                    const listed = await clusterListPods(settings);
                    assert.equal(listed.configured, true);
                    assert.equal(listed.pods.length, 4, 'every pod comes back');
                    const request = api.requests[0]!;
                    assert.match(
                        String(request.url),
                        /^\/api\/v1\/namespaces\/suite-ns\/pods\?labelSelector=/,
                        'the request names the namespace and selector',
                    );
                    const parsedUrl = new URL(String(request.url), 'http://api');
                    assert.equal(
                        parsedUrl.searchParams.get('labelSelector'),
                        'blong.feasible.one/namespace-fs=true',
                        'the selector is sent as the query parameter',
                    );
                    assert.equal(
                        request.headers.authorization,
                        'Bearer sa-token',
                        'the service account token authenticates',
                    );
                    assert.equal(listed.pods[0]!.podName, 'pod-a');
                    assert.equal(listed.pods[0]!.nodeName, 'node-1');
                    assert.equal(listed.pods[0]!.ready, true);
                    assert.equal(listed.pods[2]!.ready, false);
                } finally {
                    await api.close();
                    await rm(dir, {recursive: true, force: true});
                }
            },

            async function proxyStreamsAndPreservesSuiteToken(assert: IAssert) {
                const dir = await mkdtemp(join(FS_TEST_ROOT, 'routing-proxy-'));
                const tokenFile = join(dir, 'token');
                await writeFile(tokenFile, 'sa-token');
                const payload = Buffer.alloc(200 * 1024);
                for (let index = 0; index < payload.length; index += 1)
                    payload[index] = index % 251;
                const api = await startServer((_request, response) => {
                    response.writeHead(201, {
                        'content-type': 'application/octet-stream',
                        'x-blong-fs-pod': 'pod-b',
                        'content-length': String(payload.length),
                    });
                    response.end(payload);
                });
                try {
                    const settings = clusterSettings({
                        apiServerUrl: api.url,
                        kubeNamespace: 'suite-ns',
                        tokenFile,
                    });
                    const response = await clusterPodProxy(settings, {
                        podName: 'pod-b',
                        port: 8080,
                        method: 'POST',
                        path: '/rpc/fs/pod-b/write/suite/file.bin',
                        query: 'q=1&x=true',
                        headers: {
                            authorization: 'Bearer suite-token',
                            'content-type': 'application/octet-stream',
                            accept: 'application/octet-stream',
                        },
                        body: Readable.from(payload),
                    });
                    assert.equal(response.statusCode, 201, 'the target status is preserved');
                    const received = await readAll(response.stream);
                    assert.equal(
                        received.length,
                        payload.length,
                        'the response body is not truncated',
                    );
                    assert.ok(received.equals(payload), 'the response bytes survive');
                    const request = api.requests[0]!;
                    assert.equal(
                        request.url,
                        '/api/v1/namespaces/suite-ns/pods/pod-b:8080/proxy/rpc/fs/pod-b/write/suite/file.bin?q=1&x=true',
                        'the API server pod proxy path names pod, port, route and query',
                    );
                    assert.equal(request.method, 'POST');
                    assert.equal(
                        request.headers.authorization,
                        'Bearer sa-token',
                        'API server auth uses the service account',
                    );
                    assert.equal(
                        request.headers['x-blong-fs-authorization'],
                        'Bearer suite-token',
                        'the suite bearer token travels beside it',
                    );
                    assert.ok(
                        request.body.equals(payload),
                        'the streaming request body arrives intact',
                    );
                } finally {
                    await api.close();
                    await rm(dir, {recursive: true, force: true});
                }
            },

            async function targetEligibility(assert: IAssert) {
                const pods = podList.items.map(item => ({
                    podName: item.metadata.name,
                    labels: item.metadata.labels,
                    ready: item.status.conditions[0]?.status === 'True',
                }));
                const fakeFind = async () => ({configured: true, pods});
                const settings = {
                    enabled: true,
                    roots: {suite: '/tmp'},
                    maxFileSize: 1024,
                    gatewayPort: 8080,
                    targetScope: 'suite',
                    shell: {enabled: false, timeoutMs: 1000, maxOutputBytes: 1024},
                    podSelector: 'blong.feasible.one/namespace-fs=true',
                };
                const errors = new Proxy(
                    {},
                    {
                        get: (_target, name: string) => (options?: {params?: object}) => {
                            const error = new Error(
                                `${String(name)} ${JSON.stringify(options?.params ?? {})}`,
                            ) as Error & {type?: string};
                            error.type = String(name);
                            return error;
                        },
                    },
                ) as Record<string, (options?: {params?: Record<string, unknown>}) => Error>;
                await fsRequireTarget(errors, fakeFind as never, settings, 'pod-a', {} as IMeta);
                for (const bad of ['missing-pod', 'pod-plain', 'pod-not-ready', '']) {
                    let refused: unknown;
                    try {
                        await fsRequireTarget(
                            errors,
                            fakeFind as never,
                            settings,
                            bad,
                            {} as IMeta,
                        );
                    } catch (error) {
                        refused = error;
                    }
                    assert.equal(
                        (refused as {type?: string})?.type,
                        'fs.podNotFound',
                        `"${bad}" is refused before forwarding`,
                    );
                }
            },

            async function forwardHelpersShapeTheCall(assert: IAssert) {
                let forwarded: Record<string, unknown> | undefined;
                const fakeProxy = async (params: Record<string, unknown>) => {
                    forwarded = params;
                    return {
                        statusCode: 200,
                        headers: {'content-type': 'application/json', 'x-blong-fs-pod': 'pod-b'},
                        stream: Readable.from(Buffer.from('{"ok":true}')),
                    };
                };
                const meta = {} as IMeta;
                const errors = {} as never;
                const settings = {
                    enabled: true,
                    roots: {},
                    maxFileSize: 100,
                    gatewayPort: 9090,
                    targetScope: 'suite',
                    shell: {enabled: false, timeoutMs: 1000, maxOutputBytes: 100},
                };
                const response = await fsForward(
                    errors,
                    fakeProxy as never,
                    settings,
                    {
                        pod: 'pod-b',
                        method: 'GET',
                        path: fsOperationPath('pod-b', 'read', 'suite', 'dir/a b.txt'),
                        query: undefined,
                        headers: {},
                    },
                    meta,
                );
                assert.equal(forwarded?.['podName'], 'pod-b');
                assert.equal(forwarded?.['port'], 9090, 'the configured gateway port is used');
                assert.equal(
                    forwarded?.['path'],
                    '/rpc/fs/pod-b/read/suite/dir/a%20b.txt',
                    'the forwarded path encodes each segment',
                );
                const answer = fsForwardAnswer(response, meta, 'pod-b');
                assert.equal(
                    typeof (answer as Readable).read,
                    'function',
                    'the answer is the target stream',
                );
                assert.equal(meta.httpResponse?.code, 200);
                assert.equal(meta.httpResponse?.type, 'application/json');
                assert.ok(
                    JSON.stringify(meta.httpResponse?.header).includes('x-blong-fs-pod'),
                    'the pod identity header is set on the response',
                );
                assert.equal(
                    clusterProxyPath('ns', 'pod-b', 8080, '/rpc/fs/pod-b/info'),
                    '/api/v1/namespaces/ns/pods/pod-b:8080/proxy/rpc/fs/pod-b/info',
                    'the proxy path builder keeps the pod name and port',
                );
            },

            async function sseFramesAcrossChunks(assert: IAssert) {
                const stream = Readable.from([
                    Buffer.from('data: {"type":"stdout","da'),
                    Buffer.from('ta":"hello"}\n\ndata: {"type":"exit","code":0}\n\n'),
                ]);
                const frames: unknown[] = [];
                for await (const frame of fsSseFrames(stream)) frames.push(frame);
                assert.deepEqual(frames, [
                    {type: 'stdout', data: 'hello'},
                    {type: 'exit', code: 0},
                ]);
            },
        ]),
}));
