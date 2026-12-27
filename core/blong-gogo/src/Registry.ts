import type {
    IConformanceProblem,
    IDiscoveryPort,
    IDiscoveryReport,
    IApi,
    Adapter,
    GatewaySchema,
    Handlers,
    IAdapterFactory,
    IAdapterRegistry,
    IApiSchema,
    IErrorFactory,
    IGateway,
    ILocal,
    ILog,
    IManifest,
    IMeta,
    IMetrics,
    IObjectSchema,
    IPlatformApi,
    IRegistry,
    IRegistryDescription,
    IRemote,
    IRpcServer,
} from '@feasibleone/blong/types';
import {Internal} from '@feasibleone/blong/types';
import nodeAssert from 'node:assert';
import PQueue from 'p-queue';
import merge from 'ut-function.merge';

import * as blongLib from '@feasibleone/blong-lib';
import {cipherPair} from '@feasibleone/blong-fn/secret';
import {modelWarnings, validation, withDefaults} from '@feasibleone/blong-fn/model';
import {renderAll} from '@feasibleone/blong-template';
import {vocabulary} from '@feasibleone/lukaot/context';
import {createAttachCheckpoint} from './checkpoint.ts';
import {
    addDiscoveryProblem,
    logConformanceProblem,
    mergeDiscoveryProblems,
    problemKey,
    recordPort,
} from './discovery.ts';
import {methodId, methodParts} from './lib.ts';
import type {IResolution} from './Resolution.ts';
import type {IWatch} from './Watch.ts';

type MatchMethodsCallback = (
    name: string,
    local: {config?: object; namespace?: string | string[]},
    literals: object[],
) => void;
const API: RegExp = /\.validation$|\.api$|^validation$|^api$/;
const SCHEMA: RegExp = /\.type$/;

interface IConfig {
    api?: Record<string, {source: string; def: {namespace: Record<string, string | string[]>}}>;
    checkpointMode?: 'test' | 'debug' | 'production';
    /**
     * Map of namespace → true for methods that should be registered in
     * `Local` only (in-process dispatch) and skipped in `RpcServer`
     * (inter-process dispatch).  When running as a monolith with
     * `canSkipSocket: true`, local-only methods avoid unnecessary RPC
     * registration overhead.
     */
    localOnly?: Record<string, boolean>;
}

/**
 * The conformance gate (@@D-1167).
 *
 * Every problem is emitted as a warning first, so one run shows the whole set
 * rather than only the first one that would throw. It then fails when there is
 * an `error`, or when there is a `wip` outside `dev`: at `start` it throws one
 * aggregate error, and at `reload` it returns false so the running process is
 * left untouched.
 */
export function conformanceGate(
    problems: readonly IConformanceProblem[],
    configNames: readonly string[],
    mode: 'start' | 'reload',
    emit: (problem: IConformanceProblem) => void = () => undefined,
): boolean {
    for (const problem of problems) emit(problem);
    const hasError = problems.some(problem => problem.severity === 'error');
    const hasWip = problems.some(problem => problem.severity === 'wip');
    const failed = hasError || (hasWip && !configNames.includes('dev'));
    if (!failed) return true;
    if (mode === 'start') throw new ConformanceError(problems);
    return false;
}

/** One aggregate failure listing every conformance problem found in the load. */
export class ConformanceError extends Error {
    public readonly problems: IConformanceProblem[];
    public constructor(problems: readonly IConformanceProblem[]) {
        const lines = problems.map(
            (problem, index) =>
                `${index + 1}. ${problem.file}: ${problem.message} [${problem.kind}, ${problem.severity}]`,
        );
        super(`conformance problems (${problems.length}):\n${lines.join('\n')}`);
        this.name = 'ConformanceError';
        this.problems = [...problems];
    }
}

