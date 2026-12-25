/**
 * operator.ts — what the suite's operator is allowed to do.
 *
 * The realm applies manifests on the suite's behalf, so it needs write verbs that the
 * deployment UI deliberately does not have. That is two identities rather than one
 * widened one (@@D-373): the `rbac/` objects in `generator.ts` stay read-only and belong to
 * the UI, and the operator gets its own ServiceAccount, its Role and RoleBinding in each namespace
 * it converges, and its ClusterRole and ClusterRoleBinding, from here. *
 * A pass writes the *suite's* identity — its ServiceAccount and the role its pods run under —
 * because those are what its own Jobs and Deployments need, and a tenant that had to apply them
 * first is a chicken-and-egg the deployment lost: the Jobs were created and their pods refused
 * with `serviceaccount "blong" not found`. The operator's own grants are the exception the rules
 * below state, and the reason it may hold these verbs at all @@D-1045. *
 * This module holds the policy only — the permission lists and the names they bind to —
 * because that is the part worth reading on its own. The object shapes are built in
 * `generator.ts`, beside every other manifest.
 */

/** The suffix naming the operator's objects, inside the namespace and across the cluster. */
export const OPERATOR_SUFFIX = '-operator';

/**
 * The operator's name, wherever it is installed.
 *
 * Static on purpose, and the reason one operator serves a cluster: tooling has to be able to name it
 * without first discovering which suite happens to be deployed — kubectl, an alert, a runbook. The
 * suite a CR belongs to is in the CR's labels, not in the operator's name (Phase 15 A).
 */
export const OPERATOR_NAME = 'blong-operator';

/** The namespace the operator is installed into: one per cluster, beside nothing else. */
export const OPERATOR_NAMESPACE = 'blong-system';

/** The custom resource the CRD installs, as the operator's cluster role must spell it. */
export const OPERATOR_GROUP = 'blong.feasible.one';
export const OPERATOR_PLURAL = 'blongdeployments';
/**
 * The served version of that resource.
 *
 * Named once because three places have to agree on it: the CRD says which version it serves, the CR
 * says which one it is an instance of, and the loop has to name it to read either — the cluster
 * adapter reaches a custom resource only through the group, version and plural, which is also how
 * the watch verb builds its path.
 */
export const OPERATOR_VERSION = 'v1alpha1';

export interface IPolicyRule {
    apiGroups: string[];
    resources: string[];
    verbs: string[];
}

/** Reading and converging: what a reconcile pass needs and nothing beyond it. */
const WRITE = ['get', 'list', 'watch', 'create', 'update', 'patch', 'delete'];

/** The verbs the suite's own `Role` carries: read-only, because the deployment UI reads and does not
 * converge. It is applied by the draft, not by a pass (`@@D-1045`). */
export const READ = ['get', 'list', 'watch'];

/**
 * The namespaced kinds the apply half touches, grouped by the API that serves them.
 *
 * These are the resource types `apply.ts` maps generated kinds onto, so a kind the operator can apply
 * is a kind it may write: the two lists are one decision seen from two sides, and a kind added to one
 * without the other fails at apply time with a 403 rather than at review time.
 *
 * Workloads only. Identity — a ServiceAccount, a Role, any RoleBinding — is not here and cannot be:
 * the draft provisions it per namespace, because a Role a pass may write is a Role a pass can widen,
 * and the API server only asks that question (`escalate`, `bind`) when the writer holds the verbs
 * that put it there (`@@D-1045`).
 */
export const OPERATOR_NAMESPACED_RULES: IPolicyRule[] = [
    {
        apiGroups: [''],
        resources: ['services', 'configmaps', 'secrets', 'persistentvolumeclaims'],
        verbs: WRITE,
    },
    // Read, never write: a pass waiting on a rollout asks the pods why they are not ready, which is
    // the one thing a count cannot say (`@@F-1051`). Listing them was a 403 until the grant named
    // them, and a pod is not the operator's to change.
    {apiGroups: [''], resources: ['pods'], verbs: READ},
    {apiGroups: ['apps'], resources: ['deployments', 'daemonsets', 'statefulsets'], verbs: WRITE},
    {apiGroups: ['batch'], resources: ['jobs', 'cronjobs'], verbs: WRITE},
    {apiGroups: ['networking.k8s.io'], resources: ['ingresses', 'networkpolicies'], verbs: WRITE},
];

/**
 * The verbs a check has to ask the cluster for, derived from the grant itself.
 *
 * `blong-kustomize provision verify` asks the API server about each of these with the operator's own
 * identity, so a namespace still carrying yesterday's grant answers `no` instead of failing every
 * pass later. It is derived rather than written out: a check with a list of its own is a check that
 * drifts, and the one that drifted (`create serviceaccounts` alone) said `ok` while the operator
 * could not write what it applies (`@@F-872`). One verb per resource is enough, because a rule grants
 * a kind a set of verbs or none of them, and every rule here writes.
 */
