/**
 * plan.ts — the deployment model and the pure planner that derives it from a
 * view of the loaded registry.
 *
 * This module is deliberately NOT inside a layer folder: the framework scans
 * layer folders for handlers, and a plain module there is reported as "generic
 * source code in a handler group folder". It carries no framework import, so it
 * can be unit-tested directly and reused by both the `k8s` port and the
 * `kustomize.plan.find` handler.
 */
import {type IApiDocEntry, sortApiDocEntries} from '@feasibleone/blong-fn/apiDocs';
import {posix} from 'node:path';
import {
    type IBackingService,
    type IBackingServiceRequest,
    type IServiceConfig,
    type IServiceDescriptor,
    loadServiceCatalog,
    resolveBackingServices,
} from './services.ts';

/**
 * How the suite is split into processes.
 *
 * Four names, and a name the planner does not know is refused rather than folded into `monolith`:
 * `namespace` is one process per orchestrator namespace, `realm` (the default) one per realm,
 * `group` takes the explicit `groups` map, and `monolith` puts everything in one process. The
 * `layer` and `custom` spellings that used to sit here are gone: layer granularity is what a
 * `group` entry's `<realm>.<layer>` selectors express, and `custom` was that same map under a
 * second name (Phase 15 C).
 */
export type DeploymentProfile = 'namespace' | 'realm' | 'group' | 'monolith';

/**
 * How a realm takes part in a deployment.
 *
 * A **service** realm becomes a process of its own and owns the namespaces its orchestrators answer
 * for; a **companion** is carried by every process — a library realm whose private API has to be
 * reachable in-process, or infrastructure every microservice repeats (the DB adapter and subject
 * orchestrator pair) — and owns none, so it publishes no Service; **both** is a companion that also
 * owns a process, which is how an in-process library realm offers a public API of its own;
 * **attached** is carried by the process that carries the realm it names (`k8sRealmAttachedTo`,
 * `core` when it names none) and owns none, which is how a small read API that belongs beside the
 * library realms reaches a Service without a process of its own (@@D-833); **none** is not
 * deployed at all (a dev-only utility realm, the deployment realm itself).
 *
 * Declared by the realm in its own `activation.k8s` block, so a component keeps saying how it
 * deploys, with a suite-config override for realms that do not declare one yet.
 */
export type RealmRole = 'service' | 'companion' | 'both' | 'attached' | 'none';

/**
 * The realm an attached realm rides with when it names none.
 *
 * `core` because it is the process every suite has and the one that already carries the library
 * realms, so a realm that says only that it is attached lands where its readers already are
 * (@@D-833).
 */
export const DEFAULT_ATTACHED_TO = 'core';

/** How the artifact the processes run from is stored and shared. */
export type SuiteVolumeBackend = 'shared' | 'nodeLocal';

/** A handler group as the framework's `registry.describe()` reports it. */
export interface IRegistryGroup {
    /** Registry id, `<realm>.<folder>`. */
    name: string;
    handlerCount: number;
    /** Layer folder the group lives in (`adapter`, `orchestrator`, `meta`, ...). */
    layer?: string;
    /** Path of the group folder or file, relative to the working directory. */
    path?: string;
}

/** One container port a component contributes through `activation.k8s`. */
export interface IComponentPort {
    name: string;
    port: number;
    containerPort?: number;
    protocol?: string;
}

/** One ingress path a component contributes (a webhook endpoint, typically). */
export interface IComponentIngress {
    name: string;
    path: string;
    host?: string;
    pathType?: 'Prefix' | 'Exact' | 'ImplementationSpecific';
    /** Defaults to the Service answering the port's namespace, then to the contributing realm's. */
    serviceName?: string;
    /** Defaults to 8080. */
    servicePort?: number;
    tls?: {secretName?: string};
    /**
     * Served on the host of the portal that fronts the process answering the port's namespace,
     * rather than on a host the tenant names (`@@D-870`).
     *
     * The bytes a page fetches need it, because the browser sends the scope cookie only to the
     * origin that issued it; a webhook does not, because a portal's host carries the portal's
     * authentication and a machine has no browser login to give.
     */
    sameOrigin?: boolean;
    /**
     * Ingress-controller annotations for the host the path lands on — the issuer that signs its
     * certificate, typically (`@@D-799`). Ingress annotations are the host's, so a contribution that
     * declares none inherits whatever another entry on that host declared.
     */
    annotations?: Record<string, string>;
}

/**
 * The Kubernetes contribution a component declares in its `activation.k8s`
 * block. The framework already merges activation config per active intent, so a
 * realm or adapter contributes by co-locating these keys in its layer file —
 * there is no separate descriptor to keep in step.
 */
/**
 * A kustomize generator entry: a Secret or a ConfigMap built when the tree is rendered.
 *
 * Values may be literals, but the form worth using names a file the suite owns — `envs` for a
 * secret, `files` for an asset tree — so the tree carries a reference rather than a credential.
 * That is the whole reason kustomize has generators instead of plain objects, and it is why this
 * realm emits an entry rather than the resolved Secret.
 */
export interface IGeneratorEntry {
    name: string;
    literals?: {key: string; value: string}[];
    /** Files of `KEY=value` lines, relative to the folder the entry is written into. */
    envs?: string[];
    /** Files or globs, relative to the folder the entry is written into. */
    files?: string[];
}

/** A volume a realm owns, and where that realm's own process should see it. */
export interface IComponentVolume {
    name: string;
    size: string;
    /** Where the contributing realm's process mounts it. */
    mountPath: string;
    accessMode?: string;
    storageClassName?: string;
}

/**
 * A collection in configuration, keyed by the name each entry already carries.
 *
 * A map rather than a list, because a list cannot be merged: the keys of one declaration are what the
 * other can add beside or override a field of, without either knowing the other exists — and a name
 * declared twice is one entry rather than two objects of one name that the tree cannot both write.
 * The key is the entry's own name, which is what the generated object is called and what a collision
 * would be, so there is no second spelling of it to keep in step.
 *
 * A key is what this needs, so the collections that have none stay lists: see `k8sEnv` and
 * `k8sManifests`.
 */
export type NamedMap<T extends {name: string}> = Record<string, Omit<T, 'name'>>;

export interface IComponentK8sConfig {
    k8sReplicas?: number;
    k8sResources?: {
        requests?: Record<string, string>;
        limits?: Record<string, string>;
    };
    /** Ports the process opens, by port name: two realms naming one port is one port. */
    k8sPorts?: NamedMap<IComponentPort>;
    /** Ingress rules, by rule name, which is the name of the generated Ingress. */
    k8sIngresses?: NamedMap<IComponentIngress>;
    /**
     * Environment variables, as a list — deliberately.
     *
     * Their order is the configuration's, which is what a reader expects of a block of settings, and
     * two variables of one container cannot share a name, so there is no collision a map would
     * resolve.
     */
    /**
     * Environment for the realm's own process. A variable is either a value or a reference — a
     * Secret key, a field — because a deployment that ships the credential in the tree is a
     * deployment that commits it;
     */
    k8sEnv?: {name: string; value?: string; valueFrom?: Record<string, unknown>}[];
    /**
     * Raw extra manifests, as a list — deliberately.
     *
     * An object's identity is its `kind` and the `name` inside it, so a key would be a second
     * spelling of one of them, and merging two entries under one key could combine two kinds.
     */
    k8sManifests?: Record<string, unknown>[];
    /** Secrets the realm declares, emitted as generator entries rather than as literals. */
    k8sSecrets?: NamedMap<IGeneratorEntry>;
    /** Static files the realm serves, emitted as ConfigMap generators. */
    k8sAssets?: NamedMap<IGeneratorEntry>;
    /** Volumes the realm owns; its own process mounts them. */
    k8sVolumes?: NamedMap<IComponentVolume>;
}

/** An attached port (adapter/orchestrator) and the namespace it answers for. */
export interface IRegistryPort {
    id: string;
    namespace?: string | string[];
    /** The component kind (`dispatch` for an orchestrator, `knex`/`k8s` for an adapter). */
    type?: string;
    /** The database its connection names, for the adapters that carry one: the plan's schema list. */
    database?: string;
    /** The component's `activation.k8s` contribution, if it declared one. */
    k8s?: IComponentK8sConfig;
}

/** One layer folder the loader discovered in a realm. */
export interface IRegistryLayer {
    realm: string;
    layer: string;
    /** Whether the layer was loaded in the process that produced this view. */
    loaded: boolean;
    /** The intents the layer's activation names, for a well-known folder (`WELL_KNOWN_LAYERS`). */
    declared: string[];
    /** How the loader came to the folder: `discovered`, an explicit child, a framework realm, … */
    origin: string;
}

/** The framework-facing part of `IRegistry` this module reads. */
export interface IDescribeCapable {
    describe?: () => {
        realms?: string[];
        ports?: string[];
        groups?: {name: string; handlerCount: number}[];
        folders?: {group: string; realm: string; dir: string}[];
        files?: {group: string; realm: string; file: string}[];
        layerFiles?: unknown[];
        /** What each realm declares about itself, keyed by realm name — where `k8sRealmRole` lives. */
        realmConfig?: Record<string, unknown>;
        /** The package the loaded suite is, read by the loader from the entry's manifest. */
        pkg?: {name?: string; version?: string};
        /** Each loaded realm's own package, keyed by realm name (`@@D-1313`). */
        realmPkg?: Record<string, {name?: string; version?: string}>;
        /** The loader's discovery ledger: one entry per layer folder it saw. */
        discovery?: {layers?: unknown[]};
    };
    getPort?: (id: string) =>
        | {
              config?: {
                  namespace?: string | string[];
                  type?: string;
              } & Partial<IComponentK8sConfig>;
          }
        | undefined;
}

/** The registry reduced to what the planner needs, and nothing framework-specific. */
export interface IRegistryView {
    realms: string[];
    groups: IRegistryGroup[];
    ports: IRegistryPort[];
    /**
     * The layer folders the loader discovered, one per realm and folder.
     *
     * Read for the layers that own no handler group: a `lukaot` vocabulary, an `error` map, and an
     * adapter whose port is a single file at the layer root (the `srv` realm's `adapter/db.ts`).
     * They are layers of the realm and a released process needs them, but `groups` never names
     * them — and since the loader skips a layer folder its config does not carry, an unnamed one
     * vanished from every deployment (`@@F-1048`).
     */
    layers?: IRegistryLayer[];
    /** What each realm is in a deployment, when it declared a role. */
    roles: Record<string, RealmRole>;
    /**
     * The realm each `attached` realm rides with, by realm name.
     *
     * Absent for every realm that is not attached, and for one that attached itself to the default:
     * the realm's own `k8sRealmAttachedTo`, read where the role is read (@@D-833).
     */
    attachedTo?: Record<string, string>;
    /**
     * What each realm says it needs from the rest of the suite, by realm name.
     *
     * A realm names the realms it calls (`k8sNeeds`), which is the half a realm can answer — the
     * consumer knows its own dependency, and the store does not see who will use it. A companion some
     * realm names is carried by the processes of the realms that named it; one nothing names keeps the
     * answer it always had, every process (`@@D-871`).
     */
    needs?: Record<string, string[]>;
    /** The package the loaded suite is: the source of its version when the config names none. */
    pkg?: {name?: string; version?: string};
    /** Each loaded realm's own package, keyed by realm name (`@@D-1313`). */
    realmPkg?: Record<string, {name?: string; version?: string}>;
}

/** One process in the plan (a Kubernetes Deployment). */
export interface IDeployment {
    name: string;
    realms: string[];
    /** `<realm>.<layer>` pairs activated in this process. */
    layers: string[];
    /** Orchestrator namespaces this process answers for. */
    namespaces: string[];
    replicas: number;
    /** Merged from the realms' `activation.k8s` contributions. */
    resources?: {
        requests?: Record<string, string>;
        limits?: Record<string, string>;
    };
    ports?: IComponentPort[];
    env?: {name: string; value?: string; valueFrom?: Record<string, unknown>}[];
    /** Volumes this process mounts, contributed by the realms it serves. */
    volumes?: IComponentVolume[];
}

/**
 * What a generated process gets when no realm asks for more.
 *
 * A container with no `resources` is BestEffort to the scheduler: the first to be evicted under
 * pressure, and free to take a node's memory with it before anything notices. The plan therefore
 * carries this default rather than leaving the field empty, and a realm that knows better says so
 * with `k8sResources` — the contribution is merged over it.
 *
 * Both a request and a limit are named for both resources, because a cluster that enforces limits
 * refuses a container that has none. The CPU limit is a ceiling rather than a throttle: one core is
 * what a single replica of these processes has work for, it stops one replica from taking a whole
 * node with a busy loop, and a burst still fits inside it.
 */
export const DEFAULT_RESOURCES: NonNullable<IDeployment['resources']> = {
    requests: {cpu: '50m', memory: '128Mi'},
    limits: {cpu: '1', memory: '512Mi'},
};

