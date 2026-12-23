import {withProgress} from '@feasibleone/blong-lib';
import {
    type ConfigDiff,
    type Handlers,
    type IAdapterRegistry,
    type IApiSchema,
    type IConfigRuntime,
    type IErrorFactory,
    type ILog,
    type IMeta,
    type IModuleConfig,
    type IObjectSchema,
    type IPlatformApi,
    type IRegistry,
    type IRemote,
    type IDiscoveryReport,
    type ILukaotHelpers,
    type IWatcher,
} from '@feasibleone/blong/types';
import LayerLoader, {
    isHandlerGroup,
    type IWatchDescription,
} from './LayerLoader.ts';
import layerProxy from './layerProxy.ts';
// The chain is server-side code — it pulls `node:assert` and the event emitter the test
// executor is built on — so only its types may be imported statically: a value import
// puts the chain in the browser's eager module graph, where linking its `node:events`
// import fails before a single handler runs. The Allure session is ended through a
// dynamic import for the same reason.
import type {IAllureRunOptions} from './chain.ts';
import {runInFlow, withStep} from './responseContext.ts';

export interface IWatch {
    start: (realm: IRegistry, remote: IRemote, configOverride: object) => Promise<void>;
    test: (tester: unknown) => Promise<void>;
    stop: () => Promise<void>;
    load: <T extends {result: unknown}>(
        config: {name: string; pkg: IModuleConfig['pkg']; base: string},
        isDirectory: boolean | Record<string, () => Promise<unknown>> | undefined,
        isFile: boolean | (() => Promise<unknown>) | undefined,
        ...path: string[]
    ) => Promise<(api: T) => T>;
    /** Attach a ConfigRuntime so config-file changes trigger in-process reloads */
    setConfigRuntime?(configRuntime: IConfigRuntime): void;
    /** Attach the registry objectSchema so hot-reload paths can pass it to layerProxy */
    setObjectSchema?(schema: IObjectSchema): void;
    /**
     * Structural snapshot of the handler folders/files discovered on disk.
     * Data-only so it can be returned straight from an API endpoint.
     */
    describe(): IWatchDescription;
}


interface ITestContext {
    test: (name: string, fn: (t: unknown) => void | Promise<void>) => unknown;
}
/** `@sinclair/typebox-codegen`, assembled at runtime so the bundler cannot resolve it. */
const codeGenPackage = (): string => ['@sinclair', 'typebox-codegen'].join('/');

/**
 * Remove TypeBox's `Type.Promise(...)` wrapper from generated schemas.
 *
 * `@sinclair/typebox-codegen` still emits `Type.Promise(<type>)` for an async
 * handler, but TypeBox 1.4 removed the Promise type (`@@D-1418` `@@D-1450`); the schema's
 * return type is the awaited type itself. The inner expression is kept intact,
 * including any nested parentheses and formatting.
 */
export function unwrapTypePromise(source: string): string {
    let result = source;
    while (true) {
        const start = result.indexOf('Type.Promise(');
        if (start === -1) return result;
        const innerStart = start + 'Type.Promise('.length;
        let depth = 1;
        let index = innerStart;
        while (index < result.length && depth > 0) {
            const char = result[index];
            if (char === '(') depth += 1;
            else if (char === ')') depth -= 1;
            index += 1;
        }
        if (depth !== 0) return result;
        let inner = result.slice(innerStart, index - 1).trim();
        if (inner.endsWith(',')) inner = inner.slice(0, -1).trimEnd();
        result = result.slice(0, start) + inner + result.slice(index);
    }
}

export {isHandlerGroup, type IWatchDescription};

/**
 * The name a test group is displayed by: `test.meter.flow` reads as `meter flow`.
 *
 * The group's handler may name itself instead (`group("gateway meter flow")`), which
 * is what the handler's own reader sees; this is the name to fall back to.
 */
function groupName(method: string): string {
    return method.replace(/^test\./, '').replace(/\./g, ' ');
}

interface IConfig {
    enabled: boolean;
    test: string;
    ignored: string[];
    configs: string[];
    logLevel: Parameters<ILog['logger']>[0];
    /** Allure reporting options, as the framework config supplies them. */
    allure?: IAllureRunOptions;
}

// ---------------------------------------------------------------------------
// affectedNamespaces
// ---------------------------------------------------------------------------

