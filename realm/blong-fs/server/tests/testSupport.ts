/**
 * `testSupport.ts` — the fake Kubernetes API server, fake target pod and gateway login helpers
 * shared by the integration entry point and the two-pod test group.
 */
import {createWriteStream} from 'node:fs';
import {mkdir, readdir, readFile, rename, rm, stat, writeFile} from 'node:fs/promises';
import http, {type IncomingMessage, type ServerResponse} from 'node:http';
import type {AddressInfo} from 'node:net';
import {dirname, join} from 'node:path';
import {pipeline} from 'node:stream/promises';

import {createMleCrypto} from '@feasibleone/blong-mle';

import {
    FS_TEST_GOGO_ROOT,
    FS_TEST_MAX_FILE_SIZE,
    FS_TEST_SUITE_ROOT,
    FS_TEST_TARGET_POD,
} from './testConfig.ts';

export const FS_TEST_CLUSTER_TOKEN = 'test-sa-token';

export interface IFakeProxyEntry {
    method?: string;
    url?: string;
    headers: IncomingMessage['headers'];
    podName?: string;
    port?: string;
    proxyPath?: string;
    status?: number;
}

/** The requests the fake API server has answered, read by the two-pod test group. */
export const fakeProxyLog: IFakeProxyEntry[] = [];

export async function freePort(): Promise<number> {
    const server = http.createServer();
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    await new Promise<void>(resolve => server.close(() => resolve()));
    return port;
}

export async function loginToken(
    baseUrl: string,
    username: string,
    password: string,
): Promise<string> {
    const crypto = await createMleCrypto({
        sign: {generate: {alg: 'EdDSA', use: 'sig'}},
        encrypt: {generate: {alg: 'ECDH-ES+A256KW', crv: 'P-384', use: 'enc'}},
    });
    type Key = Parameters<typeof crypto.signEncrypt>[1];
    const keysRes = await fetch(`${baseUrl}/rpc/login/.well-known/mle`);
    const remoteKeys = (await keysRes.json()) as {sign: Key; encrypt: Key};
    const loginParams = await crypto.signEncrypt({username, password}, remoteKeys.encrypt, {
        mlsk: crypto.keys.sign,
        mlek: crypto.keys.encrypt,
    });
    const loginRes = await fetch(`${baseUrl}/rpc/login/token/create`, {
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
    };
    return auth.access_token;
}

const readBody = async (request: IncomingMessage): Promise<Buffer> => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks);
};

const rootDir = (alias: string): string | undefined =>
    alias === 'suite' ? FS_TEST_SUITE_ROOT : alias === 'gogo' ? FS_TEST_GOGO_ROOT : undefined;

const json = (response: ServerResponse, status: number, body: unknown, pod?: string): void => {
    response.writeHead(status, {
        'content-type': 'application/json',
        ...(pod ? {'x-blong-fs-pod': pod} : {}),
    });
    response.end(JSON.stringify(body));
};