/** A Kubernetes Service generated for an orchestrator namespace. */
export interface IService {
    /** Abstract name the suite resolves (the orchestrator namespace). */
    name: string;
    namespace: string;
    deployment: string;
    /**
     * The ports this Service publishes beyond `rpc` and `http` — the ones the realm behind it
     * contributed (`@@F-801`).
     *
     * A port set is a fact about the *process*, and every Service of one process points at the same
     * pods, so reading them off the Deployment published all of them everywhere: in a monolith the
     * `login` Service advertised the chat webhooks and the log receiver's UDP port, because those
     * are the same pod's. What a Service is *for* is the realm it is named after, so the ports travel
     * with that realm and a foreign one no longer rides along. The process's own Service — the
     * address an Ingress reaches a webhook through — keeps the whole set, which is why an absent key
     * means "the deployment's ports" and an empty list means "this realm contributes none".
     */
    ports?: IComponentPort[];
}

/** A third-party service the suite refers to by an abstract name. */
export interface IExternalService {
    name: string;
    externalName: string;
    ports?: {name?: string; port: number}[];
}

/**
 * Turn the declared map into the list the generator renders, refusing a shape it cannot mean.
 *
 * The declaration is a **map keyed by the abstract name** the suite resolves (`db` →
 * `mysql.…svc.cluster.local`), in the suite's config and in the CR alike, and the alias is what
 * names the generated Service. A CR is data from outside this process, so the shape is checked
 * rather than assumed: an entry the plan cannot name produced a Service called `0` with no
 * `externalName` — written from a stale CR that still carried the list form — and the apply failed
 * with `Missing key value for ?key?`, naming neither the field nor the CR (@@F-404). Refusing here
 * fails the generation instead, where the message can say what is wrong.
 */
export const resolveExternalServices = (
    request: IExternalServiceMap | undefined | unknown,
): IExternalService[] => {
    if (request === undefined || request === null) return [];
    if (Array.isArray(request)) {
        throw new Error(
            'externalServices is a list, but it is a map keyed by the name the suite resolves ' +
                '(an older CR carried the list form) — rewrite it as {"<name>": {"externalName": …}}',
        );
    }
    if (typeof request !== 'object') {
        throw new Error(
            `externalServices is a ${typeof request}, but it is a map keyed by the name the suite resolves`,
        );
    }
    return Object.entries(request as IExternalServiceMap).map(([name, service]) => {
        const entry = service as IExternalService | undefined;
        if (!name) {
            throw new Error(
                'an external service declares no name: the key of externalServices is the name the ' +
                    'suite resolves, and it names the generated Service',
            );
        }
        if (!entry?.externalName) {
            throw new Error(
                `the external service "${name}" declares no externalName, so the Service that would ` +
                    'carry the suite to it addresses nothing',
            );
        }
        // `Object.assign` rather than `{name, ...entry}`: TypeScript refuses a literal that declares a
        // property the spread also carries, and the entry's own name is the one that has to win (an
        // explicit `name: x` in the entry used to overwrite the derived one silently).
        return Object.assign({name}, entry);
    });
};

/**
 * Merge declarations of one collection, later over earlier, by the name each entry carries.
 *
 * The `deepMerge` the deployment's resources already use, so a declaration that names an entry an
 * earlier one carried adds to it rather than replacing it, and the order the declarations are read
 * in decides what wins: the suite's own config first, then each realm's contribution over it.
 */
const mergeNamed = <T extends {name: string}>(
    declarations: (NamedMap<T> | undefined)[],
): NamedMap<T> =>
    declarations.reduce<NamedMap<T>>(
        // An absent declaration is skipped rather than replaced with `{}`: `deepMerge` answers a patch
        // that is not an object with the patch itself, so merging an empty object over a malformed
        // declaration would *erase* it and the resolver below would never see what was declared.
        (merged, declaration) =>
            declaration === undefined ? merged : (deepMerge(merged, declaration) as NamedMap<T>),
        {},
    );

/**
 * A contributed port name as Kubernetes accepts it.
 *
 * A container port and a Service port are both an IANA service name: at most fifteen characters,
 * lower case alphanumerics and `-`, starting and ending with one. The map keys a component writes are
 * camelCase by the repository's convention (`chatSlack`), so the translation happens once, in the
 * plan, where the container and the Service both read it (`@@D-798`).
 */
export const k8sPortName = (name: string): string => {
    const kebab = name
        .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
    return kebab.slice(0, 15).replace(/-$/, '');
};

/**
 * A claim's name as the API server accepts it: an RFC 1123 subdomain.
 *
 * The key of `k8sVolumes` is the claim's name, and a claim is a cluster object rather than a
 * container-local label, so the rules are the strict ones: lower-case alphanumerics, `-` and `.`,
 * starting and ending with an alphanumeric, at most 253 characters. A repository that writes its
 * configuration keys in camelCase therefore has to spell this one out — `blobStorage` reached the
 * composer, and the install stopped with `PersistentVolumeClaim "blobStorage" is invalid: … a
 * lowercase RFC 1123 subdomain must consist of lower case alphanumeric characters` after the suite
 * had already been built (`@@D-868`).
 */
