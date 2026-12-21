/**
 * `fs/fsDispatch.ts` — the shared routing between local execution and the pod proxy.
 *
 * The receiving pod answers every route. When the target segment names this pod (`os.hostname()`),
 * the operation runs locally; otherwise the target is checked against the eligible suite pods and
 * the request is forwarded through the Kubernetes API server pod proxy. The forwarded path names the
 * target, so the target sees itself and executes and a loop cannot form (`@@D-1304`).
 */
import {hostname} from 'node:os';

import type {IMeta, PortHandlerBound} from '@feasibleone/blong';
import type {Readable} from 'node:stream';

import type {IClusterProxyResponse} from '../cluster/clusterClient.ts';
import {FsError, fsPathSegments} from './fsPath.ts';
import {fsPodMatchesSelector, type IFsPod} from './fsForward.ts';
import {fsSettings, type IFsSettings} from './fsConfig.ts';

export type FsErrorFactory = (options?: {params?: Record<string, unknown>}) => Error;
export type FsErrors = Record<string, FsErrorFactory>;

export interface IFsGatewayContext {
    errors: FsErrors;
    settings: IFsSettings;
    $meta: IMeta;
}

/** The port config a handler answers on (`this.config`), narrowed to what `fsSettings` reads. */
export function fsPortConfig(port: unknown): Record<string, unknown> | undefined {
    return (port as {config?: Record<string, unknown>} | undefined)?.config;
}

/** The name this process has as a Kubernetes pod name. */
export function fsLocalPod(): string {
    return hostname();
}

export function fsRequireEnabled(errors: FsErrors, settings: IFsSettings): void {
    if (!settings.enabled) throw errors['fs.notAvailable']();
}

/** Map a confinement or filesystem error to the realm's typed error. */
export function fsMapError(
    errors: FsErrors,
    error: unknown,
    context: {root?: string; path?: string} = {},
): never {
    if ((error as {type?: string}).type) throw error;
    const code = (error as {code?: string}).code;
    switch (code) {
        case 'FS_ROOT_UNKNOWN':
            throw errors['fs.rootUnknown']({params: {root: context.root ?? ''}});
        case 'FS_PATH_OUTSIDE_ROOT':
            throw errors['fs.pathOutsideRoot']({params: {path: context.path ?? ''}});
        case 'FS_INVALID_PATH':
            throw errors['fs.invalidRequest']({
                params: {reason: (error as Error).message},
            });
        case 'FS_TOO_LARGE':
            throw errors['fs.tooLarge']({
                params: {limit: Number((error as {limit?: number}).limit ?? 0)},
            });
        case 'FS_EXISTS':
            throw errors['fs.exists']({params: {path: context.path ?? ''}});
        case 'ENOENT':
            throw errors['fs.notFound']({
                params: {root: context.root ?? '', path: context.path ?? ''},
            });
        case 'EACCES':
        case 'EPERM':
            throw errors['fs.forbidden']({
                params: {reason: (error as Error).message},
            });
        case 'ENOTEMPTY':
            throw errors['fs.notEmpty']({params: {path: context.path ?? ''}});
        case 'EEXIST':
            throw errors['fs.exists']({params: {path: context.path ?? ''}});
        default:
            throw error;
    }
}

/** Split the wildcard segment of a route into the root alias and the path under it. */
export function fsRootSplit(params: {
    '*'?: string;
    root?: string;
    path?: string;
}): {root: string; path: string} {
    if (typeof params.root === 'string') return {root: params.root, path: params.path ?? ''};
    const raw = String(params['*'] ?? '').replace(/^\/+/, '');
    const slash = raw.indexOf('/');
    if (slash === -1) return {root: raw, path: ''};
    return {root: raw.slice(0, slash), path: raw.slice(slash + 1)};
}

/** Encode the relative path segments into a URL path. */
export function fsUrlPath(segments: string[]): string {
    return segments.map(segment => encodeURIComponent(segment)).join('/');
}

/**
 * The URL path of one operation under a target pod.
 *
 * The forward path is built from the relative segments as they arrived so the target's gateway sees
 * the same route the caller named; confinement is still enforced there (and locally when the target
 * is this pod).
 */
export function fsOperationPath(
    pod: string,
    operation: string,
    root?: string,
    rest?: string,
): string {
    const base = `/rpc/fs/${encodeURIComponent(pod)}/${operation}`;
    if (root === undefined) return base;
    const segments = [root, ...fsPathSegments(rest ?? '')];
    return `${base}/${fsUrlPath(segments)}`;
}