export default class Registry extends Internal implements IRegistry {
    public modules: Map<string | symbol, IRegistry[]> = new Map();
    public ports: Map<string, IAdapterRegistry> = new Map();
    /**
     * Prototypes a realm ships for its instances to extend (`@@T-593`).
     *
     * Not `ports`: `start()` walks the ports and would serve a base nobody asked for. A resolver here
     * runs the first time an instance's `extends` names it, and the module it imports is never
     * registered as a port, so a base costs a process only when something extends it.
     */
    public thunks: Map<string, () => Promise<unknown>> = new Map();
    public methods: Map<string, Handlers> = new Map();
    public objectSchema: IObjectSchema = {};
    #stopped = false;
    #logger:
        | {info?: (...args: unknown[]) => void; warn?: (...args: unknown[]) => void}
        | undefined = undefined;
    #reload: PQueue = new PQueue({concurrency: 1});
    #ports: Map<string, Adapter> = new Map();
    #error: IErrorFactory;
    #portAttachments: Map<
        string,
        [
            {
                port: object;
                target: {importedMap?: Map<string, object>};
                parent: object;
                pointer: object;
            },
        ]
    > = new Map();
    /**
     * The per-group config each adapter was given, in attach order (`@@D-1177`).
     *
     * Kept beside the merged config rather than inside it: `schema.tables` must stay one flat map
     * for CRUD and dropdown lookups, while a schema sync needs to know which realm declared a key
     * and in which order the realms loaded (`@@D-1176`).
     */
    #configContributions: Map<object, Map<string, object>> = new Map();
    #validations: Record<string, GatewaySchema> = {};

    #resolution: IResolution;
    #rpcServer: IRpcServer;
    #remote: IRemote;
    #gateway: IGateway;
    #local: ILocal;
    #watch: IWatch;
    #log: ILog;
    #metrics?: IMetrics;
    #apiSchema: IApiSchema;
    #platform: IPlatformApi;
    #config: IConfig = {};
    /**
     * What each realm declares about itself, keyed by realm name.
     *
     * Handed over by {@link setRealmConfig} rather than read from this component's config, because
     * a realm loads *after* the config of the realm whose child it is has merged: a copy taken while
     * any config is built holds the realms loaded up to that moment and nothing more (D-433).
     */
    #realmConfig: Record<string, unknown> = {};
    /** The package the loaded suite is, read from the manifest beside its entry. */
    #pkg: {name?: string; version?: string} | undefined;
    /** The package each loaded realm is, keyed by realm name (`@@D-1313`). */
    #realmPkg: Record<string, {name?: string; version?: string}> = {};
    #attachCheckpoint?: (meta: IMeta) => void;
    #discovery?: IDiscoveryReport;
    #recordedProblems: IConformanceProblem[] = [];
    #portOutcomes: IDiscoveryPort[] = [];
    #configNames: string[] = [];
    #summaryKey: string | undefined;

    #manifest: IManifest | undefined;

    public constructor(
        config: object,
        {
            log,
            error,
            rpcServer,
            remote,
            gateway,
            local,
            resolution,
            watch,
            apiSchema,
            platform,
            manifest,
            metrics,
            configNames,
            discovery,
        }: {
            log?: ILog;
            error?: IErrorFactory;
            rpcServer?: IRpcServer;
            remote?: IRemote;
            gateway?: IGateway;
            local?: ILocal;
            resolution?: IResolution;
            watch?: IWatch;
            apiSchema?: IApiSchema;
            platform?: IPlatformApi;
            manifest?: IManifest;
            metrics?: IMetrics;
            configNames?: string[];
            discovery?: IDiscoveryReport;
        },
    ) {
        super({log});
        this.merge(this.#config, config);
        this.#resolution = resolution!;
        this.#rpcServer = rpcServer!;
        this.#error = error!;
        this.#remote = remote!;
        this.#gateway = gateway!;
        this.#local = local!;
        this.#log = log!;
        this.#metrics = metrics;
        this.#watch = watch!;
        this.#apiSchema = apiSchema!;
        this.#platform = platform!;
        this.#manifest = manifest;
        this.#configNames = configNames ?? [];
        this.#discovery = discovery;
        this.#attachCheckpoint = createAttachCheckpoint(
            this.#config.checkpointMode ?? 'production',
        );
        this.#rpcServer?.setAttachCheckpoint?.(this.#attachCheckpoint);
        watch?.setObjectSchema?.(this.objectSchema);
    }

    /**
     * The log component, so a reload can reach the switches that are configuration rather than a
     * port's. It owns `log.calls`, which decides whether the flow ledger sees anything at all;
     * `applyConfigReload` asks it once per reload (@@D-941).
     */
    public get logComponent(): ILog | undefined {
        return this.#log;
    }