export const k8sVolumeNameCheck = (name: string): void => {
    const valid =
        name.length <= 253 &&
        /^[a-z0-9]([-a-z0-9]*[a-z0-9])?(\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*$/.test(name);
    if (valid) return;
    throw new Error(
        `k8sVolumes entry "${name}" is not a name a cluster accepts: the key is the claim's name, ` +
            'and a claim is an RFC 1123 subdomain — lower-case alphanumerics, `-` and `.`, starting ' +
            'and ending with an alphanumeric. Write `blob-storage`, not `blobStorage`',
    );
};

/**
 * Turn a declared map into the list the generator renders, refusing a shape it cannot mean.
 *
 * The counterpart of `resolveExternalServices` for the collections a name identifies on its own. Both
 * a CR and a config file are data this process *reads* rather than code it wrote, so the shape is
 * checked where it is read: a declaration that still carries the list form otherwise reaches the tree
 * and fails at the composer, with a message naming neither the field nor the entry (@@F-404).
 */
export const resolveNamedEntries = <T extends {name: string}>(
    declaration: NamedMap<T> | unknown,
    what: string,
): T[] => {
    if (declaration === undefined || declaration === null) return [];
    if (Array.isArray(declaration)) {
        throw new Error(
            `${what} is a list, but it is a map keyed by the name of each entry — rewrite it as ` +
                '{"<name>": {…}}',
        );
    }
    if (typeof declaration !== 'object') {
        throw new Error(
            `${what} is a ${typeof declaration}, but it is a map keyed by the name of each entry`,
        );
    }
    return Object.entries(declaration as NamedMap<T>).map(([name, entry]) => {
        if (!name) {
            throw new Error(
                `${what} declares an entry whose key is empty: the key of the map is the name of ` +
                    'the object it generates',
            );
        }
        if (!entry || typeof entry !== 'object') {
            throw new Error(`${what} declares "${name}" as a ${typeof entry}, not as its fields`);
        }
        // `Object.assign` rather than a spread, so an entry that spells its own name keeps it and the
        // key cannot disagree with it silently — the same reason `resolveExternalServices` reads its
        // entries this way.
        return Object.assign({name}, entry) as T;
    });
};

/**
 * External services as they are *declared*: by alias, without spelling the name twice.
 *
 * A collection in configuration is a map rather than an array, because an array cannot be merged:
 * with two sources — the suite's own config and the tenant's CR — an entry added by one has no key
 * for the other to leave alone, and the merge this plan runs (`deepMerge`) would combine the two by
 * position, which silently pairs the wrong fields. The alias is the abstract name the suite resolves,
 * so it is also what the generated `ExternalName` Service is called and what an error quotes.
 */
export type IExternalServiceMap = Record<string, Omit<IExternalService, 'name'>>;

/**
 * What a tenant may say about one ingress a realm contributed.
 *
 * A contribution owns the *path* and the process behind it — that is the realm's knowledge — while
 * the address is a DNS record and a certificate somebody owns, which is why a host is configuration
 * rather than a value in a source tree. A portal's address travels this way already; a webhook's had
 * nowhere to go, so a suite that wanted one had to commit it (`@@D-800`).
 */
export interface IIngressOverride {
    host?: string;
    path?: string;
    pathType?: 'Prefix' | 'Exact' | 'ImplementationSpecific';
    servicePort?: number;
    tls?: {secretName?: string};
    /** The host's annotations, merged over the contribution's by key (the issuer, typically). */
    annotations?: Record<string, string>;
}

/** The overrides a declaration carries, keyed by the name the contribution uses. */
export type IIngressOverrideMap = Record<string, IIngressOverride>;

/** A resolved ingress rule (a component contribution bound to a Service). */
export interface IIngress {
    name: string;
    namespace: string;
    host?: string;
    path: string;
    pathType: string;
    serviceName: string;
    servicePort: number;
    tls?: {secretName?: string};
    annotations?: Record<string, string>;
    /** Served on the portal's own host, so the Ingress it joins is the page's (`@@D-870`). */
    sameOrigin?: boolean;
}

/** Where the deployer fetches the suite artifact from (Phase 6). */
export interface ISuiteArtifact {
    /** `url` is the cluster path (GitHub release zip); `path` is the local dev path. */
    source: 'url' | 'path';
    url?: string;
    path?: string;
    /**
     * sha256 of the published archive, when the publisher computed one.
     *
     * The identity of the artifact, and the reason a volume can be new under an unchanged version: two
     * deploys that ship different files are two artifacts, and only something taken from the artifact
     * can tell them apart (@@D-469). A publisher has it for free — the runbook hashes the zip it just
     * wrote — while an artifact nobody hashed names {@link deployedAt} instead.
     */
    digest?: string;
    /**
     * When this deploy was stamped, for an artifact nobody hashed.
     *
     * An input rather than a reading of the clock: the operator regenerates the tree on every reconcile
     * pass, so a value taken *then* would mint a new volume and a new attempt every pass (@@D-469). Eight
     * characters of it name the volume, hashed when the stamp is not itself hex.
     */
    deployedAt?: string;
}

/**
 * A published entry point: an address and the process behind it — portals are a map keyed by alias,
 * with auth delegated to the cluster.
 */
/**
 * The ingress-level authentication a host may sit behind.
 *
 * The realm writes the controller's own annotations rather than a login page (see
 * `portalAuthAnnotations` in `generator.ts`): basic auth from a Secret, or delegation to an oauth2
 * proxy. Shared by a portal and by the operator's own address, because both are a page a human opens
 * and both are the cluster's to authenticate.
 */
export type IPortalAuth = {type: 'basic'; secretName?: string} | {type: 'oauth2'; authUrl?: string};

export interface ISuitePortalRequest {
    /**
     * The realm whose own process answers beside the portal: `/documentation`, the one public page a
     * gateway serves.
     *
     * It no longer decides who serves the browser bundle — that is the asset server's work, and it
     * is deployed whether or not a realm is named. Omitted is ordinary now: a suite with a UI whose
     * documentation nothing needs names no realm at all, and a suite of several processes that omits
     * it gets a portal with the asset paths only (the tree refuses to guess which process should
     * catch the rest).
     */
    realm?: string;
    /** The DNS name it answers on. Omitted means every host, of which a namespace may have one. */
    host?: string;
    /** Path prefix the portal answers on (default `/`). */
    path?: string;
    auth?: IPortalAuth;
    /** Certificate for the host; which issuer signs it is the cluster's decision. */
    tls?: {secretName?: string};
    /** Ingress-controller annotations for the host, merged with the auth ones. */
    annotations?: Record<string, string>;
}

/** A portal with its process resolved, which is what the generator renders. */
export interface ISuitePortal extends ISuitePortalRequest {
    /** The deployment behind it. The portal's own name, and its Service's, is the map key. */
    deployment: string;
}

/** The portals a suite or a CR declares, by alias. */
export type ISuitePortalMap = Record<string, ISuitePortalRequest>;

/** The portals a plan carries: the same map, each entry naming the process behind it. */
export type IResolvedPortalMap = Record<string, ISuitePortal>;

/**
 * Where an artifact is mounted in every container that reads it.
 *
 * Absolute, and the same for the processes and for the asset server: an entry or a bundle path is
 * resolved against this path, and a relative one would be resolved against the framework's own
 * directory rather than the working one.
 */
export const SUITE_MOUNT = '/opt/deploy/suite';

/** Where the artifact's entry point sits inside the mounted volume when a suite names none. */
export const DEFAULT_SUITE_ENTRY = `${SUITE_MOUNT}/index.ts`;

/** The prefix a browser build answers under (`core/blong-browser/src/vite.ts` sets the same). */
export const ASSET_DEFAULT_BASE = '/s/';

/** The name of the process that serves a suite's browser bundle. */
export const ASSET_DEPLOYMENT = 'assets';

/** The Service the portal's static paths point at, named after the process and its port. */
export const ASSET_SERVICE = 'assets-http';

/** The ConfigMap the deployment's header and cache policy travels in. */
export const ASSET_CONFIG_MAP = 'assets-config';

/** Where the ConfigMap is mounted, and the file the server reads it from. */
export const ASSET_CONFIG_DIR = '/etc/blong-asset';

/** The CLI inside the framework image, which is what a generated Deployment runs. */
export const ASSET_BIN = '/opt/blong/common/deploy/core/blong-asset/bin/blongAsset.ts';

/**
 * The framework entry point inside the image — the script its `ENTRYPOINT` runs
 * (`core/blong-gogo/docker/blong-gogo.Dockerfile`), which a watched Deployment names after
 * `--watch`.
 */
/** The framework package inside the image; `fs.roots.gogo` defaults to this same directory. */
export const FRAMEWORK_PACKAGE = '/opt/blong/common/deploy/core/blong-gogo';
export const FRAMEWORK_BIN = `${FRAMEWORK_PACKAGE}/bin/blong.ts`;

/**
 * The Content-Security-Policy a suite may shape.
 *
 * The defaults live in the package that writes the header (`core/blong-asset`), and this is the
 * subset a suite owning the build is in a position to know: a hash for a block the bundle injects,
 * a host its API is reached on, and the two directives a page with a framework occasionally has to
 * loosen.
 */
export interface IAssetServerCsp {
    disabled?: boolean;
    scriptHashes?: string[];
    styleHashes?: string[];
    directives?: Record<string, string | string[]>;
    reportUri?: string;
    upgradeInsecureRequests?: boolean;
}

/** How long a response may be cached, as the suite's build names its files. */
export interface IAssetServerCache {
    html?: string;
    immutable?: string;
    asset?: string;
    immutablePattern?: string;
}

/**
 * A suite's own statement about its bundle: where the build put it, and what it may load.
 *
 * `enabled` is resolved rather than required: a suite that publishes a portal publishes a bundle, so
 * a portal turns the server on, and a suite that has no browser build (or wants the built-in
 * development serve to answer) says `enabled: false`.
 */
export interface IAssetServerRequest {
    enabled?: boolean;
    /** The build output inside the artifact; default `<the entry's directory>/dist`. */
    root?: string;
    /** The prefix it answers under; default `/s/`. */
    base?: string;
    /** An image of its own, when the deployment does not use the framework image. */
    image?: string;
    replicas?: number;
    resources?: {requests?: Record<string, string>; limits?: Record<string, string>};
    /** Literal header overrides, the last word over the built-in set. */
    headers?: Record<string, string>;
    csp?: IAssetServerCsp;
    cache?: IAssetServerCache;
    /** Origins allowed to read the bundle; none by default. */
    corsOrigins?: string[];
    /** HSTS; sent only over TLS, and `false` turns it off. */
    hsts?: {maxAge?: number; includeSubDomains?: boolean; preload?: boolean} | false;
    referrerPolicy?: string;
    frameOptions?: string;
    /** Serve the package's own `favicon.ico` and `robots.txt` when the bundle has none. */
    builtIns?: boolean;
}

/** The asset server as the tree renders it: the request resolved against the suite. */
export interface IAssetServerPlan extends IAssetServerRequest {
    deployment: string;
    serviceName: string;
    root: string;
    base: string;
}

/**
 * What a deployment decides about one realm it loads.
 *
 * A realm already says what it *can* be (`k8sRealmRole`: a process of its own, carried by others, or
 * both), which is a property of the code. Whether a given deployment runs it is the deployment's
 * decision, and this is where it is taken — a suite that names a realm for its whole fleet still
 * has the option of leaving it out of one tree, without editing the realm's own declaration or
 * knowing what a role is called (@@D-951).
 */
export interface IRealmSwitch {
    /**
     * Deploy the realm (`true`, the default) or leave it out (`false`).
     *
     * `false` is a realm that reaches no process and publishes nothing: the layer flags its
     * deployments would carry are gone with the deployments, and so is the Service its namespace or
     * its ports would have made. `true` gives it the role it declares; a realm whose own declaration
     * says `none` — one that only ever runs inside its host — becomes a process of its own, because
     * a deployment that asks for a realm is asking for the process that serves it.
     */
    enabled?: boolean;
}

/** The realms one deployment decides about, by realm name. */
export type IRealmSwitchMap = Record<string, IRealmSwitch>;

/** The versioned artifact volume (see the SuiteVolume abstraction in Phase 6). */
export interface ISuiteVolume {
    backend: SuiteVolumeBackend;
    storageClassName?: string;
    /** How many suite versions are retained on disk. */
    retention: number;
    /**
     * How many deploy attempts (the seed and migration Jobs) are retained.
     *
     * A second number rather than the one above, because the two are unrelated quantities: a volume is
     * disk on every node, an attempt is one Job (@@D-471).
     */
    attemptRetention: number;
    /** Opt-in RWX provider the installer generates so `shared` becomes available. */
    rwxProvider?: 'openebs';
    /** The remote manifest the generated RWX storage is built from. */
    rwxManifest?: string;
    /** Where the deployer fetches the suite artifact from. */
    artifact?: ISuiteArtifact;
}

/** What a suite asks for; `auto` lets the installer pick the backend. */
export interface ISuiteVolumeRequest extends Omit<Partial<ISuiteVolume>, 'backend'> {
    backend?: SuiteVolumeBackend | 'auto';
}

/** What the suite asks for on behalf of its own operator (Phase 10). */
export interface ISuiteOperatorRequest {
    replicas?: number;
    /** Overrides the framework image the operator runs from. */
    image?: string;
    /** Seconds between reconcile passes. 0 means the Deployment starts no loop. */
    intervalSeconds?: number;
    /** The address the deployment read API answers on (@@D-523). */
    ingress?: IOperatorIngress;
}

/**
 * The operator's own address.
 *
 * The operator publishes the deployment read API, one per cluster in the namespace it was installed
 * into — and a suite's portal can never front it, because an Ingress backend has to be a Service in
 * the Ingress's own namespace and a selector is namespace-local (@@T-258). So the address is the
 * *installer's* to declare: it sits beside `install` and `operator` in the operator's own config, and
 * a suite (or a CR) never carries one, because the deployment page is the operator's alone (@@D-523).
 */
export interface IOperatorIngress {
    host: string;
    /** Path prefix the API answers on (default `/`). */
    path?: string;
    /** Certificate for the host; which issuer signs it is the cluster's decision. */
    tls?: {secretName?: string};
    /** Ingress-controller annotations for the host, merged with the auth ones. */
    annotations?: Record<string, string>;
    auth?: IPortalAuth;
}

/** The operator as the install tree carries it. */
export interface ISuiteOperator {
    replicas: number;
    image?: string;
    intervalSeconds: number;
    ingress?: IOperatorIngress;
}

/**
 * How this process runs the operator's loop.
 *
 * Absent or zero means no loop: the port then serves the read API and the one-shot `k8s` intent,
 * which is what a developer machine wants and what a UI process wants. The generated operator
 * Deployment turns it on through the environment, because the container's command line belongs to
 * the image (see `operator.ts` for the variable names).
 */
export interface IControllerConfig {
    intervalSeconds?: number;
    /** Where each pass takes its plan from. A CR is what an operator is meant to reconcile. */
    from?: 'registry' | 'cr';
    /** Whether a pass may change anything, or only report the difference it would make. */
    apply?: boolean;
    /**
     * Whether a pass may also remove what the declaration stopped naming.
     *
     * Separate from `apply` because a converge and a removal are different intentions, and the
     * second one cannot be walked back. What it removes is scoped to the suite's namespace, so a
     * generated service in a namespace of its own is reported rather than deleted (@@D-461).
     */
    prune?: boolean;
    /**
     * Whether the loop follows the CRD with a watch instead of only on the interval.
     *
     * On for a CR pass, which is the default a CR-driven controller wants: waiting out the interval
     * for a change someone just applied is the wrong answer, and the watch re-lists every thirty
     * seconds, so it resyncs as well as reacts. The watch itself runs in `kustomize.watch.run`,
     * because a stream does not survive the deploy port's request path (@@T-225 @@T-227); `false` turns
     * it off and leaves the interval as the only trigger.
     */
    watch?: boolean;
}

/**
 * Node's own settings for the processes a deployment starts.
 *
 * An object rather than a bare boolean so later flags — `--watch-path`, a memory ceiling — sit
 * beside `watch` instead of becoming another top-level field (`@@D-1246`).
 */
export interface INodeOptions {
    /** Start each process under node's `--watch` supervisor (default false). */
    watch?: boolean;
}

/** How Prometheus finds this deployment's processes. */
export interface IPrometheusOptions {
    /**
     * Write the `prometheus.io/*` scrape annotations onto every process Deployment (default true);
     * `false` omits them (`@@D-1461`).
     */
    scrape?: boolean;
}

export interface IDeploymentPlan {
    suite: {
        name: string;
        version?: string;
        namespace: string;
        frameworkImage: string;
        minFrameworkVersion?: string;
        /** Where the artifact's entry point sits inside the mounted volume. */
        entry?: string;
        /** The intents each deployed process runs with. */
        intents?: string[];
        /**
         * The suite keeps state in a database, so the tree owes it a migration step before the
         * processes roll (detected from the loaded registry, not from a config flag).
         */
        database?: boolean;
    };
    profile: DeploymentProfile;
    deployments: IDeployment[];
    services: IService[];
    externalServices: IExternalService[];
    /**
     * The third-party services this deployment brings with it (Phase 15 I).
     *
     * Resolved from the adapter kinds its processes activate and filtered by the deployment's own
     * opt-in (`services.ts`): each entry names a descriptor under `services/` and carries the values
     * its base is given. The alias that keeps a realm's config working — `mysql`, not a host — is
     * published beside the workload when it is generated.
     */
    backingServices: IBackingService[];
    /**
     * What the deployment asked for about those services, as it asked.
     *
     * The request rather than the resolved set, for the reason the portals travel the same way: the
     * operator regenerates the tree from the CR, and a service a deployment did not opt in has to stay
     * out across that pass — which only a field on the declaration can say.
     */
    backingServiceRequest: IBackingServiceRequest;
    ingresses: IIngress[];
    manifests: Record<string, unknown>[];
    /** Secret generator entries, from the config and from contributions alike. */
    secrets: IGeneratorEntry[];
    /** ConfigMap generator entries for the files a realm serves. */
    assets: IGeneratorEntry[];
    suiteVolume: ISuiteVolume;
    /**
     * The nodes the suite runs on, which is what a `nodeLocal` volume is filled per.
     *
     * Cluster state rather than configuration, and carried here because the tree cannot be written
     * without it: one fill Job per node is one directory per node (@@D-470). A plan that names none is a
     * plan whose tree would leave every process waiting for a directory nobody fills.
     */
    nodes: string[];
    /** Every published entry point, each resolved to the process behind it, by alias. */
    portal: IResolvedPortalMap;
    /**
     * The process that serves the browser bundle, when the suite publishes one.
     *
     * It is not in {@link deployments}: those are the realm processes, whose split follows the
     * registry, while this one serves files and belongs to the deployment rather than to any realm.
     */
    assetServer?: IAssetServerPlan;
    /** What the suite declared about it, as it declared it — the form a CR carries. */
    assetServerRequest?: IAssetServerRequest;
    /** What the deployment asked of node itself, as it asked (`@@D-1246`). */
    nodeRequest?: INodeOptions;
    /** Whether Prometheus scrapes the process Deployments (`@@D-1461`). */
    prometheus: {scrape: boolean};
    /** What the deployment asked about Prometheus, as it asked — the form a CR carries. */
    prometheusRequest?: IPrometheusOptions;
    /**
     * The realms this deployment switched on or off, as it asked.
     *
     * The declaration rather than a resolved list, because the roles it competes with are the
     * realms' own and reach the plan through the registry: what a tree did with a switch is visible
     * in {@link deployments}, and what a CR must keep is the switch.
     */
    realmsRequest?: IRealmSwitchMap;
    /** The realm's own operator: identity, permissions, and its Deployment. */
    operator: ISuiteOperator;
    /**
     * The API docs inventory the tree publishes in its `blong-api-docs` ConfigMap (`@@D-1313`).
     *
     * One row per namespace across every Deployment, carrying the realm the namespace is served
     * from, the Deployment that answers it, that realm's package version and the namespace's
     * documentation URL. Sorted by Deployment then namespace.
     */
    apiDocs?: IApiDocEntry[];
    /** Each loaded realm's own package, keyed by realm name (`@@D-1313`). */
    realmPkg?: Record<string, {name?: string; version?: string}>;
    /** When set, the tree carries the CRD and this suite's CR. */
    crd?: boolean;
    /** True when this plan is the operator's install tree rather than a suite's. */
    install: boolean;
}

/**
 * Where the node set of a `nodeLocal` deployment comes from.
 *
 * A `nodeLocal` volume is one directory per node (@@D-470), so a plan cannot be written without
 * knowing the nodes — and the process that plans is not always one that can see them. The `k8s`
 * generator asks the cluster; an operator that reconciles a pass a page triggered has to be *told*,
 * and so does a suite artifact read in a child process. Hence a source with the two shapes a caller
 * actually has: the names, when the installer knows them, or a selector, when the cluster does. The
 * list wins when both are named, because a person who listed them meant those.
 */
export interface INodeSource {
    /** The node names, when the caller knows them. */
    list?: string[];
    /** A label selector, answered by the cluster's own `node.find`. */
    selector?: string;
}

/**
 * The node list a source names, with the cluster asked only when it has to be.
 *
 * The finder is a parameter rather than a call: which handler answers it is the caller's business
 * (`kustomizeTreeGenerate` destructures it, a reconcile pass reaches it through the proxy), and a
 * test hands in its own.
 */
export const resolveNodes = async (
    source: INodeSource | undefined,
    find: (selector: string) => Promise<string[] | undefined>,
): Promise<string[] | undefined> => {
    if (source?.list?.length) return source.list;
    if (source?.selector) return find(source.selector);
    return undefined;
};

export interface IPlanOptions {
    suiteName: string;
    suiteVersion?: string;
    /** The nodes the suite runs on, when the caller can see the cluster (`nodeLocal` needs them). */
    nodes?: string[];
    /**
     * Where the nodes come from when the caller cannot see the cluster — a name list, or a label
     * selector to ask it with. Resolved by {@link resolveNodes} into `nodes` before a plan is built.
     */
    nodeSource?: INodeSource;
    namespace?: string;
    frameworkImage: string;
    minFrameworkVersion?: string;
    /**
     * Write the operator's own install tree instead of a suite's: the namespace it lives in, its
     * Deployment, its cluster-scoped rights and the CRD. One per cluster, applied once (Phase 15 A).
     */
    install?: boolean;
    /** Where the artifact's entry point sits inside the mounted volume (default
     * `./suite/index.ts`). */
    entry?: string;
    /**
     * The intents a deployed process runs with (default `['release']`). Without one the framework
     * would activate its own defaults — `dev`, `microservice` and `integration` — and every pod would
     * watch files and run integration tests. What a *deployment* may name here is the intents it is
     * configuration for (`release`, `debug`); the intents that describe how a developer runs a
     * realm are dropped by `deploymentIntents` in `generator.ts`, and `release` stays last because the
     * trailing name picks the rc file the tree mounts (@@D-428).
     */
    intents?: string[];
    /** Node options for every deployed process (`@@D-1246`). */
    node?: INodeOptions;
    /** Whether Prometheus scrapes the process Deployments (`@@D-1461`). */
    prometheus?: IPrometheusOptions;
    profile?: DeploymentProfile;
    /** `group` profile: deployment name → `<realm>.<layer>` selectors. */
    groups?: Record<string, string[]>;
    externalServices?: IExternalServiceMap;
    /**
     * Which third-party services this deployment brings, and what to override about them: `true` for
     * the service as the descriptor declares it, an object for one with values of its own, and `false`
     * (or an absent name) for a service an installation of the deployment's own provides (@@D-504).
     */
    services?: IServiceConfig;
    /** The namespace the generated workloads run in (default `blong-services`). */
    servicesNamespace?: string;
    /** The storage class a generated claim asks for, where the cluster has one to name. */
    storageClassName?: string;
    /** The catalog, when a caller has already read it; the realm's own is loaded otherwise. */
    catalog?: IServiceDescriptor[];
    suiteVolume?: ISuiteVolumeRequest;
    /** Every portal the suite publishes, by alias. Empty is ordinary: a realm-only suite has no UI. */
    portal?: ISuitePortalMap;
    /**
     * Addresses for the ingresses the realms contribute, by the name each contribution carries.
     *
     * A realm declares the path and the port; the address is the deployment's, so a tenant (or the rc
     * file of a local run) names the host, the certificate and the issuer here rather than the source
     * tree naming them (`@@D-800`).
     */
    ingresses?: IIngressOverrideMap;
    /** The process that serves the browser bundle, and the policy its headers carry. */
    assetServer?: IAssetServerRequest;
    /**
     * The realms this deployment switches on or off, by realm name.
     *
     * Silence is ordinary and means "as the realm declares itself". A name is refused when the suite
     * does not load that realm: a switch is a decision about something that is there, and one that
     * names nothing would leave a deployment believing it had turned a realm off (`@@D-951`).
     */
    realms?: IRealmSwitchMap;
    operator?: ISuiteOperatorRequest;
    /**
     * Secret generator entries for the whole suite, by name.
     *
     * A map, like `externalServices`: the suite's config and each realm's contribution are merged, so
     * a realm brings a Secret beside the suite's, and one naming an entry the suite already declared
     * adds to it instead of writing a second object of the same name.
     */
    secrets?: NamedMap<IGeneratorEntry>;
    /** ConfigMap generator entries for files the suite serves, by name as well. */
    assets?: NamedMap<IGeneratorEntry>;
    /** Emit the `BlongDeployment` CRD and a CR for this suite (Phase 11). */
    crd?: boolean;
}

/** Layers whose groups never become a process of their own. */
const NON_RUNTIME_LAYERS = new Set(['meta', 'error', 'test', 'api', 'init', 'sim']);

/**
 * Framework realms whose namespaces are plumbing, not application services.
 *
 * `adapter` is here because `core/blong-gogo`'s adapter realm now carries the chat ports' handler
 * groups, and a group is what makes a realm look deployable — yet its adapters are carried by
 * whichever realm instantiates them, and it cannot declare `k8sRealmRole: none` in its own config
 * because `k8s` there is the switch that enables the Kubernetes adapter (`@@D-680`).
 *
 * `blong` is deliberately **not** here any more: it used to be, which is why its layers reached no
 * process and its namespace was filtered out of the plan — the Observe pages were drawn and
 * unserved. It is an ordinary realm now, attached to the process that carries `core` (@@D-833).
 */
const INTERNAL_REALMS = new Set(['adapter']);

/** Port groups that exist only for tests. */
const INTERNAL_GROUPS = new Set(['testDispatch']);

/**
 * True when a port is an application orchestrator namespace worth a Service.
 *
 * Only a *dispatch* orchestrator owns a namespace another process calls. An
 * adapter that declares a namespace (the Kubernetes adapter's `cluster`, the
 * knex adapter's `db`) is a local handler group, not a service: publishing it
 * would put a Service in the tree for something nothing dials.
 */
const isApplicationPort = (port: IRegistryPort, view: IRegistryView): boolean => {
    const [realm, group] = port.id.split('.');
    if (!realm || !group) return false;
    if (port.type !== 'dispatch') return false;
    if (INTERNAL_REALMS.has(realm) || INTERNAL_GROUPS.has(group)) return false;
    return view.realms.includes(realm);
};

export const DEFAULT_PROFILE: DeploymentProfile = 'realm';
export const DEFAULT_RETENTION = 3;
/** Deploy attempts kept: a step that failed twice and then worked is still a story worth keeping. */
export const DEFAULT_ATTEMPT_RETENTION = 5;

/**
 * Resolve what the suite asked for into what will be generated.
 *
 * `auto` prefers `shared` when an RWX storage is named or an RWX provider is
 * configured to be generated, and otherwise stays on `nodeLocal` — the backend
 * that needs no storage class at all, which is what a bare cluster offers.
 */
export const resolveSuiteVolume = (request?: ISuiteVolumeRequest): ISuiteVolume => {
    const wantsShared = Boolean(request?.storageClassName || request?.rwxProvider);
    const backend =
        !request?.backend || request.backend === 'auto'
            ? wantsShared
                ? 'shared'
                : 'nodeLocal'
            : request.backend;
    return {
        backend,
        // The provider implies its default class, so a suite that only names
        // `rwxProvider: openebs` still gets a claim the cluster can satisfy.
        storageClassName:
            request?.storageClassName ??
            (request?.rwxProvider === 'openebs' ? 'openebs-rwx' : undefined),
        retention: request?.retention ?? DEFAULT_RETENTION,
        attemptRetention: request?.attemptRetention ?? DEFAULT_ATTEMPT_RETENTION,
        rwxProvider: request?.rwxProvider,
        rwxManifest: request?.rwxManifest,
        artifact: request?.artifact,
    };
};

/**
 * The namespaces that are plumbing rather than an address the browser reaches.
 *
 * `subject` is carried by every process and answered in-process, so it publishes no Service of its
 * own and has no address to route; `blong` used to be listed beside it and is not any more — the
 * Observe pages call it through the gateway (@@D-833).
 */
const internalNS = /^subject$/;

/** Normalise `string | string[] | undefined` to a list. */
export const namespaceList = (namespace?: string | string[]): string[] =>
    namespace === undefined
        ? []
        : (Array.isArray(namespace) ? namespace : [namespace]).filter(
              namespace => !internalNS.test(namespace),
          );
/**
 * The operator the suite runs.
 *
 * `enabled` defaults to false, and the tree still emits the operator's Deployment when the suite
 * ships a CR: a custom resource with nothing reconciling it is a declaration nobody reads. The
 * identity and the permissions always ship, because they are inert and the alternative is finding
 * them missing in a cluster.
 */
export const resolveSuiteOperator = (request?: ISuiteOperatorRequest): ISuiteOperator => ({
    replicas: request?.replicas ?? 1,
    image: request?.image,
    // An operator that reconciles nothing is not an operator: enabling one without naming an
    // interval would otherwise start a pod whose only behaviour is to exist.
    intervalSeconds: request?.intervalSeconds ?? 60,
    // No ingress unless one is asked for: an Ingress is a DNS record and a certificate somebody has
    // to own, so the installer declares the host rather than the tree inventing one (@@D-523).
    ingress: request?.ingress,
});

/** Merge plain objects recursively; arrays are concatenated; scalars replace. */
export const deepMerge = (base: unknown, patch: unknown): unknown => {
    if (patch === undefined) return base;
    if (base === undefined) return patch;
    if (Array.isArray(base) || Array.isArray(patch)) {
        const left = Array.isArray(base) ? base : [base];
        const right = Array.isArray(patch) ? patch : [patch];
        return [...left, ...right];
    }
    if (base && patch && typeof base === 'object' && typeof patch === 'object') {
        const result: Record<string, unknown> = {...(base as Record<string, unknown>)};
        for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
            result[key] = key in result ? deepMerge(result[key], value) : value;
        }
        return result;
    }
    return patch;
};

