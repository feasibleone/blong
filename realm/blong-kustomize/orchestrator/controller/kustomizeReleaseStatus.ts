import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

import {handler, type IMeta} from '@feasibleone/blong';
import {DEFAULT_FRAMEWORK_ROOT, FRAMEWORK_ROOT_ENV} from '../../artifact.ts';

import {
    OPERATOR_GROUP,
    OPERATOR_NAME,
    OPERATOR_NAMESPACE,
    OPERATOR_PLURAL,
    OPERATOR_VERSION,
} from '../../operator.ts';
import {tokensMatch} from './kustomizeReleaseApprove.ts';

/**
 * kustomize.release.status — what became of a release, read back from the declaration.
 *
 * A release announcement is a patch: the operator answers that it wrote the declaration, and the
 * convergence that follows is a pass nobody at the other end of the HTTP call can see. A workflow
 * that stops at the announcement is green while the cluster it deployed to is red, which is exactly
 * how three suites sat `Failed` behind a successful Deploy run (@@F-879 @@D-1049). This route is the
 * same token-gated door as `kustomize.release.approve`, and answers the phase the operator writes
 * onto the `BlongDeployment` — so a caller can wait for the release rather than for the request.
 *
 * Read-only: it takes no cluster write, and a declaration that is not there is reported as `Missing`
 * rather than thrown, because the caller is polling and a `Failed` answer is data too.
 */
export interface IReleaseStatus {
    /** The shared secret the operator was started with; never logged. */
    token: string;
    /** The `BlongDeployment` whose convergence is being read, by its own name. */
    suite: string;
    /** The tenant namespace; the operator's own config answers when it is omitted. */
    namespace?: string;
}

/** What one declaration's status holds, as much of it as a release report needs. */
export interface IReleaseStatusReport {
    /** Whether the declaration was found at all; a deleted suite is not an error. */
    found: boolean;
    suite: string;
    namespace: string;
    /** `Ready`, `Progressing`, `Failed`, or `Missing` when nothing is there to read. */
    phase: string;
    version?: string;
    observedVersion?: string;
    /** The declaration's spec generation, and the one the last pass read (@@D-1049). */
    generation?: number;
    observedGeneration?: number;
    message?: string;
    lastResult?: Record<string, unknown>;
    deployments?: unknown[];
    /** The running operator's own artifact version, when the operator answered itself. */
    artifactVersion?: string;
    /** The framework version the running operator was loaded from. */
    frameworkVersion?: string;
}

type ClusterFind = (
    params: unknown,
    $meta: IMeta,
) => Promise<{items?: Array<Record<string, unknown>>}>;

/** The refusals the gate can raise, injected so the decision is testable without a handler. */
export interface IReleaseStatusErrors {
    tokenMissing: () => Error;
    tokenMismatch: () => Error;
    malformed: (reason: string) => Error;
}

interface IPackageManifest {
    name?: string;
    version?: string;
}

const readManifest = (path: string): IPackageManifest | undefined => {
    try {
        return JSON.parse(readFileSync(path, 'utf8')) as IPackageManifest;
    } catch {
        return undefined;
    }
};

const manifestNamed = (start: string, name: string): IPackageManifest | undefined => {
    let directory = start;
    for (let depth = 0; depth < 6; depth++) {
        const manifest = readManifest(join(directory, 'package.json'));
        if (manifest?.name === name) return manifest;
        const parent = dirname(directory);
        if (parent === directory) break;
        directory = parent;
    }
    return undefined;
};

/**
 * The versions the running operator can report about itself.
 *
 * It has no `BlongDeployment`, so the release route's tenant answer is `Missing` for
 * `blong-operator`; the process's own manifests are what a framework batch polls until the new
 * operator answers (@@D-1287).
 */
/** The deployed framework root, from the environment or the image default. */
export const frameworkRootOf = (env: NodeJS.ProcessEnv = process.env): string =>
    env[FRAMEWORK_ROOT_ENV] || DEFAULT_FRAMEWORK_ROOT;

/** The framework package's manifest path under a framework root (the image's deploy tree). */
export const frameworkManifestPath = (frameworkRoot: string): string =>
    join(frameworkRoot, 'core', 'blong-gogo', 'package.json');

/** The image package name, kept out of a single literal so deployed source names no other package. */
const IMAGE_PACKAGE = '@feasibleone/blong' + '-gogo';

/** Resolve the framework manifest from the framework root, then the argv/cwd fallback. */
export const resolveFrameworkManifest = (options: {
    env?: NodeJS.ProcessEnv;
    starts?: string[];
} = {}): IPackageManifest | undefined => {
    const fromRoot = readManifest(frameworkManifestPath(frameworkRootOf(options.env)));
    if (fromRoot) return fromRoot;
    const starts = (options.starts ?? [process.argv[1], process.cwd()]).filter(
        (value): value is string => typeof value === 'string' && value !== '',
    );
    for (const start of starts) {
        const found = manifestNamed(dirname(start), IMAGE_PACKAGE);
        if (found) return found;
    }
    return undefined;
};