    public getPort(id: string): Adapter | undefined {
        return this.#ports.get(id);
    }

    public async createPort(id: string): Promise<Adapter | undefined> {
        const port = this.ports.get(id);
        await this.#ports.get(id)?.stop();
        if (port!.config === false) {
            this.#ports.delete(id);
            this.recordPort({id, loaded: false, reason: 'config === false'});
            return;
        }
        const api: Parameters<IAdapterFactory>[0] = {
            id,
            type: blongLib.type,
            schema: this.objectSchema,
            adapter: id => this.ports.get(id),
            utError: {
                register: this.#error.register.bind(this.#error),
                defineError: this.#error.define.bind(this.#error),
                getError: this.#error.get.bind(this.#error),
                fetchErrors: this.#error.fetch.bind(this.#error),
            },
            errors: this.#error,
            gateway: this.#gateway,
            remote: this.#remote,
            rpc: this.#rpcServer,
            local: this.#local,
            registry: this,
            register: (methods, namespace, port, pkg) => {
                if (!this.#config.localOnly?.[namespace]) {
                    this.#rpcServer?.register(methods, namespace, true, pkg);
                }
                this.#local?.register(methods, namespace, true, pkg);
            },
            unregister: (methods, namespace) => {
                if (!this.#config.localOnly?.[namespace]) {
                    this.#rpcServer?.unregister(methods, namespace, true);
                }
                this.#local?.unregister(methods, namespace);
            },
            subscribe: (methods, namespace, port, pkg) => {
                if (!this.#config.localOnly?.[namespace]) {
                    this.#rpcServer?.register(methods, namespace, false, pkg);
                }
                this.#local?.register(methods, namespace, false, pkg);
            },
            unsubscribe: (methods, namespace) => {
                if (!this.#config.localOnly?.[namespace]) {
                    this.#rpcServer?.unregister(methods, namespace, false);
                }
                this.#local?.unregister(methods, namespace);
            },
            getPath(method: string) {
                return method.match(/^[^[#?]*/)?.[0] || method;
            },
            methodId,
            importMethod: (methodName, options) => this.#remote.remote(methodName, options),
            dispatch: (...params) => this.#remote.dispatch(...params),
            attachHandlers: undefined!,
            attach: undefined!,
            createLog: (level, bindings) => this.#log?.logger(level, bindings) || {},
            log: this.#log,
            metrics: this.#metrics,
            // The captures a component may take, answered by the log the registry holds — the same
            // seam as `createLog`, spread rather than re-typed because the factory's parameters are
            // the log's.
            captureFor: ((name: string, level?: unknown) =>
                this.#log?.captureFor?.(name, level as never)) as IApi['captureFor'],
            attachCheckpoint: this.#attachCheckpoint,
            manifest: this.#manifest,
            render: (what: object[] | object) =>
                renderAll(Array.isArray(what) ? merge(...what) : what, this.#platform.context),
            platform: this.#platform,
        };
        const result = (await port!(api)) as unknown as Adapter;
        this.#ports.set(id, result);
        this.recordPort({id, loaded: true});
        api.attach = this._attach.bind(this);
        api.attachHandlers = this._attachHandlers(result);
        return result as Adapter;
    }

    private async _matchMethods(
        mode: 'extend' | 'merge',
        patterns: (string | RegExp)[] | string | RegExp,
        port: object | MatchMethodsCallback | undefined,
        callback?: MatchMethodsCallback,
    ): Promise<void> {
        if (typeof port === 'function' && !callback) {
            callback = port as MatchMethodsCallback;
            port = undefined;
        }
        const log = this.#log.logger('info', {name: 'registry'});
        for (const [name, value] of this.methods.entries()) {
            if (
                ([] as (string | RegExp)[])
                    .concat(patterns)
                    .some(
                        pattern =>
                            (pattern instanceof RegExp && pattern.test(name)) || pattern === name,
                    )
            ) {
                if (mode === 'merge') {
                    for (const item of value) {
                        const started = Date.now();
                        const {local, literals} = await this._createHandlers([item], port);
                        // Visibility: a handler factory that hangs (e.g. a
                        // `subject.validation` resolving a model handler whose
                        // derived name doesn't match a registered file) would
                        // otherwise stall startup silently. Warn after a slow
                        // threshold so the stuck method is identified.
                        const elapsed = Date.now() - started;
                        if (elapsed > 3_000) {
                            log.warn?.(
                                `registry handler factory for '${name}' took ${elapsed}ms — ` +
                                    'a hanging dependency (e.g. an unresolvable remote method) is likely',
                            );
                        }
                        callback!(name, local, literals);
                    }
                } else {
                    const {local, literals} = await this._createHandlers(value, port);
                    callback!(name, local, literals);
                }
            }
        }
    }

    private async _collectObjectSchema(): Promise<void> {
        for (const [name, handlers] of this.methods) {
            if (SCHEMA.test(name)) await this._createHandlers(handlers, undefined);
        }
    }

    private async _validations(): Promise<Record<string, GatewaySchema>> {
        await this._matchMethods('merge', API, (name, local) => {
            Object.entries(local).forEach(([name, validation]) => {
                const schema =
                    typeof validation === 'function'
                        ? (validation as () => GatewaySchema)()
                        : typeof validation === 'object'
                          ? validation
                          : {};
                if (typeof validation === 'function') name = validation.name;
                // A later-registered validation REPLACES an earlier one for the
                // same methodParts key instead of merging. `subject.validation`
                // (blong-server, `srv`) registers first and auto-generates the
                // CRUD validations for every `public: true` model; an explicit
                // realm gateway file (`gateway/<subject>/<method>.ts`) registers
                // later and must reliably WIN for the operation it overrides.
                // Merging TypeBox schemas with ut-function.merge also corrupts
                // symbol-keyed Kind markers on nested schemas (e.g. a `details`
                // array) and lets auto-required fields leak into the override,
                // so replace instead. Unrelated keys still merge normally.
                this.#validations[methodParts(name)] = schema as GatewaySchema;
            });
        });
        return this.#validations;
    }

    private async _attach(target: object, patterns: (string | RegExp)[] | string | RegExp) {
        await this._matchMethods('merge', patterns, (name, local) =>
            Array.isArray(target) ? target.push(local) : merge(target, local),
        );
        return target;
    }

    private _attachHandlers(port: object): (
        target: {
            importedMap?: Map<string, object>;
            imported: object;
            config: {namespace?: string | string[]};
        },
        patterns: (string | RegExp)[] | string | RegExp,
        adapter?: boolean,
    ) => unknown {
        return (
            target: {
                importedMap?: Map<string, object>;
                imported: object;
                config: {
                    namespace?: string | string[];
                };
            },
            patterns: (string | RegExp)[] | string | RegExp,
            adapter?: boolean,
        ) => {
            target.imported = {};
            Object.setPrototypeOf(target.imported, target);
            if (patterns && (!Array.isArray(patterns) || patterns.length)) {
                target.importedMap = new Map(); // preserve patterns order
                return this._matchMethods('extend', patterns, port, (name, local, literals) => {
                    const ports = this.#portAttachments.get(name);
                    const info = {port, target, parent: target.imported, pointer: {}};
                    if (ports) ports.push(info);
                    else this.#portAttachments.set(name, [info]);
                    target.importedMap!.set(name, local);
                    if (adapter) {
                        if (local.config) {
                            const targetPaths = (
                                target.config as {
                                    schema?: {procedurePaths?: string[]};
                                }
                            )?.schema?.procedurePaths;
                            const localPaths = (
                                local.config as {
                                    schema?: {procedurePaths?: string[]};
                                }
                            )?.schema?.procedurePaths;
                            merge(target.config, local.config);
                            if (Array.isArray(targetPaths) && Array.isArray(localPaths)) {
                                (
                                    target.config as {schema?: {procedurePaths?: string[]}}
                                ).schema!.procedurePaths = [
                                    ...new Set([...targetPaths, ...localPaths]),
                                ];
                            }
                            const contributions =
                                this.#configContributions.get(port) ?? new Map<string, object>();
                            // `Map.set` keeps an existing key's position, so a re-attach of a
                            // group does not move the realm it belongs to (`@@D-1176`).
                            contributions.set(name, local.config);
                            this.#configContributions.set(port, contributions);
                        }
                        if (local.namespace)
                            target.config.namespace = target.config.namespace
                                ? ([] as string[]).concat(target.config.namespace, local.namespace)
                                : ([] as string[]).concat(local.namespace);
                    }
                    literals.forEach(literal => Object.setPrototypeOf(literal, target.imported));
                    Object.setPrototypeOf(local, info.parent);
                    Object.setPrototypeOf(info.pointer, local);
                    target.imported = info.pointer;
                });
            }
        };
    }

    public async replaceHandlers(id: string, handlers: Handlers): Promise<void> {
        const attachments = this.#portAttachments.get(id);
        if (attachments) {
            for (const {port, target, parent, pointer} of attachments) {
                const {local, literals} = await this._createHandlers(handlers, port);
                target.importedMap!.set(id, local);
                literals.forEach(literal => Object.setPrototypeOf(literal, parent));
                Object.setPrototypeOf(local, parent);
                Object.setPrototypeOf(pointer, local);
            }
        }
        if (API.test(id)) {
            await this.#reload.add(async () => {
                this.methods.set(id, handlers);
                this.#validations = {};
                this.#gateway?.route(await this._validations(), {name: '', version: ''});
                await this.#gateway?.start();
            });
        }
    }

    private async _createHandlers(
        handlers: Handlers,
        port: object | undefined,
    ): Promise<{local: object; literals: object[]}> {
        const attachCheckpoint = this.#attachCheckpoint;
        const recording = (this.#config.checkpointMode ?? 'production') !== 'production';
        const lib = {
            // The library's own surface first, so an injected handle can never be silently
            // overwritten by a name it happens to share: `blongLib` exports `checkpoint`
            // for the snapshot marker, and the spread used to sit *after* these members.
            ...blongLib,
            sqlDateTime: blongLib.sqlDateTime,
            cipherPair,
            validation,
            withDefaults,
            modelWarnings,
            error: this.#error.register.bind(this.#error),
            assert: recording ? nodeAssert : undefined,
            // The progress-point pair (PRD R26). `checkpoint` reports a milestone from code that
            // has no `$meta` — it is the emitter's own `point` reached through the attachable
            // facade, and it is `undefined` in production for the same reason `$meta.checkpoint`
            // is: a note nobody records must cost nothing. `decide` selects, so it is always
            // there, and it is the same function in every mode — what the mode decides is whether
            // a record carries the rationale, not whether the branch is taken.
            checkpoint: recording ? vocabulary.point : undefined,
            decide: vocabulary.decide,
            render: (what: object[] | object) =>
                renderAll(Array.isArray(what) ? merge(...what) : what, this.#platform.context),
            timing: this.#platform.timing,
            // The runtime services a `library()` function needs, mirroring the
            // port API (`registry: this`, `platform: …`).
            //
            // A `library()` *factory* is not given the platform: `layerApi`
            // carries only config/handler/errors/schema/gateway/apiSchema. And
            // the lib proxy returns an attached function **raw**, so `this`
            // inside it is this object — not the port, which is only bound in the
            // proxy's not-yet-attached fallback path. Without these keys an
            // injected library function therefore cannot reach the platform or registry at
            // all, which is what a library needs to be reusable outside a
            // request.
            platform: this.#platform,
            registry: this,
        };
        const local = {};
        const literals: object[] = [];
        for (const fn of handlers) {
            await fn({
                lib,
                local,
                literals,
                gateway: this.#gateway,
                remote: (name: string) => this.#remote.remote(methodParts(name)),
                port,
                attachCheckpoint,
                apiSchema: this.#apiSchema,
            });
        }
        return {local, literals};
    }

    public async init(): Promise<IRegistry> {
        for (const [id, {source, def}] of Object.entries(this.#config.api || {}))
            await this.loadApi(id, def, source);
        return this;
    }

    public async start(configOverride: object): Promise<IRegistry> {
        this.#stopped = false;

        await this._collectObjectSchema();
        this.#logger = this.#log.logger('info', {name: 'registry'});
        let created = 0;
        const portIds = Array.from(this.ports.keys());
        await blongLib.withProgress(
            this.#logger,
            'create ports',
            (async () => {
                for (const id of portIds) {
                    await this.createPort(id);
                    created += 1;
                }
            })(),
            {getProgress: () => ({done: created, total: portIds.length})},
        );
        this.emitDiscoverySummary('info');
        this.conformanceCheck('start');
        let started = 0;
        const startPorts = Array.from(this.#ports.values());
        await blongLib.withProgress(
            this.#logger,
            'start ports',
            (async () => {
                for (const port of startPorts) {
                    await port.start(configOverride);
                    started += 1;
                }
            })(),
            {getProgress: () => ({done: started, total: startPorts.length})},
        );
        let ready = 0;
        const readyPorts = Array.from(this.#ports.values());
        await blongLib.withProgress(
            this.#logger,
            'ready ports',
            (async () => {
                for (const port of readyPorts) {
                    await port.ready();
                    ready += 1;
                }
            })(),
            {getProgress: () => ({done: ready, total: readyPorts.length})},
        );
        this.#gateway?.route(await this._validations(), {name: '', version: ''});
        await this.#resolution?.start();
        await this.#rpcServer?.start();
        await this.#remote?.start();
        await this.#gateway?.start();
        await this.#watch?.start(this, this.#remote, configOverride);
        this.#rpcServer?.setReady?.(true);
        return this;
        // console.dir(this.ports.entries());
        // console.dir(this.#validations);
        // console.dir(created);
    }

    public async connected(): Promise<boolean> {
        return (
            await Promise.all(
                Array.from(this.#ports.values())
                    .reverse()
                    .map(port => port.connected?.() ?? port.isConnected),
            )
        ).every(item => item);
    }

    public async test(framework: unknown): Promise<void> {
        if (!this.#watch) return;
        return await this.#watch.test(framework);
    }

    /**
     * The config each group contributed to this adapter, keyed by group id in attach order.
     *
     * A schema sync reads `schema.tables` from each contribution to rank a realm by where it
     * attached and to attribute a table key to the realm that declared it (`@@D-1177`).
     */
    public configContributions(port: object): Map<string, object> | undefined {
        return this.#configContributions.get(port);
    }

    /**
     * Structural snapshot of the loaded realm graph.
     *
     * Combines the live registry (realms, ports, registered method groups) with
     * the on-disk view owned by `Watch` (handler folders and files). This is the
     * runtime source of truth that tooling and agents should query instead of
     * re-deriving layout from conventions.
     */
    public describe(): IRegistryDescription {
        const disk = this.#watch?.describe?.();
        return {
            realms: Array.from(this.modules.keys()).filter(
                (key): key is string => typeof key === 'string',
            ),
            ports: Array.from(this.ports.keys()),
            groups: Array.from(this.methods.entries()).map(([name, handlers]) => ({
                name,
                handlerCount: handlers.length,
            })),
            folders: disk?.folders ?? [],
            files: disk?.files ?? [],
            layerFiles: disk?.layerFiles ?? [],
            // What each realm declares about itself, keyed by realm name: the loader records the
            // slice and hands the map here, so a planner reads a realm's own `k8sRealmRole` rather
            // than inferring it from the ports the realm happens to own (D-433).
            realmConfig: this.#realmConfig,
            // The suite's own package, so a planner can take the version from the manifest rather
            // than from a value every entry has to repeat.
            ...(this.#pkg ? {pkg: this.#pkg} : {}),
            // Each realm's own package, so a deployment inventory names the version of the realm
            // that serves a namespace rather than the suite's (`@@D-1313`).
            realmPkg: this.#realmPkg,
            ...(this.#discovery ? {discovery: this.#discovery} : {}),
        };
    }

    /**
     * Publish the per-realm config map.
     *
     * The map is taken by reference, and the loader keeps adding to it as realms load, so a caller
     * that asks later sees the realms that were not loaded yet when the registry was created.
     */
    public setRealmConfig(realmConfig: Record<string, unknown>): void {
        this.#realmConfig = realmConfig;
    }

    /** Hand the completed loader ledger to the registry and merge what was collected here. */
    public setDiscovery(report: IDiscoveryReport): void {
        this.#discovery = report;
        mergeDiscoveryProblems(report, this.#recordedProblems);
        for (const outcome of this.#portOutcomes) recordPort(report, outcome);
    }

    /** Append conformance problems collected from a layer's definition result. */
    public recordProblems(problems: IConformanceProblem[]): void {
        for (const problem of problems) {
            const key = problemKey(problem);
            if (this.#recordedProblems.some(existing => problemKey(existing) === key)) continue;
            this.#recordedProblems.push(problem);
            if (this.#discovery) addDiscoveryProblem(this.#discovery, problem);
            this.emitProblem(problem);
        }
    }

    /** Record one port outcome (created or skipped) in the ledger. */
    public recordPort(outcome: IDiscoveryPort): void {
        const index = this.#portOutcomes.findIndex(existing => existing.id === outcome.id);
        if (index === -1) this.#portOutcomes.push(outcome);
        else this.#portOutcomes[index] = outcome;
        if (this.#discovery) recordPort(this.#discovery, outcome);
    }

    private emitProblem(problem: IConformanceProblem): void {
        logConformanceProblem(this.#discovery, this.signal, problem);
    }

    /** Emit the one discovery summary for this process; a changed set re-emits once at debug. */
    private emitDiscoverySummary(level: 'info' | 'debug'): void {
        const report: IDiscoveryReport = this.#discovery ?? {
            realms: [],
            layers: [],
            ports: this.#portOutcomes,
            problems: this.#recordedProblems,
        };
        const params = {
            realms: report.realms,
            layers: report.layers,
            ports: report.ports,
            problems: report.problems,
            skipped: report.layers.filter(layer => !layer.loaded).length,
        };
        const key = JSON.stringify(params);
        if (this.#summaryKey === key) return;
        const changed = this.#summaryKey !== undefined;
        this.#summaryKey = key;
        if (!changed && level === 'info') {
            this.signal?.frameworkDiscoverySummary?.(params);
        } else if (changed) {
            const logger = this.#log?.logger('debug', {name: 'registry'});
            logger?.debug?.({
                $meta: {mtid: 'event', method: 'discovery.summary'},
                ...params,
            });
        }
    }

    /** Run the conformance gate over the ledger's problems. */
    public conformanceCheck(mode: 'start' | 'reload' = 'start'): boolean {
        const report = this.#discovery;
        const problems = report?.problems ?? this.#recordedProblems;
        return conformanceGate(problems, this.#configNames, mode, problem => {
            logConformanceProblem(report, this.signal, problem);
        });
    }

    /** Publish the package the loaded suite is; the loader reads it from the entry's manifest. */
    public setPackage(pkg: {name?: string; version?: string}): void {
        this.#pkg = pkg;
    }

    /** Publish each realm's package; the loader records them by reference while realms load. */
    public setRealmPackages(realmPkg: Record<string, {name?: string; version?: string}>): void {
        this.#realmPkg = realmPkg;
    }

    public async stop(): Promise<IRegistry> {
        if (this.#stopped) return this;
        this.#rpcServer?.setReady?.(false);
        await this.#watch?.stop();
        await this.#gateway?.stop();
        await this.#remote?.stop();
        await this.#rpcServer?.stop();
        await this.#resolution?.stop();
        let stopped = 0;
        const ports = Array.from(this.#ports.values());
        await blongLib.withProgress(
            this.#logger,
            'stop ports',
            (async () => {
                for (const port of ports) {
                    await port.stop();
                    stopped += 1;
                }
            })(),
            {getProgress: () => ({done: stopped, total: ports.length})},
        );
        this.#stopped = true;
        this.#logger = undefined;
        // The log implementation can hold something the process will not exit without: the
        // semantic log's in-process cluster service listens on a socket (9455 by default), and
        // a run that closes every other server still hangs on it — a tap suite that passed
        // every test then reports "timeout!" against a live server. Stopping it here is what
        // makes `stop()` mean "nothing of this platform is still running". Optional because
        // the plain log implementation has nothing to stop.
        await (this.#log as {stop?: () => Promise<void>})?.stop?.();
        return this;
    }

    public async loadApi(
        id: string,
        def: {
            namespace: Record<string, string | string[]>;
        },
        source: string,
    ): Promise<void> {
        const api = await this.#apiSchema.schema(def, source);
        this.methods.set(id, [({local}) => merge(local, api)]);
    }
}