/** The `activation.k8s` keys, so a port's merged config can be trimmed to them. */
const K8S_KEYS = [
    'k8sReplicas',
    'k8sResources',
    'k8sPorts',
    'k8sIngresses',
    'k8sEnv',
    'k8sManifests',
    'k8sSecrets',
    'k8sAssets',
    'k8sVolumes',
] as const satisfies ReadonlyArray<keyof IComponentK8sConfig>;

const contributionOf = (
    config?: {namespace?: string | string[]} & Partial<IComponentK8sConfig>,
): IComponentK8sConfig | undefined => {
    if (!config) return undefined;
    const picked: Record<string, unknown> = {};
    for (const key of K8S_KEYS) if (config[key] !== undefined) picked[key] = config[key];
    return Object.keys(picked).length ? (picked as IComponentK8sConfig) : undefined;
};

/**
 * Reduce a live registry to a plain view. `watch.describe()` supplies the paths
 * that carry the layer, because the registry itself keeps no layer field.
 */
export const registryView = (registry?: IDescribeCapable): IRegistryView => {
    const described = registry?.describe?.() ?? {};
    const groupCount = new Map((described.groups ?? []).map(g => [g.name, g.handlerCount]));
    const groups: IRegistryGroup[] = (described.folders ?? []).map(folder => {
        const folderName = folder.group.split('.').pop() ?? '';
        const parts = folder.dir.split('/');
        const index = parts.lastIndexOf(folderName);
        return {
            name: folder.group,
            handlerCount: groupCount.get(folder.group) ?? 0,
            layer: index > 0 ? parts[index - 1] : undefined,
            path: folder.dir,
        };
    });
    const ports: IRegistryPort[] = (described.ports ?? []).map(id => {
        const config = registry?.getPort?.(id)?.config;
        // A knex adapter's connection names the schema it expects to exist, and that name is what the
        // generated database service is asked to create (`services.ts`): read here rather than
        // declared again, because the two would disagree the first time a suite renamed a database.
        const connection = (config as {connection?: {database?: unknown}} | undefined)?.connection;
        return {
            id,
            namespace: config?.namespace,
            type: config?.type,
            database: typeof connection?.database === 'string' ? connection.database : undefined,
            k8s: contributionOf(config),
        };
    });
    // A realm's role is its own declaration, read from the config it carries (`realmConfig` below).
    // A port used to be able to state one as well, which is what the planner read while a realm-level
    // surface was missing: it made the role a property of whoever happened to own a port, and a realm
    // that owns none — `core` and `access`, whose handlers live in the shared `srv.db` adapter — could
    // not state it at all (@@D-437).
    const roles: Record<string, RealmRole> = {};
    // The realm an `attached` realm rides with, from the same block: the role says a realm has no
    // process of its own, and this says whose it borrows (@@D-833).
    const attachedTo: Record<string, string> = {};
    // What each realm says it needs, from the same block: a realm is the only one that knows what it
    // calls, and a companion that nobody calls has no business riding every process.
    const needs: Record<string, string[]> = {};
    for (const [name, config] of Object.entries(described.realmConfig ?? {})) {
        const k8s = (
            config as {
                k8s?: {
                    k8sRealmRole?: RealmRole;
                    k8sRealmAttachedTo?: string;
                    k8sNeeds?: string[];
                };
            }
        )?.k8s;
        if (k8s?.k8sRealmRole) roles[name] = k8s.k8sRealmRole;
        // Only for a realm whose role is `attached`: the host of a role that is not attached is a
        // setting nothing reads, and carrying it into the view would invite a reader to use it.
        if (k8s?.k8sRealmRole === 'attached' && k8s.k8sRealmAttachedTo) {
            attachedTo[name] = k8s.k8sRealmAttachedTo;
        }
        if (k8s?.k8sNeeds?.length) needs[name] = [...k8s.k8sNeeds];
    }
    return {
        realms: described.realms ?? [],
        groups,
        ports,
        roles,
        attachedTo,
        needs,
        pkg: described.pkg,
        realmPkg: described.realmPkg,
        layers: (Array.isArray(described.discovery?.layers)
            ? (described.discovery.layers as Array<Record<string, unknown>>)
            : []
        )
            .filter(entry => typeof entry.realm === 'string' && typeof entry.layer === 'string')
            .map(entry => ({
                realm: String(entry.realm),
                layer: String(entry.layer),
                loaded: Boolean(entry.loaded),
                declared: Array.isArray(entry.declared)
                    ? (entry.declared as unknown[]).map(String)
                    : [],
                origin: String(entry.origin ?? ''),
            })),
    };
};