/**
 * Given a diff and the set of known port names (e.g. `"realm.adapter.db"`),
 * return the subset of port names whose config sub-tree changed.
 *
 * A port named `"realm.adapter.db"` is considered affected if any diff key
 * starts with `"realm.adapter.db."` or equals `"realm.adapter.db"`.
 */
export function affectedNamespaces(diff: ConfigDiff, portNames: Iterable<string>): Set<string> {
    const affected = new Set<string>();
    for (const portName of portNames) {
        for (const diffKey of diff.keys()) {
            if (diffKey === portName || diffKey.startsWith(portName + '.')) {
                affected.add(portName);
                break;
            }
        }
    }
    return affected;
}

/**
 * The port surface a config reload needs — `IRegistry`, narrowed so the reload
 * loop can be driven with fakes (see `Watch.test.ts`).
 */
export interface IReloadablePort {
    /** Zero-downtime path: the port reconfigures itself. */
    configChanged?(diff: ConfigDiff, next: unknown, prev: unknown): Promise<void> | void;
    stop(): Promise<void> | void;
    start(configOverride: object): Promise<void> | void;
    ready(): Promise<void> | void;
}

export interface IReloadRegistry {
    ports: {keys: () => Iterable<string>};
    getPort(id: string): Promise<IReloadablePort | undefined>;
    createPort(id: string): Promise<IReloadablePort | undefined>;
    /**
     * The log component, when the process has one.
     *
     * It is not a port, so nothing in the port pipeline above would ever reach it — and it owns
     * switches that are *configuration*: `log.calls` decides whether the flow ledger, and so every
     * flow page and every diagram, sees anything at all. A value that could only change at start-up
     * is a value an operator cannot use on the process that is misbehaving, so the same reload that
     * reconfigures a port asks the log once. The component compares what it is given and does
     * nothing when its own block did not move (`@@D-941`).
     */
    logComponent?: {
        configChanged?(diff: ConfigDiff, next: unknown, prev: unknown): Promise<void> | void;
    };
}

/**
 * Apply a config reload to the ports the diff affects.
 *
 * A port that implements `configChanged` is asked to reconfigure itself — the
 * zero-downtime path, which is what keeps an in-flight request or an expensive
 * connection alive. A port that does not is stopped and started again with the
 * current override. A port the diff does not name is not touched at all, which is
 * the property that makes a log-level change safe: it must not cost a database
 * pool.
 *
 * Returns the number of ports the loop reached, and reports each one through
 * `onReloaded` so the caller's progress view can follow it.
 */
export async function applyConfigReload(
    registry: IReloadRegistry,
    affected: Iterable<string>,
    diff: ConfigDiff,
    next: object,
    prev: object,
    configOverride: object,
    onPortError: (error: unknown) => void = () => undefined,
    onReloaded?: (done: number, total: number) => void,
): Promise<number> {
    const total = [...affected].length;
    let reloaded = 0;
    for (const portId of affected) {
        const portInstance = await registry.getPort(portId);
        if (portInstance) {
            if (typeof portInstance.configChanged === 'function') {
                try {
                    await portInstance.configChanged(diff, next, prev);
                } catch (error) {
                    onPortError(error);
                }
            } else {
                await portInstance.stop();
                const fresh = await registry.createPort(portId);
                if (fresh) {
                    await fresh.start(configOverride);
                    await fresh.ready();
                }
            }
        }
        reloaded += 1;
        onReloaded?.(reloaded, total);
    }
    // After the ports, so a change that both a port and the log care about reaches the port first:
    // the log is the thing that reports what happened, and a report written before the switch it
    // describes would read as if nothing had changed.
    try {
        await registry.logComponent?.configChanged?.(diff, next, prev);
    } catch (error) {
        onPortError(error);
    }
    return reloaded;
}

export default class Watch extends LayerLoader<IConfig> implements IWatch {
    #watchers: IWatcher[] = [];
    #emit: EventTarget = new EventTarget();
    #configRuntime: IConfigRuntime | null = null;

