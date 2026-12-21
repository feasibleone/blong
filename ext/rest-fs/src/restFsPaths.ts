/**
 * Pure URL, path and error mapping helpers for the REST filesystem provider.
 *
 * Kept free of `vscode` so the mapping can be unit-tested with plain Node.
 */

export interface IRestFsWorkspace {
    baseUrl: string;
    headers?: Record<string, string>;
}

export interface IRestFsPlaces {
    /** The target pod, when the URI names one. */
    pod?: string;
    /** The named root (`suite`, `gogo`, …), when the URI names one. */
    root?: string;
    /** The path segments below the root (or below the pod when no root is given). */
    segments: string[];
}

export interface IRestFsErrorInfo {
    kind: 'auth' | 'notFound' | 'exists' | 'path' | 'size' | 'unavailable';
    message: string;
    type?: string;
    statusCode: number;
}

export interface IRestFsTarget {
    podName: string;
    nodeName?: string;
    labels?: Record<string, string>;
    ready?: boolean;
}

const trimBase = (baseUrl: string): string => baseUrl.replace(/\/+$/, '');

/** The URI path split into encoded segments, ignoring empty ones. */
export function restFsPlaces(uriPath: string): IRestFsPlaces {
    const raw = uriPath
        .split('/')
        .filter(segment => segment.length > 0);
    if (!raw.length) {return {segments: []};}
    if (raw.length === 1) {return {pod: raw[0], segments: []};}
    if (raw.length === 2) {return {pod: raw[0], root: raw[1], segments: []};}
    return {pod: raw[0], root: raw[1], segments: raw.slice(2)};
}

const encodeSegments = (segments: string[]): string =>
    segments.map(segment => encodeURIComponent(segment)).join('/');

/** The target list URL the workspace root reads. */
export function restFsTargetsUrl(baseUrl: string): string {
    return `${trimBase(baseUrl)}/targets`;
}

/** The root alias list URL one pod reads. */
export function restFsRootsUrl(baseUrl: string, pod: string): string {
    return `${trimBase(baseUrl)}/${encodeURIComponent(pod)}/roots`;
}

/** The identity URL one pod reads. */
export function restFsInfoUrl(baseUrl: string, pod: string): string {
    return `${trimBase(baseUrl)}/${encodeURIComponent(pod)}/info`;
}

/** One operation URL under a pod and, when given, a named root and relative path. */
export function restFsOperationUrl(
    baseUrl: string,
    pod: string,
    operation: string,
    root?: string,
    segments: string[] = [],
): string {
    const base = `${trimBase(baseUrl)}/${encodeURIComponent(pod)}/${operation}`;
    if (root === undefined) {return base;}
    const rest = encodeSegments(segments);
    return rest ? `${base}/${encodeURIComponent(root)}/${rest}` : `${base}/${encodeURIComponent(root)}`;
}

/** The shell route URL one pod reads. */
export function restFsShellUrl(baseUrl: string, pod: string): string {
    return restFsOperationUrl(baseUrl, pod, 'shell');
}

/** The delete URL for one path, with the recursive choice explicit. */
export function restFsDeleteUrl(
    baseUrl: string,
    pod: string,
    root: string,
    segments: string[],
    recursive: boolean,
): string {
    return `${restFsOperationUrl(baseUrl, pod, 'delete', root, segments)}?recursive=${recursive ? 'true' : 'false'}`;
}

export function restFsRenameBody(
    root: string,
    oldPath: string[],
    newPath: string[],
    overwrite: boolean,
): string {
    return JSON.stringify({
        root,
        oldPath: oldPath.join('/'),
        newPath: newPath.join('/'),
        overwrite,
    });
}

export function restFsCopyBody(
    root: string,
    source: string[],
    destination: string[],
    overwrite: boolean,
): string {
    return JSON.stringify({
        root,
        source: source.join('/'),
        destination: destination.join('/'),
        overwrite,
    });
}