/** The runtime layer of a group, or `undefined` for layers that never run. */
const runtimeLayer = (group: IRegistryGroup): string | undefined =>
    group.layer && !NON_RUNTIME_LAYERS.has(group.layer) ? group.layer : undefined;

const realmOf = (groupName: string): string => groupName.split('.')[0] ?? groupName;

/**
 * The intents whose activation says a *deployed* process carries the layer (`WELL_KNOWN_LAYERS`).
 *
 * `default` layers load without a flag; `integration` and browser layers have no business in a
 * deployment; a custom activation naming no known intent is not a well-known folder and is named by
 * its handler group instead.
 */
const DEPLOYMENT_INTENTS = new Set(['microservice', 'k8s', 'upgrade']);

/** `<realm>.<layer>` selectors present in the view, de-duplicated and ordered. */
export const layerSelectors = (view: IRegistryView): string[] => {
    const seen = new Set<string>();
    for (const group of view.groups) {
        const realm = realmOf(group.name);
        if (INTERNAL_REALMS.has(realm)) continue;
        const layer = runtimeLayer(group);
        if (layer) seen.add(`${realm}.${layer}`);
    }
    // And the layers no handler group names: a `lukaot` or `error` vocabulary, and an adapter whose
    // port is one file at the layer root (`srv`'s `adapter/db.ts`). A released process takes its
    // layers from these flags alone, so an unnamed one is not loaded at all — the deployment ran
    // without its errors, its signals and its database adapter (`@@F-1048` `@@D-1501`).
    for (const layer of view.layers ?? []) {
        if (!layer.loaded || layer.origin !== 'discovered') continue;
        if (!layer.declared.some(intent => DEPLOYMENT_INTENTS.has(intent))) continue;
        if (INTERNAL_REALMS.has(layer.realm)) continue;
        seen.add(`${layer.realm}.${layer.layer}`);
    }
    return [...seen];
};

/**
 * The deployment names for a profile, and the selectors each one carries.
 *
 * The split is the profile's whole meaning, so an unknown name is refused instead of falling
 * through to `monolith`: a CR or a suite config that spells a profile this realm does not know
 * used to deploy a single process and report success, which is the one answer nobody can debug.
 */
const deploymentNames = (
    view: IRegistryView,
    selectors: string[],
    profile: DeploymentProfile,
    options: IPlanOptions,
): Map<string, string[]> => {
    const byName = new Map<string, string[]>();
    const add = (name: string, selectorsForName: string[]): void => {
        byName.set(name, [...(byName.get(name) ?? []), ...selectorsForName]);
    };
    switch (profile) {
        case 'namespace': {
            // The finest split: one process per orchestrator namespace, because a namespace is the
            // unit another process dials — `ResolutionK8s` resolves `rpc-<namespace>` to the
            // Service of that name. A realm that answers in no namespace keeps a process of its
            // own, so the profile decides the split and never which code runs.
            const namespacesOfRealm = new Map<string, string[]>();
            for (const port of view.ports) {
                if (!isApplicationPort(port, view)) continue;
                const realm = realmOf(port.id);
                const names = namespacesOfRealm.get(realm) ?? [];
                for (const name of namespaceList(port.namespace)) {
                    if (!names.includes(name)) names.push(name);
                }
                namespacesOfRealm.set(realm, names);
            }
            for (const selector of selectors) {
                const names = namespacesOfRealm.get(realmOf(selector)) ?? [];
                if (names.length === 0) add(realmOf(selector), [selector]);
                else for (const name of names) add(name, [selector]);
            }
            break;
        }
        case 'realm': {
            for (const selector of selectors) add(realmOf(selector), [selector]);
            break;
        }
        case 'group': {
            for (const [name, list] of Object.entries(options.groups ?? {})) add(name, list);
            break;
        }
        case 'monolith': {
            add(options.suiteName, selectors);
            break;
        }
        default:
            throw new Error(
                `unknown deployment profile "${String(profile)}": ` +
                    'expected namespace, realm, group or monolith',
            );
    }
    return byName;
};

/**
 * The asset server a suite's bundle is published by, or nothing when it has no UI.
 *
 * A portal is what turns it on: a suite that publishes an address publishes the build behind it, so
 * naming the server is not a second decision. A suite without a portal can still ask for one — a
 * bundle served for another host — and `enabled: false` keeps the built-in development serve as the
 * only one, which is what a suite whose page is not a build needs.
 *
 * The root defaults to `dist/` beside the artifact's entry: a suite's metadata run is
 * `blong ./suite/blong-suite/index.ts` and its build writes `dist/` next to that file, so the two
 * paths are one convention rather than a value every suite repeats.
 */
export const resolveAssetServer = (
    request: IAssetServerRequest | undefined,
    portal: ISuitePortalMap,
    entry?: string,
): IAssetServerPlan | undefined => {
    const asked = request ?? {};
    const enabled = asked.enabled ?? Object.keys(portal).length > 0;
    if (!enabled) return undefined;
    const entryPath = entry ?? DEFAULT_SUITE_ENTRY;
    const defaultRoot = `${posix.dirname(entryPath).replace(/\/+$/, '')}/dist`;
    const base = asked.base ?? ASSET_DEFAULT_BASE;
    return {
        ...asked,
        deployment: ASSET_DEPLOYMENT,
        serviceName: ASSET_SERVICE,
        // An absolute path inside the mount: the container's working directory is `/opt/deploy`,
        // not the artifact's, so a relative root would name the wrong tree.
        root: asked.root ?? defaultRoot,
        base: base.startsWith('/') ? (base.endsWith('/') ? base : `${base}/`) : `/${base}/`,
        replicas: asked.replicas ?? 1,
    };
};

/**
 * The roles the realms hold in this deployment, after the deployment has had its say.
 *
 * A realm's declaration is what it *can* be, and the switch is what this deployment *wants*: off,
 * the realm reaches no process at all — the same answer as a realm that declares `none`, and it is
 * applied here rather than in the split so the Services, the portals and the namespace lists all
 * see one answer. On, a realm that declares `none` is given a process, because asking for a realm is
 * asking for the process that serves it (`@@D-951`).
 */
const resolveRoles = (
    view: IRegistryView,
    switches: IRealmSwitchMap | undefined,
): Record<string, RealmRole> => {
    const declared = (realm: string): RealmRole => view.roles[realm] ?? 'service';
    const roles: Record<string, RealmRole> = {};
    for (const realm of new Set([...view.realms, ...Object.keys(switches ?? {})])) {
        const asked = switches?.[realm]?.enabled;
        roles[realm] =
            asked === false
                ? 'none'
                : asked === true && declared(realm) === 'none'
                  ? 'service'
                  : declared(realm);
    }
    // A switch is a decision about a realm that is there. A name the suite does not load is a typo
    // in a config or a CR — the kind that otherwise turns nothing off and says nothing about it.
    for (const realm of Object.keys(switches ?? {})) {
        if (!view.realms.includes(realm)) {
            throw new Error(
                `realms names "${realm}", which this suite does not load: a switch decides about ` +
                    'a realm the registry holds, and the names it holds are ' +
                    `${view.realms.join(', ') || '(none)'}`,
            );
        }
    }
    return roles;
};

/**
 * Derive the deployment plan from a registry view. Pure: no cluster, no
 * filesystem, no framework — which is what makes it unit-testable.
 */
