// import type {S3Client} from '@aws-sdk/client-s3';
import type KeycloakAdminClient from '@keycloak/keycloak-admin-client';
// import {
//     AppsV1Api,
//     CoreV1Api,
//     NetworkingV1Api,
//     RbacAuthorizationV1Api,
//     Watch,
// } from '@kubernetes/client-node';
import type {MongoClient} from 'mongodb';
import type Assert from 'node:assert';
import {
    Type,
    type Static,
    type TArray,
    type TBoolean,
    type TFunction,
    type TIntersect,
    type TNever,
    type TNumber,
    type TNumberOptions,
    type TObject,
    type TOptional,
    type TSchema,
    type TSchemaOptions,
    type TString,
    type TStringOptions,
    type TUnion,
    type TUnknown,
} from 'typebox';
// import type {client} from 'node-vault';
import type {ChokidarOptions, FSWatcherEventMap} from 'chokidar';
import type {EventEmitter} from 'events';
import type {Dirent, StatSyncFn} from 'node:fs';
import type {OpenAPI, OpenAPIV2, OpenAPIV3_1} from 'openapi-types';
import type {Duplex} from 'stream';
import merge from 'ut-function.merge';
import type {Knex} from './knex.ts';
import type {IMock, IModelSpec, IResolvedModelSpec} from './model.ts';
/** What the renderer spreads into its context: the pair an earlier version took from `cbc`. */
export interface ICipher {
    encrypt(data: string | Buffer): Buffer;
    decrypt(data: string | Buffer): string;
}

// export {
//     AppsV1Api,
//     CoreV1Api,
//     NetworkingV1Api,
//     RbacAuthorizationV1Api,
//     Watch,
// } from '@kubernetes/client-node';
export type * from 'mongodb';
// export type {client} from 'node-vault';
export type {IJsonSchema, OpenAPI, OpenAPIV2, OpenAPIV3, OpenAPIV3_1} from 'openapi-types';
export type {TObject, TSchema};
export type * from './agent.ts';
export type * from './blob.ts';
export type * from './chat.ts';
export type * from './feedback.ts';
export type {Knex} from './knex.js';
export type * from './model.ts';
export type * from './schedule.ts';
export type * from './widget.ts';
export type {CaptureSurface};
/**
 * The six levels a log line can be written at, declared here rather than borrowed.
 *
 * These were pino's types until the framework stopped using pino (`@@T-715`). They live in this
 * package because every realm, suite and adapter names them — a component's `logLevel` is one of
 * these — and a type a consumer names should not come from a library the consumer does not call.
 */
export type Level = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal';

/** A level, or the word that means "nothing at all". */
export type LevelWithSilent = Level | 'silent';

/**
 * One member of a log face, in the order every call site in the tree writes it: an optional bag of
 * fields first, the sentence second.
 */
export type LogFn = (...args: unknown[]) => void;

/**
 * The shape a *child* logger has, for the two places that hand one to a library.
 *
 * Structural rather than nominal: `fastify` only ever calls the six members and `child` on what it is
 * given, so anything carrying them is a logger as far as it is concerned — which is what lets the
 * framework's own implementation answer this without borrowing a type from the library it replaced.
 */
export interface IChildLogger {
    trace: LogFn;
    debug: LogFn;
    info: LogFn;
    warn: LogFn;
    error: LogFn;
    fatal: LogFn;
    level: LevelWithSilent;
    /**
     * The member that writes nothing.
     *
     * `fastify` requires it of the logger it is handed — its own type carries the word so a caller
     * can ask for silence — and a framework that owns no level at all answers it with a no-op.
     */
    silent: LogFn;
    child: (bindings: object, options?: {level?: LevelWithSilent}) => IChildLogger;
}

export type ServerContext = {
    queryBuilder?: TQueryBuilder;
    // coreV1Api?: CoreV1Api;
    // appsV1Api?: AppsV1Api;
    // networkingV1Api?: NetworkingV1Api;
    // rbacV1Api?: RbacAuthorizationV1Api;
    // watcher?: Watch;
    kcAdminClient?: KeycloakAdminClient;
    kafkaStream?: Duplex;
    mongodb?: MongoClient;
    // s3?: S3Client;
    // vault?: client;
    /** Live redis client shared with derived adapters. */
    redis?: {
        status: string;
        connect(): Promise<unknown>;
        quit(): Promise<unknown>;
    };
    /**
     * The shared materialized-path rebuild, when the schema declares one (see the
     * runtime's `pathRefresh.ts`).  Edge writers defer the rebuild through it, and
     * it is what keeps the rebuild behind the last write.
     */
    pathRefresh?: IPathRefresh;
};

/**
 * Coordinates the materialized-path rebuild shared by every graph-edge writer.
 *
 * The rebuild (`access_pathRefresh()` for the access realm) is a full rebuild of
 * the flattened paths from `core_triple`, and it is expensive and lock-hungry
 * enough that the seed phase writes its edges with it deferred and runs one at
 * the end.  A deferral is only safe while the rebuild really does follow the last
 * write: a merge that entered the batch can commit after the batch rebuilt, and
 * its edge then stays out of the paths until the next start — the caller is left
 * without an action it was granted (T-174).
 *
 * So the writers are counted, and the rebuild follows them:
 *
 * - every writer registers through `enter()` **before** it reads `deferred`, so a
 *   writer cannot slip in behind a drain unnoticed;
 * - `drain()` waits for the count to reach zero and rebuilds while a rebuild is
 * Two durable counters in `core_counter` are what make that safe across processes,
 * because neither the deferral flag nor this object's memory is shared between
 * them:
 *
 * - the **generation** counts every write that skipped its own rebuild. A writer
 *   bumps it inside its own transaction, so it is visible exactly when that
 *   writer's edges are, and a generation read never counts edges that have not
 *   committed yet;
 * - the **covered** value is published by a rebuild and holds the generation it
 *   read at the start. A rebuild that read generation G has seen every edge those
 *   writes committed, so `covered < generation` says the paths may be behind.
 *
 * That pair is the whole invariant, and it is what makes the guarantee survive a
 * process boundary: a write committing while a rebuild runs bumps the generation
 * *after* the rebuild read it, so it stays uncovered and owes another rebuild
 * instead of being dropped when the rebuild publishes its coverage — which is
 * exactly how a boolean "dirty" flag loses an update across processes.
 *
 * The object adds what the counters cannot: `enter()` counts this process's
 * writers so `drain()` waits for them rather than rebuilding under them, and
 * `defer()` is the scope that makes a writer skip its rebuild at all. Only the
 * seeding process defers, and it drains before it serves, so the paths are whole
 * when it starts answering (the CI case in T-174). A request may still be a
 * millisecond behind a concurrent write, which is a property of a materialized
 * read rather than of this coordination.
 */
export interface IPathRefresh {
    /** The rebuild procedure this coordinator drives. */
    readonly procedure: string;
    /** The `core_counter` key counting the writes that skipped their rebuild. */
    readonly generationKey: string;
    /** The `core_counter` key holding the generation the last rebuild covered. */
    readonly coveredKey: string;
    /** True while a `defer()` scope is open, i.e. a writer must skip the rebuild. */
    readonly deferred: boolean;
    /** Whether the paths may be behind the graph. */
    uncovered(qb: unknown): Promise<boolean>;
    /** Register an edge write; the returned function settles it. */
    enter(): () => Promise<void>;
    /** Count a write that skipped its rebuild — inside the caller's transaction. */
    bumpGeneration(qb: unknown): Promise<void>;
    /** Rebuild now; the procedure publishes the generation it covered. */
    refresh(qb: unknown): Promise<void>;
    /** Await this process's writers, then rebuild while the paths are uncovered. */
    drain(qb: unknown): Promise<void>;
    /** Run `work` with the rebuild deferred, then drain. */
    defer<T>(qb: unknown, work: () => Promise<T>): Promise<T>;
}

export type BrowserContext = {
    /** TanStack Query client instance (injected by the browser platform). */
    queryClient?: unknown;
    /** React Router navigate function. */
    navigate?: (to: string) => void;
};

export type AdapterContext = ServerContext & BrowserContext;

export interface ILog {
    logger: (level: Level | 'silent', bindings: object) => ILogger;
    child: (bindings: object, options?: {level?: LevelWithSilent}) => IChildLogger;
    /**
     * The process's declared vocabulary — `this.log?.signal?.frameworkWatchFileChanged?.({file})`.
     *
     * On the log rather than on a class of its own because the log is the object every component
     * already holds: the watcher, the registry, the gateway and every port have one, and none of them
     * should have to import a vocabulary package to say something. The implementation builds it
     * (`signals.ts`), so a component reads a property that is either there or absent — never a module
     * that might not load on its platform.
     */
    signal?: VocabularyProxy;
    /**
     * The same vocabulary, written through a face bound to one component's name and level.
     *
     * What a component uses, so the line keeps the two things a logger face carries: the `name` the
     * printer shows as the context (`info **watch** event watch.test.none …`) and the level threshold
     * that component was configured with. Without it every framework signal is written through the
     * root logger, and the header says `framework` for every component in the process.
     */
    signalFor?: (name: string, level?: Level) => VocabularyProxy | undefined;
    /**
     * The declared captures, written through a face bound to one component's name and level.
     *
     * Absent when nothing declared a capture for this component — and then `this.capture?.http?.(…)`
     * costs the optional chaining and nothing else, which is the whole point of the member being there
     * or not (`@@T-730`).
     */
    captureFor?: (name: string, level?: Level) => CaptureSurface | undefined;
    /**
     * The call channel — the framework's account of the calls a process makes
     * and answers. Deliberately *not* part of the level API: see {@link ICallLog}.
     */
    calls?: ICallLog;
    /**
     * Where this process's records are assembled, when it started a service for
     * them. Published by the log because only the process that bound the port knows
     * which one it was — an in-process service asks the operating system for a free
     * port so that two processes on one machine do not want the same one — and the
     * components that *read* the service need to be told. Absent means no service is
     * running here: a deployment points its readers at one elsewhere.
     */
    clusterUrl?: string;
    /**
     * Change the process's own log level at runtime.
     *
     * The reconfiguration path calls this when `log.level` changes, so a level
     * change takes effect without a restart. Present only on the implementations
     * whose threshold is a single mutable value (`Log`, `SemanticLog`); absent
     * means the change takes effect on the next start.
     */
    setLevel?: (level: Level | 'silent') => void;
    /**
     * Add a destination to the process's writer, from the same configuration shape as
     * `log.destination`.
     *
     * A realm that owns a collector — the log viewer's UDP receiver — points the process at it
     * without importing lukaot's writer functions: it passes the address and the framework builds
     * and fans out the sink (`@@D-1447`).
     */
    addDestination?: (entry: unknown) => void | Promise<void>;
}

/**
 * The four phases of one call, as the framework's own tracing names them.
 *
 * A **caller** writes `start`, then `end` or `error`; the **receiver** writes
 * `received` for the leg it was handed. The observed-flow ledger is built from
 * these records alone — a leg it can see is a call it can draw — which is why
 * they are produced by default and only their *destination* is a choice.
 */
export type CallPhase = 'start' | 'end' | 'error' | 'received' | 'answered';

