#!/usr/bin/env -S node
/**
 * runbook/runbookSuiteDeploy.ts — deploy a suite's generated kustomize tree to a multi-node k3d
 * cluster and check the result.
 *
 * The runbook, as a handler: `blong-int-kustomize suite deploy` is the CLI's way in, the developer's
 * cycle composes it with the machine half, and a caller that has its own image and artifacts reaches
 * it through the framework. It builds nothing and fetches nothing — its image and its artifacts come
 * from wherever the caller points it — and it never creates a cluster it did not find, because a run
 * pointed at one that is not there has to say so rather than build a second (F-446).
 *
 * The cluster is created only if it is missing, and the framework image must already be pullable by it
 * — a build needs a container runtime the CI runner owns rather than the cluster, which is the other
 * half of the pair (`runbookMachinePrepare`).
 */
import {handler} from '@feasibleone/blong';
import {fileURLToPath} from 'node:url';

import {overlayOf} from '../../lib/artifacts.ts';
import {
    backingServicesCheck,
    externalNameAliasReport,
    migrationStepRan,
    noSemlogReference,
    podsOnNodesReport,
    portalChecks,
    suiteVersionDirectoryReport,
} from '../../lib/checks.ts';
import {
    applyTree,
    clusterEnsure,
    declarationApply,
    identityEnsure,
    nodeNames,
    rolloutRestart,
    rolloutStatus,
    waitForWorkloads,
} from '../../lib/cluster.ts';
import {fail, handlerIo, type IStepIo} from '../../lib/exec.ts';
import {keysEnsure, keysEnsureAroundRollout} from '../../lib/keys.ts';
import {artifactSourceError} from '../../lib/rules.ts';
import {operatorTreeGenerate, suiteTreeGenerate} from '../../lib/trees.ts';
import {type IProvisionOptions, provisionUser, retireUser} from '../../lib/users.ts';

/** The repository root, taken from where this file is rather than from `git`. */
const root = fileURLToPath(new URL('../../../..', import.meta.url)).replace(/\/$/, '');

export interface IRunbookOptions {
    cluster: string;
    namespace: string;
    /** The suite's entry, relative to the working directory the tree is generated in. */
    suiteEntry: string;
    /** Where the suite's tree is written, relative to the working directory. */
    tree: string;
    agents: number;
    serviceOff?: string;
    /**
     * A service the tenant brings itself, and the databases it has to create.
     *
     * The mirror of `serviceOff`, because the interesting half of `serviceOff` needs something to switch
     * off: a pass that removes what its declaration stopped naming is only visible when an earlier pass
     * brought it, and the tenant's workload surviving that pass is the decision (`@@D-461`). The databases
     * travel with it for the reason a config file names them at all: a `k8s` run cannot read them off the
     * `release` block that dials the database (`@@T-277`).
     */
    serviceOn?: string;
    serviceDatabases: string[];
    frameworkImage: string;
    frameworkVersion: string;
    /** Where the operator's own install tree is written; the tenant tree is `tree`. */
    operatorTree: string;
    operatorArtifactUrl?: string;
    /**
     * What the published artifacts *are*, as opposed to where they are.
     *
     * The publisher computes them (the machine half has just written the archives) and the tree turns
     * them into the names a volume and an attempt are given (D-469, D-471). An artifact nobody stamped
     * falls back to its version, which is what a released deployment whose CR names no digest gets.
     */
    suiteDigest?: string;
    operatorDigest?: string;
    /** Drop the caches and restart everything, so the cluster runs what was just published. */
    refresh: boolean;
    /** Whether this run may create its cluster: CI says so with `CREATE_CLUSTER=1`. */
    createCluster: boolean;
    /** The credential the login round trip is checked with, when the cluster was seeded with one. */
    credentials?: {user?: string; password?: string};
}

export const runbookOptions = (env = process.env): IRunbookOptions => ({
    cluster: env['CLUSTER'] ?? 'blong-e2e',
    namespace: env['NAMESPACE'] ?? 'blong-suite',
    suiteEntry: env['SUITE_ENTRY'] ?? './index.ts',
    tree: env['TREE'] ?? 'system/kustomize',
    agents: Number(env['AGENTS'] ?? 1),
    serviceOff: env['SERVICE_OFF'] || undefined,
    serviceOn: env['SERVICE_ON'] || undefined,
    serviceDatabases: (env['SERVICE_ON_DATABASES'] ?? '')
        .split(',')
        .map(name => name.trim())
        .filter(Boolean),
    frameworkImage: env['FRAMEWORK_IMAGE'] ?? 'docker.io/library/blong-gogo',
    frameworkVersion: env['FRAMEWORK_VERSION'] ?? '1',
    operatorTree: env['OPERATOR_TREE'] ?? `${root}/realm/blong-kustomize/system/operator`,
    operatorArtifactUrl: env['OPERATOR_ARTIFACT_URL'] || undefined,
    suiteDigest: env['ARTIFACT_DIGEST'] || undefined,
    operatorDigest: env['OPERATOR_ARTIFACT_DIGEST'] || undefined,
    refresh: env['REFRESH'] !== '0',
    createCluster: env['CREATE_CLUSTER'] === '1',
    credentials: {user: env['BLONG_TEST_USER'], password: env['BLONG_TEST_PASSWORD']},
});