export const planFromRegistry = (view: IRegistryView, options: IPlanOptions): IDeploymentPlan => {
    const profile = options.profile ?? DEFAULT_PROFILE;
    const namespace = options.namespace ?? options.suiteName;
    // An install tree is the operator's own: it publishes the deployment page and nothing a tenant
    // declares. The configuration that names the operator's address is one file, and the same one names
    // the suites' portals — so an install that honoured them would render a portal for the operator's own
    // process, beside the address it was asked for @@D-645.
    const portalEntries = options.install ? {} : (options.portal ?? {});
    // The bundle's server, resolved before the portals because a portal without a realm lands on it:
    // the static files are not a realm's work, and the question "which process serves `/s/`" has an
    // answer that does not depend on the split.
    const assetServer = options.install
        ? undefined
        : resolveAssetServer(options.assetServer, portalEntries, options.entry);
    // What the deployment brings with it, before anything renders it: the adapter kinds its ports carry
    // decide which services are available, the deployment opts in the ones it brings, and the databases
    // its connections name are the list a database service is asked to create (`services.ts`).
    const backing = resolveBackingServices(options.catalog ?? loadServiceCatalog(), {
        kinds: [...new Set(view.ports.map(port => port.type))].filter(
            (kind): kind is string => typeof kind === 'string' && kind !== 'dispatch',
        ),
        databases: [...new Set(view.ports.map(port => port.database))].filter(
            (database): database is string => typeof database === 'string',
        ),
        config: options.services,
        namespace: options.servicesNamespace,
        storageClassName: options.storageClassName,
    });
    // What a realm *is* in a deployment decides the split, before any profile splits anything: a
    // `service` realm becomes a process of its own and owns its namespaces, a `companion` is carried by
    // other processes and owns none (so it publishes no Service), `both` is carried by them *and* owns a
    // process — the only way an in-process library realm can also offer a public API — and `none` is not
    // deployed at all. Which processes carry a companion is the realm's own answer: all of them, or the
    // ones it named (`@@D-871`). What this *deployment* wants of each realm is the other half, and it is
    // folded in here so that every answer below — the split, the Services, the portals — is one answer
    // (`@@D-951`).
    const switches = options.install ? undefined : options.realms;
    const roles = resolveRoles(view, switches);
    const roleOf = (realm: string): RealmRole => roles[realm] ?? 'service';
    const deployable = (realm: string): boolean =>
        roleOf(realm) === 'service' || roleOf(realm) === 'both';
    const companion = (realm: string): boolean =>
        roleOf(realm) === 'companion' || roleOf(realm) === 'both';
    const selectors = layerSelectors(view).filter(selector => roleOf(realmOf(selector)) !== 'none');
    const companions = selectors.filter(selector => companion(realmOf(selector)));

    /**
     * Whether a process carries a realm that rides others rather than owning a process.
     *
     * The declaration is the consumer's: a realm names what it calls (`k8sNeeds`), because it is the
     * one that knows, and a store cannot know who will use it. A companion that a realm names is
     * carried by the processes of the realms that named it and by no other — the copy a process loads
     * for a realm nobody there calls is a handler group, its adapters and its memory spent on
     * nothing — and one nothing names keeps the answer it always had, every process, which is what a
     * library realm every caller reaches in-process wants (`@@D-871`).
     *
     * Being carried elsewhere is not the only way to reach it. Every namespace a process answers gets a
     * Service, so a caller in a process that does not carry the realm dials that Service and pays a hop
     * rather than a copy — which is why scoping a companion is a choice about latency and memory rather
     * than about reach.
     */
    const declarers = (carried: string): Set<string> =>
        new Set(
            Object.entries(view.needs ?? {})
                .filter(([, named]) => named.includes(carried))
                .map(([realm]) => realm),
        );
    const carriesIt = (carried: string, own: string[]): boolean => {
        const declaring = declarers(carried);
        if (!declaring.size) return true;
        // A realm that rides this process counts too: an `attached` realm's call arrives at the host
        // that carries it, so its needs are that host's needs (`@@D-833`).
        const here = new Set([
            ...own.map(selector => realmOf(selector)),
            ...ridingWith(own).map(selector => realmOf(selector)),
        ]);
        // A `both` realm's own process always carries it, whatever its callers named: that process is
        // where its own handlers run.
        if (here.has(carried)) return true;
        return [...declaring].some(realm => here.has(realm));
    };

    // What a realm named, checked where the plan is built: a need is a statement about a suite the
    // realm does not see, so a name it does not load is a compile-time typo rather than a runtime
    // surprise — and the realm it names has to be one that can ride a process at all (`@@D-871`).
    const loaded = new Set(view.realms);
    for (const [realm, named] of Object.entries(view.needs ?? {})) {
        for (const needed of named) {
            if (!loaded.has(needed)) {
                throw new Error(
                    `realm "${realm}" declares a need for "${needed}", which this suite does not ` +
                        'load: a need names a realm that runs beside it',
                );
            }
            if (roleOf(needed) !== 'companion' && roleOf(needed) !== 'both') {
                throw new Error(
                    `realm "${realm}" declares a need for "${needed}", which is a ` +
                        `"${roleOf(needed)}" realm: only a realm that rides other processes can be ` +
                        'needed in one — a `service` realm runs in a process of its own and is ' +
                        'reached by its Service',
                );
            }
        }
    }

    /**
     * Where an attached realm's selectors go, and why the answer can be "every process".
     *
     * An attached realm owns no process: it is carried by the process that carries the realm it
     * names, so a suite keeps one fewer pod and the namespace it publishes still has an answer
     * (@@D-833). The monolith needs no case of its own — its one process carries `core`, so it
     * carries the realm the same way — and neither does `namespace`, which names the host's process
     * after the host's namespace.
     *
     * A host the profile leaves out (a `group` map that names no `core`, or a suite that does not
     * load it) falls back to every process rather than dropping the realm: a namespace the browser
     * draws pages for that no process answers is the silent failure this replaced, and every process
     * answering it is what a companion already does.
     */
    const hostOf = (realm: string): string | undefined =>
        roleOf(realm) === 'attached'
            ? (view.attachedTo?.[realm] ?? DEFAULT_ATTACHED_TO)
            : undefined;
    /** The attached realms' selectors, by the realm each rides with. */
    const riding = new Map<string, string[]>();
    for (const realm of new Set(selectors.map(selector => realmOf(selector)))) {
        const host = hostOf(realm);
        if (host === undefined) continue;
        riding.set(host, [
            ...(riding.get(host) ?? []),
            ...selectors.filter(selector => realmOf(selector) === realm),
        ]);
    }

    const byName = deploymentNames(
        view,
        selectors.filter(selector => deployable(realmOf(selector))),
        profile,
        options,
    );

    // The realms this split gives a process to. An attached realm whose host is not among them rides
    // every process instead — a `group` map that names no `core`, or a suite that does not load it —
    // rather than vanishing: a namespace the browser draws pages for that no process answers is the
    // silent failure this replaced, and every process answering it is what a companion already does.
    const hostedSomewhere = new Set([...byName.values()].flat().map(realmOf));
    const ridesEverywhere = [...riding.entries()]
        .filter(([host]) => !hostedSomewhere.has(host))
        .flatMap(([, attached]) => attached);
    /** The attached realms a process of this split carries, by the realms its own selectors name. */
    const ridingWith = (own: string[]): string[] =>
        [...new Set(own.map(realmOf))].flatMap(host => riding.get(host) ?? []);

    const namespacesOf = (realm: string): string[] =>
        view.ports
            .filter(
                port => isApplicationPort(port, view) && (port.id.split('.')[0] ?? '') === realm,
            )
            .flatMap(port => namespaceList(port.namespace));

    /**
     * What the ports of one realm contribute.
     *
     * Every port of the realm, not only the dispatch ones: a webhook port is an adapter, and its
     * `k8sPorts`, `k8sSecrets` and ingress are exactly what the contribute keys exist for. The realm
     * filter is the whole identity here — the ports of a realm are its process's ports (`@@D-680`).
     */
    const contributionFor = (realm: string): IComponentK8sConfig[] =>
        view.ports
            .filter(port => (port.id.split('.')[0] ?? '') === realm)
            .flatMap(port => (port.k8s ? [port.k8s] : []));

    /**
     * The ports one realm contributes, as a container declares them.
     *
     * Keyed and named the way the deployment's own list is, because both are read by the same two
     * renderers: the container's `ports` and a Service's (`@@F-801`). A Service publishes its own
     * realm's ports and no other realm's, so one function answers both without either spelling the
     * translation twice.
     */
    const portsOf = (realm: string): IComponentPort[] =>
        resolveNamedEntries<IComponentPort>(
            mergeNamed(contributionFor(realm).map(contribution => contribution.k8sPorts)),
            'k8sPorts',
        ).map(port => ({...port, name: k8sPortName(port.name)}));

    const deployments: IDeployment[] = [...byName.entries()].map(([name, own]) => {
        // A process also carries the realms that ride others, so a call into `srv.subject` or
        // `core.*` resolves in-process wherever it is made. Deduplicated because a `both` realm is
        // already in its own process's list.
        //
        // Which of them it carries is not the same answer for all of them: a realm another realm
        // named in its `k8sNeeds` rides the processes that carry its caller rather than every one, so
        // a companion that one part of a suite uses does not load in the parts that never call it
        // (`@@D-871`).
        //
        // An attached realm joins the process that carries its host, and the host is found by the
        // selectors this deployment was built from rather than by its name: `core` is a `both` realm,
        // so it is in every process's list, and the one that rides with it is the one the profile
        // built *from* it (@@D-833).
        const attached = ridingWith(own);
        const here = companions.filter(selector => carriesIt(realmOf(selector), own));
        const carried = [...new Set([...own, ...here, ...ridesEverywhere, ...attached])];
        const realms = [...new Set(carried.map(selector => selector.split('.')[0]))];
        const contributions = realms.flatMap(contributionFor);
        const replicas = contributions
            .map(contribution => contribution.k8sReplicas)
            .filter((value): value is number => typeof value === 'number');
        const resources = contributions.reduce<IDeployment['resources']>(
            (merged, contribution) =>
                deepMerge(merged, contribution.k8sResources) as IDeployment['resources'],
            {
                requests: {...DEFAULT_RESOURCES.requests},
                limits: {...DEFAULT_RESOURCES.limits},
            },
        );
        // A port that two realms of one process declare is one port, which is what the map is for:
        // they are the same container, so a name is the whole identity there is to compare. The name
        // is also what a Service publishes and a container declares, and Kubernetes accepts only a
        // lower-case DNS label there — a contributed key is camelCase by the repository's convention,
        // so it is translated at the one point both renderers read (`@@D-798`).
        const ports = resolveNamedEntries<IComponentPort>(
            mergeNamed(contributions.map(contribution => contribution.k8sPorts)),
            'k8sPorts',
        ).map(port => ({...port, name: k8sPortName(port.name)}));
        const env = contributions.flatMap(contribution => contribution.k8sEnv ?? []);
        // A realm that declared a volume gets it in the process that carries that realm, and the tree
        // emits the claim beside the Deployment (`@@T-317`). Merged by name because two realms of one
        // process can want the same volume, and the map is what makes that one claim rather than two.
        // The key is the claim's name, so it is refused here when a cluster would refuse it: the tree
        // is composed after this, and a rejected name stops a deployment in its first Job (`@@D-868`).
        const volumes = resolveNamedEntries<IComponentVolume>(
            mergeNamed(contributions.map(contribution => contribution.k8sVolumes)),
            'k8sVolumes',
        ).map(volume => {
            k8sVolumeNameCheck(volume.name);
            return volume;
        });
        return {
            name,
            realms,
            // The selectors this process activates, `realm.layer` pairs: a layer name alone does not
            // say which realm's handler group it is, and two realms have an `orchestrator`.
            layers: carried,
            // What this process can answer for, companions included: the set that decides which
            // calls it serves locally and which it has to send to the owner of a namespace.
            namespaces: [...new Set(realms.flatMap(namespacesOf))],
            replicas: replicas.length ? Math.max(...replicas) : 1,
            resources,
            ...(ports.length ? {ports} : {}),
            ...(env.length ? {env} : {}),
            ...(volumes.length ? {volumes} : {}),
        };
    });

    // Which process is a realm's *own*: the one the profile built from that realm's selectors. Asking
    // instead which deployment happens to include the realm answers a different question, because a
    // companion and a `both` realm are carried by every process — the first match was another realm's
    // process, which is how the `access` Service ended up pointing at the `core` deployment .
    const dedicated = new Map<string, string>();
    const deploymentForRealm = (realm: string): string | undefined => dedicated.get(realm);
    for (const [name, own] of byName) {
        for (const selector of own) {
            const realm = realmOf(selector);
            if (!dedicated.has(realm)) dedicated.set(realm, name);
        }
    }

    // A portal names the realm whose process answers beside it, and the ways of not naming one are
    // answered rather than guessed: a suite with one process has exactly one candidate, a suite with
    // an asset server has one for the page itself (the static files are nobody's realm), and a suite
    // with neither is a question worth hearing about at plan time rather than from a 503 at the
    // Ingress.
    const portal: IResolvedPortalMap = {};
    for (const [name, entry] of Object.entries(portalEntries)) {
        const where = `portal "${name}"`;
        if (entry.realm === undefined) {
            const [only] = deployments;
            if (only && deployments.length === 1) {
                portal[name] = {...entry, deployment: only.name};
                continue;
            }
            if (assetServer) {
                // The page is the bundle, which the asset server answers: no realm is being named
                // because none is needed for `/` or `/s/`. What is *not* published this way is a
                // path only a process answers — `/documentation`, a webhook — so a suite that needs
                // one names the realm that serves it.
                portal[name] = {...entry, deployment: assetServer.deployment};
                continue;
            }
            throw new Error(
                `${where} names no realm, and this suite has ${deployments.length} processes and ` +
                    'no asset server: name the realm whose process answers beside the page, or ' +
                    'declare a portal path only the bundle serves',
            );
        }
        const deployment = deploymentForRealm(entry.realm);
        if (!deployment) {
            throw new Error(
                `${where} names realm "${entry.realm}", which has no process of its own: a ` +
                    'companion is carried by every process and owns none, so a portal has to name ' +
                    'a realm that becomes one',
            );
        }
        portal[name] = {...entry, deployment};
    }

    // One Service per namespace, and the owner is decided from the *namespace* rather than from the
    // port that declares it: a shared orchestrator declares the namespaces of the realms it carries
    // (`server.subject` declares `subject` *and* `access`), so the port's realm is the one that
    // merged the namespace in, not the one whose handlers answer there. A namespace named after a
    // deployable realm belongs to that realm; otherwise the realm that declared it owns it when it
    // is deployable; otherwise it is carried by companions alone, every process can answer it, and
    // it publishes nothing — a Service there would name one of them arbitrarily .
    const declaredNamespaces = new Map<string, string>();
    for (const port of view.ports) {
        if (!isApplicationPort(port, view)) continue;
        for (const name of namespaceList(port.namespace)) {
            if (!declaredNamespaces.has(name)) declaredNamespaces.set(name, realmOf(port.id));
        }
    }
    const owningRealm = (namespaceName: string): string | undefined => {
        if (
            deployable(namespaceName) &&
            selectors.some(selector => realmOf(selector) === namespaceName)
        ) {
            return namespaceName;
        }
        const declaring = declaredNamespaces.get(namespaceName);
        return declaring && deployable(declaring) ? declaring : undefined;
    };
    const services: IService[] = [...declaredNamespaces.keys()].flatMap(namespaceName => {
        const owner = owningRealm(namespaceName);
        const deployment = owner ? deploymentForRealm(owner) : undefined;
        // No Service for a namespace no process owns. Either every process can answer it (a
        // companion's namespace) or the profile deliberately left the owner out — a `group` map names
        // the deployments it wants, and inventing an owner for the rest was exactly the bug this
        // replaced. A namespace without a Service is still reachable in-process from every process
        // that carries it, which is what the companions guarantee.
        if (!owner || !deployment) return [];
        // The ports this Service publishes are the ones the realm behind it opened, not every port of
        // the pod that serves it (`@@F-801`). A namespace with none says so with an empty list rather
        // than by leaving the key out: an absent key is the *process* Service's shape, and the
        // renderer reads it as "this is the address of the whole process".
        return [{name: namespaceName, namespace, deployment, ports: portsOf(owner)}];
    });

    /**
     * A port that must be reachable from outside, whether or not it answers a namespace.
     *
     * An ingress contribution used to be read from dispatch ports only, so an adapter that received a
     * webhook — the case the block exists for — declared one and had it dropped in silence
     * (`@@D-680`). What makes a port eligible is the contribution, not its kind.
     */
    const contributesIngress = (port: IRegistryPort): boolean =>
        isApplicationPort(port, view) || Object.keys(port.k8s?.k8sIngresses ?? {}).length > 0;

    const ingresses: IIngress[] = view.ports.filter(contributesIngress).flatMap(port => {
        // Read per port rather than merged across them: a rule's Service defaults to the
        // deployment of the realm whose port declared it, so a name two realms both use is two
        // rules for a suite to resolve rather than one silently replaced.
        const contributions = resolveNamedEntries<IComponentIngress>(
            port.k8s?.k8sIngresses,
            'k8sIngresses',
        );
        // A `sameOrigin` path is the tenant's portal's path, and an install tree has no portals at
        // all — it publishes the operator's own declaration and nothing a tenant names. The path is
        // therefore written by the operator's pass, from the CR the installer leaves behind (`@@D-870`).
        const hosted = options.install
            ? contributions.filter(ingress => !ingress.sameOrigin)
            : contributions;
        return hosted.map(ingress => {
            // What the deployment says about this address, by the name the contribution carries:
            // the realm owns the path and the process, and whoever runs the deployment owns the
            // host, its certificate and the issuer that signs it (`@@D-800`). An override names
            // only what it decides — an absent field keeps the contribution's answer, and its
            // annotations merge by key, so a tenant naming the issuer does not erase what a
            // contribution said about the host it shares.
            const override = options.install ? undefined : options.ingresses?.[ingress.name];
            // The port's own namespace, which is what the path is served by: `/a` is a route of the
            // `blob` namespace's gateway, so the Service that reaches it is the one named after that
            // namespace. A name the declaration gives wins, and a namespace no process answers falls
            // back to the process that carries the realm, as a webhook's always has (`@@D-680`).
            //
            // The *namespace* is the name either way: a realm that owns it gets a Service named after
            // it, and a companion's namespace — blob is one — gets the generic namespace Service the
            // tree publishes under the same name (`@@F-413`). Reading `plan.services` alone missed
            // exactly the second case, and the Ingress pointed at a Service that is not there.
            const answered = namespaceList(port.namespace)[0];
            const serving =
                answered !== undefined &&
                deployments.some(candidate => candidate.namespaces.includes(answered))
                    ? answered
                    : undefined;
            // A path the page fetches has to be on the page's origin: the scope cookie was set for
            // that host and a browser sends it nowhere else (`@@D-870`). Which portal that is cannot
            // be known to the component, so it is resolved here — and refused rather than left
            // without a host, because an Ingress naming no host answers at every host and carries no
            // cookie.
            const portalHere = ingress.sameOrigin
                ? Object.entries(portal).find(([, entry]) =>
                      deployments
                          .find(candidate => candidate.name === entry.deployment)
                          ?.namespaces.includes(answered ?? ''),
                  )
                : undefined;
            if (ingress.sameOrigin && !portalHere) {
                throw new Error(
                    `the ingress "${ingress.name}" of port "${port.id}" is sameOrigin, but no ` +
                        `portal fronts the namespace "${answered ?? '(none)'}": declare the path ` +
                        'on a host of its own instead, or give that namespace a portal',
                );
            }
            return {
                name: ingress.name,
                namespace,
                host: override?.host ?? ingress.host ?? portalHere?.[1].host,
                path: override?.path ?? ingress.path,
                pathType: override?.pathType ?? ingress.pathType ?? 'Prefix',
                serviceName:
                    ingress.serviceName ??
                    serving ??
                    deploymentForRealm(port.id.split('.')[0] ?? '') ??
                    deployments[0]?.name ??
                    '',
                servicePort: override?.servicePort ?? ingress.servicePort ?? 8080,
                tls: override?.tls ?? ingress.tls,
                annotations:
                    override?.annotations || ingress.annotations
                        ? {...ingress.annotations, ...override?.annotations}
                        : undefined,
                ...(ingress.sameOrigin && {sameOrigin: true}),
            };
        });
    });

    /**
     * …and one named after a realm whose ports ride another process's Deployment.
     *
     * A port a realm contributes is a fact about that realm, so the name it is reached at is the
     * realm's rather than whichever process the profile happened to put it in (`@@D-951`). In the
     * `realm` and `namespace` profiles the two names are the same and this adds nothing; in a
     * monolith every process is the suite's, and a realm that opened a port would otherwise be
     * reachable only under the suite's name — a name a suite's own configuration cannot know.
     */
    for (const realm of new Set(view.realms)) {
        if (!deployable(realm)) continue;
        const deployment = deploymentForRealm(realm);
        if (!deployment) continue;
        const carriesPorts = contributionFor(realm).some(
            contribution => Object.keys(contribution.k8sPorts ?? {}).length > 0,
        );
        if (!carriesPorts || services.some(service => service.name === realm)) continue;
        services.push({name: realm, namespace, deployment, ports: portsOf(realm)});
    }

    /**
     * …and one named after a process, for a port no realm Service answers.
     *
     * An Ingress backend is a Service, and a monolith has no namespace named after the suite — so a
     * webhook path had no object to point at even once its contribution was read. A deployment that
     * declares ports therefore gets a Service named after itself, unless a namespace Service already
     * carries that name, which is the realm profile's case.
     *
     * It is emitted only when it is the *only* name a port could be reached at (`@@F-802`). Every port
     * a realm opens is published by the Service named after that realm, and the Ingress prefers it;
     * this object answers the port whose namespace no Service carries — the chat realm's Slack
     * adapter answers `slack`, a name no realm is — and a path that names the process itself. A
     * process whose ports are all published elsewhere does not get a second name for the same pods:
     * `blong-sport` was an address nothing dialled.
     */
    for (const deployment of deployments) {
        if (!deployment.ports?.length) continue;
        if (services.some(service => service.name === deployment.name)) continue;
        // Per *port*, because a port claims a namespace of its own rather than its realm's.
        const unanswered = view.ports.some(
            port =>
                deployment.realms.includes(port.id.split('.')[0] ?? '') &&
                Object.keys(port.k8s?.k8sPorts ?? {}).length > 0 &&
                namespaceList(port.namespace).every(
                    answered => !services.some(service => service.name === answered),
                ),
        );
        const named = deployment.realms.some(realm =>
            contributionFor(realm).some(contribution =>
                Object.values(contribution.k8sIngresses ?? {}).some(
                    ingress => ingress.serviceName === deployment.name,
                ),
            ),
        );
        if (!unanswered && !named) continue;
        services.push({name: deployment.name, namespace, deployment: deployment.name});
    }

    const manifests: Record<string, unknown>[] = view.ports
        .filter(port => isApplicationPort(port, view))
        .flatMap(port => port.k8s?.k8sManifests ?? []);
    // What the suite declares first, then what its realms add: a suite can own a secret and a realm
    // can bring one beside it — or add a file to it — without either knowing about the other. That is
    // what the declaration being a map buys, and the plan carries the list the generator renders.
    const declaredByComponents = <T extends {name: string}>(
        pick: (config: IComponentK8sConfig) => NamedMap<T> | undefined,
    ): (NamedMap<T> | undefined)[] =>
        view.ports
            .filter(port => isApplicationPort(port, view))
            .map(port => (port.k8s ? pick(port.k8s) : undefined));
    const secrets = resolveNamedEntries<IGeneratorEntry>(
        mergeNamed([options.secrets, ...declaredByComponents(config => config.k8sSecrets)]),
        'secrets',
    );
    const assets = resolveNamedEntries<IGeneratorEntry>(
        mergeNamed([options.assets, ...declaredByComponents(config => config.k8sAssets)]),
        'assets',
    );

    return {
        suite: {
            name: options.suiteName,
            // The config's, else the suite's own manifest: a release bumps `package.json`, and no
            // entry repeats the number in its deployment block. Read from the loaded suite rather
            // than from the generator's package, which is the realm's and answers for every tree.
            version: options.suiteVersion ?? view.pkg?.version,
            namespace,
            frameworkImage: options.frameworkImage,
            minFrameworkVersion: options.minFrameworkVersion,
            entry: options.entry,
            intents: options.intents,
            // A realm that keeps state attaches a `*.db` port; the tree owes such a suite a
            // migration step, and reading it from the registry beats a config flag that can be
            // wrong about the suite it describes.
            database: view.ports.some(port => port.id.endsWith('.db')),
        },
        profile,
        nodes: options.nodes ?? [],
        deployments,
        services,
        // Declared by alias, resolved to the name the alias is: one shape reaches the generator,
        // whichever of the suite's own config or the tenant's CR carried the entry.
        externalServices: resolveExternalServices(options.externalServices),
        backingServices: backing.services,
        backingServiceRequest: {
            ...(options.services ? {services: options.services} : {}),
            ...(options.servicesNamespace ? {servicesNamespace: options.servicesNamespace} : {}),
            ...(options.storageClassName ? {storageClassName: options.storageClassName} : {}),
        },
        ingresses,
        manifests,
        secrets,
        assets,
        suiteVolume: resolveSuiteVolume(options.suiteVolume),
        portal,
        // Absent rather than `undefined` when a suite has no UI: a plan is pinned in a snapshot, and
        // a key that only ever holds nothing is a diff on every tree that has no page.
        ...(assetServer ? {assetServer} : {}),
        // The declaration rather than the resolution: the operator regenerates the tree from the CR,
        // and a field the CR could not carry is a setting that reverts on the next pass.
        ...(options.assetServer ? {assetServerRequest: options.assetServer} : {}),
        // The same rule for the realm switches: a realm a tenant left out comes back on the
        // operator's next pass unless the CR carries the switch (`@@D-951`).
        ...(switches ? {realmsRequest: switches} : {}),
        // Omitted when nothing was declared, so a plan that never mentioned node stays byte-identical
        // to one written before the field existed (`@@D-1248`).
        ...(options.node !== undefined ? {nodeRequest: options.node} : {}),
        prometheus: {scrape: options.prometheus?.scrape !== false},
        ...(options.prometheus ? {prometheusRequest: options.prometheus} : {}),
        operator: resolveSuiteOperator(options.operator),
        // The API docs inventory, flattened to one row per namespace across the whole deployment:
        // the realm the namespace is served from (its owning realm, else the realm whose port
        // declares it) and that realm's package version give each card its answer (`@@D-1313`).
        apiDocs: sortApiDocEntries(
            [...new Set(deployments.flatMap(deployment => deployment.namespaces))].flatMap(
                namespace => {
                    const owner = owningRealm(namespace);
                    const realm = owner ?? declaredNamespaces.get(namespace);
                    const serving =
                        (owner ? deploymentForRealm(owner) : undefined) ??
                        deployments.find(deployment => deployment.namespaces.includes(namespace))
                            ?.name;
                    if (!serving) return [];
                    const version = realm ? view.realmPkg?.[realm]?.version : undefined;
                    return [
                        {
                            docId: namespace,
                            docName: namespace,
                            ...(realm && {docRealm: realm}),
                            docDeployment: serving,
                            ...(version && {docVersion: version}),
                            docUrl: `/documentation/${namespace}`,
                        },
                    ];
                },
            ),
        ),
        ...(view.realmPkg ? {realmPkg: view.realmPkg} : {}),
        crd: options.crd,
        install: options.install ?? false,
    };
};