/** A fake target pod answering the fs routes against the test roots. */
async function startFakeTarget(): Promise<{url: string; stop: () => Promise<void>}> {
    const server = http.createServer(async (request, response) => {
        const url = new URL(request.url ?? '/', 'http://target');
        const parts = url.pathname
            .split('/')
            .filter(Boolean)
            .map(segment => decodeURIComponent(segment));
        if (parts[0] !== 'rpc' || parts[1] !== 'fs') {
            json(response, 404, {error: {type: 'fs.notFound'}});
            return;
        }
        const pod = parts[2] ?? '';
        const operation = parts[3] ?? '';
        const rest = parts.slice(4);
        const rootAlias = rest[0] ?? '';
        const base = rootDir(rootAlias);
        if (!base) {
            request.resume();
            json(response, 404, {error: {type: 'fs.rootUnknown', message: `root "${rootAlias}"`}}, pod);
            return;
        }
        const rel = rest.slice(1);
        if (rel.some(segment => segment === '..' || segment.includes('\0'))) {
            json(response, 422, {error: {type: 'fs.pathOutsideRoot'}}, pod);
            return;
        }
        const target = join(base, ...rel);
        try {
            switch (operation) {
                case 'write': {
                    if (!rel.length) {
                        json(response, 400, {error: {type: 'fs.invalidRequest'}}, pod);
                        return;
                    }
                    await mkdir(dirname(target), {recursive: true});
                    let size = 0;
                    const limiter = new (await import('node:stream')).Transform({
                        transform(chunk: Buffer, _encoding, callback) {
                            size += chunk.length;
                            if (size > FS_TEST_MAX_FILE_SIZE) {
                                callback(new Error('too large'));
                                return;
                            }
                            callback(null, chunk);
                        },
                    });
                    await pipeline(request, limiter, createWriteStream(target));
                    json(response, 200, {success: true, size}, pod);
                    return;
                }
                case 'read': {
                    const info = await stat(target);
                    response.writeHead(200, {
                        'content-type': 'application/octet-stream',
                        'content-length': String(info.size),
                        'x-blong-fs-pod': pod,
                    });
                    response.end(await readFile(target));
                    return;
                }
                case 'stat': {
                    const info = await stat(target);
                    json(
                        response,
                        200,
                        {
                            type: info.isDirectory() ? 'directory' : 'file',
                            size: info.size,
                            ctime: info.ctimeMs,
                            mtime: info.mtimeMs,
                        },
                        pod,
                    );
                    return;
                }
                case 'readdir': {
                    const entries = await readdir(target, {withFileTypes: true});
                    json(
                        response,
                        200,
                        entries.map(entry => ({
                            name: entry.name,
                            type: entry.isDirectory() ? 'directory' : 'file',
                        })),
                        pod,
                    );
                    return;
                }
                case 'mkdir': {
                    await mkdir(target, {recursive: true});
                    json(response, 200, {success: true}, pod);
                    return;
                }
                case 'delete': {
                    const recursive = url.searchParams.get('recursive') === 'true';
                    await rm(target, {recursive, force: false});
                    json(response, 200, {success: true}, pod);
                    return;
                }
                case 'rename': {
                    const body = JSON.parse((await readBody(request)).toString('utf8')) as {
                        root: string;
                        oldPath: string;
                        newPath: string;
                        overwrite?: boolean;
                    };
                    const bodyBase = rootDir(body.root);
                    if (!bodyBase) {
                        json(response, 404, {error: {type: 'fs.rootUnknown'}}, pod);
                        return;
                    }
                    const destination = join(bodyBase, body.newPath);
                    if (!body.overwrite) {
                        const exists = await stat(destination).then(
                            () => true,
                            () => false,
                        );
                        if (exists) {
                            json(response, 409, {error: {type: 'fs.exists'}}, pod);
                            return;
                        }
                    } else {
                        await rm(destination, {recursive: true, force: true});
                    }
                    await rename(join(bodyBase, body.oldPath), destination);
                    json(response, 200, {success: true}, pod);
                    return;
                }
                case 'copy': {
                    const body = JSON.parse((await readBody(request)).toString('utf8')) as {
                        root: string;
                        source: string;
                        destination: string;
                        overwrite?: boolean;
                    };
                    const bodyBase = rootDir(body.root);
                    if (!bodyBase) {
                        json(response, 404, {error: {type: 'fs.rootUnknown'}}, pod);
                        return;
                    }
                    const destination = join(bodyBase, body.destination);
                    if (!body.overwrite) {
                        const exists = await stat(destination).then(
                            () => true,
                            () => false,
                        );
                        if (exists) {
                            json(response, 409, {error: {type: 'fs.exists'}}, pod);
                            return;
                        }
                    }
                    const source = await readFile(join(bodyBase, body.source));
                    await mkdir(dirname(destination), {recursive: true});
                    await writeFile(destination, source);
                    json(response, 200, {success: true}, pod);
                    return;
                }
                case 'roots': {
                    json(response, 200, {roots: ['suite', 'gogo']}, pod);
                    return;
                }
                case 'info': {
                    json(
                        response,
                        200,
                        {
                            podName: pod,
                            nodeName: 'fake-node',
                            roots: ['suite', 'gogo'],
                            shellEnabled: false,
                            enabled: true,
                        },
                        pod,
                    );
                    return;
                }
                default:
                    json(response, 404, {error: {type: 'fs.notFound'}}, pod);
            }
        } catch (error) {
            const code = (error as {code?: string}).code;
            const status = code === 'ENOENT' ? 404 : code === 'ENOTEMPTY' ? 409 : 500;
            json(response, status, {error: {type: code ?? 'fs.forwardFailed'}}, pod);
        }
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    return {
        url: `http://127.0.0.1:${port}`,
        stop: () => new Promise<void>(resolve => server.close(() => resolve())),
    };
}

/** Start the fake Kubernetes API server and the target pod it proxies to. */
export async function startFakeCluster(): Promise<{
    apiUrl: string;
    stop: () => Promise<void>;
}> {
    const target = await startFakeTarget();
    const api = http.createServer(async (request, response) => {
        const url = request.url ?? '/';
        if (
            request.method === 'GET' &&
            (url === '/api/v1/namespaces/test/pods' || url.startsWith('/api/v1/namespaces/test/pods?'))
        ) {
            json(response, 200, {
                items: [
                    {
                        metadata: {
                            name: FS_TEST_TARGET_POD,
                            labels: {'blong.feasible.one/namespace-fs': 'true'},
                        },
                        spec: {nodeName: 'fake-node'},
                        status: {conditions: [{type: 'Ready', status: 'True'}]},
                    },
                    {
                        metadata: {name: 'not-eligible', labels: {}},
                        spec: {nodeName: 'fake-node'},
                        status: {conditions: [{type: 'Ready', status: 'True'}]},
                    },
                ],
            });
            return;
        }
        const match =
            /^\/api\/v1\/namespaces\/([^/]+)\/pods\/([^:]+):(\d+)\/proxy(.*)$/.exec(url);
        if (!match) {
            json(response, 404, {error: {type: 'cluster.noRoute'}});
            return;
        }
        const [, _namespace, pod, port, proxyRest] = match;
        const entry: IFakeProxyEntry = {
            method: request.method,
            url,
            headers: request.headers,
            podName: decodeURIComponent(pod!),
            port,
            proxyPath: proxyRest,
        };
        fakeProxyLog.push(entry);
        const forwardHeaders: Record<string, string> = {};
        const contentType = request.headers['content-type'];
        if (typeof contentType === 'string') forwardHeaders['content-type'] = contentType;
        const accept = request.headers.accept;
        if (typeof accept === 'string') forwardHeaders.accept = accept;
        const suiteAuthorization = request.headers['x-blong-fs-authorization'];
        if (typeof suiteAuthorization === 'string') {
            forwardHeaders.authorization = suiteAuthorization;
        }
        const targetReq = http.request(
            `${target.url}${proxyRest}`,
            {
                method: request.method,
                headers: forwardHeaders,
            },
            targetRes => {
                entry.status = targetRes.statusCode;
                response.writeHead(targetRes.statusCode ?? 502, targetRes.headers);
                targetRes.pipe(response);
            },
        );
        targetReq.on('error', error => {
            if (!response.headersSent) json(response, 502, {error: {message: error.message}});
            else response.destroy();
        });
        request.on('aborted', () => targetReq.destroy());
        request.pipe(targetReq);
    });
    await new Promise<void>(resolve => api.listen(0, '127.0.0.1', resolve));
    const port = (api.address() as AddressInfo).port;
    return {
        apiUrl: `http://127.0.0.1:${port}`,
        stop: async () => {
            await new Promise<void>(resolve => api.close(() => resolve()));
            await target.stop();
        },
    };
}