/**
 * The login the run provisions for itself, where no seed is named.
 *
 * `BLONG_TEST_USER` wins when a caller has one — the CI cluster is a throwaway whose database the
 * test seed was written to. Otherwise the run makes its own login and removes it, because the
 * deployment this runbook is normally pointed at faces the internet and must carry no seed at all
 * (`@@D-952`). The role is the only thing named here; the database, its credentials and the forward
 * that reaches it come from the deployment.
 */
export const userOptions = (namespace: string, env = process.env): IProvisionOptions => ({
    namespace,
    role: env['BLONG_TEST_ROLE'] || undefined,
});

/**
 * The half a running cluster keeps: the pods a published artifact replaces.
 *
 * A cluster keeps what it already fetched *and* what it already started: a pod keeps executing the code
 * it began with, so a pod that does not restart keeps serving the previous artifact even after the
 * directory beside it changed. There is nothing to re-fetch — the volume is named after the artifact, so
 * a changed one is a *different* directory and a fill Job the tree itself applies (D-469, D-470) — which
 * is why this restarts the processes and nothing else. On an empty cluster it is a no-op, which is why
 * it runs unconditionally rather than behind a flag; `REFRESH=0` is for a run that only wants the
 * objects applied.
 */
const workloadRefresh = async (options: IRunbookOptions, io: IStepIo): Promise<void> => {
    if (!options.refresh) return;
    io.say('refresh');
    await rolloutRestart({namespace: 'blong-system', resource: 'deployment/blong-operator'}, io);
    await rolloutRestart({namespace: options.namespace, resource: 'deployment'}, io);
    await rolloutStatus({namespace: 'blong-system', resource: 'deployment/blong-operator'}, io);
};

/** The whole run, from the cluster to the last assertion. */
export const runK3dE2e = async (options: IRunbookOptions, io: IStepIo): Promise<void> => {
    io.say(`cluster ${options.cluster}`);
    await clusterEnsure(
        {
            cluster: options.cluster,
            agents: options.agents,
            create: options.createCluster,
        },
        io,
    );
    await nodeNames(io);
    await runK3dE2eGenerated(options, io);
};

/**
 * The operator's half: regenerate its install tree and make the cluster run it.
 *
 * One operator per cluster (Phase 15 A): its tree carries the Deployment, the cluster-scoped rights and
 * the CRD, which a suite tree deliberately does not. Regenerated here rather than applied from the
 * repository, because the committed tree names the published framework image while a run is given its
 * own — and the operator runs *this realm* from an artifact rather than from the image, so a change to
 * the realm reaches a cluster only when that artifact is republished and this runs (@@D-653).
 *
 * Exported because two callers need exactly this and nothing else: a suite deploy, which installs the
 * operator before it applies a tenant's objects, and `operator deploy`, which updates one without
 * touching a suite.
 */
export const operatorInstall = async (options: IRunbookOptions, io: IStepIo): Promise<void> => {
    io.say(`generate ${options.operatorTree}`);
    await operatorTreeGenerate(
        {
            root,
            outputDir: options.operatorTree,
            frameworkImage: options.frameworkImage,
            version: options.frameworkVersion,
            artifactUrl: options.operatorArtifactUrl,
            digest: options.operatorDigest,
        },
        io,
    );
    // The pair a namespace shares is written *before* the pods that read it: the operator would create
    // it on its own reconcile pass, but its pod serves the deployment UI from its first start, and a
    // tenant's Deployments applied a moment before that pass would run on the framework's per-process
    // fallback until they restarted. Written again after the rollout, because an operator pod from the
    // previous revision keeps reconciling until it is gone (T-252, T-278).
    await keysEnsureAroundRollout(
        {
            root,
            namespace: 'blong-system',
            rollout: async () => {
                // The overlay, not the tree: a split tree's `local/` is what composes the base with the
                // values this deploy owns (D-475).
                await applyTree({tree: overlayOf(options.operatorTree)}, io);
                await rolloutStatus(
                    {namespace: 'blong-system', resource: 'deployment/blong-operator'},
                    io,
                );
            },
        },
        io,
    );
};

/**
 * The part a caller that already published its artifacts runs.
 *
 * Split out because that is exactly the split the two halves have: a developer's cycle brings its own
 * image and artifacts and then runs this, and a CI job that installed this revision a moment ago runs
 * this alone. Nothing here talks to `podman`, `rush` or the host.
 */