/** The realm-level config the planner reads (declared in the layer/`server.ts`). */
/**
 * A session the realm mints at login.
 *
 * The credential a deployment's caller presents is the cluster's own, and the framework reads the MLE
 * key pair its calls are signed with out of the *token* — which a service-account token cannot carry.
 * So the realm mints one: signed with the gateway's own sign key, carrying the caller's keys and the
 * name it logged in as, and verified by the same process through the key set this deployment serves.
 * Every value here is an address or a lifetime of the deployment, which is why it is configuration and
 * not a constant (@@F-500).
 */
export interface ISessionConfig {
    /** The issuer a minted token names, and the entry the gateway verifies it against. */
    issuer?: string;
    /** The audience a minted token carries, which the issuer entry must expect too. */
    audience?: string;
    /** How long a minted token lives, in seconds. */
    expiresIn?: number;
    /**
     * The private half of the gateway's sign key, which is what mints.
     *
     * Configuration rather than a read of the gateway's own config, and that is not an accident to be
     * tidied away: `mle.ts` writes the *public* half back over `gateway.sign` so that private material
     * cannot be read out of configuration by a diagnostic or a realm (@@D-448). The framework's own
     * login realm is given its key the same way, as its own config, and this deployment writes this one
     * into the same rc document as the pair — generated per suite, never in git
     * (`kustomizeSecretsEnsure`, `suiteSecretsConfig`).
     */
    key?: Record<string, unknown>;
}

