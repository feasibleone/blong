/**
 * `fs/fsPath.ts` — root resolution and confinement.
 *
 * Every request names a root alias and a path relative to it. The path is resolved lexically first
 * and then against the filesystem's real paths: the nearest existing ancestor is resolved with
 * `realpath` and must stay inside the root's own real path, so a symlink inside the root that points
 * outside is refused even when the final file does not exist yet. The logic is the reasoning of
 * `core/blong-gogo/src/RestFs.ts` without importing the runtime.
 */
import {realpath} from 'node:fs/promises';
import {dirname, isAbsolute, join, relative, resolve, sep} from 'node:path';

export type FsPathErrorCode =
    | 'FS_ROOT_UNKNOWN'
    | 'FS_PATH_OUTSIDE_ROOT'
    | 'FS_INVALID_PATH'
    | 'FS_TOO_LARGE';

export class FsError extends Error {
    public code: FsPathErrorCode | string;

    public constructor(code: string, message: string) {
        super(message);
        this.name = 'FsError';
        this.code = code;
    }
}

export interface IResolvedPath {
    rootAlias: string;
    root: string;
    /** The confined path on disk; the real path when the target exists. */
    path: string;
    /** The path relative to the root, using `/` separators; empty for the root itself. */
    relativePath: string;
    /** Whether the target is the root directory itself. */
    isRoot: boolean;
}

const within = (base: string, candidate: string): boolean => {
    if (candidate === base) return true;
    const rel = relative(base, candidate);
    return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
};

/** The normalized segments of a request path, refusing traversal before touching the filesystem. */
export function fsSegments(requestPath: string): string[] {
    if (requestPath.includes('\0')) {
        throw new FsError('FS_INVALID_PATH', 'path contains a NUL byte');
    }
    if (requestPath.startsWith('/') || /^[A-Za-z]:[\\/]/.test(requestPath)) {
        throw new FsError('FS_PATH_OUTSIDE_ROOT', 'an absolute path is outside the named root');
    }
    const trimmed = requestPath.replace(/\/+$/, '');
    if (trimmed === '') return [];
    const segments: string[] = [];
    for (const segment of trimmed.split('/')) {
        if (segment === '' || segment === '.') continue;
        if (segment === '..') {
            throw new FsError('FS_PATH_OUTSIDE_ROOT', 'path traversal is not allowed');
        }
        if (segment.includes('\\')) {
            throw new FsError('FS_INVALID_PATH', 'path segment contains a backslash');
        }
        segments.push(segment);
    }
    return segments;
}

/** The non-throwing split used to rebuild a forwarded URL path. */
export function fsPathSegments(requestPath: string): string[] {
    return requestPath
        .replace(/^\/+/, '')
        .replace(/\/+$/, '')
        .split('/')
        .filter(segment => segment !== '' && segment !== '.');
}

/** Resolve one named root alias to its configured directory. */
export function fsRootOf(roots: Record<string, string>, alias: string): string {
    if (!alias || !Object.prototype.hasOwnProperty.call(roots, alias)) {
        throw new FsError('FS_ROOT_UNKNOWN', `root "${alias}" is not configured`);
    }
    return roots[alias];
}

/**
 * Resolve `requestPath` under `rootAlias`, proving the result stays inside that root.
 *
 * The root is resolved to its real path when it exists. Then the target's nearest existing ancestor
 * is resolved to its real path and that real path must be inside the root's; any symlink on the way
 * that leaves the root fails the check, and a missing target below a valid ancestor is resolved
 * through the ancestor's real path so a later write lands in the confined tree.
 */
export async function fsResolvePath(
    roots: Record<string, string>,
    rootAlias: string,
    requestPath: string,
): Promise<IResolvedPath> {
    const root = fsRootOf(roots, rootAlias);
    const rootResolved = resolve(root);
    const segments = fsSegments(requestPath);
    const candidate = segments.length ? resolve(rootResolved, ...segments) : rootResolved;
    if (!within(rootResolved, candidate)) {
        throw new FsError('FS_PATH_OUTSIDE_ROOT', 'path leaves the named root');
    }
    const rootReal = await realpath(rootResolved).catch(error => {
        if ((error as {code?: string}).code === 'ENOENT') return rootResolved;
        throw error;
    });
    let probe = candidate;
    while (true) {
        try {
            const real = await realpath(probe);
            if (!within(rootReal, real)) {
                throw new FsError(
                    'FS_PATH_OUTSIDE_ROOT',
                    'path leaves the named root via a symlink',
                );
            }
            const path = probe === candidate ? real : join(real, relative(probe, candidate));
            return {
                rootAlias,
                root: rootReal,
                path,
                relativePath: segments.join('/'),
                isRoot: segments.length === 0,
            };
        } catch (error) {
            if ((error as {code?: string}).code !== 'ENOENT') throw error;
            if (probe === rootResolved) {
                return {
                    rootAlias,
                    root: rootReal,
                    path: rootReal,
                    relativePath: segments.join('/'),
                    isRoot: segments.length === 0,
                };
            }
            const parent = dirname(probe);
            if (!within(rootResolved, parent)) {
                throw new FsError(
                    'FS_PATH_OUTSIDE_ROOT',
                    'path leaves the named root via a symlink',
                );
            }
            probe = parent;
        }
    }
}