export const OPERATOR_GRANT_PROBES: {verb: string; resource: string}[] =
    OPERATOR_NAMESPACED_RULES.flatMap(rule =>
        rule.resources.map(resource => ({
            // A rule that writes is asked whether it may create; a rule that only reads is asked
            // whether it may list, because asking it to create would report a grant wrong that is
            // exactly as wide as it should be.
            verb: rule.verbs.includes('create') ? 'create' : 'list',
            resource,
        })),
    ).filter(
        (probe, index, probes) =>
            probes.findIndex(other => other.resource === probe.resource) === index,
    );

/**
 * The environment the operator's container is started with.
 *
 * The image owns the command line, so a process switch has to travel in the environment — and the
 * port reads these same names, which is what keeps the generated Deployment and the code that obeys
 * it from drifting apart. The suite's own config wins over them, so a developer can run a loop
 * locally by configuring it rather than by exporting anything.
 */
export const OPERATOR_ENV = {
    /** Seconds between reconcile passes. */
    intervalSeconds: 'BLONG_CONTROLLER_INTERVAL',
    /** `cr` to reconcile the suite's custom resource, `registry` to reconcile what is loaded. */
    from: 'BLONG_CONTROLLER_FROM',
    /** `true` to let a pass change the cluster, `false` to only report. */
    apply: 'BLONG_CONTROLLER_APPLY',
    /**
     * The shared secret a release presents; absent makes the release route refuse.
     *
     * Deliberately not `BLONG_RELEASE_TOKEN`: `rc` reads every `BLONG_<intent>_*` variable into the
     * config under the suffix key, so that name arrived as an unknown root key `TOKEN` once config
     * validation started judging the platform root. The handlers still accept the old name so a pod
     * started from a Deployment written by an older operator can roll itself forward.
     */
    releaseToken: 'BLONG_OPERATOR_TOKEN',
    /**
     * `true` to let a pass remove what the declaration stopped naming.
     *
     * A word of its own rather than part of `apply`, because a converge and a removal are different
     * intentions: the second one cannot be walked back, and a deployment may want its processes
     * updated without anything ever being deleted. Deletion is scoped to the suite's namespace
     * (@@D-461).
     */
    prune: 'BLONG_CONTROLLER_PRUNE',
} as const;

/**
 * How big the operator's container is.
 *
 * Its own sizing rather than the suite default in `plan.ts`, because a pass runs a generation child —
 * a complete framework run of the suite's artifact — inside this same container, and the two share
 * one cgroup. Measured in the dev cluster: a 250MB process beside children of about 160MB each, which
 * is why the 512Mi default was OOMKilled on the first pass (@@D-749).
 */
export const OPERATOR_RESOURCES = {
    requests: {cpu: '50m', memory: '256Mi'},
    limits: {cpu: '1', memory: '1Gi'},
} as const;

/**
 * The two identity questions and the one verb each needs: a `TokenReview` and a `SubjectAccessReview`,
 * both cluster-scoped (@@D-376).
 */
export const AUTH_REVIEW_RULES: IPolicyRule[] = [
    {apiGroups: ['authentication.k8s.io'], resources: ['tokenreviews'], verbs: ['create']},
    {apiGroups: ['authorization.k8s.io'], resources: ['subjectaccessreviews'], verbs: ['create']},
];

/**
 * The custom resource and its status, plus the review and node-list rules the operator needs
 * (@@F-430).
 */
export const OPERATOR_CLUSTER_RULES: IPolicyRule[] = [
    {apiGroups: [OPERATOR_GROUP], resources: [OPERATOR_PLURAL], verbs: WRITE},
    {
        apiGroups: [OPERATOR_GROUP],
        resources: [`${OPERATOR_PLURAL}/status`],
        verbs: ['get', 'update', 'patch'],
    },
    {apiGroups: [''], resources: ['nodes'], verbs: ['get', 'list']},
    ...AUTH_REVIEW_RULES,
];

/**
 * How a suite is doing, in the four words a reader can act on.
 *
 * `Progressing` is not only what a stalled pass says: a suite that has just been applied is not
 * ready yet, because a Deployment is available or it is not, and a pass that has to wait for one
 * would be a pass that pretends the cluster is faster than it is.
 */
export type StatusPhase = 'Pending' | 'Progressing' | 'Ready' | 'Failed' | 'Draft';

/** What a pass leaves behind for a reader of the CR — the counts, and when they were counted. */
export interface IStatusResult {
    at: string;
    created: number;
    updated: number;
    unchanged: number;
    obsolete: number;
    /** What the pass removed: obsolete objects inside the suite's namespace (@@D-461). */
    deleted: number;
    failures: number;
}