export interface IPlanConfig {
    suite?: {
        name?: string;
        version?: string;
        namespace?: string;
        frameworkImage?: string;
        minFrameworkVersion?: string;
        /** Where the artifact's entry point sits inside the mounted volume. */
        entry?: string;
        /** The intents each deployed process runs with. */
        intents?: string[];
    };
    /** Node options for every deployed process (`@@D-1246`). */
    node?: INodeOptions;
    /** Whether Prometheus scrapes the process Deployments (`@@D-1461`). */
    prometheus?: IPrometheusOptions;
    profile?: DeploymentProfile;
    /** `group` profile: deployment name → `<realm>.<layer>` selectors. */
    groups?: Record<string, string[]>;
    externalServices?: IExternalServiceMap;
    /** Which third-party services to bring along, and what to override about them. */
    services?: IServiceConfig;
    /** The namespace the generated workloads run in (default `blong-services`). */
    servicesNamespace?: string;
    /**
     * The nodes a `nodeLocal` deployment runs on: the names, or a label selector the cluster answers.
     * A `k8s` run can ask for itself and ignores this; a process that plans without seeing the cluster
     * — an operator reconciling a pass a page triggered — cannot, and a CR may override what the
     * realm is configured with (@@D-470).
     */
    nodes?: INodeSource;
    /** The storage class a generated claim asks for, where the cluster has one to name. */
    storageClassName?: string;
    suiteVolume?: ISuiteVolumeRequest;
    /** Every portal this suite publishes, by alias, named by address rather than by content. */
    portal?: ISuitePortalMap;
    /** Addresses for the ingresses the realms contribute, by contribution name (`@@D-800`). */
    ingresses?: IIngressOverrideMap;
    /** The process that serves the browser bundle, and the policy its headers carry. */
    assetServer?: IAssetServerRequest;
    /** The realms this deployment switches on or off (see {@link IPlanOptions.realms}). */
    realms?: IRealmSwitchMap;
    /** The realm's own operator: its Deployment and the loop it runs. */
    operator?: ISuiteOperatorRequest;
    /** How this process runs the operator's loop; the environment can turn it on instead. */
    controller?: IControllerConfig;
    /** The session this realm mints for a caller that logged in against the cluster (@@F-500). */
    session?: ISessionConfig;
    /** Secret generator entries for the whole suite, by name (see {@link IPlanOptions.secrets}). */
    secrets?: NamedMap<IGeneratorEntry>;
    /** ConfigMap generator entries for files the suite serves, by name. */
    assets?: NamedMap<IGeneratorEntry>;
    /** Emit the `BlongDeployment` CRD and a CR for this suite (Phase 11). */
    crd?: boolean;
    /** Write the operator's install tree rather than a suite's (see {@link IPlanOptions.install}). */
    install?: boolean;
    /** Directory the generated tree is written to (default `system/kustomize`). */
    outputDir?: string;
    /**
     * How the tree is written: the design half under `base/`, one directory of composed manifests
     * (`flat`), or a `base/` beside a `local/` overlay that carries the artifact and the node names.
     *
     * The realm's own `k8s` activation names `base` (`orchestrator/deploy.ts`), because it is the
     * half a repository keeps: it names no node and no artifact, so dev or CI can generate it without
     * a cluster. A caller that wants the composed objects in one directory asks for `flat`, which is
     * also the generator's fallback when no source names a layout at all. `local` writes
     * the overlay for a deploy's nodes and artifact beside a base that is already there, and `split`
     * writes both halves from one tree (@@D-475 @@D-490).
     */
    layout?: 'flat' | 'split' | 'base' | 'local';
    /**
     * A `BlongDeployment` spec, as a JSON file, when this process generates for a CR rather than for
     * itself: the operator loads the target suite's artifact and has to tell it what to plan .
     */
    specFile?: string;
    /**
     * Where fetched suite artifacts are cached, when this process runs an operator: one directory per
     * suite and version (default `$HOME/.blong/artifacts`, a mounted volume in a cluster).
     */
    artifactCacheDir?: string;
    /** Where generated trees are written for a CR, one directory per suite (default `$HOME/.blong/generations`). */
    generationRoot?: string;
    /** Set by the `k8s` activation block; a serving process never generates. */
    generateManifests?: boolean;
}

const DEFAULT_FRAMEWORK_IMAGE = 'ghcr.io/feasibleone/blong-gogo';

/**
 * A `BlongDeployment`'s spec, as the CRD declares it (Phase 11).
 *
 * It carries plan *inputs*, not the plan: which suite, from which image, at which granularity,
 * with which volume. The processes and Services are still derived from the registry the reconciling
 * process loaded, because those follow from what is actually running. That split is what lets a CR
 * be a declaration a human writes while the tree stays a fact the registry produces.
 */
/**
 * The Secret a tenant keeps the master key in, and the variable a process reads it from (@@D-1023).
 *
 * The key is what a configuration decrypts its sealed values with, so it belongs in exactly two
 * places: this Secret, and the environment of a process that loads the configuration. It is never in
 * an rc file, never in a tree, and never printed — which is what makes an rc file a document a person
 * or an agent may read.
 */
export const MASTER_KEY_SECRET = 'blong-master-key';
export const MASTER_KEY_ENV = 'BLONG_MASTER_KEY';

export interface IBlongDeploymentSpec {
    version?: string;
    frameworkImage?: string;
    minFrameworkVersion?: string;
    profile?: DeploymentProfile;
    /** Where the artifact's entry point sits inside the mounted volume. */
    entry?: string;
    /** The intents a deployed process runs with. */
    intents?: string[];
    /** Node options for every deployed process (`@@D-1246`). */
    node?: INodeOptions;
    /** Whether Prometheus scrapes the process Deployments (`@@D-1461`). */
    prometheus?: IPrometheusOptions;
    suiteVolume?: ISuiteVolumeRequest;
    externalServices?: IExternalServiceMap;
    /** Which third-party services the tenant wants generated, and which it runs itself. */
    services?: IServiceConfig;
    /** The namespace those services run in, when the tenant wants one of its own. */
    servicesNamespace?: string;
    /** The class their claims ask for, when the tenant names one. */
    storageClassName?: string;
    /** The portals this suite publishes; a tenant may name their `host` and nothing else. */
    portal?: ISuitePortalMap;
    /**
     * The address of an ingress a realm contributes, by the name the contribution carries.
     *
     * A realm knows the path and the process; the host, its certificate and the issuer that signs it
     * belong to whoever runs the deployment, so they are declared here rather than committed beside
     * the port (`@@D-800`).
     */
    ingresses?: IIngressOverrideMap;
    /** The process that serves the browser bundle, when a tenant wants one of its own. */
    assetServer?: IAssetServerRequest;
    /**
     * The realms this deployment leaves out, or asks to deploy though the realm declares otherwise.
     *
     * A tenant's decision about the fleet it runs, carried in the CR because the operator
     * regenerates the tree from it: a realm switched off in a suite's config and not here would
     * come back on the next pass (`@@D-951`).
     */
    realms?: IRealmSwitchMap;
    /**
     * The nodes a `nodeLocal` deployment runs on, when the tenant names them — as a list of names or
     * as a label selector for the cluster to answer. A tenant that says nothing leaves the realm's
     * own configuration in charge, which is the rule every other field here follows.
     *
     * Named `nodeSource` rather than `nodes` on purpose: the spec file the tree writer reads carries
     * `nodes` as the *resolved* names, and one field cannot be both the source and the answer.
     */
    nodeSource?: INodeSource;
    /**
     * Whether this declaration is waiting for its first release.
     *
     * A CR has to exist before the release that names its artifact can patch it, and a pass over a
     * CR whose artifact does not exist yet writes a tree, an Ingress and a fill Job for a suite it
     * cannot start (`@@D-1019`). `draft: true` is how the declaration says "not yet": the operator
     * reports that it is waiting and writes nothing, and the first release clears the flag, which
     * is the same patch that names the artifact.
     */
    draft?: boolean;
}

/**
 * The plan options a CR asks for — only the fields it actually names.
 *
 * A field the CR omits falls back to the realm's own config rather than to a default, so a CR that
 * says nothing about the volume does not silently overrule a suite that configured one. The suite's
 * name is deliberately not one of them: it is the CR's own `metadata.name`, which the operator has
 * without asking (Q4), so there is no field to keep in step with the object it lives on.
 */
export const planOptionsFromSpec = (spec: IBlongDeploymentSpec = {}): Partial<IPlanOptions> => {
    const options: Partial<IPlanOptions> = {};
    if (spec.version !== undefined) options.suiteVersion = spec.version;
    if (spec.frameworkImage !== undefined) options.frameworkImage = spec.frameworkImage;
    if (spec.minFrameworkVersion !== undefined) {
        options.minFrameworkVersion = spec.minFrameworkVersion;
    }
    if (spec.profile !== undefined) options.profile = spec.profile;
    if (spec.entry !== undefined) options.entry = spec.entry;
    if (spec.intents !== undefined) options.intents = spec.intents;
    if (spec.node !== undefined) options.node = spec.node;
    if (spec.prometheus !== undefined) options.prometheus = spec.prometheus;
    if (spec.externalServices !== undefined) options.externalServices = spec.externalServices;
    if (spec.services !== undefined) options.services = spec.services;
    if (spec.servicesNamespace !== undefined) options.servicesNamespace = spec.servicesNamespace;
    if (spec.storageClassName !== undefined) options.storageClassName = spec.storageClassName;
    if (spec.suiteVolume !== undefined) options.suiteVolume = spec.suiteVolume;
    if (spec.portal !== undefined) options.portal = spec.portal;
    if (spec.ingresses !== undefined) options.ingresses = spec.ingresses;
    if (spec.assetServer !== undefined) options.assetServer = spec.assetServer;
    if (spec.realms !== undefined) options.realms = spec.realms;
    if (spec.nodeSource !== undefined) options.nodeSource = spec.nodeSource;
    return options;
};

/** The plan options a realm's merged config asks for. */
export const planOptionsOf = (config: IPlanConfig | undefined): IPlanOptions => ({
    suiteName: config?.suite?.name ?? 'blong-suite',
    suiteVersion: config?.suite?.version,
    namespace: config?.suite?.namespace,
    frameworkImage: config?.suite?.frameworkImage ?? DEFAULT_FRAMEWORK_IMAGE,
    minFrameworkVersion: config?.suite?.minFrameworkVersion,
    install: config?.install,
    entry: config?.suite?.entry,
    intents: config?.suite?.intents,
    node: config?.node,
    prometheus: config?.prometheus,
    profile: config?.profile,
    groups: config?.groups,
    externalServices: config?.externalServices,
    services: config?.services,
    servicesNamespace: config?.servicesNamespace,
    storageClassName: config?.storageClassName,
    // The realm's own answer for the node set, which a CR may override and a `k8s` run ignores
    // (that one can see the cluster itself).
    nodeSource: config?.nodes,
    suiteVolume: config?.suiteVolume,
    portal: config?.portal,
    ingresses: config?.ingresses,
    assetServer: config?.assetServer,
    realms: config?.realms,
    operator: config?.operator,
    secrets: config?.secrets,
    assets: config?.assets,
    crd: config?.crd,
});

/** `planFromRegistry` over a live registry and the merged realm config. */
export const planFor = (
    config: IPlanConfig | undefined,
    registry?: IDescribeCapable,
    spec?: Partial<IPlanOptions>,
    /** The cluster's nodes, which a `nodeLocal` tree cannot be written without (@@D-470). */
    nodes?: string[],
): IDeploymentPlan =>
    // A spec wins only where it names a field: a CR that mentions its own name must not quietly undo a
    // volume the suite configured, which is the rule `planOptionsFromSpec` already keeps field by
    // field .
    planFromRegistry(registryView(registry), {
        ...planOptionsOf(config),
        ...spec,
        ...(nodes?.length ? {nodes} : {}),
    });

/**
 * The node names in a list the cluster adapter answered with.
 *
 * A pure mapping, because the three callers reach the adapter three ways — a handler's own proxy, a
 * port's dispatch, a realm's `local` registry — and each unwraps its own answer. What matters is here:
 * a node without a name is not a node, and a realm loaded without a cluster answers with none, so a
 * plan can say what it is missing rather than leaving every process waiting for a directory nobody
 * fills (@@D-470).
 */
export const clusterNodeNames = (listed: {items?: unknown[]} | undefined): string[] =>
    (listed?.items ?? [])
        .map(item => (item as {metadata?: {name?: string}})?.metadata?.name)
        .filter((name): name is string => typeof name === 'string');
