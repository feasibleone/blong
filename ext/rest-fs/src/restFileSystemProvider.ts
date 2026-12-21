import * as vscode from 'vscode';

import {
    restFsCopyBody,
    restFsDeleteUrl,
    restFsErrorFromResponse,
    restFsInfoUrl,
    restFsOperationUrl,
    restFsPlaces,
    restFsRenameBody,
    restFsRootNames,
    restFsRootsUrl,
    restFsTargets,
    restFsTargetsUrl,
    type IRestFsErrorInfo,
    type IRestFsWorkspace,
} from './restFsPaths';

/**
 * Configuration for the REST API endpoint, keyed by workspace name (the URI authority).
 */
type RestFsConfig = Record<string, IRestFsWorkspace>;

interface StatResponse {
    type: 'file' | 'directory' | 'unknown';
    symLink?: boolean;
    ctime?: number;
    mtime?: number;
    size?: number;
}

interface DirectoryEntry {
    name: string;
    type: 'file' | 'directory';
}

const isFileNotFound = (error: unknown): boolean =>
    error instanceof vscode.FileSystemError &&
    (error as {code?: string}).code === 'FileNotFound';

/**
 * REST Filesystem Provider
 * Implements VS Code's FileSystemProvider interface backed by the blong-fs realm.
 */
export class RestFileSystemProvider implements vscode.FileSystemProvider {
    private _emitter = new vscode.EventEmitter<vscode.FileChangeEvent[]>();
    readonly onDidChangeFile: vscode.Event<vscode.FileChangeEvent[]> = this._emitter.event;

    private config: RestFsConfig;

    constructor(config: RestFsConfig) {
        this.config = config;
    }

    watch(_uri: vscode.Uri, _options: {recursive: boolean; excludes: string[]}): vscode.Disposable {
        return new vscode.Disposable(() => {});
    }

    async stat(uri: vscode.Uri): Promise<vscode.FileStat> {
        const workspace = this.workspaceOf(uri);
        const places = restFsPlaces(uri.path);
        if (!places.pod) {
            return this.directoryStat();
        }
        if (!places.root) {
            await this.request(uri, restFsInfoUrl(workspace.baseUrl, places.pod));
            return this.directoryStat();
        }
        if (!places.segments.length) {
            const roots = await this.roots(uri, workspace, places.pod);
            if (!roots.includes(places.root)) {
                throw vscode.FileSystemError.FileNotFound(uri);
            }
            return this.directoryStat();
        }
        const response = await this.request(
            uri,
            restFsOperationUrl(
                workspace.baseUrl,
                places.pod,
                'stat',
                places.root,
                places.segments,
            ),
        );
        const data = (await response.json()) as StatResponse;
        return {
            type:
                {
                    file: vscode.FileType.File,
                    directory: vscode.FileType.Directory,
                    unknown: vscode.FileType.Unknown,
                }[data.type] || (data.symLink ? vscode.FileType.SymbolicLink : 0),
            ctime: data.ctime || Date.now(),
            mtime: data.mtime || Date.now(),
            size: data.size || 0,
        };
    }

    async readDirectory(uri: vscode.Uri): Promise<[string, vscode.FileType][]> {
        const workspace = this.workspaceOf(uri);
        const places = restFsPlaces(uri.path);
        if (!places.pod) {
            const response = await this.request(uri, restFsTargetsUrl(workspace.baseUrl));
            return restFsTargets(await response.json()).map(target => [
                target.podName,
                vscode.FileType.Directory,
            ]);
        }
        if (!places.root) {
            const roots = await this.roots(uri, workspace, places.pod);
            return roots.map(root => [root, vscode.FileType.Directory]);
        }
        const response = await this.request(
            uri,
            restFsOperationUrl(
                workspace.baseUrl,
                places.pod,
                'readdir',
                places.root,
                places.segments,
            ),
        );
        const entries = (await response.json()) as DirectoryEntry[];
        return entries.map(entry => [
            entry.name,
            entry.type === 'directory' ? vscode.FileType.Directory : vscode.FileType.File,
        ]);
    }

    async createDirectory(uri: vscode.Uri): Promise<void> {
        const {workspace, pod, root} = this.requireRoot(uri);
        await this.request(
            uri,
            restFsOperationUrl(workspace.baseUrl, pod, 'mkdir', root, restFsPlaces(uri.path).segments),
            {method: 'POST'},
        );
        this._emitter.fire([{type: vscode.FileChangeType.Created, uri}]);
    }

    async readFile(uri: vscode.Uri): Promise<Uint8Array> {
        const {workspace, pod, root} = this.requireRoot(uri);
        const response = await this.request(
            uri,
            restFsOperationUrl(workspace.baseUrl, pod, 'read', root, restFsPlaces(uri.path).segments),
        );
        return new Uint8Array(await response.arrayBuffer());
    }

