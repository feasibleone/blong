/**
 * The folder and file loader shared by the server watcher and the browser platform.
 *
 * `Watch` is server code (it owns the filesystem watcher and schema code generation); the browser
 * platform still needs the same handler/layer loading from its globbed module map. Extracting the
 * loading half here keeps `Watch.ts` and its typebox-codegen dependency out of every portal bundle
 * while both platforms load realms identically (D-1411).
 */
import {
    Internal,
    handler,
    kind,
    type IApiSchema,
    type IErrorFactory,
    type ILog,
    type IModuleConfig,
    type IObjectSchema,
    type IPlatformApi,
    type IDiscoveryReport,
    type IConformanceProblem,
    type ILukaotHelpers,
    withSource,
} from '@feasibleone/blong/types';
import {WELL_KNOWN_LAYERS} from '@feasibleone/blong-lib/layers';
import {placementProblems} from '@feasibleone/blong-lib/placements';
import {checkModel} from './definitionCheck.ts';
import type {Dirent} from 'node:fs';
import merge from 'ut-function.merge';

/** Handler folders/files discovered from disk, keyed by their owning realm. */
export interface IWatchDescription {
    folders: Array<{group: string; realm: string; dir: string}>;
    files: Array<{file: string; realm: string}>;
    layerFiles: Array<{file: string; realm: string}>;
}

export const isYaml = (filename: string): boolean => /\.ya?ml$/i.test(filename);
export const isJSON = (filename: string): boolean => /\.jsonl?$/i.test(filename);
export const isCode = (filename: string): boolean => /(?<!\.d)\.m?(t|j)sx?$/i.test(filename);
const isLayerActivation = (filename: string): boolean =>
    /^layer\.(server|browser)\.[mc]?[tj]sx?$/i.test(filename);
const isConfig = (filename: string): boolean => /^config\.[mc]?[tj]sx?$/i.test(filename);
const isPlay = (filename: string): boolean => /\.play\.[mc]?[tj]sx?$/i.test(filename);
const isTest = (filename: string): boolean => /\.test\.[mc]?[tj]sx?$/i.test(filename);
/**
 * The handler-group factory a folder may hold for typing its injected libraries.
 *
 * `handlerGroup.ts` defines the `handler` its siblings import (`handlerGroup<L>()`),
 * so it is a plain module — no default export the loader could classify — and it
 * must not be loaded as a handler, nor reported as a plain module in a group.
 */
export const isHandlerGroup = (filename: string): boolean =>
    /^handlerGroup\.[mc]?[tj]sx?$/i.test(filename);

const prefixRE: RegExp = /(?:\d+-)?(.*)/;

export interface ILayerLoaderConfig {
    enabled?: boolean;
}

export interface ILayerLoaderDeps {
    error?: IErrorFactory;
    log?: ILog;
    port?: () => unknown;
    apiSchema?: IApiSchema;
    objectSchema?: IObjectSchema;
    platform: IPlatformApi;
    /** The lukaot declaration helpers a `lukaot/` file's factory receives (`@@D-1447`). */
    lukaot?: ILukaotHelpers;
    /** The shared loader ledger for this process. */
    discovery?: IDiscoveryReport;
}

export default class LayerLoader<
    C extends ILayerLoaderConfig = ILayerLoaderConfig,
