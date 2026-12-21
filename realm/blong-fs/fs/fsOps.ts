/**
 * `fs/fsOps.ts` — the confined filesystem operations, one per route.
 *
 * Each operation resolves its root and path through `fsResolvePath` (so every path is confined) and
 * then performs a single filesystem operation. Reads and writes stream; the write limiter counts
 * bytes as they pass so a hostile body never fills memory or disk beyond `maxFileSize`.
 */
import {createReadStream, createWriteStream} from 'node:fs';
import {cp, mkdir, readdir, rename as renameFile, rm, rmdir, stat, unlink} from 'node:fs/promises';
import {dirname} from 'node:path';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import type {Readable} from 'node:stream';

import {FsError, fsResolvePath} from './fsPath.ts';

export interface IFsStat {
    type: 'file' | 'directory';
    size: number;
    ctime: number;
    mtime: number;
    symLink?: boolean;
}

export interface IFsDirEntry {
    name: string;
    type: 'file' | 'directory';
}

const codeOf = (error: unknown): string | undefined => (error as {code?: string})?.code;

export async function fsStat(
    roots: Record<string, string>,
    rootAlias: string,
    requestPath: string,
): Promise<IFsStat> {
    const resolved = await fsResolvePath(roots, rootAlias, requestPath);
    const stats = await stat(resolved.path);
    return {
        type: stats.isDirectory() ? 'directory' : 'file',
        size: stats.size,
        ctime: stats.ctimeMs,
        mtime: stats.mtimeMs,
        symLink: false,
    };
}

export async function fsReaddir(
    roots: Record<string, string>,
    rootAlias: string,
    requestPath: string,
): Promise<IFsDirEntry[]> {
    const resolved = await fsResolvePath(roots, rootAlias, requestPath);
    const entries = await readdir(resolved.path, {withFileTypes: true});
    return entries.map(entry => ({
        name: entry.name,
        type: entry.isDirectory() ? 'directory' : 'file',
    }));
}

export async function fsReadOpen(
    roots: Record<string, string>,
    rootAlias: string,
    requestPath: string,
    maxBytes?: number,
): Promise<{stream: Readable; size: number}> {
    const resolved = await fsResolvePath(roots, rootAlias, requestPath);
    const stats = await stat(resolved.path);
    if (!stats.isFile()) throw new FsError('FS_INVALID_PATH', 'path is not a file');
    if (maxBytes !== undefined && stats.size > maxBytes) {
        throw Object.assign(new FsError('FS_TOO_LARGE', `file exceeds ${maxBytes} bytes`), {
            limit: maxBytes,
        });
    }
    return {stream: createReadStream(resolved.path), size: stats.size};
}

export async function fsWriteStream(
    roots: Record<string, string>,
    rootAlias: string,
    requestPath: string,
    body: NodeJS.ReadableStream,
    maxBytes: number,
): Promise<{size: number}> {
    const resolved = await fsResolvePath(roots, rootAlias, requestPath);
    if (resolved.isRoot) throw new FsError('FS_INVALID_PATH', 'cannot write the root directory');
    await mkdir(dirname(resolved.path), {recursive: true});
    let size = 0;
    const limiter = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
            size += chunk.length;
            if (size > maxBytes) {
                callback(
                Object.assign(new FsError('FS_TOO_LARGE', `body exceeds ${maxBytes} bytes`), {
                    limit: maxBytes,
                }),
            );
                return;
            }
            callback(null, chunk);
        },
    });
    try {
        await pipeline(
            body as unknown as NodeJS.ReadableStream,
            limiter,
            createWriteStream(resolved.path),
        );
    } catch (error) {
        await unlink(resolved.path).catch(() => undefined);
        throw error;
    }
    return {size};
}

export async function fsMkdir(
    roots: Record<string, string>,
    rootAlias: string,
    requestPath: string,
): Promise<void> {
    const resolved = await fsResolvePath(roots, rootAlias, requestPath);
    await mkdir(resolved.path, {recursive: true});
}

export async function fsDelete(
    roots: Record<string, string>,
    rootAlias: string,
    requestPath: string,
    recursive: boolean,
): Promise<void> {
    const resolved = await fsResolvePath(roots, rootAlias, requestPath);
    if (resolved.isRoot) throw new FsError('FS_INVALID_PATH', 'cannot delete the root directory');
    const stats = await stat(resolved.path);
    if (stats.isDirectory()) {
        if (recursive) await rm(resolved.path, {recursive: true, force: false});
        else await rmdir(resolved.path);
    } else {
        await unlink(resolved.path);
    }
}

const destinationExists = async (path: string): Promise<boolean> => {
    try {
        await stat(path);
        return true;
    } catch (error) {
        if (codeOf(error) === 'ENOENT') return false;
        throw error;
    }
};

export async function fsRename(
    roots: Record<string, string>,
    rootAlias: string,
    oldPath: string,
    newPath: string,
    overwrite: boolean,
): Promise<void> {
    const from = await fsResolvePath(roots, rootAlias, oldPath);
    const to = await fsResolvePath(roots, rootAlias, newPath);
    if (from.isRoot || to.isRoot) {
        throw new FsError('FS_INVALID_PATH', 'cannot rename the root directory');
    }
    if (!overwrite && (await destinationExists(to.path))) {
        throw new FsError('FS_EXISTS', 'destination already exists');
    }
    if (overwrite) {
        const existing = await stat(to.path).catch(error => {
            if (codeOf(error) === 'ENOENT') return undefined;
            throw error;
        });
        if (existing) {
            if (existing.isDirectory()) await rm(to.path, {recursive: true, force: true});
            else await unlink(to.path);
        }
    }
    await renameFile(from.path, to.path);
}

export async function fsCopy(
    roots: Record<string, string>,
    rootAlias: string,
    source: string,
    destination: string,
    overwrite: boolean,
): Promise<void> {
    const from = await fsResolvePath(roots, rootAlias, source);
    const to = await fsResolvePath(roots, rootAlias, destination);
    if (from.isRoot || to.isRoot) {
        throw new FsError('FS_INVALID_PATH', 'cannot copy the root directory');
    }
    if (!overwrite && (await destinationExists(to.path))) {
        throw new FsError('FS_EXISTS', 'destination already exists');
    }
    await cp(from.path, to.path, {recursive: true, force: overwrite, errorOnExist: !overwrite});
}