export const runK3dE2eGenerated = async (options: IRunbookOptions, io: IStepIo): Promise<void> => {
    io.say(`generate ${options.tree}`);
    await suiteTreeGenerate(
        {
            root,
            entry: options.suiteEntry,
            tree: options.tree,
            serviceOff: options.serviceOff,
            serviceOn: options.serviceOn,
            serviceDatabases: options.serviceDatabases,
            digest: options.suiteDigest,
        },
        io,
    );

    io.say('install the operator');
    await operatorInstall(options, io);

    io.say('apply');
    // Before the tree: the `ServiceAccount` its pods run as is the tenant's, written by the draft and
    // not by a pass (`@@D-1045`). A run that skipped that step applies Deployments and Jobs whose pods
    // are every one refused `serviceaccount "blong" not found`, and then waits on them — which reads
    // as a slow cluster rather than as a missing step. The CI job runs `init` and `provision apply`
    // above this one; a developer's `cycle run` does not, and gets this sentence instead.
    await identityEnsure({namespace: options.namespace}, io);
    // The Secret goes in before the pods that read it, and the write makes its own namespace first: a
    // Secret cannot be written into one that is not there yet, and the tree applied next carries that
    // Namespace too, so the create is the same object arriving a moment early.
    await keysEnsure({root, namespace: options.namespace}, io);
    await applyTree({tree: overlayOf(options.tree)}, io);
    // And the declaration, which the tree no longer applies: it ships as an example beside the base,
    // because which suite a namespace runs is the tenant's act (D-507) — and this run is that tenant.
    // Applying it is what makes the operator reconcile *this* revision, and what carries a switch a
    // `SERVICE_OFF` run generated with; without it the operator keeps reading whatever declaration an
    // earlier run left, which is how a switched-off service stayed switched off across a full cycle.
    await declarationApply({tree: options.tree}, io);
    await workloadRefresh(options, io);

    io.say('wait');
    await waitForWorkloads({namespace: options.namespace}, io);

    io.say('the release step ran');
    await migrationStepRan({namespace: options.namespace}, io);

    io.say('portals');
    // The login round trip provisions its own account and removes it again: a deployment that faces
    // the internet must not carry a test seed, and a run that assumed one could only check the
    // credential tables where somebody had already put a known password (`@@D-952`).
    const own = options.credentials?.user ? undefined : userOptions(options.namespace);
    // Provisioning is inside the guard, not before it: it opens a port-forward, and a run whose
    // login could not be created has to close that forward on its way out. A `kubectl port-forward`
    // left alive keeps the process alive after the verdict, and the step then waits for the
    // workflow's own budget rather than failing — the two identical timeouts in the runbook's
    // history (@@F-863).
    let provisioned: Awaited<ReturnType<typeof provisionUser>> | undefined;
    try {
        provisioned = own ? await provisionUser(own, io) : undefined;
        await portalChecks(
            {
                namespace: options.namespace,
                // The shapes differ by one field name — `portalChecks` takes `{user, password}` — and
                // passing the provisioned object through unchanged is a login that reads as unset,
                // which the check answers by *skipping* the round trip it exists for.
                credentials: options.credentials?.user
                    ? options.credentials
                    : provisioned
                      ? {user: provisioned.userName, password: provisioned.password}
                      : undefined,
            },
            io,
        );
    } finally {
        if (provisioned && own) await retireUser(provisioned, own, io);
        else own?.database?.forward?.stop();
    }

    io.say('pods on which nodes');
    await podsOnNodesReport({namespace: options.namespace}, io);

    io.say('a released process renders no semlog reference');
    await noSemlogReference({namespace: options.namespace}, io);

    io.say('services');
    await io.run('kubectl', ['-n', options.namespace, 'get', 'services']);
    io.say('external name alias');
    await externalNameAliasReport({namespace: options.namespace}, io);

    io.say('the services the deployment brought with it');
    await backingServicesCheck(
        {namespace: options.namespace, tree: options.tree, serviceOff: options.serviceOff},
        io,
    );

    io.say('suite version directory on each node');
    await suiteVersionDirectoryReport({namespace: options.namespace}, io);
};

/** What a run reports back: where it went, and that it finished. */
export interface IRunbookReport {
    cluster: string;
    namespace: string;
    tree: string;
    done?: boolean;
    prepared?: boolean;
}

/**
 * runbook.suite.deploy — the runbook, as one handler.
 *
 * What it reports is what it was pointed at; what it *says* travels through the framework's logger, so
 * a run is read in the log viewer rather than only in a scrollback.
 */
export default handler(() => ({
    async runbookSuiteDeploy(params: Partial<IRunbookOptions> = {}): Promise<IRunbookReport> {
        const io = handlerIo(this);
        // A flag is an override, not the only way in: the environment carries what CI sets, and what
        // the command line names is applied over it.
        const options: IRunbookOptions = {
            ...runbookOptions(),
            ...Object.fromEntries(
                Object.entries(params).filter(([, value]) => value !== undefined),
            ),
        };
        const wrongSource = artifactSourceError({
            artifactUrl: process.env['ARTIFACT_URL'],
            artifactPath: process.env['ARTIFACT_PATH'],
        });
        if (wrongSource) fail(wrongSource, 2);
        await runK3dE2e(options, io);
        io.log(`tear down with: k3d cluster delete ${options.cluster}`);
        return {
            cluster: options.cluster,
            namespace: options.namespace,
            tree: options.tree,
            done: true,
        };
    },
}));
