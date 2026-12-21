/**
 * `cluster/clusterClient.ts` — the Kubernetes API server calls behind the cluster adapter.
 *
 * Pod listing and the pod proxy are plain HTTP calls to the API server, authenticated with the
 * pod's mounted service account token. The pod proxy passes non-hop headers to the target pod, so
 * the API server's own credential travels in `Authorization` while the caller's suite bearer token
 * travels in `x-blong-fs-authorization`; the `fs` gateway plugin maps that header back to
 * `Authorization` before the gateway verifies the token (`@@D-1304`). There is no endpoint cache and
 * no pod-IP resolution: the API server resolves the pod name on every request.
 */
import {readFileSync} from 'node:fs';
import http, {type ClientRequest, type IncomingMessage} from 'node:http';
import https from 'node:https';
import type {Readable} from 'node:stream';

export interface IClusterConfig {
    /** The Kubernetes namespace of the suite; `namespace` is the port namespace Blong consumes. */
    kubeNamespace?: string;
    apiServerUrl?: string;
    tokenFile?: string;
    caFile?: string;
    podSelector?: string;
}

export interface IClusterSettings {
    namespace: string;
    apiServerUrl?: string;
    tokenFile: string;
    caFile: string;
    podSelector: string;
}

export const CLUSTER_TOKEN_FILE = '/var/run/secrets/kubernetes.io/serviceaccount/token';
export const CLUSTER_CA_FILE = '/var/run/secrets/kubernetes.io/serviceaccount/ca.crt';
export const CLUSTER_POD_SELECTOR = 'blong.feasible.one/namespace-fs=true';

export function clusterSettings(
    config?: IClusterConfig | Record<string, unknown>,
): IClusterSettings {
    const own = (config ?? {}) as IClusterConfig;
    const host = process.env['KUBERNETES_SERVICE_HOST'];
    const port = process.env['KUBERNETES_SERVICE_PORT'];
    const fromEnv =
        host && port ? `https://${host.includes(':') ? `[${host}]` : host}:${port}` : undefined;
    return {
        namespace:
            (typeof own.kubeNamespace === 'string' && own.kubeNamespace) ||
            process.env['BLONG_NAMESPACE'] ||
            'default',
        apiServerUrl:
            (typeof own.apiServerUrl === 'string' && own.apiServerUrl) || fromEnv || undefined,
        tokenFile:
            (typeof own.tokenFile === 'string' && own.tokenFile) || CLUSTER_TOKEN_FILE,
        caFile: (typeof own.caFile === 'string' && own.caFile) || CLUSTER_CA_FILE,
        podSelector:
            (typeof own.podSelector === 'string' && own.podSelector) || CLUSTER_POD_SELECTOR,
    };
}

export class ClusterHttpError extends Error {
    public statusCode?: number;

    public constructor(message: string, statusCode?: number) {
        super(message);
        this.name = 'ClusterHttpError';
        this.statusCode = statusCode;
    }
}

function serviceAccountToken(settings: IClusterSettings): string | undefined {
    try {
        const token = readFileSync(settings.tokenFile, 'utf8').trim();
        return token || undefined;
    } catch {
        return undefined;
    }
}

function caOf(settings: IClusterSettings): string | undefined {
    try {
        return readFileSync(settings.caFile, 'utf8');
    } catch {
        return undefined;
    }
}

/** Open one request to the API server and resolve its response stream. */
export function clusterRequest(
    settings: IClusterSettings,
    options: {
        method: string;
        path: string;
        headers?: Record<string, string | undefined>;
        body?: Buffer | Readable | NodeJS.ReadableStream;
        signal?: AbortSignal;
    },
): Promise<IncomingMessage> {
    if (!settings.apiServerUrl) {
        return Promise.reject(
            new ClusterHttpError('the Kubernetes API server is not configured for this process'),
        );
    }
    const url = new URL(options.path, settings.apiServerUrl);
    const token = serviceAccountToken(settings);
    const headers: Record<string, string> = {};
    for (const [name, value] of Object.entries(options.headers ?? {})) {
        if (value !== undefined && name.toLowerCase() !== 'authorization') headers[name] = value;
    }
    if (token && !headers['authorization']) headers['authorization'] = `Bearer ${token}`;
    const isHttps = url.protocol === 'https:';
    const ca = isHttps ? caOf(settings) : undefined;
    return new Promise<IncomingMessage>((resolve, reject) => {
        const request = (isHttps
            ? https.request(url, {method: options.method, headers, ca})
            : http.request(url, {method: options.method, headers})) as ClientRequest;
        if (options.signal) {
            if (options.signal.aborted) {
                request.destroy(
                    Object.assign(new Error('request aborted'), {code: 'ABORT_ERR'}),
                );
                return undefined;
            }
            const onAbort = (): void => {
                request.destroy();
            };
            options.signal.addEventListener('abort', onAbort, {once: true});
            request.once('close', () => options.signal?.removeEventListener('abort', onAbort));
        }
        request.once('error', reject);
        request.once('response', resolve);
        const body = options.body;
        if (body === undefined) {
            request.end();
        } else if (Buffer.isBuffer(body)) {
            request.end(body);
        } else {
            const stream = body as Readable;
            stream.once('error', error => request.destroy(error));
            stream.pipe(request);
        }
    });
}