    async writeFile(
        uri: vscode.Uri,
        content: Uint8Array,
        options: {create: boolean; overwrite: boolean},
    ): Promise<void> {
        const {workspace, pod, root} = this.requireRoot(uri);
        let exists = true;
        try {
            await this.stat(uri);
        } catch (error) {
            if (!isFileNotFound(error)) {throw error;}
            exists = false;
        }
        if (exists && !options.overwrite) {
            throw vscode.FileSystemError.FileExists(uri);
        }
        if (!exists && !options.create) {
            throw vscode.FileSystemError.FileNotFound(uri);
        }
        await this.request(
            uri,
            restFsOperationUrl(workspace.baseUrl, pod, 'write', root, restFsPlaces(uri.path).segments),
            {
                method: 'POST',
                body: content,
                headers: {'Content-Type': 'application/octet-stream'},
            },
        );
        this._emitter.fire([
            {
                type: exists ? vscode.FileChangeType.Changed : vscode.FileChangeType.Created,
                uri,
            },
        ]);
    }

    async delete(uri: vscode.Uri, options: {recursive: boolean}): Promise<void> {
        const {workspace, pod, root} = this.requireRoot(uri);
        await this.request(
            uri,
            restFsDeleteUrl(
                workspace.baseUrl,
                pod,
                root,
                restFsPlaces(uri.path).segments,
                options.recursive,
            ),
            {method: 'DELETE'},
        );
        this._emitter.fire([{type: vscode.FileChangeType.Deleted, uri}]);
    }

    async rename(
        oldUri: vscode.Uri,
        newUri: vscode.Uri,
        options: {overwrite: boolean},
    ): Promise<void> {
        const from = this.requireRoot(oldUri);
        const to = this.requireRoot(newUri);
        if (
            oldUri.authority !== newUri.authority ||
            from.pod !== to.pod ||
            from.root !== to.root
        ) {
            throw vscode.FileSystemError.Unavailable(
                'rename must stay inside one pod and one named root',
            );
        }
        await this.request(
            oldUri,
            restFsOperationUrl(from.workspace.baseUrl, from.pod, 'rename'),
            {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: restFsRenameBody(
                    from.root,
                    restFsPlaces(oldUri.path).segments,
                    restFsPlaces(newUri.path).segments,
                    options.overwrite,
                ),
            },
        );
        this._emitter.fire([
            {type: vscode.FileChangeType.Deleted, uri: oldUri},
            {type: vscode.FileChangeType.Created, uri: newUri},
        ]);
    }

    async copy(
        source: vscode.Uri,
        destination: vscode.Uri,
        options: {overwrite: boolean},
    ): Promise<void> {
        const from = this.requireRoot(source);
        const to = this.requireRoot(destination);
        if (
            source.authority !== destination.authority ||
            from.pod !== to.pod ||
            from.root !== to.root
        ) {
            throw vscode.FileSystemError.Unavailable(
                'copy must stay inside one pod and one named root',
            );
        }
        await this.request(
            source,
            restFsOperationUrl(from.workspace.baseUrl, from.pod, 'copy'),
            {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: restFsCopyBody(
                    from.root,
                    restFsPlaces(source.path).segments,
                    restFsPlaces(destination.path).segments,
                    options.overwrite,
                ),
            },
        );
        this._emitter.fire([{type: vscode.FileChangeType.Created, uri: destination}]);
    }

    private directoryStat(): vscode.FileStat {
        const now = Date.now();
        return {type: vscode.FileType.Directory, ctime: now, mtime: now, size: 0};
    }

    private workspaceOf(uri: vscode.Uri): IRestFsWorkspace {
        const workspace = this.config?.[uri.authority];
        if (!workspace?.baseUrl) {
            throw vscode.FileSystemError.Unavailable(
                `Unknown REST FS workspace "${uri.authority}"`,
            );
        }
        return workspace;
    }

    private requireRoot(uri: vscode.Uri): {
        workspace: IRestFsWorkspace;
        pod: string;
        root: string;
    } {
        const workspace = this.workspaceOf(uri);
        const places = restFsPlaces(uri.path);
        if (!places.pod || !places.root) {
            throw vscode.FileSystemError.Unavailable(
                'The path must name a pod, a root and a path below it',
            );
        }
        return {workspace, pod: places.pod, root: places.root};
    }

    private async roots(
        uri: vscode.Uri,
        workspace: IRestFsWorkspace,
        pod: string,
    ): Promise<string[]> {
        const response = await this.request(uri, restFsRootsUrl(workspace.baseUrl, pod));
        return restFsRootNames(await response.json());
    }

    private async request(
        uri: vscode.Uri,
        url: string,
        options: RequestInit = {},
    ): Promise<Response> {
        const workspace = this.workspaceOf(uri);
        const headers = {
            ...workspace.headers,
            ...options.headers,
        };
        const response = await fetch(url, {...options, headers});
        if (!response.ok) {
            throw await this.errorFor(uri, response);
        }
        return response;
    }

    private async errorFor(uri: vscode.Uri, response: Response): Promise<vscode.FileSystemError> {
        const text = await response.text();
        let body: unknown;
        try {
            body = JSON.parse(text);
        } catch {
            body = undefined;
        }
        const info: IRestFsErrorInfo = restFsErrorFromResponse(response.status, body);
        const message = `${uri.toString()}: ${info.message}`;
        switch (info.kind) {
            case 'auth':
                return vscode.FileSystemError.NoPermissions(message);
            case 'notFound':
                return vscode.FileSystemError.FileNotFound(message);
            case 'exists':
                return vscode.FileSystemError.FileExists(message);
            case 'path':
                return vscode.FileSystemError.FileNotADirectory(message);
            case 'size':
                return vscode.FileSystemError.Unavailable(message);
            default:
                return vscode.FileSystemError.Unavailable(message);
        }
    }
}