    public constructor(
        config: IConfig,
        deps: {
            error: IErrorFactory;
            log: ILog;
            port: () => unknown;
            apiSchema: IApiSchema;
            objectSchema: IObjectSchema;
            platform: IPlatformApi;
            lukaot?: ILukaotHelpers;
            discovery?: IDiscoveryReport;
        },
    ) {
        const defaults: IConfig = {
            enabled: false,
            test: '',
            ignored: [],
            configs: [],
            logLevel: 'debug',
            allure: undefined,
        };
        super(defaults, config, deps);
    }

    /** Attach a ConfigRuntime so config-file changes trigger in-process reloads */
    public setConfigRuntime(configRuntime: IConfigRuntime): void {
        this.#configRuntime = configRuntime;
    }

    protected async _generate(files: {filename: string; name: string}[], dir: string): Promise<void> {
        const [schema, names] = files.reduce(
            (prev, {filename, name}) => {
                const schema = this.platform
                    .readFileSync(filename)
                    .toString()
                    .match(
                        /^(\/\*\*((?!\*\/\n).)*\*\/\n)?type Handler = \(((?!(>|}|>});?\n).)*(>|}|>});?\n/ms,
                    )?.[0];
                return schema
                    ? [
                          [...prev[0], schema.replace('type Handler = (', `type ${name} = (`)],
                          [...prev[1], name],
                      ]
                    : prev;
            },
            [[] as string[], [] as string[]],
        );
        const {Formatter, TypeScriptToTypeBox} = await import(/* @vite-ignore */ codeGenPackage());
        if (schema.length)
            this.platform.writeFileSync(
                this.platform.join(dir, '~.schema.ts'),
                Formatter.Format(`import {validationHandlers} from '@feasibleone/blong';
            import { Type, type Static } from 'typebox';

            ${unwrapTypePromise(
                TypeScriptToTypeBox.Generate(schema.sort().join('\n'), {
                    useTypeBoxImport: false,
                }).trim(),
            )}

            export default validationHandlers({
                ${names.sort().join(',\n')}
            });

            declare module '@feasibleone/blong' {
                interface ISchema {
                    ${names
                        .map(
                            name =>
                                `${name}(params: Parameters<${name}>[0], $meta: IMeta): ReturnType<${name}>;`,
                        )
                        .join('\n')}
                }
            }

        `),
            );
    }

    /**
     * In-process config reload pipeline:
     *  1. Ask ConfigRuntime to reload and compute the diff
     *  2. Emit a structured log event with the diff scope
     *  3. For each affected port: call configChanged if present, else stop+start
     *  4. Trigger test re-run
     */
    private async _reloadConfig(registry: IRegistry, configOverride: object): Promise<void> {
        if (!this.#configRuntime) {
            // No ConfigRuntime attached — nothing to do (graceful degradation)
            this.signal?.frameworkConfigDetached?.();
            return;
        }

        const prev = this.#configRuntime.rawSnapshot;
        const diff: ConfigDiff = await this.#configRuntime.reload();

        this.signal?.frameworkConfigReloaded?.({changed: Array.from(diff.keys())});

        if (diff.size === 0) return;

        const affected = affectedNamespaces(diff, registry.ports.keys());
        const next = this.#configRuntime.snapshot;

        let reloaded = 0;
        await withProgress(
            this.log,
            'reload config',
            (async () => {
                await applyConfigReload(
                    registry as unknown as IReloadRegistry,
                    affected,
                    diff,
                    next,
                    prev,
                    configOverride,
                    error => this.signal?.frameworkConfigReloadFailed?.({error}),
                    done => {
                        reloaded = done;
                    },
                );
            })(),
            {getProgress: () => ({done: reloaded, total: affected.size})},
        );

        this.#emit.dispatchEvent(new Event('test'));
    }

    /**
     * Common reload unit: re-import a changed file, re-wrap via layerProxy,
     * replace in registry, and signal tests.
     *
     * This unifies the three reload paths (layer file, single handler file,
     * handler folder) into a single abstraction.
     */
    private async _reloadUnit(
        registry: IRegistry,
        configOverride: object,
        filename: string,
    ): Promise<void> {
        type LayerResult = {
            result: Record<string, {methods: unknown[]; source?: string; port?: unknown}>;
        };
        type ModuleConfig = Parameters<typeof layerProxy>[4];
        // Path 1: Layer file changed — recreate and restart the port
        const layerConfig = this.layerFiles.get(filename);
        if (layerConfig) {
            const id = this.platform.basename(filename, this.platform.extname(filename));
            const proxy = layerProxy(
                this.error,
                this.objectSchema,
                this.apiSchema,
                this.port,
                layerConfig as unknown as ModuleConfig,
            );
            const loadFn = (await this.load(layerConfig, false, true, filename)) as (
                api: LayerResult,
            ) => LayerResult;
            const item = loadFn(proxy as unknown as LayerResult).result[id];
            registry.ports.set(layerConfig.name + '.' + id, item.port as IAdapterRegistry);
            const port = await registry.createPort(layerConfig.name + '.' + id);
            if (!port) return;
            await port.start(configOverride);
            await port.ready();
            await registry.connected();
            this.#emit.dispatchEvent(new Event('test'));
            return;
        }

        // Path 2: Config file changed
        if (this.config.configs.includes(filename)) {
            await this._reloadConfig(registry, configOverride);
            return;
        }

        // Path 3a: Single handler file changed
        let config = this.handlerFiles.get(filename);
        if (config) {
            const importProxyCallback = await this.load(config, false, true, filename);
            const name = importProxyCallback.name;
            const cbResult = (importProxyCallback as unknown as (api: LayerResult) => LayerResult)(
                layerProxy(
                    this.error,
                    this.objectSchema,
                    this.apiSchema,
                    this.port,
                    config as unknown as ModuleConfig,
                ) as unknown as LayerResult,
            );
            await registry.replaceHandlers(
                config.name + '.' + name,
                cbResult.result[name].methods as Handlers,
            );
        } else {
            // Path 3b: Handler folder changed — reload entire folder
            const dir = this.platform.dirname(filename);
            config = this.handlerFolders.get(dir);
            if (config) {
                const handlers = (await this._loadHandlers(true, config, dir))(
                    layerProxy(
                        this.error,
                        this.objectSchema,
                        this.apiSchema,
                        this.port,
                        config as unknown as ModuleConfig,
                    ) as unknown as LayerResult,
                ) as unknown as LayerResult;
                await registry.replaceHandlers(
                    config.name + '.' + this.platform.basename(dir),
                    handlers.result[this.platform.basename(dir)].methods as Handlers,
                );
                if (handlers.result[this.platform.basename(dir) + '.validation'])
                    await registry.replaceHandlers(
                        config.name + '.' + this.platform.basename(dir) + '.validation',
                        handlers.result[this.platform.basename(dir) + '.validation']
                            .methods as Handlers,
                    );
            }
        }
        await registry.connected();
        this.#emit.dispatchEvent(new Event('test'));
    }

    private _watch(registry: IRegistry, configOverride: object): void {
        const fsWatcher = this.platform.watch?.(
            Array.from(this.handlerFolders.keys())
                .map(folder => [
                    `${folder}/*.ts`,
                    `${folder}/*.yaml`,
                    `${folder}/*.sql`,
                    `${folder}/*.html`,
                ])
                .flat()
                .concat(Array.from(this.handlerFiles.keys()))
                .concat(Array.from(this.layerFiles.keys()))
                .concat(this.config.configs),
            {
                cwd: '.',
                ignoreInitial: true,
                ignored: ['.git/**', 'node_modules/**', 'dist/**', ...(this.config.ignored || [])],
            },
        );
        if (!fsWatcher) return;
        this.#watchers.push(fsWatcher);
        fsWatcher.on('error', error => this.signal?.frameworkWatchFailed?.({error}));
        fsWatcher.on('all', async (event, filename) => {
            try {
                filename = this.platform.resolve(filename);
                this.signal?.frameworkWatchFileChanged?.({file: filename, event});
                await this._reloadUnit(registry, configOverride, filename);
            } catch (error) {
                this.signal?.frameworkWatchReloadFailed?.({file: filename, error});
            }
        });
    }

    public async start(
        registry: IRegistry,
        remote: IRemote,
        configOverride: object,
    ): Promise<void> {
        if (this.config.enabled)
            this.signal?.frameworkWatchStarted?.({
                folders: Array.from(this.handlerFolders.keys())
                    .concat(Array.from(this.handlerFiles.keys()))
                    .concat(Array.from(this.layerFiles.keys()))
                    .map(folder => this.platform.relative('.', folder)),
            });
        if (this.config.test) {
            this.#emit.addEventListener('test', async (event: Event) => {
                const {done, test} = ((event as CustomEvent).detail ?? {}) as {
                    done?: (error?: unknown) => void;
                    test?: unknown;
                };
                try {
                    const groups = ([] as string[]).concat(this.config.test);
                    let executed = 0;
                    await withProgress(
                        this.log,
                        'run test groups',
                        Promise.all(
                            groups.map(async method => {
                                // Nothing above a test group minted a flow, so each group is
                                // an entry of its own. The groups run in parallel, so one
                                // flow for the whole run would interleave unrelated
                                // scenarios into a single diagram; a flow per group gives
                                // one scenario per flow, which is what there is to draw.
                                //
                                // The flow wraps the *execution*, not just the dispatch: a
                                // group answers with its steps and they run afterwards, so a
                                // flow that ended with the dispatch covered nothing but the
                                // call that built the scenario - the calls the scenario made
                                // were then made in no flow at all, and the observed flow the
                                // run was supposed to leave behind never existed.
                                const meta: IMeta = {mtid: 'event', method};
                                // The chain is built per group because it carries the
                                // group's wire name: Allure labels come from it, and the
                                // result's own name is the group's display name, which is
                                // set on the steps just below.
                                const chain = await (
                                    await import('./chain.ts')
                                ).default(test as ITestContext, this.log, {
                                    method,
                                    allure: this.config.allure,
                                    // The Allure integration writes files, which a browser
                                    // platform has nowhere to do: the platform is handed over
                                    // so the chain can explain the report a browser run asked
                                    // for and cannot have, instead of failing to import its
                                    // way to the same end once per group.
                                    platform: this.platform.platform,
                                });
                                await runInFlow(meta, method, async () => {
                                    const steps = await remote.remote(method)({}, meta);
                                    if (Array.isArray(steps) && !('name' in steps)) {
                                        Object.defineProperty(steps, 'name', {
                                            value: groupName(method),
                                            configurable: true,
                                        });
                                    }
                                    // The group's display name is also the flow's *phase*: a
                                    // sequence that runs a whole scenario reads as one band, and
                                    // the band is what tells a reader which scenario it is.
                                    const named =
                                        typeof steps === 'object' && steps !== null
                                            ? (steps as {name?: unknown})
                                            : undefined;
                                    const phase =
                                        typeof named?.name === 'string'
                                            ? named.name
                                            : groupName(method);
                                    await withStep(phase, () =>
                                        chain(steps as Parameters<typeof chain>[0]),
                                    );
                                });
                                executed += 1;
                            }),
                        ),
                        {getProgress: () => ({done: executed, total: groups.length})},
                    );
                } catch (error) {
                    this.signal?.frameworkTestGroupFailed?.({error});
                    done?.(error);
                    return;
                } finally {
                    // The results directory belongs to the run, not to any one group,
                    // so the session closes once every group has reported. The chain is
                    // imported here rather than at the top of the file so that a
                    // platform which never runs a group never links it.
                    await (await import('./chain.ts'))
                        .endAllureSession()
                        .catch(error => this.signal?.frameworkAllureSessionFailed?.({error}));
                }
                done?.();
            });
        }
        if (this.config.enabled) this._watch(registry, configOverride);

        await registry.connected();
    }

    public async test(framework: unknown): Promise<void> {
        // `test()` settles only when the `start()`-registered listener calls `done`, and
        // that listener is registered only when test groups are declared. Waiting for it
        // unconditionally hangs the whole run with no output at all — a silent wait, which
        // is exactly what a suite that loads a platform without test groups (a browser
        // platform in a tap run, say) used to get. Report it and return: nothing to run is
        // not an error, it just has to be said out loud.
        const groups = ([] as string[]).concat(this.config.test ?? []);
        if (groups.length === 0) {
            this.signal?.frameworkWatchNoTests?.();
            return;
        }
        return new Promise<void>((resolve, reject) => {
            // this.#emit.emit('test', error => (error ? reject(error) : resolve()), framework);
            this.#emit.dispatchEvent(
                new CustomEvent('test', {
                    detail: {
                        done: (error?: unknown) => (error ? reject(error) : resolve()),
                        test: framework,
                    },
                }),
            );
        });
    }

    public async stop(): Promise<void> {
        while (this.#watchers.length) {
            const watcher = this.#watchers.pop();
            await watcher?.close();
        }
    }
}