/** The pod names from a targets response. */
export function restFsTargets(body: unknown): IRestFsTarget[] {
    const targets = (body as {targets?: unknown})?.targets;
    if (!Array.isArray(targets)) {return [];}
    return targets
        .filter(
            (entry): entry is IRestFsTarget =>
                typeof entry === 'object' &&
                entry !== null &&
                typeof (entry as {podName?: unknown}).podName === 'string',
        )
        .map(entry => ({
            podName: String(entry.podName),
            ...(typeof entry.nodeName === 'string' && {nodeName: entry.nodeName}),
            ...(entry.labels && typeof entry.labels === 'object' && {labels: entry.labels}),
            ...(typeof entry.ready === 'boolean' && {ready: entry.ready}),
        }));
}

/** The root aliases from a roots response. */
export function restFsRootNames(body: unknown): string[] {
    const roots = (body as {roots?: unknown})?.roots;
    return Array.isArray(roots)
        ? roots.filter((root): root is string => typeof root === 'string')
        : [];
}

const messageOf = (body: unknown): {type?: string; message?: string} => {
    if (!body || typeof body !== 'object') {return {};}
    const record = body as {error?: unknown; type?: unknown; message?: unknown};
    const error =
        record.error && typeof record.error === 'object'
            ? (record.error as {type?: unknown; message?: unknown})
            : record;
    return {
        ...(typeof error.type === 'string' && {type: error.type}),
        ...(typeof error.message === 'string' && {message: error.message}),
    };
};

/** Map a non-2xx response from the realm to the closest editor error. */
export function restFsErrorFromResponse(status: number, body?: unknown): IRestFsErrorInfo {
    const {type, message} = messageOf(body);
    const fallback = message ?? `HTTP ${status}`;
    if (status === 401 || status === 403) {
        return {
            kind: 'auth',
            statusCode: status,
            message: message ?? 'Authentication is required for this filesystem',
            ...(type && {type}),
        };
    }
    if (status === 404) {
        return {kind: 'notFound', statusCode: status, message: fallback, ...(type && {type})};
    }
    if (status === 409) {
        return {kind: 'exists', statusCode: status, message: fallback, ...(type && {type})};
    }
    if (status === 422) {
        return {
            kind: 'path',
            statusCode: status,
            message: message ?? 'The path is outside the named root',
            ...(type && {type}),
        };
    }
    if (status === 413) {
        return {
            kind: 'size',
            statusCode: status,
            message: message ?? 'The file exceeds the configured size limit',
            ...(type && {type}),
        };
    }
    return {kind: 'unavailable', statusCode: status, message: fallback, ...(type && {type})};
}

/** The `restfs://` URI the URI handler should open, preserving the authority it was given. */
export function restfsUriFromHandler(uri: {authority?: string; path: string}): string {
    const path = uri.path.startsWith('/') ? uri.path : `/${uri.path}`;
    return uri.authority ? `restfs://${uri.authority}${path}` : `restfs:${path}`;
}

/** Parse a shell task's `target` path (`<pod>/<root>` or `/<pod>/<root>`). */
export function parseShellTarget(target: string | undefined): {pod: string; root: string} | undefined {
    if (!target) {return undefined;}
    const parts = target
        .replace(/^restfs:\/\//, '')
        .split('/')
        .filter(segment => segment.length > 0);
    if (parts.length < 2) {return undefined;}
    return {pod: parts[0], root: parts[1]};
}

/** Normalize a shell task's working directory to a path relative to the root. */
export function shellCwdRelative(cwd: string | undefined, pod: string, root: string): string | undefined {
    if (!cwd) {return undefined;}
    const parts = cwd
        .replace(/^restfs:\/\//, '')
        .split('/')
        .filter(segment => segment.length > 0);
    if (parts[0] === pod && parts[1] === root) {
        return parts.slice(2).join('/');
    }
    return parts.join('/');
}