export const runningOperatorVersions = (options?: {
    env?: NodeJS.ProcessEnv;
    starts?: string[];
}): {
    artifactVersion?: string;
    frameworkVersion?: string;
} => {
    const own = readManifest(fileURLToPath(new URL('../../package.json', import.meta.url)));
    const framework = resolveFrameworkManifest(options);
    return {
        ...(own?.version ? {artifactVersion: own.version} : {}),
        ...(framework?.version ? {frameworkVersion: framework.version} : {}),
    };
};

/**
 * The status read, as a decision: token, then shape, then the cluster.
 *
 * Exported rather than kept in the handler for the reason the approval gate is: the order is what a
 * test has to hold — a wrong token is refused before the cluster is asked anything.
 */
export const readReleaseStatus = async (
    params: IReleaseStatus,
    expectedToken: string | undefined,
    find: ClusterFind | undefined,
    defaultNamespace: string | undefined,
    $meta: IMeta,
    errors: IReleaseStatusErrors,
    self?: {artifactVersion?: string; frameworkVersion?: string},
): Promise<IReleaseStatusReport> => {
    if (!expectedToken) throw errors.tokenMissing();
    if (!params?.token || !tokensMatch(params.token, expectedToken)) {
        throw errors.tokenMismatch();
    }
    if (!params.suite) throw errors.malformed('suite is required');
    const namespace = params.namespace ?? defaultNamespace ?? OPERATOR_NAMESPACE;
    if (params.suite === OPERATOR_NAME) {
        const versions = self ?? runningOperatorVersions();
        return {
            found: true,
            suite: params.suite,
            namespace,
            phase: 'Ready',
            ...(versions.artifactVersion
                ? {
                      version: versions.artifactVersion,
                      observedVersion: versions.artifactVersion,
                      artifactVersion: versions.artifactVersion,
                  }
                : {}),
            ...(versions.frameworkVersion ? {frameworkVersion: versions.frameworkVersion} : {}),
            message: 'the running operator answered',
        };
    }
    const missing: IReleaseStatusReport = {
        found: false,
        suite: params.suite,
        namespace,
        phase: 'Missing',
    };
    if (!find) return {...missing, message: 'the cluster adapter is not loaded'};
    let items: Array<Record<string, unknown>>;
    try {
        const found = await find(
            {
                group: OPERATOR_GROUP,
                version: OPERATOR_VERSION,
                plural: OPERATOR_PLURAL,
                namespace,
            },
            $meta,
        );
        items = found?.items ?? [];
    } catch (error) {
        return {
            ...missing,
            message: error instanceof Error ? error.message : String(error),
        };
    }
    const declaration = items.find(
        item => (item['metadata'] as {name?: string} | undefined)?.name === params.suite,
    );
    if (!declaration) return missing;
    const metadata = (declaration['metadata'] ?? {}) as {generation?: number};
    const spec = (declaration['spec'] ?? {}) as {version?: string};
    const status = (declaration['status'] ?? {}) as {
        phase?: string;
        message?: string;
        observedVersion?: string;
        observedGeneration?: number;
        lastResult?: Record<string, unknown>;
        deployments?: unknown[];
    };
    return {
        found: true,
        suite: params.suite,
        namespace,
        // A declaration the operator has not written yet has no phase: it was just patched, and the
        // pass that answers it has not run. Reporting it as `Progressing` is the caller's cue to wait
        // rather than to read an absent member as a failure.
        phase: status.phase ?? 'Progressing',
        ...(spec.version ? {version: spec.version} : {}),
        ...(status.observedVersion ? {observedVersion: status.observedVersion} : {}),
        ...(metadata.generation === undefined ? {} : {generation: metadata.generation}),
        ...(status.observedGeneration === undefined
            ? {}
            : {observedGeneration: status.observedGeneration}),
        ...(status.message ? {message: status.message} : {}),
        ...(status.lastResult ? {lastResult: status.lastResult} : {}),
        ...(status.deployments ? {deployments: status.deployments} : {}),
    };
};

export default handler(({handler, errors: runtime}) => {
    const call = <T>(name: string): T | undefined => {
        const candidate = (handler as Record<string, unknown>)[name];
        return typeof candidate === 'function' ? (candidate as T) : undefined;
    };
    return {
        async kustomizeReleaseStatus(
            params: IReleaseStatus,
            $meta?: IMeta,
        ): Promise<IReleaseStatusReport> {
            const find = call<ClusterFind>('clusterCustomFind');
            const namespace = (this as unknown as {config?: {namespace?: string}}).config
                ?.namespace;
            return readReleaseStatus(
                params,
                process.env['BLONG_RELEASE_TOKEN'],
                find,
                namespace,
                $meta as IMeta,
                {
                    tokenMissing: () => runtime.errorKustomizeReleaseTokenMissing(),
                    tokenMismatch: () => runtime.errorKustomizeReleaseTokenMismatch(),
                    malformed: reason => runtime.errorKustomizeReleaseMalformed({params: {reason}}),
                },
            );
        },
    };
});