/**
 * The call channel: the framework's own record of a call, beside the level API
 * rather than part of it.
 *
 * Level logging answers "how loud is this message", and a call's two ends are
 * not louder or quieter than anything else — they are either wanted for a whole
 * flow or they are not. So they have no level here, and no threshold decides
 * them: the decision is taken once, where the flow is minted (see
 * `callTrace.ts`), and every method below is a cheap no-op for a flow that
 * answered "no".
 *
 * Being level-free is also what lets them be *stored without being shown*: the
 * records reach the retention store and the cluster service — where they become
 * flows, diagrams and incidents — while stdout stays quiet unless the process
 * opted in (`log.calls.stdout`).
 */
export interface ICallLog {
    /**
     * Whether this flow records calls at all.
     *
     * Exposed so a caller that would have to build a field bag first can ask
     * before doing the work; the phase methods check it themselves, so asking is
     * an optimisation and never a correctness requirement.
     */
    enabled(): boolean;
    /** The caller's record for the call it is about to make. */
    start(leg: string, fields?: Record<string, unknown>): void;
    /** The caller's record for the call that answered. */
    end(leg: string, fields?: Record<string, unknown>): void;
    /** The caller's record for the call that failed. */
    error(leg: string, error?: unknown, fields?: Record<string, unknown>): void;
    /** The receiver's receipt for the leg it was handed. */
    received(leg: string, fields?: Record<string, unknown>): void;
    /**
     * The receiver's answer for the leg it was handed, carrying what its handler
     * announced while it ran.
     *
     * A realm handler's checkpoints and branches are staged in the ambient scope it runs
     * in, and no record of its own is written in that scope — the records of a call are
     * written by the framework around the handler. This is where they reach one: the
     * adapter reads them when the handler returns and reports them with the leg.
     */
    answered(leg: string, fields?: Record<string, unknown>): void;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A flat map of dotted-path → [prev, next] pairs that represent changed keys */
export type ConfigDiff = Map<string, {prev: unknown; next: unknown}>;

/** Subscriber callback invoked after a successful reload */
export type ConfigSubscriber = (
    diff: ConfigDiff,
    next: object,
    prev: object,
) => void | Promise<void>;

/**
 * Mode used when the config proxy is queried during handler factory initialization.
 *
 * - `'throw'`   — throw immediately (default; keeps misuse from going unnoticed)
 * - `'collect'` — accumulate errors and return them from exitConfigFactoryPhase()
 *                 (useful in tests that explicitly verify the anti-pattern is caught)
 */
export type FactoryPhaseMode = 'throw' | 'collect';

/**
 * What a config load read: the rc files, the environment variable names and the
 * command-line keys. Names only — never values — so a secret is not copied into
 * a log line. Reported once per load by {@link IConfigRuntime.sources}.
 */
export interface IConfigSources {
    /** rc files actually read, in merge order. */
    files: string[];
    /** Environment variable names the load matched. */
    env: string[];
    /** Command-line keys (without leading dashes) that carried a value. */
    argv: string[];
}

export interface IConfigRuntime {
    /** Current effective config, exposed as a live proxy */
    readonly snapshot: object;
    /** Raw (non-proxy) snapshot of the current effective config */
    readonly rawSnapshot: object;
    /**
     * What the last load read — the rc files, environment variable names and
     * command-line keys — or `undefined` before the first load. Published so a
     * process can record where its configuration came from in one line.
     */
    readonly sources?: IConfigSources;
    /**
     * Monotonic counter, bumped whenever the effective config is replaced.
     *
     * A live view built over a config slice compares it to know when the slice
     * has to be re-read, so the comparison costs an integer compare rather than
     * a merge on every read (see `ConfigRuntime.liveLayerConfig`).
     */
    readonly version: number;
    /** Load (or reload) config from all sources; returns the updated snapshot */
    load(params?: object): Promise<object>;
    /**
     * Reload config in-place.  The backing store of the proxy is updated so all
     * existing proxy references automatically reflect the new values.
     * Returns the computed diff.
     */
    reload(): Promise<ConfigDiff>;
    /** Compute the diff between two plain config objects without modifying state */
    diff(prev: object, next: object): ConfigDiff;
    /** Register a subscriber to be called after every successful reload */
    subscribe(fn: ConfigSubscriber): () => void;
    /**
     * Register the check a reload must pass before its snapshot is installed.
     *
     * Called with the candidate snapshot *before* it replaces the current one;
     * throw to reject the reload, which keeps the previous configuration. The
     * loader registers a validator that re-runs every module's config-block check,
     * so an rc edit that introduces an unknown key is refused rather than applied
     * (@@D-548). Absent means a reload is applied unchecked.
     */
    setValidator?(fn: (next: object) => void): void;
    /** Enter the config factory phase */
    enterConfig(mode?: FactoryPhaseMode): void;
    /** Exit the config factory phase */
    exitConfig(): Error[];
}

export interface IWatcher extends EventEmitter<FSWatcherEventMap> {
    close(): Promise<void>;
}

export type HRTime = [number, number];

type BaseConfig = {
    name: string;
    pkg: {name: string; version: string};
    children: unknown[];
    url: string;
    base: string;
    server: {
        load: {logLevel: Parameters<ILog['logger']>[0]};
        realm: {logLevel: Parameters<ILog['logger']>[0]};
    };
    browser: {
        load: {logLevel: Parameters<ILog['logger']>[0]};
        realm: {logLevel: Parameters<ILog['logger']>[0]};
    };
    kopi?: {realm?: unknown};
    watch?: {configs?: object};
    configs?: object;
    configNames: string[];
};

export interface IPlatformApi {
    platform: 'server' | 'browser';
    loadConfig: (
        baseConfig: BaseConfig,
        parentConfig: string | object,
        loadedConfigs: object[],
    ) => Promise<{
        loadedConfig: BaseConfig & {
            [key: string]: unknown;
        };
        configRuntime?: IConfigRuntime;
    }>;
    readdir: (path: string) => Promise<Dirent[]>;
    scan: (...path: string[]) => Promise<Dirent[]>;
    existsSync: (path: string) => boolean;
    createRequire?: (path: string | URL) => NodeJS.Require;
    join: (...paths: string[]) => string;
    dirname: (path: string) => string;
    basename: (path: string, ext?: string) => string;
    relative: (from: string, to: string) => string;
    extname: (path: string) => string;
    resolve: (...paths: string[]) => string;
    readFileSync: (path: string, options?: {encoding: BufferEncoding}) => string | Buffer;
    writeFileSync: (
        path: string,
        data: string | Buffer,
        options?: {encoding: BufferEncoding},
    ) => void;
    /** Recursively create a directory (server platform only). */
    mkdirSync?: (path: string) => void;
    statSync: StatSyncFn;
    watch?: (path: string | string[], options?: ChokidarOptions) => IWatcher;
    timing: {
        diff: (time: HRTime, newTime: HRTime) => number;
        after: (milliseconds: number) => HRTime;
        now: (previous?: HRTime) => HRTime;
        isAfter: (time: HRTime, timeout: HRTime) => boolean;
        spare: (time: HRTime, latency?: number) => number;
    };
    configs: string[];
    context: Record<string, unknown>;
}

export interface IErrorFactory {
    get(type?: string): Record<string | symbol, {message: string; print?: string} | string>;
    fetch(type: string): object;
    define(
        id: string,
        superType: string | {type: string},
        message: string,
    ): (params?: unknown, $meta?: IMeta) => ITypedError;
    register<T>(errorsMap: T): Record<keyof T, (params?: unknown, $meta?: IMeta) => ITypedError>;
}

export interface IError {
    getError: IErrorFactory['get'];
    fetchErrors: IErrorFactory['fetch'];
    defineError: IErrorFactory['define'];
    register: IErrorFactory['register'];
}

/** One container port a component contributes through its `activation.k8s` block. */
export interface IComponentK8sPort {
    port: number;
    containerPort?: number;
    protocol?: string;
}

/**
 * One ingress path a component contributes.
 *
 * A webhook is the ordinary case: a process that must be reached from outside declares the port it
 * opens and the path that reaches it, and `blong-kustomize` turns the pair into a Service port and an
 * Ingress rule. `serviceName` defaults to the Service that answers the contributing port's namespace,
 * and `servicePort` to 8080.
 *
 * The `host` is normally absent, and that is not a default: a webhook's address is a DNS record and a
 * certificate somebody owns, so it arrives from the declaration — `spec.ingresses` in a CR, the rc
 * file of a local run — and never from the source tree (`@@D-800`). A contribution that has to be
 * served from the page's own host says so instead, with `sameOrigin`.
 */
export interface IComponentK8sIngress {
    path: string;
    host?: string;
    pathType?: 'Prefix' | 'Exact' | 'ImplementationSpecific';
    serviceName?: string;
    servicePort?: number;
    tls?: {secretName?: string};
    /**
     * Serve this path on the host of the portal that fronts the process answering the port's
     * namespace, rather than on a host of its own.
     *
     * It exists for the bytes a page fetches: `blobScopeIssue` sets a cookie for the portal's host, and
     * a browser sends that cookie only to the origin that issued it, so an image on a host of its own
     * arrives without it and is refused (`@@D-870`). A webhook must **not** set it — a path on a
     * portal's host inherits the host's annotations, and an `oauth2` or `basic` portal would then ask
     * a machine for a browser login, which is why a contribution that does not say `sameOrigin` stays
     * on the host the tenant names.
     *
     * The host cannot be known to the component: it is the tenant's, and the port is the same in
     * every deployment. So the plan resolves it, from the portal whose process answers the namespace,
     * and an install tree — which has no portals — leaves the path to the operator's own pass.
     */
    sameOrigin?: boolean;
    /**
     * Ingress-controller annotations for the host this path lands on.
     *
     * Annotations belong to the Ingress rather than to a path, which is why a webhook served from a
     * host of its own still needs them: `cert-manager.io/cluster-issuer` is what asks for the
     * certificate the TLS secret names, and a host nothing signs answers no TLS handshake at all
     * (`@@D-799`). A portal declares its annotations in the CR, because a tenant names the host; a
     * webhook host is the suite's, so its annotations are the suite's too.
     */
    annotations?: Record<string, string>;
}

/**
 * The Kubernetes resources a component may contribute from its activation.
 *
 * Declared here rather than in `realm/blong-kustomize` because the component is the one that
 * declares them and must not import the deployer to do it; the deployer reads the same keys.
 */
export interface IComponentK8sContribution {
    k8sPorts?: Record<string, IComponentK8sPort>;
    k8sIngresses?: Record<string, IComponentK8sIngress>;
    k8sReplicas?: number;
    k8sResources?: {requests?: Record<string, string>; limits?: Record<string, string>};
    /**
     * Environment for the component's own process. A variable is a value *or* a reference, because a
     * deployment that has to write a credential here is a deployment that commits it (`@@T-578`).
     */
    k8sEnv?: {name: string; value?: string; valueFrom?: Record<string, unknown>}[];
    /**
     * Volumes the component owns. Keyed by the name the claim takes, because the key is the identity a
     * mount and a claim find each other by, and two components asking for one volume want one claim.
     *
     * The key is a cluster object's name, so it is the strict shape a claim accepts — an RFC 1123
     * subdomain, `blob-storage` rather than `blobStorage` — and the plan refuses one that is not,
     * where it is built rather than where the cluster applies it (`@@D-868`).
     */
    k8sVolumes?: Record<
        string,
        {size: string; mountPath: string; accessMode?: string; storageClassName?: string}
    >;
    k8sSecrets?: Record<
        string,
        {literals?: {key: string; value: string}[]; envs?: string[]; files?: string[]}
    >;
    k8sAssets?: Record<string, {files?: string[]; literals?: {key: string; value: string}[]}>;
    k8sManifests?: Record<string, unknown>[];
}

export type Config<T, C> = {
    id: string;
    type: string;
    pkg: {
        name: string;
        version: string;
    };
    format?: {
        sizeAdjust?: number;
    };
    context: C;
    debug: boolean;
    test: boolean;
    disconnectOnError: boolean;
    concurrency: number;
    log: object;
    maxReceiveBuffer: number;
    logLevel: Parameters<ILog['logger']>[0];
    namespace: string | string[];
    imports: string | RegExp | (string | RegExp)[];
    /**
     * Strip this many dot-separated namespace segments from the incoming method
     * name before looking up and calling a local handler.  Useful when the
     * adapter handles a namespace prefix (e.g. `backend`) that must be removed
     * before the real handler name is used.
     *
     * Only applied when the method name does NOT contain a `/` separator
     * (the `/` form is auto-stripped by `methodPath` already).
     */
    stripNamespace?: number;
    /**
     * Prepend this namespace segment (dot-separated) to the outgoing method
     * name when dispatching.  This is the dot-notation counterpart of the
     * existing `destination` field (which uses `/` as separator).
     */
    appendNamespace?: string;
} & T;

export type RemoteMethod = (...params: unknown[]) => Promise<unknown>;
export interface IRemote {
    remote: (methodName: string, options?: object) => RemoteMethod;
    dispatch: (...params: unknown[]) => boolean | Promise<unknown>;
    start: () => Promise<IRemote>;
    stop: () => Promise<IRemote>;
}

export interface IRpcServer {
    register: (methods: object, namespace: string, reply: boolean, pkg: {version: string}) => void;
    unregister: (methods: string[], namespace: string, reply: boolean) => void;
    start: () => Promise<IRpcServer>;
    stop: () => Promise<IRpcServer>;
    setAttachCheckpoint?: (fn: ((meta: IMeta) => void) | undefined) => void;
    setReady?: (ready: boolean) => void;
}

export interface ILocal {
    register: (
        methods:
            | Record<string, (...params: unknown[]) => Promise<unknown>>
            | Array<(...params: unknown[]) => Promise<unknown>>,
        namespace: string,
        reply: boolean,
        pkg: {version: string},
    ) => void;
    unregister: (methods: string[], namespace: string) => void;
    get: (name: string) => {method: (...params: unknown[]) => Promise<unknown[]>};
}

export interface IApiSchema {
    schema(
        def: {namespace?: Record<string, string | string[]> | string[]; url?: string},
        source: string,
    ): Promise<Record<string, GatewaySchema>>;
    generateFile(file: string): Promise<boolean>;
    generateDir(dir: string, files: Dirent[]): Promise<boolean>;
    loadApi(
        locations: string | string[] | object | object[] | {assets: object},
        source: string,
    ): unknown;
}

export interface IObjectSchema {
    [subject: string]: {
        [object: string]: TObject;
    };
}

/** A table schema with optional primary-key/foreign-key constraints. */
export interface ITableSchema extends TObject {
    constraints?: {
        primaryKey?: string | {columns?: string[]; constraintName?: string};
        foreign?: Record<string, string | {references?: string}>;
    };
}

/** One table referenced by a foreign key of a master table. */
export interface ISchemaDetailTable {
    object: string;
    table: ITableSchema;
    foreignKey: string;
}

/** One detail of an aggregate result envelope built by `envelopeOf`. */
export interface IEnvelopeDetail {
    object: string;
    row?: TSchema;
    table?: TObject;
    required?: boolean;
    array?: boolean;
}

/**
 * Table-schema helpers shared by generated CRUD validation and gateway overrides
 * (`@@D-1468`). Implemented once in `@feasibleone/blong-fn/model/schema` and injected into
 * `lib` by the runtime, so a realm's validation needs no package dependency of its own.
 */
export interface ISchemaLib {
    isTableSchema(value: unknown): value is ITableSchema;
    jsonSafeSchema<T extends TSchema>(schema: T, columnName?: string): T;
    tableOf(
        schemas: IObjectSchema | undefined,
        subject: string,
        object: string,
    ): ITableSchema | undefined;
    foreignTarget(table: TObject, foreignKey: string): string | undefined;
    requiredOf(table: TObject): string[];
    nonNullBranch(schema: TSchema | undefined): TSchema;
    keyFieldOf(table: TObject | undefined, keyField?: string, object?: string): string;
    objectOf(
        properties: Record<string, TSchema>,
        required: string[],
        additionalProperties?: boolean,
    ): TObject;
    openRow(table: TObject): TObject;
    openRowOf(schemas: IObjectSchema | undefined, subject: string, object: string): TObject;
    partialRowOf(table: TObject): TObject;
    keyParamsOf(
        table: TObject | undefined,
        keyField: string,
        extra?: Record<string, TSchema>,
    ): TObject;
    pagingOf(): TObject;
    listParamsOf(table?: TObject): TObject;
    readParamsOf(table: TObject | undefined, keyField: string): TObject;
    requestRowOf(table: TObject, keyField: string, mode: 'add' | 'edit'): TObject;
    envelopeOf(object: string, row: TSchema, details?: IEnvelopeDetail[]): TObject;
    detailTablesOf(
        schemas: IObjectSchema | undefined,
        subject: string,
        object: string,
        keyField: string,
    ): ISchemaDetailTable[];
}

export interface IGateway {
    route: (
        validations: Record<string, GatewaySchema>,
        pkg: {name: string; version: string},
    ) => void;
    registerPlugin: (plugin: unknown, options?: unknown) => void;
    start: () => Promise<IGateway>;
    stop: () => Promise<IGateway>;
    /**
     * The routes currently registered, as data. Optional so existing
     * implementations stay valid; consumers must tolerate `undefined`.
     */
    describe?: () => IGatewayRoute[];
    /**
     * The browser build this process serves, as configuration resolved it — the same kind of answer
     * `describe` gives for routes, and optional for the same reason. A process that serves no build
     * answers `undefined` (T-246).
     */
    staticRoot?: () => string | undefined;
}

/** A registered gateway route, described as data. */
export interface IGatewayRoute {
    /** Wired method name, e.g. `kukum.handler.add`. */
    method: string;
    /** Route path, e.g. `/rpc/kukum/handler/add`. */
    url: string;
    /** HTTP verb the route answers on. */
    httpMethod: string;
    /** Auth requirement for the route. */
    auth: unknown;
}

export type Handlers = ((params: {
    remote: unknown;
    lib: object;
    port: object | undefined;
    local: object;
    literals: object[];
    gateway: IGateway;
    apiSchema: IApiSchema;
    attachCheckpoint?: (meta: IMeta) => void;
}) => void)[];

export interface IRegistry {
    start: (configOverride: object) => Promise<IRegistry>;
    test: (tester?: unknown) => Promise<void>;
    stop: () => Promise<IRegistry>;
    ports: Map<string, IAdapterRegistry>;
    /**
     * Prototypes a realm ships for its instances to extend, loaded on first use.
     *
     * Kept apart from `ports` because the two mean different things: a port is a component this
     * process *runs* — `start()` walks `ports` — while a prototype is a base nobody serves, which
     * exists so `extends: '<realm>.<name>'` has something to resolve. A `thunk` folder fills this
     * map with resolvers; an entry is imported the first time an instance names it and never
     * otherwise (`@@T-593`).
     */
    thunks?: Map<string, () => Promise<unknown>>;
    methods: Map<string, Handlers>;
    modules: Map<string | symbol, IRegistry[]>;
    objectSchema: IObjectSchema;
    createPort: (id: string) => Promise<Adapter | undefined>;
    getPort: (id: string) => Adapter | undefined;
    replaceHandlers: (id: string, handlers: Handlers) => Promise<void>;
    loadApi: (
        id: string,
        def: {
            namespace: Record<string, string | string[]>;
        },
        source: string,
    ) => Promise<void>;
    connected: () => Promise<boolean>;
    /**
     * Whether this process is expected to end once its work is done.
     *
     * Resolved from the active intents (`cli` and `db` are short-lived,
     * `playwright` must outlive its test command, `integration` only in CI) so a
     * runner can ask the registry instead of pattern-matching intent names.
     * Optional so existing implementations stay valid; `load()` always sets it
     * (to `false` when no active intent asked for a short life), and a missing
     * value means "keep running".
     */
    exit?: boolean;
    /**
     * Structural snapshot of the loaded realm graph — realms, ports, handler
     * groups and the source files behind them. Optional so existing
     * implementations stay valid; consumers must tolerate `undefined`.
     */
    describe?: () => IRegistryDescription;
    /**
     * The config each group contributed to an adapter, keyed by group id in attach order.
     *
     * Optional so existing implementations stay valid; the schema sync falls back to the merged
     * declaration order when it is absent. The group id carries the realm (`<realm>.<group>`), which
     * is what lets a table be attributed without parsing its key (`@@D-1177`).
     */
    configContributions?: (port: object) => Map<string, object> | undefined;
    /**
     * Hand the realms' own config over by reference, once every realm has been recorded.
     *
     * By reference rather than by value, and published rather than merged into the config: the root's
     * config is merged *before* its children load, so a copy taken while it is built holds the root
     * and nothing else — every realm then read as absent, and a planner quietly fell back to "a
     * service of its own" for realms that had declared themselves companions (D-433). Optional so
     * existing implementations stay valid; `load()` always calls it on the registry it built.
     */
    setRealmConfig?: (realmConfig: Record<string, unknown>) => void;
    /** Hand the completed loader ledger to the registry. */
    setDiscovery?: (discovery: IDiscoveryReport) => void;
    /** Append conformance problems collected from a layer's definition result. */
    recordProblems?: (problems: IConformanceProblem[]) => void;
    /**
     * The package the loaded suite is, published the way `realmConfig` is.
     *
     * A suite's version is a fact about the package it lives in, so a planner reads it here rather
     * than from a value every entry has to repeat in its own config. Optional so existing
     * implementations stay valid; `load()` always calls it with the root module's `pkg`.
     */
    setPackage?: (pkg: {name?: string; version?: string}) => void;
    /**
     * Publish the per-realm package manifests, by reference like `realmConfig`.
     *
     * The loader records each realm's `package.json` as it loads, so a caller asking later sees the
     * realms that had not loaded yet when the registry was created (`@@D-1313`).
     */
    setRealmPackages?: (realmPkg: Record<string, {name?: string; version?: string}>) => void;
    /**
     * The process's log component — the object a reload reaches its switches through.
     *
     * Declared because `load()` answers *the registry*, not the api it built, so a caller holding a
     * platform has no other way to the log: what it needs is here. The shutdown and warning handlers of
     * `runServer.ts` are the callers (`@@F-813`). Optional so existing implementations stay valid.
     */
    logComponent?: ILog;
}

/** A handler group (folder) discovered on disk. */
export interface IHandlerGroupInfo {
    /** Group id as registered, `<realm>.<folder>`. */
    group: string;
    /** Realm/module that owns the group. */
    realm: string;
    /** Directory the group was loaded from. */
    dir: string;
}

/** A source file participating in the loaded graph. */
export interface IHandlerFileInfo {
    /** File path as reported by the platform (relative to the process cwd). */
    file: string;
    /** Realm/module that owns the file. */
    realm: string;
}

/**
 * Structural introspection result.
 *
 * Deliberately data-only (no functions) so it can be serialised straight to an
 * API caller. This is the runtime counterpart of scanning the filesystem: it
 * reflects what is actually LOADED, which is what tooling and agents need in
 * order to avoid guessing method names.
 */
/** One conformance problem reported by the loader or the tree audit. */
export interface IConformanceProblem {
    file: string;
    kind: string;
    severity: 'error' | 'wip';
    message: string;
}

/** One realm discovered while loading the process. */
export interface IDiscoveryRealm {
    realm: string;
    platform: 'server' | 'browser';
    source?: string;
}

/** One layer folder or child recorded by the loader ledger. */
export interface IDiscoveryLayer {
    realm: string;
    layer: string;
    origin: string;
    declared: string[];
    active: string[];
    loaded: boolean;
    reason?: string;
    unexpected?: boolean;
}

/** One port recorded by the loader ledger. */
export interface IDiscoveryPort {
    id: string;
    loaded: boolean;
    reason?: string;
}

/** What the loader discovered, loaded and skipped in this process. */
export interface IDiscoveryReport {
    realms: IDiscoveryRealm[];
    layers: IDiscoveryLayer[];
    ports: IDiscoveryPort[];
    problems: IConformanceProblem[];
}

export interface IRegistryDescription {
    /** Realm/module names that contributed to the registry. */
    realms: string[];
    /** Registered port ids (adapters + orchestrators). */
    ports: string[];
    /** Registered method groups with their handler counts. */
    groups: Array<{name: string; handlerCount: number}>;
    /** Handler groups discovered from disk. */
    folders: IHandlerGroupInfo[];
    /** Handler source files discovered from disk. */
    files: IHandlerFileInfo[];
    /** `layer.*.ts` activation files discovered from disk. */
    layerFiles: IHandlerFileInfo[];
    /**
     * What each realm declares about itself, keyed by realm name.
     *
     * Recorded by the loader from the realm's own config (its `k8s` block, for example) so a planner
     * reads a realm's `k8sRealmRole` where the realm wrote it, rather than inferring it from the ports
     * the realm happens to own — `blong-core` and `blong-access` contribute handlers to the shared
     * `srv.db` adapter and own no port under their own name (D-433).
     */
    realmConfig?: Record<string, unknown>;
    /**
     * The package the loaded suite *is*, read from the manifest beside its entry.
     *
     * A suite's version is a fact about the package it lives in, not a value its entry has to repeat
     * in `kustomize.deploy`: the loader fills `pkg` from the entry's `package.json` (when the entry
     * declares none), and the planner takes the suite's version from here when the config names
     * none — so a release bump changes one file, the manifest.
     */
    pkg?: {name?: string; version?: string};
    /**
     * The package each loaded realm is, keyed by realm name (`@@D-1313`).
     *
     * Recorded by the loader from the manifest beside each realm's entry, separately from the
     * suite's `pkg`: a deployment inventory names the version of the realm that serves a namespace,
     * not the suite version. A realm whose manifest is unreadable is absent rather than reported
     * with the suite's version.
     */
    realmPkg?: Record<string, {name?: string; version?: string}>;
    /** The loader ledger: realms, layers, ports and conformance problems discovered in this process. */
    discovery?: IDiscoveryReport;
}

export type BlongType = typeof Type & {
    increment: () => TSchema;
    integerNull: (options?: TNumberOptions) => TSchema;
    integerNotNull: (options?: TNumberOptions) => TSchema;
    bigIntNull: (options?: TNumberOptions) => TSchema;
    bigIntNotNull: (options?: TNumberOptions) => TSchema;
    stringNull: (options?: TStringOptions) => TSchema;
    stringNotNull: (options?: TStringOptions) => TSchema;
    numberNull: (options?: TNumberOptions) => TSchema;
    numberNotNull: (options?: TNumberOptions) => TSchema;
    booleanNull: (options?: TSchemaOptions) => TSchema;
    booleanNotNull: (options?: TSchemaOptions) => TSchema;
    dateNull: () => TSchema;
    dateNotNull: () => TSchema;
    dateTimeNull: () => TSchema;
    dateTimeNotNull: () => TSchema;
    ulid: () => TSchema;
    uuid: () => TSchema;
    uidNull: () => TSchema;
    uidNotNull: () => TSchema;
    audit: (object: string) => Record<string, TSchema>;
};

export interface IApi {
    id?: string;
    type: BlongType;
    adapter: (id: string) => IAdapterRegistry | undefined;
    utError: IError;
    errors: IErrorFactory;
    gateway: unknown;
    remote: IRemote;
    rpc: IRpcServer;
    local: ILocal;
    registry: IRegistry;
    schema: IObjectSchema;
    register: (
        methods:
            | Record<string, (...params: unknown[]) => Promise<unknown>>
            | Array<(...params: unknown[]) => Promise<unknown>>,
        namespace: string,
        id: string,
        pkg: {version: string},
    ) => void;
    unregister: (methods: string[], namespace: string) => void;
    subscribe: (
        methods:
            | Record<string, (...params: unknown[]) => Promise<unknown>>
            | Array<(...params: unknown[]) => Promise<unknown>>,
        namespace: string,
        id: string,
        pkg: {version: string},
    ) => void;
    unsubscribe: (methods: string[], namespace: string) => void;
    dispatch: (...params: unknown[]) => boolean | Promise<unknown>;
    methodId: (name: string) => string;
    getPath: (name: string) => string;
    importMethod: (
        methodName: string,
        options?: object,
    ) => (...params: unknown[]) => Promise<unknown>;
    attachHandlers: (
        target: {
            importedMap?: Map<string, object>;
            imported: object;
            config: {namespace?: string | string[]};
        },
        patterns: (string | RegExp)[] | string | RegExp,
        adapter?: boolean,
    ) => unknown;
    attach: (target: object, patterns: (string | RegExp)[] | string | RegExp) => Promise<object>;
    createLog: ILog['logger'];
    /**
     * The captures this component may take, by shape family (`@@T-730`).
     *
     * Beside `createLog` because it is the same kind of seam: what a component needs from the
     * framework's log, handed over by whoever built it. Absent when the log implementation has no
     * captures, which is what makes `this.capture?.http?.(…)` free.
     */
    captureFor?: ILog['captureFor'];
    /**
     * The running log, for the few components that need more than a logger from it.
     *
     * `createLog` is what a component normally wants — a logger bound to itself. This
     * is the log itself, and the reason it is reachable is that it *publishes* what
     * only it can know: the address of the service this process started for its own
     * records ({@link ILog.clusterUrl}). A component that reads that service — a
     * realm's port — takes its default address from here and its configured one from
     * its own config, which is what makes an in-process service work on a port
     * nobody named.
     */
    log?: ILog;
    /** The process's metric registry, when metrics are enabled. */
    metrics?: IMetrics;
    attachCheckpoint?: (meta: IMeta) => void;
    handlers?: (api: {
        utError: IError;
        remote: IRemote;
        type: BlongType;
        schema: IObjectSchema;
        manifest?: IManifest;
        log?: ILog;
    }) => {
        extends?:
            | string
            | ((api: {
                  utError: IError;
                  remote: IRemote;
                  rpc: IRpcServer;
                  local: ILocal;
                  registry: IRegistry;
                  schema: IObjectSchema;
                  manifest?: IManifest;
              }) => object);
    };
    render: (what: object[] | object) => object;
    platform: IPlatformApi;
    manifest?: IManifest;
}

export interface IErrorMap {
    [name: string]:
        | string
        | {
              message: string;
              print?: string;
              statusCode?: number;
          };
}

export type Adapter<T = Record<string, unknown>, C = Record<string, unknown>> = IAdapter<T, C> &
    Pick<
        Required<IAdapter<T, C>>,
        | 'init'
        | 'start'
        | 'stop'
        | 'ready'
        | 'config'
        | 'imported'
        | 'errors'
        | 'error'
        | 'findValidation'
        | 'getConversion'
        | 'dispatch'
        | 'platform'
        | 'registry'
    >;
export interface IAdapter<T, C> {
    validation?: TSchema;
    config?: Config<T, C>;
    activation?: IActivationConfig<Partial<Config<T, C>>>;
    configBase?: string;
    log?: ILogger;
    /**
     * The port's declared vocabulary, when its layer shipped one (`@@T-712`).
     *
     * On the port *interface* because that is the type a port's own object literal is written
     * against: inside `start()` or `configure()` the `this` a handler body sees is this shape, and a
     * member the base class has but the interface does not would type-check nowhere — which is what
     * kept the adapter sites of `@@T-710` from converting.
     */
    signal?: VocabularyProxy;
    /**
     * The process's metric facade for this port, when metrics are enabled.
     */
    metrics?: IAdapterMetrics;
    /**
     * The port's declared captures, by shape family — collected at the seam that already carries
     * `signal`, because a port's body has no `this.signal` of its own to reach (`@@T-730`).
     */
    capture?: CaptureSurface;
    errors?: Errors<IErrorMap>;
    imported?: Record<string, PortHandlerBound>;
    importedMap?: Map<string, IRemoteHandler>;
    extends?: object | `adapter.${string}` | `orchestrator.${string}`;
    platform?: IPlatformApi;
    /**
     * The live registry. Present on adapter/orchestrator instances so handlers can
     * introspect the loaded graph (`describe()`), for example to resolve a method
     * back to its source file.
     */
    registry?: IRegistry;
    activeConfig?(this: Adapter<T, C>): Partial<Config<T, C>>;
    init?(this: Adapter<T, C>, ...config: unknown[]): Promise<unknown>;
    start?(this: Adapter<T, C>, ...params: unknown[]): Promise<unknown>;
    ready?(this: Adapter<T, C>): Promise<unknown>;
    stop?(this: Adapter<T, C>, ...params: unknown[]): Promise<unknown>;
    attach?<R extends object>(
        this: Adapter<T, C>,
        patterns: (string | RegExp)[] | string | RegExp,
        target?: R,
    ): Promise<R>;
    connected?(this: Adapter<T, C>): Promise<boolean>;
    /** Record one port failure; `$meta` is absent for an event that has no dispatch (`@@T-731`). */
    error?(error: unknown, $meta?: unknown): void;
    pack?(this: Adapter<T, C>, ...params: unknown[]): unknown;
    unpackSize?(this: Adapter<T, C>, ...params: unknown[]): unknown;
    unpack?(this: Adapter<T, C>, ...params: unknown[]): unknown;
    encode?(
        data: unknown,
        $meta: unknown,
        context: unknown,
        log: unknown,
    ): Promise<string | Buffer>;
    decode?(
        buff: string | Buffer,
        $meta: unknown,
        context: unknown,
        log: unknown,
    ): Promise<object[]>;
    request?(...params: unknown[]): Promise<unknown>;
    publish?(): Promise<unknown>;
    drain?(): void;
    findValidation?(this: Adapter<T, C>, $meta: unknown): (...params: unknown[]) => object;
    getConversion?(
        this: Adapter<T, C>,
        $meta: unknown,
        type: string,
    ): {name: string; fn: (...params: unknown[]) => Promise<object>};
    findHandler?(this: Adapter<T, C>, name: string): () => unknown;
    handles?(this: Adapter<T, C>, name: string): boolean;
    forNamespaces?<U>(reducer: (prev: U, current: unknown) => U, initial: U): U;
    methodPath?(name: string): string;
    dispatch?(...params: unknown[]): Promise<unknown>;
    exec?(this: Adapter<T, C>, ...params: unknown[]): Promise<unknown>;
    bytesSent?(count: number): void;
    bytesReceived?(count: number): void;
    msgSent?(count: number): void;
    msgReceived?(count: number): void;
    isConnected?: Promise<boolean>;
    event?(name: string, params?: unknown): Promise<object>;
    handle?(...params: unknown[]): Promise<unknown>;
    connect?(what: unknown, context: unknown, options?: unknown): unknown;
    /**
     * Declare that this port installs its loop when a connection arrives rather than during
     * `start()` — the port factory's start guard then does not report `connect()` as missing.
     * A transport whose loop is per-socket (a TCP listener) is the case it exists for (`@@F-784`).
     */
    connectDeferred?(): void;
    /**
     * Optional lifecycle hook called when configuration changes.
     * When present, the framework calls this instead of a full stop+start cycle.
     * The adapter should inspect `diff` and only recreate the resources that
     * actually changed (e.g. destroy and rebuild the DB connection pool when
     * the `knex` sub-key is in the diff, but leave everything else intact).
     *
     * @param diff   Flat map of dotted config paths to `{prev, next}` pairs
     * @param next   The full new effective config snapshot (via proxy)
     * @param prev   The full previous effective config snapshot
     */
    configChanged?(
        this: Adapter<T, C>,
        diff: unknown,
        next: unknown,
        prev?: unknown,
    ): Promise<void>;
    /** Allow arbitrary extra methods on adapter definitions (e.g. authenticate) */
    [key: string]: unknown;
}

export interface IAdapterFactory<T = Record<string, unknown>, C = Record<string, unknown>> {
    config?: Config<T, C> | false;
    (api: IApi): IAdapter<T, C>;
}

export interface IAdapterRegistry {
    config: unknown;
    (api: {
        utError: IError;
        remote: IRemote;
        rpc: IRpcServer;
        local: ILocal;
        registry: IRegistry;
        schema: IObjectSchema;
        manifest?: IManifest;
    }): Promise<Adapter>;
}

export interface IMeta {
    mtid?: 'request' | 'response' | 'error' | 'notification' | 'discard' | 'event';
    request?: IMeta;
    stream?: unknown;
    /**
     * Aborts when the reader of a `stream` route goes away.
     *
     * A streaming handler is a producer that may run for as long as somebody
     * is reading, so it needs to be told when nobody is: the gateway aborts
     * this on the connection closing, and a handler that ignores it keeps a
     * loop alive for a reader that has left (`@@D-948`). Absent on every
     * ordinary call, which has no reader to lose.
     */
    abort?: AbortSignal;
    headers?: object;
    trace?: string;
    retry?: number;
    method?: string;
    expect?: string[] | string;
    opcode?: string;
    source?: string;
    forward?: Record<string, string>;
    httpResponse?: {
        type?: string;
        redirect?: string;
        code?: number;
        state?: unknown[];
        unstate?: unknown[];
        header?: string[] | [string, unknown][];
    };
    httpRequest?: {
        url: URL | string;
        state?: object;
        headers: Record<string, string | string[]>;
    };
    auth?: {
        mlek?: object | 'header';
        mlsk?: object | 'header';
        permissionMap?: Buffer;
        actorId?: string | number;
        sessionId?: string;
        /** Audit record id of the access-check audit recorded for this request. */
        auditId?: string;
        /** Allowed action methodIds — populated by the gateway authorize handler. */
        actions?: string[];
    };
    language?: {
        languageId?: string | number;
    };
    cache?: {
        port: string;
        optional: boolean;
        instead: boolean;
        before: boolean;
        key: unknown;
        ttl: number;
        after: boolean;
    };
    errorCode?: string;
    errorMessage?: string;
    hostName?: string | string[];
    ipAddress?: string;
    machineName?: string;
    os?: string;
    version?: string;
    serviceName?: string;
    frontEnd?: string;
    localAddress?: string;
    localPort?: number;
    deviceId?: string | string[];
    latitude?: string | string[];
    longitude?: string | string[];
    conId?: string | number;
    dispatch?: (
        msg?: object,
        $meta?: IMeta,
    ) => [msg: object, $meta: IMeta] | boolean | void | Promise<boolean>;
    reply?: unknown;
    timeout?: HRTime;
    timer?: (
        name?: string,
        newTime?: HRTime | undefined,
    ) => {
        [name: string]: number;
    };
    gateway?: object;
    validation?: unknown;
    name?: string;
    checkpoint?: CheckpointFn;
    /**
     * What this invocation announced, in the order it announced it (PRD R26).
     *
     * One array rather than one per shape, because a checkpoint and a branch are the same
     * thing in two shapes and it is their *order* that carries the meaning: a point whose
     * chain names a branch came inside it, and one announced before the branch did not.
     * Splitting them into two arrays threw that away, and joining them is what lets a test
     * report draw a branch as the group of the points announced inside it.
     *
     * A point keeps its `data` and a branch its `values`, as the record does — the same two
     * fields stay local there (R1/R10), and this array is the local surface.
     */
    progress?: IProgressEntry[];
    /**
     * Take a branch and keep its rationale on this invocation (PRD R26).
     *
     * Present in every mode — a branch has to be taken — and the reason a dispatch attaches
     * it unconditionally: what production does *not* get is the recorded log, not the
     * selection. Optional in the type because an `IMeta` can be built by hand; at a
     * dispatch it is always there.
     */
    decide?: DecideFn;
}

export interface IContext {
    // trace: number;
    session?: {
        [name: string]: unknown;
    };
    conId?: string | number;
    requests: Map<
        string,
        {$meta: IMeta; end?: (error: Error) => {local: object; literals: object[]}}
    >;
    waiting: Set<(error: Error) => void>;
    buffer?: Buffer;
}

/**
 * The declared vocabulary, in the package every realm already imports.
 *
 * A realm writes its errors and its log signals as one declaration (`declare({error, log})`) and the
 * *names* in it are the API its handler calls, so the types describing that declaration belong
 * beside the handler types rather than behind a second import every realm has to remember. They come
 * from `@feasibleone/lukaot`, which owns the format; this file is the re-export a realm sees, and it
 * is a **type-only** re-export on purpose — `core/blong` is imported by browser code, and lukaot's
 * root reaches `node:async_hooks`, pino and cacache. A value import here would put a server runtime
 * in a page's bundle.
 */
import type {
    CaptureSurface,
    DeclaredVocabulary,
    IAdapterMetrics,
    IMetrics,
    ISignalError as ITypedError,
    IVocabularyDeclaration,
    VocabularyProxy,
} from '@feasibleone/lukaot';

export type {
    IErrorEntry,
    IErrorSignal,
    ILogEntry,
    ILogSignal,
    ISignal,
    IVocabulary,
    IVocabularyDeclaration,
    LevelName,
    MessageOf,
    PlaceholderNames,
    SignalId,
    SignalParams,
    SignalVocabulary,
    VocabularyProxy,
} from '@feasibleone/lukaot';

export type {
    IAdapterIdentity,
    IAdapterLatencyMember,
    IAdapterMetrics,
    ICaptureSeries,
    ICounter,
    IGauge,
    IHistoryPoint,
    ILatency,
    IMetricCapture,
    IMetricHistory,
    IMetricReading,
    IMetricRegistryOptions,
    IMetricScheduler,
    IMetrics,
    IMetricsRegistry,
    IMetricTags,
    IMetricWindow,
    IRingConfig,
    IRingDescriptor,
    ISeriesHistory,
    ISeriesSnapshot,
    MetricKind,
} from '@feasibleone/lukaot';

/** The framework's name for a declared failure, which is lukaot's `ISignalError`. */
export type {ITypedError};

/**
 * The helpers a `lukaot/` layer file's default factory receives (`@@D-1447`).
 *
 * A vocabulary file does not import lukaot — `@feasibleone/blong` is the type surface and lukaot is
 * wired by the runtime (blong-gogo). The loader passes these helpers to the file's factory, the same
 * way a handler factory receives its framework api.
 */
export interface ILukaotHelpers {
    /** Declare the layer's vocabulary, attached to the realm's ports. */
    declare: <const D extends IVocabularyDeclaration>(definition: D) => DeclaredVocabulary<D>;
    /** Declare a package-level vocabulary every port in the process carries. */
    contribute: <const D extends IVocabularyDeclaration>(definition: D) => DeclaredVocabulary<D>;
}

/** The factory a `lukaot/` file passes to {@link lukaot}: it receives the helpers and returns its vocabulary. */
export type LukaotFactory<V = unknown> = (helpers: ILukaotHelpers) => V;


export type Errors<T> = {
    [name in keyof T]: (params?: unknown, $meta?: IMeta) => ITypedError;
};

export interface IBaseConfig extends TObject<{
    /**
     * File-watcher configuration. Left unshaped on purpose: the intent tables
     * set `test`, `enabled` and `logLevel` here, and a nested `TObject` shape
     * makes every declared key required rather than optional.
     */
    watch: TObject;
    remote: TObject<{
        /**
         * Whether a call may be answered in this process instead of through the transport: `true` for
         * all of them, `false` for none, or a regular-expression source matched against the method
         * name for the ones that belong here. See the resolution in `Remote`.
         */
        canSkipSocket?: TBoolean | TString;
    }>;
    adapter: TBoolean | TObject;
    orchestrator: TBoolean | TObject;
    test: TBoolean | TObject;
    error: TBoolean | TObject;
    gateway: TBoolean | TObject;
    sim: TBoolean | TObject;
    resolution: TBoolean | TObject;
    log: TBoolean | TObject;
    metrics: TBoolean | TObject;
    apiSchema: TBoolean | TObject;
    registry: TBoolean | TObject;
    port: TBoolean | TObject;
    codec: TBoolean | TObject;
    local: TBoolean | TObject;
    rpcServer: TBoolean | TObject;
    restFs: TBoolean | TObject;
    systemDebug: TBoolean | TObject;
    mcp: TBoolean | TObject;
    apiGateway: TBoolean | TObject;
    /**
     * Whether the process is expected to end once its work is done. Declared by
     * the intent that wants a short life (`cli`, `db`, `integration` in CI);
     * `playwright` declares `false` because its webServer owns the lifetime.
     */
    exit: TOptional<TBoolean>;
}> {
    additionalProperties: false;
}
export interface IActivationConfig<T> {
    default?: T;
    integration?: T;
    deployment?: T;
    microservice?: T;
    dev?: T;
    /**
     * Any other intent name.
     *
     * Intents are open-ended: a realm, suite or adapter declares a config block
     * for an intent it defines itself (`migrate`, `seed`, `cli`, …) and the
     * framework merges whichever blocks are active. Enumerating only the
     * built-in names made every custom intent a type error.
     */
    [intent: string]: T | undefined;
}

export interface IModuleConfig<T extends TSchema = TNever> {
    pkg?: {
        name: string;
        version: string;
    };
    url: string;
    /**
     * Intents that must not run together, declared by the entry that owns them.
     *
     * A group allows at most one of its members to be active — `dev` with `release` is the case
     * that motivated the field. Two members merge their configuration blocks in the order given, so
     * the later one silently wins where they overlap and the process is neither the one nor the
     * other; the loader refuses the combination before a single source is merged.
     */
    intentsExclusionGroups?: readonly (readonly string[])[];
    config?: IActivationConfig<Partial<Static<T>> & Partial<Static<IBaseConfig>>>;
    validation?: T;
    children?:
        | (string | (() => Promise<object>))[]
        | ((layer: ModuleApi) => unknown)[]
        | Record<string, () => Promise<unknown>>;
    glob?: Record<string, () => Promise<object>>;
    /**
     * Folders of prototypes: modules that exist to be extended, never to be served.
     *
     * A folder named here is scanned and **not** imported. Every `<name>.ts` in it becomes a lazy
     * port entry named `<realm>.<name>`, and the first use — an instance that names it in `extends`,
     * or a process that starts it — imports the module and, when a `<name>/` folder sits beside it,
     * the handler group that gives that base its methods. A base nothing extends is never
     * evaluated, which is the whole point: an adapter nobody uses otherwise costs its import graph
     * in every process that carries the realm (@@D-720 @@T-593).
     */
    thunk?: string[];
}

export interface ILogger {
    trace?: LogFn;
    debug?: LogFn;
    info?: LogFn;
    warn?: LogFn;
    error?: LogFn;
    fatal?: LogFn;
    /**
     * Wrap a long-running promise and report progress on this logger.
     *
     * A snapshot (from `getProgress`) is logged once the operation passes
     * `thresholdMs`, and each later report comes after twice the gap of the one
     * before it, up to `MAX_PROGRESS_INTERVAL_MS`. A completion line follows — at
     * warn level when the operation took longer than `slowMs`, because a step that
     * slow is a delay worth naming. Delegates to the shared `withProgress` helper
     * from `@feasibleone/blong-lib`.
     *
     * @example
     * await runtime.log.progress('schema sync', syncPromise, {getProgress: () => ({done: 1, total: 2})});
     */
    progress?: <T>(
        label: string,
        promise: Promise<T>,
        options?: {
            getProgress?: () => string | object;
            thresholdMs?: number;
            intervalMs?: number;
            level?: 'info' | 'warn';
            slowMs?: number;
        },
    ) => Promise<T>;
    /**
     * The call channel, bound to this logger's process. Present on the loggers
     * the framework itself hands out, and absent on a third party's.
     */
    calls?: ICallLog;
}

export interface IStep {
    name: string;
    method?: string;
}
export type Sequence = (boolean | string | IStep)[];

export type ApiSchema =
    | TObject
    | TArray
    | TBoolean
    | TString
    | TNumber
    | TUnknown
    | TIntersect
    | TUnion;

export type GatewaySchema = (
    | {
          params: ApiSchema;
          result: ApiSchema;
      }
    | {
          body: {
              schema: ApiSchema;
          };
          response: ApiSchema;
      }
    | {
          method: 'GET' | 'POST' | 'PUT' | 'DELETE';
          path?: string;
          response?: ApiSchema;
      }
    | {
          auth: false | 'basic' | 'login';
      }
    | {
          namespace: Record<string, string | string[]>;
      }
) & {
    auth?: false | 'basic' | 'login';
    rpc?: boolean;
    description?: string;
    summary?: string;
    security?: true;
    basePath?: string;
    subject?: string;
    /**
     * The largest body this route accepts, in bytes.
     *
     * A streamed route names its own ceiling, because fastify's 1 MiB default is the size of a JSON
     * call and not of a file (@@D-841).
     */
    bodyLimit?: number;
    /**
     * Take the body as a stream, whatever its content type.
     *
     * Fastify answers `415` for a content type nobody parses, and an upload arrives as `image/png`.
     * The route that wants the bytes declares this, and the gateway registers the parser for **that
     * route alone**, in an encapsulated context, so no other route of the process starts accepting
     * bodies it cannot read (`@@D-860`). A route that declares it reads the stream from
     * `params.body`.
     */
    rawBody?: boolean;
    /**
     * Answer this route as a sequence rather than one result (`@@D-948`).
     *
     * The handler returns an async iterable and each value it yields leaves as one server-sent
     * event, so the route's `result` schema describes **one frame** rather than the whole answer.
     * This is the mirror of `rawBody`: that one takes a sequence of bytes in, this one writes a
     * sequence of values out, and both keep the shape of the call — the same method, the same
     * authorization, the same capability — instead of opening a second protocol beside the
     * gateway.
     *
     * The handler is told when the reader leaves through `$meta.abort`.
     */
    stream?:
        | boolean
        | {
              /**
               * Whether this route's frames are sealed. On unless it says otherwise,
               * because a stream has no per-response envelope to fall back on and a
               * frame that carries something secret must never be readable
               * (`@@D-949`). A route whose frames carry a cursor or a status — nothing
               * worth sealing — opts out and stays readable to a person with `curl`.
               */
              encrypt?: boolean;
              /** How often an idle stream writes a keepalive comment. */
              heartbeatMs?: number;
          };
    destination?: string;
    operation?: OpenAPIV3_1.OperationObject | OpenAPIV2.OperationObject;
    /** Metering metadata threaded into the Fastify route config by Gateway.ts. */
    bundle?: string;
    creditCost?: number;
    meter?: boolean;
    /**
     * Opt this route OUT of the gateway access-check audit (`gateway.audit`).
     * Use for operations that record their own audit trail (e.g. payments)
     * or that must not generate audit noise (e.g. integration-test probes).
     */
    audit?: boolean;
    /**
     * Authenticate the route (bearer) but skip the RBAC action-list check.
     * Use ONLY for self-service methods that operate on the caller's own
     * session (e.g. `login.token.revoke`) — the action is scoped by the
     * token's own `ses` claim, so no cross-user action is possible.
     */
    skipAuthorize?: boolean;
    /**
     * The action this route is authorized by, when it is not its own method name.
     *
     * A companion operation that answers a question about a record — the scan that
     * counts what still refers to it before a delete — is not a capability of its
     * own: whoever may remove the record may ask that question, and a realm should
     * not have to seed a new action for every such read. The check compares this
     * name against the caller's granted actions while the call itself, the log and
     * the access audit keep naming the method that was asked for. `@@D-784`
     */
    authorizeAs?: string;
};

export type SchemaObject = OpenAPIV3_1.SchemaObject | OpenAPIV2.SchemaObject;
export type PathItemObject = OpenAPIV3_1.PathItemObject | OpenAPIV2.PathItemObject;
export type ThenableProxy = Promise<unknown> & {[key: string]: ThenableProxy};

/**
 * Augmented assert passed to every chain step.  The `snapshot()` method is
 * injected at runtime by the test executor, so handlers can call it directly
 * without `(assert as any)` casts.  Import this type from `@feasibleone/blong`
 * instead of `typeof Assert` from `node:assert` in test handlers.
 */
export type IAssert = typeof Assert & {
    /**
     * Deferred (no-args): snapshot the step's return value under the step name.
     * Optional object form: `assert.snapshot({mask: ['id']})` adds a per-call mask.
     * Explicit form: `assert.snapshot(value, 'name', {mask?})` writes immediately.
     */
    snapshot(valueOrOpts?: unknown, name?: string, opts?: {mask?: string[]}): void;
    matchSnapshot(value: unknown, name?: string): void;
};

export type ChainStep =
    | ((
          assert: IAssert,
          context: {
              $meta: IMeta;
          } & Record<string, Promise<unknown[]> & ThenableProxy>,
      ) => Promise<object>)
    | object;

export type CheckpointFn = (this: IMeta, name: string, data?: unknown) => void;

/**
 * Report a progress point from code that holds no `$meta` (PRD R26).
 *
 * The ambient half of the pair: `$meta.checkpoint` is bound to one invocation and fills
 * `$meta.progress`, while this one is staged in the ambient scope by the log library's
 * facade, so a library function can report a milestone without being handed an invocation.
 * No `this`, for that reason.
 */
export type PointFn = (name: string, data?: unknown) => void;

/**
 * A branch as the entries of `$meta.progress` name it (PRD R11/R26).
 *
 * Names only. The log library's own mark additionally carries the *position* it was minted
 * at, which is the log's business and not the report's: a report groups by the chain of
 * names, and a chain that arrived over the wire from another process is described here by
 * exactly the same three fields as a local one.
 */
export interface IRegionMark {
    /** What the branch was about, stable across runs. */
    discriminator: string;
    /** Every candidate considered, in evaluation order. */
    candidates: string[];
    /** The branch taken, or `none` when none of them matched. */
    chosen: string;
}

/** A milestone an invocation announced (PRD R26). */
export interface IProgressPoint {
    /** Which of the two shapes this entry is; the array holds both. */
    kind: 'point';
    /** Stable name of the moment, e.g. `total-calculated` (PRD R12: structure, not prose). */
    name: string;
    /** What was true there — kept locally, exactly as a record keeps it. */
    data?: unknown;
    /** When it was announced, in epoch milliseconds. */
    timestamp: number;
    /**
     * The branches it was announced *inside*, outermost first.
     *
     * This is what makes the flattened array a tree: the entry says where it belongs, so a
     * reader never has to infer the nesting from positions.
     */
    regions?: IRegionMark[];
}

/** A branch the invocation took, in the same array as the points (PRD R11/R26). */
export interface IProgressRegion extends IRegionMark {
    /** Which of the two shapes this entry is; the array holds both. */
    kind: 'region';
    /** The values the decision was made from. */
    values: Record<string, unknown>;
    /** The branches this one was itself taken inside, outermost first. */
    regions?: IRegionMark[];
}

/**
 * One entry of `$meta.progress`.
 *
 * Pushed in the order announced, which is the order a report draws them in, and each entry
 * names the branch it sat in, so the tree survives both the array being flat and the chain
 * crossing a process boundary.
 */
export type IProgressEntry = IProgressPoint | IProgressRegion;

/**
 * Take a branch, recording which one was taken (PRD R11/R26).
 *
 * Never absent where it is offered — as `lib.decide` or on a dispatch's `$meta` — because
 * it *selects*: a missing branch would skip the work, where a missing checkpoint costs
 * only a note. That is the one difference between the two progress-point handles.
 */
type DecideBranch<T, N extends string = string> = {
    name: N;
    when: (values: Record<string, unknown>) => boolean;
    run: () => T;
};

export type DecideFn = {
    <T>(
        discriminator: string,
        values: Record<string, unknown>,
        branches: ReadonlyArray<DecideBranch<T>>,
    ): T | undefined;
    <T, B extends string>(
        decision: {
            id: string;
            kind?: string;
            message?: string;
            enabled?: boolean;
            branch: Record<B, string>;
        },
        values: Record<string, unknown>,
        branches: ReadonlyArray<DecideBranch<T, B>>,
    ): T | undefined;
};

/** Whether a write creates the row or updates an existing one. */
export type TAuditMode = 'create' | 'update';

/**
 * The audit columns for one write on the wrapped query builder (`@@D-1148` `@@D-1406`).
 *
 * The subject and object come from `$meta.method` unless passed separately; the
 * adapter derives the fully qualified table name from them for the server
 * (`subject_object` on MySQL, `subject.object` on MSSQL) and fills the columns
 * from the database clock and `$meta.auth.actorId`. The mode follows the
 * method's operation (`add`/`merge` → create, `edit` → update) unless given.
 */
export type TQbAudit = (
    $meta: Partial<IMeta> | undefined,
    mode?: TAuditMode,
    subject?: string,
    object?: string,
) => Record<string, unknown>;

/** The shared query builder: knex plus the adapter's audit helper. */
export type TQueryBuilder = Knex & {audit: TQbAudit};

/**
 * Manifest — a shared mutable object passed to the `load` function that allows
 * platforms to share information such as effective ports, URLs, or other
 * runtime-resolved values across components.
 *
 * Properties are typically Promises (created via `Promise.withResolvers()`) that
 * are resolved when one platform finishes a startup step (e.g. listening on a
 * random port), and awaited by another platform or adapter during its own
 * initialisation (e.g. constructing a backend URL from the effective port).
 *
 * Manifest properties can also be provided via CLI args using the
 * `--manifest.<key>=<value>` syntax.
 */
export interface IManifest {
    [key: string]: unknown;
}

export interface ILib extends ISchemaLib {
    type: BlongType;
    error: <T>(errors: T) => Record<keyof T, (params?: unknown, $meta?: IMeta) => ITypedError>;
    rename: <T extends object>(object: T, name: string) => T & {name: string};
    /**
     * Create a named group of chain steps.  The group name is used in test reports.
     * Optionally configure the group with `autoSnapshot: true` to automatically snapshot the
     * return the steps and the common mask to apply to all snapshots taken within the group.
     *
     * @param name
     * @param config
     * @returns
     */
    group: (
        name: string,
        config?: {autoSnapshot?: boolean; mask?: string[]},
    ) => (handlers: ChainStep[]) => ChainStep[] & {name: string};
    /**
     * Create a named **snapshot marker** to place inside a `group()` steps array.
     * Without extra arguments the `'*'` wildcard waits for all pending steps.
     * With step names only those steps are awaited before the context snapshot is taken.
     *
     * Not to be confused with a *checkpoint*, which is the progress point a running handler
     * reports:
     *
     * @example
     * group('my-test')([
     *   stepA,
     *   stepB,
     *   snapshot('after-b', 'stepA', 'stepB'),  // wait for A & B, then snapshot
     *   stepC,
     *   snapshot('final'),                        // wait for all, then snapshot
     * ])
     */
    snapshot: (name: string, ...markers: string[]) => string[] & {name: string};
    /**
     * Report a progress point from code that has no `$meta` (PRD R26).
     *
     * `undefined` in production, exactly like `$meta.checkpoint`, so the call is optional-chained
     * and costs nothing where nothing is recording. Its counterpart {@link ILib.decide} cannot be
     * optional: a branch has to be taken, so a missing helper would skip work rather than a note.
     */
    checkpoint?: PointFn;
    /**
     * Take a branch, recording which one was taken (PRD R11/R26).
     *
     * Always present, unlike `checkpoint`: it selects, so it cannot be optional. The
     * rationale reaches the records the branch writes; the array a test asserts on is
     * `$meta.progress`, which only the `$meta` handle fills.
     */
    decide: DecideFn;
    assert: IAssert | undefined;
    yaml: {
        parse: <T>(source: string, options?: unknown) => T;
        parseAllDocuments: <T>(source: string, options?: unknown) => T;
        parseDocument: <T>(source: string, options?: unknown) => T;
        stringify: (value: unknown, options?: unknown) => string;
    };
    ulid: () => string;
    uuid4: () => string;
    uuid7: () => string;
    timing: IPlatformApi['timing'];
    setProperty: (obj: Record<string, unknown>, path: string, value: unknown) => void;
    merge<T, S1>(target: T, source: S1): T & S1;
    merge<T, S1, S2>(target: T, source1: S1, source2: S2): T & S1 & S2;
    merge<T, S1, S2, S3>(target: T, source1: S1, source2: S2, source3: S3): T & S1 & S2 & S3;
    merge<T>(...args: unknown[]): T;
    mergeWithSymbols<T, S1>(target: T, source: S1): T & S1;
    render: (what: object[] | object) => object;
    crockfordEncode: (data: Uint8Array) => string;
    crockfordDecode: (data: string) => Uint8Array;
    sqlDateTime: (value: string | undefined | null) => string | null;
    cipherPair: (key: string) => ICipher;
    validation: (models: IModelSpec[], schemas?: IObjectSchema) => Record<string, ValidationFn>;
    withDefaults: (spec: IModelSpec) => IResolvedModelSpec;
    modelWarnings: (model: IResolvedModelSpec) => string[];
    /**
     * Run a promise, reporting it while it runs and warning when it was slow.
     *
     * The first report comes when the operation crosses `thresholdMs`, and each
     * later one comes after twice the gap of the one before it, up to
     * `MAX_PROGRESS_INTERVAL_MS`. A step that finishes later than `slowMs` is
     * reported at warn level.
     */
    withProgress: <T>(
        log: {info?: LogFn; warn?: LogFn} | undefined,
        label: string,
        promise: Promise<T>,
        options?: {
            getProgress?: () => string | object;
            thresholdMs?: number;
            intervalMs?: number;
            level?: 'info' | 'warn';
            slowMs?: number;
        },
    ) => Promise<T>;
    /**
     * Optional map of configurable method/handler bindings that a library may
     * expose under the conventional `methods` member — the idiomatic way to
     * bundle soft dependencies (e.g. the access-realm methods that blong-login's
     * `sessionLib` resolves from config).  Handlers read the resolved handlers
     * through `lib.methods.<name>`; each value is a bound handler or `undefined`
     * when the binding is disabled.  See the blong-handler skill →
     * "Library as a configurable-bindings bundle (soft dependencies)".
     */
    methods?: LibMethods;
}

export type ValidationFn = () => GatewaySchema;
export interface IValidationProxy<T> {
    type: typeof Type;
    handler: {
        [name: string]: ValidationFn;
    } & IRemoteHandler;
    lib: ILib & {
        [name: string]: TSchema;
    };
    error: {
        [name: string]: (...params: unknown[]) => ITypedError;
    };
    /** Collected object schemas accumulated so far; later `schema()` exports can reference earlier ones. */
    schema: IObjectSchema;
    config: T;
}
export type ValidationDefinition<T> = (
    blong: IValidationProxy<T>,
) => Promise<Record<string, ValidationFn | TSchema> | ValidationFn | ValidationFn[]>;

export type ApiDefinition<T> = (blong: IValidationProxy<T>) =>
    | {
          namespace:
              | string[]
              | Record<
                    string,
                    string | (string | Partial<OpenAPI.Document & {'x-blong-namespace': string}>)[]
                >;
      }
    | {
          url: string;
      };

export type PortHandler<T, C> = <R>(
    this: Adapter<T, C>,
    params: object,
    $meta: IMeta,
    context?: IContext,
) => Promise<R> | R;
export type PortHandlerBound = (<T>(
    params: object,
    $meta: IMeta,
    context?: IContext,
) => Promise<T> | T) & {
    [name: string]: PortHandlerBound;
};
export type LibFn = <T>(...params: unknown[]) => T;
/**
 * A map of configurable handler/method bindings exposed by a library under the
 * conventional `methods` member (see the blong-handler skill).  Values are
 * bound handlers (usually resolved from config against the `handler` proxy);
 * `undefined` when the binding is disabled.
 */
export type LibMethods = {
    [method: string]: LibFn | undefined;
};
export interface IRemoteHandler {
    [name: string]: PortHandlerBound;
}
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ISchema {} // this is being extended via ambient declarations in ~.schema.ts
export interface IHandlerProxy<T> {
    config: T;
    handler: {
        [name: `error${string}`]: (
            message?: string | {params?: object; cause?: Error},
        ) => ITypedError;
    } & ISchema &
        IRemoteHandler;
    lib: ILib & {
        [name: string]: LibFn;
    };
    errors: {
        [name: string]: (...params: unknown[]) => ITypedError;
    };
    /** Collected object schemas from all registered `schema()` exports. */
    schema: IObjectSchema;
    utBus: {
        info: () => {encrypt: object; sign: object};
    };
    gateway?: {
        config?: () => {public: {sign: object; encrypt: object}};
    };
    apiSchema: IApiSchema;
}

export type ImportProxyCallback<T, C> = (
    blong: IHandlerProxy<T>,
) => PortHandler<T, C> | IAdapterFactory<T, C> | Record<string, PortHandler<T, C>>;
export type Definition<T, C> = object | ImportProxyCallback<T, C> | ImportProxyCallback<T, C>[];

export type LibProxyCallback<T> = (blong: IHandlerProxy<T>) => Record<string, LibFn> | LibFn;
export type Lib<T> = object | LibProxyCallback<T> | LibProxyCallback<T>[];

export type ModuleApi = {
    config: Record<string, unknown>;
    parent: IAdapterFactory;
    error: (errors: object) => ModuleApi;
    validation: <T>(
        method: ValidationDefinition<T> | ValidationDefinition<T>[],
        namespace?: string,
    ) => ModuleApi;
    sequence: (fn: () => Sequence) => ModuleApi;
    feature: (paths: string | string[]) => ModuleApi;
    step: (step: Record<string, () => IStep>) => ModuleApi;
} & {
    [name: string]: (
        blong: Definition<Record<string, unknown>, Record<string, unknown>>,
    ) => ModuleApi;
};

export interface SolutionFactory<T extends TSchema = TNever> {
    (definition: {
        type: typeof Type;
        manifest?: IManifest;
    }): IModuleConfig<T> | Promise<IModuleConfig<T>>;
}

const Kind: symbol = Symbol.for('blong:kind');
export type Kind = typeof Kind;

/** Metadata symbol carrying a loaded handler/model module's source file path (`@@D-1350`). */
export const Source: symbol = Symbol.for('blong:source');
export type Source = typeof Source;

/** Attach the source file path to a loaded module definition without making it enumerable. */
export function withSource<T>(what: T, source: string): T {
    if (what && (typeof what === 'object' || typeof what === 'function')) {
        Object.defineProperty(what, Source, {
            value: source,
            configurable: true,
            enumerable: false,
        });
    }
    return what;
}

/** Read the source file path recorded on a loaded handler/model definition. */
export function sourceOf(what: unknown): string | undefined {
    if (!what || (typeof what !== 'object' && typeof what !== 'function')) return undefined;
    const value = (what as Record<symbol, unknown>)[Source];
    return typeof value === 'string' ? value : undefined;
}

export abstract class Internal {
    #log?: ILog | undefined;
    #vocabulary?: VocabularyProxy;
    #capture?: CaptureSurface;
    #level?: Level;
    protected log?: ReturnType<ILog['logger']>;
    /**
     * The process's declared vocabulary, for a component that has something to report.
     *
     * `protected log` is a *logger face* — the level methods of one binding — so the vocabulary is not
     * on it; it is on the `ILog` this class holds privately, which is why the getter lives here rather
     * than at every call site. Every component extends `Internal`, so `this.signal?.frameworkX?.({...})`
     * works in the watcher, the registry and a port alike, and a platform whose log carries no
     * vocabulary reads `undefined` and the `?.` costs nothing.
     *
     * Built once, lazily, through `signalFor` so the record keeps this component's name and level: a
     * line that said `framework` for every component in the process would have lost the very thing the
     * header is for.
     */
    public get signal(): VocabularyProxy | undefined {
        if (this.#vocabulary === undefined && this.#log !== undefined) {
            this.#vocabulary =
                this.#log.signalFor?.(this.constructor.name, this.#level) ?? this.#log.signal;
        }
        return this.#vocabulary;
    }
    /**
     * The captures this component may take, by shape family — `this.capture?.http?.({method}, () => …)`.
     *
     * Derived from the log the same way `signal` is, and for the same reason: a component is the thing
     * that knows which payload it is holding, and the vocabulary is one per process. A component with
     * no capture declared for it has no member, so the call site's argument is never evaluated.
     */
    public get capture(): CaptureSurface | undefined {
        if (this.#capture === undefined && this.#log !== undefined) {
            this.#capture = this.#log.captureFor?.(this.constructor.name, this.#level);
        }
        return this.#capture;
    }
    public constructor(api?: {log?: ILog}) {
        this.#log = api?.log;
    }
    protected merge: ILib['merge'] = (...args: Parameters<ILib['merge']>) => {
        const result = merge<{logLevel?: Level}>(...args);
        if (result.logLevel && this.#log) {
            this.#level = result.logLevel;
            this.log = this.#log.logger(result.logLevel, {name: this.constructor.name});
        }
        return result;
    };
    /**
     * Re-apply a log level from a config reload.
     *
     * A component's logger is built once, at construction, from the level its
     * config named; a reload that changes `logLevel` reaches it here, so the new
     * threshold is used without restarting the component. A component built with
     * no `ILog` has nothing to re-point, so this is a no-op there.
     */
    public setLogLevel(level: Level): void {
        if (this.#log) this.log = this.#log.logger(level, {name: this.constructor.name});
    }
    public async stop(): Promise<unknown> {
        return this;
    }
    public async start(..._args: unknown[]): Promise<unknown> {
        return this;
    }
}

export const handler = <T = Record<string, unknown>, C = AdapterContext>(
    definition: Definition<T, C>,
): Definition<T, C> => Object.defineProperty(definition, Kind, {value: 'handler'});

/**
 * The api a {@link handlerGroup} callback receives: `handler`'s own api with the
 * group's library members typed on `lib`.
 *
 * `IHandlerProxy.lib` is `ILib & {[name: string]: LibFn}`, which is the shape the
 * lib proxy hands back but drops a library function's parameters and return type
 * and cannot express a constant at all.
 */
export type HandlerGroupApi<L, T = Record<string, unknown>> = Omit<IHandlerProxy<T>, 'lib'> & {
    lib: L & ILib;
};

/**
 * `handler` with a handler group's injected library members typed.
 *
 * A group keeps one factory in its own folder, in `handlerGroup.ts` — a name the
 * loader skips, so it is never loaded as a handler — and the group's bundles are
 * named in one type intersection instead of an annotation (or a cast) in every
 * handler:
 *
 * ```typescript
 * // <realm>/adapter/db/handlerGroup.ts
 * export type AccessDbLib = AccessModelLib & AccountLib;
 * export const handler = handlerGroup<AccessDbLib>();
 * ```
 *
 * ```typescript
 * // <realm>/adapter/db/accessCredentialCheck.ts, beside it
 * handler(({lib: {verifyPassword}, errors}) => async function …)
 * ```
 *
 * Destructuring is the point: each name is checked against `L` where it is
 * written, so a member the group does not provide fails the build, and at run
 * time the member is still read through the lib proxy, whose error names the
 * members that do exist. There is no directory-scoped ambient typing in
 * TypeScript — a `declare global` or a module augmentation in a folder applies to
 * the whole *program*, so a folder-local library type would be promised to every
 * group in the realm. One `handlerGroup` per group is the seam that scopes it.
 */

/** A handler definition whose api has the group's library members typed. */
export type HandlerGroupCallback<L, T = Record<string, unknown>, C = AdapterContext> = (
    api: HandlerGroupApi<L, T>,
) => ReturnType<ImportProxyCallback<T, C>>;

/**
 * The {@link handlerGroup} parameter: the framework's own `Definition` shape with
 * the typed api. `object` stays in the union on purpose — it is what keeps the
 * contextual typing of a returned method permissive (the framework's `handler`
 * has it too).
 */
export type HandlerGroupDefinition<L, T = Record<string, unknown>, C = AdapterContext> =
    | object
    | HandlerGroupCallback<L, T, C>
    | HandlerGroupCallback<L, T, C>[];

export const handlerGroup =
    <L, T = Record<string, unknown>>() =>
    (definition: HandlerGroupDefinition<L, T>): Definition<T, AdapterContext> =>
        handler(definition as Definition<T, AdapterContext>);

/**
 * Browser-side equivalent of `handler`.  Use this to define a component handler
 * in a realm's `component/` layer.  Functionally identical to `handler` — the
 * distinction is semantic and makes intent clear in code review.
 *
 * The inner function should return a map whose keys are dot-notation method names
 * (e.g. `'coral.browse'`) and values are async functions that return component
 * metadata `{title, permission, icon, component: async () => ReactComponent}`.
 */
export interface IComponent {
    title?: string;
    permission?: string;
    icon?: string;
    component: (params?: Record<string, unknown>) => Promise<unknown>;
}

export const library = <T = Record<string, unknown>>(definition: Lib<T>): Lib<T> =>
    Object.defineProperty(definition, Kind, {value: 'lib'});
export const validation = <T = Record<string, unknown>>(
    validation: ValidationDefinition<T>,
): ValidationDefinition<T> => Object.defineProperty(validation, Kind, {value: 'validation'});
export const schema = <T = Record<string, unknown>>(
    schema: ValidationDefinition<T>,
): ValidationDefinition<T> => Object.defineProperty(schema, Kind, {value: 'schema'});
export const api = <T = Record<string, unknown>>(api: ApiDefinition<T>): ApiDefinition<T> =>
    Object.defineProperty(api, Kind, {value: 'api'});
export const model = <T extends IModelSpec>(
    definition: () => () => Promise<T>,
): (() => () => Promise<T>) => Object.defineProperty(definition, Kind, {value: 'model'});
export const fixture = <T extends IMock>(definition: () => T): (() => T) =>
    Object.defineProperty(definition, Kind, {value: 'fixture'});
/**
 * Declare a `lukaot/` layer file's vocabulary (`@@D-1447`).
 *
 * The function carries the framework's `lukaot` kind — the loader recognises it by that kind, not
 * by the folder it sits in — and is called with the lukaot declaration helpers the runtime wires
 * in. A vocabulary file therefore imports no lukaot value, only this primitive.
 */
export const lukaot = <V>(
    definition: LukaotFactory<V>,
): LukaotFactory<V> & {[Kind]: 'lukaot'} =>
    Object.defineProperty(definition as LukaotFactory<V> & {[Kind]: 'lukaot'}, Kind, {
        value: 'lukaot',
    });

export const validationHandlers: <T>(
    handlers: Record<string, TFunction<[ApiSchema]>>,
) => ValidationDefinition<T> = handlers =>
    validation(async () =>
        Object.fromEntries(
            Object.entries(handlers).map(([name, handler]) => [
                name,
                Object.defineProperty(
                    () => ({
                        params: Type.Parameters(handler).items[0],
                        result: Type.ReturnType(handler),
                        description: 'description' in handler ? handler.description : undefined,
                    }),
                    'name',
                    {value: name},
                ),
            ]),
        ),
    );

export const realm = <T extends TObject>(
    definition: SolutionFactory<T>,
): SolutionFactory<T> & {[Kind]: 'solution'} =>
    Object.defineProperty(definition as SolutionFactory<T> & {[Kind]: 'solution'}, Kind, {
        value: 'solution',
    });
export const server = <T extends TObject>(
    definition: SolutionFactory<T>,
): SolutionFactory<T> & {[Kind]: 'server'} =>
    Object.defineProperty(definition as SolutionFactory<T> & {[Kind]: 'server'}, Kind, {
        value: 'server',
    });
export const browser = <T extends TObject>(
    definition: SolutionFactory<T>,
): SolutionFactory<T> & {[Kind]: 'browser'} =>
    Object.defineProperty(definition as SolutionFactory<T> & {[Kind]: 'browser'}, Kind, {
        value: 'browser',
    });
export const layer = (
    activation: Record<string, boolean | object>,
): Record<string, boolean | object> & {[Kind]: 'layer'} =>
    Object.defineProperty(activation, Kind, {value: 'layer'});
export const adapter = <T, C = AdapterContext>(
    definition: IAdapterFactory<T, C>,
): IAdapterFactory<T, C> & {[Kind]: 'adapter'} =>
    Object.defineProperty(definition as IAdapterFactory<T, C> & {[Kind]: 'adapter'}, Kind, {
        value: 'adapter',
    });
export const orchestrator = <T, C = AdapterContext>(
    definition: IAdapterFactory<T, C>,
): IAdapterFactory<T, C> & {[Kind]: 'orchestrator'} =>
    Object.defineProperty(definition as IAdapterFactory<T, C> & {[Kind]: 'orchestrator'}, Kind, {
        value: 'orchestrator',
    });

export type Kinds =
    | 'lib'
    | 'validation'
    | 'schema'
    | 'api'
    | 'solution'
    | 'server'
    | 'browser'
    | 'adapter'
    | 'orchestrator'
    | 'handler'
    | 'model'
    | 'fixture'
    /**
     * A lukaot definition (`@@T-711` `@@D-1447`): both the factory a `lukaot/` file exports and
     * the declaration it returns carry this kind. The loader calls the factory with the lukaot
     * helpers and routes the declaration it returns; the name of the file does not decide it —
     * `lukaot/error.ts` is a declaration and an `error/error.ts` is an error map.
     */
    | 'lukaot'
    | '';
export const kind = (what: {[Kind]: Kinds | undefined}): Kinds => what[Kind] || '';

/**
 * The socket a run's channel is served on, relative to the workspace the run works in (`@@D-1160`).
 *
 * Asked rather than read, so nothing is written where a later session could mistake it for its own:
 * a tool walks up from the directory it runs in and asks whichever server bound the name. The
 * leading `.blong_` is the prefix a repository already ignores as local state, so a bound socket
 * never shows up in `git status`.
 */
export const AGENT_CHANNEL_CONTEXT_SOCKET = '.blong_channel.sock';

/**
 * The channel as the environment a command on the workspace reads (`@@D-1159`).
 *
 * One function for both sides — a step engine's shell exports it, and the server a native engine's
 * runtime spawns carries it — so a command sees the same names whichever mode ran it. The shape is
 * structural, like `IAgentChannelContext`, because it crosses into a workspace that cannot see the
 * realm. Undefined when the run has no channel at all, which keeps an ordinary ticket session from
 * exporting names that mean nothing there.
 */
export const agentChannelEnv = (channel?: {
    platform?: string;
    account?: string;
    conversationId?: string;
    channelName?: string;
    bindingKind?: string;
    bindingKey?: string;
    githubLogin?: string;
    sessionId?: string;
    host?: string;
}): Record<string, string> | undefined => {
    const named = {
        ...(channel?.platform && {BLONG_CHANNEL_PLATFORM: channel.platform}),
        ...(channel?.account && {BLONG_CHANNEL_ACCOUNT: channel.account}),
        ...(channel?.conversationId && {BLONG_CHANNEL_ID: channel.conversationId}),
        ...(channel?.channelName && {BLONG_CHANNEL_NAME: channel.channelName}),
        ...(channel?.bindingKind === 'workflow' &&
            channel.bindingKey && {BLONG_CHANNEL_WORKFLOW: channel.bindingKey}),
        // The account the work is done as, which a published plan claims its issue under — the
        // deployment names it, and the `gh` token's owner is not always the same person.
        ...(channel?.githubLogin && {BLONG_GITHUB_LOGIN: channel.githubLogin}),
        // The session this command runs for, so what it publishes can be linked back to the
        // transcript it is running in (`agent.session.link`).
        ...(channel?.sessionId && {BLONG_SESSION_ID: channel.sessionId}),
    };
    // The worker the session belongs to, outside the channel's own names: a ticket session has no
    // conversation and still has to say which host may work it (`@@D-1236`).
    const host = channel?.host?.trim();
    const env = {...named, ...(host && host !== '' && {BLONG_HOST: host})};
    return Object.keys(env).length > 0 ? env : undefined;
};

/** The fixed actor id a seed writes as (`@@D-1153`). */
export const MIGRATION_ACTOR_ID = '7f9c2a10-1b2c-4d3e-8f40-5a6b7c8d9e0f';

export default {
    handler,
    handlerGroup,
    library,
    validation,
    api,
    realm,
    server,
    browser,
    adapter,
    orchestrator,
    fixture,
    kind,
};