> extends Internal {
    protected config: C;
    protected handlerFolders: Map<string, {name: string; pkg: IModuleConfig['pkg']; base: string}> =
        new Map();
    protected handlerFiles: Map<string, {name: string; pkg: IModuleConfig['pkg']; base: string}> =
        new Map();
    protected layerFiles: Map<string, {name: string; pkg: IModuleConfig['pkg']; base: string}> =
        new Map();
    /**
     * Every code file discovered inside a handler folder, mapped to its realm.
     * Kept separate from `handlerFiles` (which drives hot-reload decisions and is
     * deliberately populated only for single-file loads) so introspection can report
     * the full file set without changing reload behaviour.
     */
    protected discoveredFiles: Map<string, string> = new Map();
    protected port: () => unknown;
    protected error?: IErrorFactory;
    protected objectSchema: IObjectSchema;
    protected apiSchema?: IApiSchema;
    protected platform: IPlatformApi;
    protected lukaot?: ILukaotHelpers;
    protected discovery?: IDiscoveryReport;

    public constructor(defaults: C, config: C, deps: ILayerLoaderDeps) {
        super({log: deps.log});
        this.config = this.merge(defaults, config) as C;
        this.port = deps.port ?? (() => undefined);
        this.error = deps.error;
        this.apiSchema = deps.apiSchema;
        this.objectSchema = deps.objectSchema ?? {};
        this.platform = deps.platform;
        this.lukaot = deps.lukaot;
        this.discovery = deps.discovery;
    }

    /** Append one conformance problem to the ledger and emit its warning once. */
    protected recordProblem(
        file: string,
        kindValue: string,
        message: string,
        severity: IConformanceProblem['severity'] = 'error',
    ): void {
        const problem: IConformanceProblem = {file, kind: kindValue || 'placement', severity, message};
        let added = false;
        if (this.discovery) {
            const exists = this.discovery.problems.some(
                existing =>
                    existing.file === problem.file &&
                    existing.kind === problem.kind &&
                    existing.message === problem.message,
            );
            if (exists) return;
            this.discovery.problems.push(problem);
            added = true;
        } else {
            added = true;
        }
        if (added) {
            this.signal?.frameworkConformanceProblem?.({
                kind: problem.kind,
                file: problem.file,
                message: problem.message,
            });
        }
    }

    /** Check one imported file against the shared placement table. */
    protected checkPlacement(filename: string, kindValue: string, base: string): void {
        const raw = this.platform.relative(base || '.', filename).split('\\').join('/');
        const relative = raw.startsWith('./') ? raw.slice(2) : raw;
        const segments = relative.split('/').filter(Boolean);
        const fileName = segments.pop() ?? '';
        if (!segments.length) return;
        let layer: string;
        let group: string | undefined;
        if (
            (segments[0] === 'browser' || segments[0] === 'server') &&
            segments[1] &&
            `${segments[0]}/${segments[1]}` in WELL_KNOWN_LAYERS
        ) {
            layer = `${segments[0]}/${segments[1]}`;
            group = segments[2];
        } else {
            layer = segments[0] as string;
            group = segments[1];
        }
        if (!(layer in WELL_KNOWN_LAYERS)) return;
        const effectiveKind = kindValue || (layer === 'error' ? 'error' : '');
        const problems = placementProblems(layer, group, fileName, effectiveKind);
        for (const message of problems) {
            const prefix = `${relative}: `;
            this.recordProblem(
                relative,
                effectiveKind || 'placement',
                message.startsWith(prefix) ? message.slice(prefix.length) : message,
                'error',
            );
        }
    }

    /** Attach the registry objectSchema so hot-reload paths can pass it to layerProxy */
    public setObjectSchema(schema: IObjectSchema): void {
        this.objectSchema = schema;
    }

    /**
     * Structural snapshot of what is loaded from disk.
     *
     * Group ids follow the same convention the loader registers with
     * (`<realm>.<folder>`), and paths are made relative to the process cwd so the
     * result is stable across machines.
     */
    public describe(): IWatchDescription {
        const relative = (file: string): string => this.platform.relative('.', file);
        const folderEntries = Array.from(this.handlerFolders.entries()).map(([dir, config]) => ({
            group: `${config.name}.${this.platform.basename(dir)}`,
            realm: config.name,
            dir: relative(dir),
        }));
        const toFiles = (map: Map<string, {name: string}>): Array<{file: string; realm: string}> =>
            Array.from(map.entries()).map(([file, config]) => ({
                file: relative(file),
                realm: config.name,
            }));
        return {
            folders: folderEntries,
            files: Array.from(this.discoveredFiles.entries()).map(([file, realm]) => ({
                file: relative(file),
                realm,
            })),
            layerFiles: toFiles(this.layerFiles),
        };
    }

    /**
     * Validates handler name matches filename and sets name property for anonymous handlers
     * @param item The handler item to validate
     * @param filename The file path
     * @param expectedName The expected handler name based on filename
     * @returns The handler name (either explicit or derived from filename)
     */
    protected _validateAndSetHandlerName(
        item: {name?: string},
        filename: string,
        expectedName?: string,
    ): string {
        const actualName = item['name'] && item['name'] !== 'default' ? item['name'] : null;

        // For files defining a single handler, report error on name mismatch
        if (kind(item) === 'handler' && actualName && actualName !== expectedName) {
            throw new Error(
                `Handler name mismatch in '${filename}': ` +
                    `function is named '${actualName}' but file is named '${expectedName}.ts'. ` +
                    `Either rename the function to '${expectedName}' or rename the file to '${actualName}.ts'.`,
            );
        }

        const name = actualName || expectedName;
        // Ensure handler name property is set for anonymous handlers
        if (kind(item) === 'handler' && !actualName) {
            Object.defineProperty(item, 'name', {
                value: name,
                configurable: true,
                enumerable: false,
            });
        }

        return name!;
    }

    /**
     * Server-only schema generation hook. `Watch` overrides this with the typebox-codegen
     * implementation; the browser loader never writes generated schema files.
     */
    protected async _generate(
        _files: {filename: string; name: string}[],
        _dir: string,
    ): Promise<void> {
        return;
    }

    protected async _loadHandlers(
        directory: true | Record<string, () => Promise<unknown>> | undefined,
        config: {
            name: string;
            pkg: IModuleConfig['pkg'];
            base: string;
            configNames?: string[];
            namespace?: Record<string, object>;
            [other: string]: unknown;
        },
        ...path: string[]
    ): Promise<<T>(api: T) => T> {
        const dir = this.platform.join(...path);
        const handlers: unknown[] = [];
        const validations: unknown[] = [];
        const apis: unknown[] = [];
        const libs: unknown[] = [];
        const assets: unknown[] = [];
        const handlerFilenames: {filename: string; name: string}[] = [];
        let latest = 0;
        const isFile = () => true;
        const isDirectory = () => false;
        const allFiles =
            directory === true
                ? await this.platform.scan(dir)
                : Object.keys(directory ?? {}).map(path => ({
                      name: this.platform.basename(path),
                      isFile,
                      isDirectory,
                  }));
        const configFile = allFiles.find(entry => entry.isFile() && isConfig(entry.name));
        if (configFile) {
            const configFilePath = this.platform.join(dir, configFile.name);
            const loaded = (
                await import(
                    /* @vite-ignore */ this.config.enabled
                        ? configFilePath + '?' + Date.now()
                        : configFilePath
                )
            ).default;
            const folderName = this.platform.basename(dir);
            const mutableConfig = config;
            const configNames = mutableConfig.configNames ?? [];
            const folderConfig =
                loaded &&
                typeof loaded === 'object' &&
                typeof loaded.default === 'object' &&
                loaded.default !== null
                    ? merge(
                          {},
                          ...['default', ...configNames].map(name => loaded[name]).filter(Boolean),
                      )
                    : (loaded ?? {});
            const namespaceOverride = mutableConfig?.namespace?.[folderName] ?? {};
            mutableConfig[folderName] = merge({}, folderConfig, namespaceOverride);
        }
        const handlerFiles = allFiles
            .sort()
            .filter(
                entry =>
                    entry.isFile() &&
                    isCode(entry.name) &&
                    !isLayerActivation(entry.name) &&
                    !isConfig(entry.name) &&
                    !isHandlerGroup(entry.name) &&
                    !isPlay(entry.name) &&
                    !isTest(entry.name),
            );
        await this.apiSchema?.generateDir(dir, handlerFiles as Dirent[]);
        for (const handlerEntry of handlerFiles) {
            const filename = this.platform.join(dir, handlerEntry.name);
            if (
                directory === true &&
                handlerEntry.name === '~.schema.ts' &&
                this.platform.statSync(filename).mtime.getTime() < latest &&
                handlerFilenames.length
            )
                await this._generate(handlerFilenames, dir);
            if (directory === true && (await this.apiSchema?.generateFile(filename))) continue;
            const item =
                directory === true
                    ? (
                          await import(
                              /* @vite-ignore */ this.config.enabled
                                  ? filename + '?' + Date.now()
                                  : filename
                          )
                      ).default
                    : ((await directory![filename]()) as {default: unknown}).default;
            if (!item) {
                const relative = this.platform
                    .relative(config.base || '.', filename)
                    .split('\\')
                    .join('/');
                this.recordProblem(
                    relative.startsWith('./') ? relative.slice(2) : relative,
                    'plain-module',
                    'probably a generic source code was put in a handler group folder',
                    'error',
                );
                continue;
            }
            withSource(item, filename);
            const itemKind = kind(item as never) || '';
            this.checkPlacement(filename, itemKind, config.base);
            if (itemKind === 'model') {
                try {
                    const outer = item as unknown as (api: unknown) => unknown;
                    const inner = await outer({});
                    const spec =
                        typeof inner === 'function'
                            ? await (inner as () => unknown)()
                            : inner;
                    const relativeRaw = this.platform
                        .relative(config.base || '.', filename)
                        .split('\\')
                        .join('/');
                    const relative = relativeRaw.startsWith('./')
                        ? relativeRaw.slice(2)
                        : relativeRaw;
                    for (const found of checkModel(spec)) {
                        this.recordProblem(
                            relative,
                            'model',
                            found.message,
                            found.severity,
                        );
                    }
                } catch {
                    // The model factory throwing is reported when its handler is instantiated.
                }
            }
            const expectedName = this.platform.basename(
                filename,
                this.platform.extname(filename),
            );
            this.discoveredFiles.set(filename, config.name);
            const name = expectedName;
            (kind(item) === 'validation'
                ? validations
                : kind(item) === 'api'
                  ? apis
                  : kind(item) === 'lib'
                    ? libs
                    : handlers
            ).push(item);
            if (kind(item) === 'handler') {
                if (directory === true)
                    latest = Math.max(latest, this.platform.statSync(filename).mtime.getTime());
                handlerFilenames.push({name, filename});
            }
        }
        const assetFiles = allFiles.filter(
            entry => entry.isFile() && (isYaml(entry.name) || isJSON(entry.name)),
        );
        for (const assetFile of assetFiles) {
            const filename = this.platform.join(dir, assetFile.name);
            assets.push(
                handler(() => ({
                    assets: {[this.platform.basename(filename)]: `file://${filename}`},
                })),
            );
        }
        this.handlerFolders.set(dir, config);
        return api => {
            const apiAny = api as Record<string, (...args: unknown[]) => unknown>;
            if (validations.length)
                apiAny[this.platform.basename(dir) + '.validation'](
                    [...libs, ...validations],
                    config.name + '.' + this.platform.basename(dir) + '.validation',
                    this.platform.relative('.', dir),
                );
            if (apis.length)
                apiAny[this.platform.basename(dir) + '.api'](
                    [...libs, ...apis],
                    config.name + '.' + this.platform.basename(dir) + '.api',
                    this.platform.relative('.', dir),
                );
            if (assets.length)
                apiAny[this.platform.basename(dir) + '.asset'](
                    assets,
                    config.name + '.' + this.platform.basename(dir) + '.asset',
                    this.platform.relative('.', dir),
                );
            if (handlers.length)
                apiAny[this.platform.basename(dir)](
                    [...libs, ...handlers],
                    config.name + '.' + this.platform.basename(dir),
                    this.platform.relative('.', dir),
                );
            return api;
        };
    }

    public async load<T extends {result: unknown}>(
        config: {name: string; pkg: IModuleConfig['pkg']; base: string},
        isDirectory: boolean | Record<string, () => Promise<unknown>> | undefined,
        isFile: boolean | object | undefined,
        ...path: string[]
    ): Promise<(api: T) => T> {
        if (isDirectory) {
            return this._loadHandlers(
                isDirectory === true
                    ? true
                    : (isDirectory as Record<string, () => Promise<unknown>>),
                config,
                ...path,
            );
        } else if (isFile) {
            const filename = this.platform.join(...path);
            if (
                isCode(filename) &&
                !isLayerActivation(this.platform.basename(filename)) &&
                !isHandlerGroup(this.platform.basename(filename)) &&
                !isPlay(this.platform.basename(filename)) &&
                !isTest(this.platform.basename(filename))
            ) {
                const item =
                    typeof isFile === 'function'
                        ? (await isFile()).default
                        : (
                              await import(
                                  /* @vite-ignore */
                                  this.config.enabled ? filename + '?' + Date.now() : filename
                              )
                          ).default;
                // A module without a default export is a plain module shared by
                // the group's handlers (e.g. `account.ts`, `accessModel.ts`), not
                // a handler — the loader ignores it.
                if (!item) return (api: T) => api;
                const originalKind = kind(item as never) || '';
                // A vocabulary primitive (`lukaot(...)`) is a factory like any other layer
                // definition: the loader recognises it by its kind, hands it the lukaot declaration
                // helpers the runtime wired in, and routes the declaration it returns to the
                // `vocabulary` slot below (`@@D-1447`).
                let resolved = item;
                if (kind(item) === 'lukaot' && typeof item === 'function') {
                    if (!this.lukaot)
                        throw new Error(
                            `lukaot file '${filename}' needs the loader's lukaot helpers, ` +
                                'but none were wired in',
                        );
                    resolved = await (item as (helpers: ILukaotHelpers) => unknown)(this.lukaot);
                    if (!resolved) return (api: T) => api;
                }
                withSource(resolved, filename);
                this.checkPlacement(filename, originalKind, config.base);
                const expectedName = this.platform
                    .basename(filename, this.platform.extname(filename))
                    .match(prefixRE)?.[1];
                const itemName = this._validateAndSetHandlerName(resolved, filename, expectedName);
                if (kind(resolved) === 'handler') {
                    this.handlerFiles.set(filename, config);
                    return Object.defineProperty(
                        (api: T) => {
                            (api as Record<string, (...args: unknown[]) => unknown>)[itemName](
                                [resolved],
                                config.name + '.' + itemName,
                                this.platform.relative('.', filename),
                            );
                            return api;
                        },
                        'name',
                        {value: itemName},
                    );
                } else {
                    this.layerFiles.set(filename, config);
                    return Object.defineProperty(
                        (api: T) => {
                            // A declared vocabulary is routed by *what it is*, not by the file it is
                            // written in. `lukaot/error.ts` is a vocabulary and the folder's `error.ts`
                            // is an error map, so keying off the file name alone handed the declaration
                            // to the error factory, which read its `signal` member as an error type and
                            // demanded a message for it (`@@T-717`).
                            const route = kind(resolved) === 'lukaot' ? 'lukaot' : itemName;
                            (api as Record<string, (...args: unknown[]) => unknown>)[route](
                                // A few definitions are *called by the layer proxy*, not here: an
                                // adapter and an orchestrator build their instance from the port api,
                                // and an api definition is resolved with the platform's `ApiSchema`, so
                                // calling it first would hand the proxy a plain result object and lose
                                // the kind it routes on — which is why an `api()` layer silently
                                // produced no schemas and generated no handlers (`@@F-815`).
                                typeof resolved === 'function' &&
                                    !['adapter', 'orchestrator', 'api'].includes(kind(resolved))
                                    ? resolved(api)
                                    : resolved,
                                config.name + '.' + itemName,
                                this.platform.relative('.', filename),
                            );
                            return api;
                        },
                        'name',
                        {value: itemName},
                    );
                }
            }
        }
        return (api: T) => api;
    }
}