export interface IClusterPodItem {
    podName: string;
    nodeName?: string;
    labels: Record<string, string>;
    ready: boolean;
}

/** List the pods of the configured namespace that match the fs label selector. */
export async function clusterListPods(
    settings: IClusterSettings,
): Promise<{configured: boolean; pods: IClusterPodItem[]}> {
    if (!settings.apiServerUrl) return {configured: false, pods: []};
    const query = settings.podSelector
        ? `?labelSelector=${encodeURIComponent(settings.podSelector)}`
        : '';
    const response = await clusterRequest(settings, {
        method: 'GET',
        path: `/api/v1/namespaces/${encodeURIComponent(settings.namespace)}/pods${query}`,
        headers: {accept: 'application/json'},
    });
    const chunks: Buffer[] = [];
    for await (const chunk of response as AsyncIterable<Buffer>) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString('utf8');
    if (response.statusCode !== 200) {
        throw new ClusterHttpError(
            `Kubernetes API answered ${response.statusCode}: ${text.slice(0, 500)}`,
            response.statusCode,
        );
    }
    const document = JSON.parse(text) as {
        items?: Array<{
            metadata?: {name?: string; labels?: Record<string, string>};
            spec?: {nodeName?: string};
            status?: {conditions?: Array<{type?: string; status?: string}>};
        }>;
    };
    const pods = (document.items ?? []).map(item => ({
        podName: String(item.metadata?.name ?? ''),
        ...(item.spec?.nodeName ? {nodeName: item.spec.nodeName} : {}),
        labels: item.metadata?.labels ?? {},
        ready: Boolean(
            item.status?.conditions?.some(
                condition => condition.type === 'Ready' && condition.status === 'True',
            ),
        ),
    }));
    return {configured: true, pods: pods.filter(pod => pod.podName !== '')};
}

/** The response of a forwarded pod-proxy request. */
export interface IClusterProxyResponse {
    statusCode: number;
    headers: Record<string, string | string[] | undefined>;
    stream: IncomingMessage;
}

export function clusterProxyPath(
    namespace: string,
    podName: string,
    port: number,
    path: string,
    query?: string,
): string {
    const suffix = query ? (query.startsWith('?') ? query : `?${query}`) : '';
    return (
        `/api/v1/namespaces/${encodeURIComponent(namespace)}/pods/` +
        `${encodeURIComponent(podName)}:${port}/proxy${path.startsWith('/') ? path : `/${path}`}${suffix}`
    );
}

/**
 * Forward one gateway request to the target pod through the API server pod proxy.
 *
 * The API server authenticates this process with its service account token; the caller's suite
 * bearer token is carried beside it in `x-blong-fs-authorization` for the target's fs gateway plugin
 * to install before the gateway verifies it.
 */
export async function clusterPodProxy(
    settings: IClusterSettings,
    request: {
        podName: string;
        port: number;
        method: string;
        path: string;
        query?: string;
        headers?: Record<string, string | string[] | undefined>;
        body?: Buffer | Readable | NodeJS.ReadableStream;
        signal?: AbortSignal;
    },
): Promise<IClusterProxyResponse> {
    const incoming = request.headers ?? {};
    const suiteAuthorization =
        typeof incoming['authorization'] === 'string' ? incoming['authorization'] : undefined;
    const headers: Record<string, string | undefined> = {
        accept: typeof incoming['accept'] === 'string' ? incoming['accept'] : undefined,
        'content-type':
            typeof incoming['content-type'] === 'string'
                ? incoming['content-type']
                : undefined,
        'x-blong-language':
            typeof incoming['x-blong-language'] === 'string'
                ? incoming['x-blong-language']
                : undefined,
        'x-request-id':
            typeof incoming['x-request-id'] === 'string' ? incoming['x-request-id'] : undefined,
        'x-blong-fs-authorization': suiteAuthorization,
    };
    if (Buffer.isBuffer(request.body)) {
        headers['content-length'] = String(request.body.length);
    }
    const response = await clusterRequest(settings, {
        method: request.method,
        path: clusterProxyPath(
            settings.namespace,
            request.podName,
            request.port,
            request.path,
            request.query,
        ),
        headers,
        ...(request.body !== undefined && {body: request.body}),
        ...(request.signal && {signal: request.signal}),
    });
    return {
        statusCode: response.statusCode ?? 502,
        headers: response.headers,
        stream: response,
    };
}