export function fsHeadersOf($meta: IMeta): Record<string, string | string[] | undefined> {
    return ($meta?.httpRequest?.headers ?? {}) as Record<string, string | string[] | undefined>;
}

export function fsLocalAnswer(
    $meta: IMeta,
    pod: string,
    extra?: {code?: number; type?: string; header?: Array<[string, string]>},
): void {
    const headers: Array<[string, string]> = [['x-blong-fs-pod', pod], ...(extra?.header ?? [])];
    $meta.httpResponse = {
        code: extra?.code ?? 200,
        ...(extra?.type && {type: extra.type}),
        header: headers,
    };
}

/** Set the gateway response from a forwarded target's answer and return its stream. */
export function fsForwardAnswer(
    response: IClusterProxyResponse,
    $meta: IMeta,
    targetPod: string,
): Readable {
    const raw = response.headers;
    const type = typeof raw['content-type'] === 'string' ? raw['content-type'] : undefined;
    const pod =
        typeof raw['x-blong-fs-pod'] === 'string' && raw['x-blong-fs-pod']
            ? raw['x-blong-fs-pod']
            : targetPod;
    const headers: Array<[string, string]> = [['x-blong-fs-pod', pod]];
    const contentLength = raw['content-length'];
    if (typeof contentLength === 'string' && response.statusCode < 300) {
        headers.push(['content-length', contentLength]);
    }
    $meta.httpResponse = {
        code: response.statusCode,
        ...(type && {type}),
        header: headers,
    };
    return response.stream as Readable;
}

/**
 * Refuse a target that is not one of the eligible suite pods.
 *
 * The eligibility check is the pod list the cluster adapter returns (filtered by the fs label) plus
 * the configured selector check, so a pod name from outside the suite — or a pod that does not carry
 * the fs realm — is refused without forwarding anything.
 */
export async function fsRequireTarget(
    errors: FsErrors,
    k8sPodFind: PortHandlerBound,
    settings: IFsSettings,
    pod: string,
    $meta: IMeta,
): Promise<void> {
    if (!pod) throw errors['fs.podNotFound']({params: {pod: ''}});
    let listed: {configured: boolean; pods: IFsPod[]};
    try {
        listed = await k8sPodFind({scope: settings.targetScope}, $meta);
    } catch (error) {
        if ((error as {type?: string}).type) throw error;
        throw errors['fs.forwardFailed']({
            params: {pod, reason: (error as Error).message},
        });
    }
    const selector = settings.podSelector;
    const eligible = (listed?.pods ?? []).filter(
        podEntry =>
            podEntry.ready !== false &&
            (selector ? fsPodMatchesSelector(podEntry, selector) : true),
    );
    if (!eligible.some(entry => entry.podName === pod)) {
        throw errors['fs.podNotFound']({params: {pod}});
    }
}

export type FsForwarder = PortHandlerBound;

/** Forward one operation to another pod and answer the proxy response. */
export async function fsForward(
    errors: FsErrors,
    k8sPodProxy: FsForwarder,
    settings: IFsSettings,
    params: {
        pod: string;
        method: string;
        path: string;
        query?: string;
        headers?: Record<string, string | string[] | undefined>;
        body?: Buffer | Readable | NodeJS.ReadableStream;
        signal?: AbortSignal;
    },
    $meta: IMeta,
): Promise<IClusterProxyResponse> {
    try {
        return (await k8sPodProxy(
            {
                podName: params.pod,
                port: settings.gatewayPort,
                method: params.method,
                path: params.path,
                ...(params.query !== undefined && {query: params.query}),
                ...(params.headers !== undefined && {headers: params.headers}),
                ...(params.body !== undefined && {body: params.body}),
                ...(params.signal !== undefined && {signal: params.signal}),
            },
            $meta,
        )) as IClusterProxyResponse;
    } catch (error) {
        if ((error as {type?: string}).type) throw error;
        throw errors['fs.forwardFailed']({
            params: {pod: params.pod, reason: (error as Error).message},
        });
    }
}

/** Shape settings from the handler's group slice and the dispatch port it answered on. */
export function fsHandlerSettings(
    config: unknown,
    port: unknown,
): IFsSettings {
    return fsSettings(config as Record<string, unknown> | undefined, fsPortConfig(port));
}

export {FsError};
