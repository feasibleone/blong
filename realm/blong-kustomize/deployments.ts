import type {IMeta} from '@feasibleone/blong';

import {OPERATOR_GROUP, OPERATOR_PLURAL, OPERATOR_VERSION} from './operator.ts';

type ClusterCall = (params: unknown, $meta: IMeta) => Promise<unknown>;

/** The shape the cluster adapter returns for a Deployment. */
export interface IClusterDeployment {
    metadata?: {name?: string; namespace?: string; uid?: string; creationTimestamp?: string};
    status?: {availableReplicas?: number; replicas?: number};
}

interface IBlongDeploymentRef {
    metadata?: {namespace?: string};
    spec?: {servicesNamespace?: string};
}

/**
 * One row of the Deployment list.
 *
 * Named rather than left as `unknown`, because this is the type the framework turns into the
 * method's schema: the page's column titles, the OpenAPI document and the handler all read from it,
 * and an unnamed row makes all three describe nothing. The status is the two values the mapping
 * below can produce, so a client that renders it can be exhaustive.
 */
export interface IKustomizeDeploymentRow {
    /** The object's UID, falling back to its name when the cluster gives no UID. */
    deploymentId?: string;
    deploymentName?: string;
    /** The namespace the Deployment lives in — the operator serves several suites. */
    deploymentNamespace?: string;
    deploymentStatus: 'ready' | 'pending';
    createdAt?: string;
}

/** Map a cluster Deployment object onto the row the model renders. */
export const deploymentRowOf = (
    deployment: IClusterDeployment,
    namespace: string,
): IKustomizeDeploymentRow => ({
    deploymentId: deployment.metadata?.uid ?? deployment.metadata?.name,
    deploymentName: deployment.metadata?.name,
    deploymentNamespace: deployment.metadata?.namespace ?? namespace,
    deploymentStatus: deployment.status?.availableReplicas ? 'ready' : 'pending',
    createdAt: deployment.metadata?.creationTimestamp,
});

/**
 * The namespaces the deployment list covers when the caller names none.
 *
 * One operator serves every suite declared to it, and the deployments a reader wants to watch are
 * those suites' processes, not the operator's own: an earlier version listed only the namespace the
 * realm is configured with, which put a single `blong-operator` row on the page. The declarations
 * it reconciles are the map from this process to the rest of the cluster, and each one names the
 * tenant namespace and (when it brings backing services) the services namespace. A process that may
 * not read declarations — a tenant or a caller with no cluster grant — keeps the configured
 * namespace as its answer rather than failing the whole page.
 */
export const deploymentNamespaces = async (
    requested: string | undefined,
    configured: string | undefined,
    listCrs: ClusterCall | undefined,
    $meta?: IMeta,
): Promise<string[]> => {
    if (requested) return [requested];
    const namespaces = new Set<string>();
    if (configured) namespaces.add(configured);
    if (listCrs) {
        try {
            const found = (await listCrs(
                {
                    group: OPERATOR_GROUP,
                    version: OPERATOR_VERSION,
                    plural: OPERATOR_PLURAL,
                    namespaced: false,
                },
                $meta as IMeta,
            )) as {items?: IBlongDeploymentRef[]};
            for (const declaration of found?.items ?? []) {
                const tenant = declaration.metadata?.namespace;
                if (tenant) namespaces.add(tenant);
                const services = declaration.spec?.servicesNamespace;
                if (services) namespaces.add(services);
            }
        } catch {
            // The configured namespace is still an answer; only the wider list needs the grant.
        }
    }
    return [...namespaces];
};

/** One branch of the namespace navigator on the Deployments page. */
export interface IDeploymentNamespaceRow {
    namespaceName: string;
}

/**
 * The navigator's namespaces: the managed namespaces that actually hold a Deployment.
 *
 * A namespace named by a CR only for its backing services has no Deployment for the table to show,
 * so it is omitted rather than offered as a branch that opens on an empty table. A namespace the
 * operator may not read is skipped, as it is in `kustomize.deployment.find`.
 */
export const deploymentNamespaceRows = async (
    configured: string | undefined,
    deps: {findDeployments: ClusterCall; listCrs?: ClusterCall},
    $meta?: IMeta,
): Promise<IDeploymentNamespaceRow[]> => {
    const namespaces = await deploymentNamespaces(undefined, configured, deps.listCrs, $meta);
    const items: IDeploymentNamespaceRow[] = [];
    for (const namespace of namespaces) {
        try {
            const result = (await deps.findDeployments({namespace}, $meta as IMeta)) as {
                items?: unknown[];
            };
            if (result?.items?.length) items.push({namespaceName: namespace});
        } catch {
            continue;
        }
    }
    return items.sort((left, right) => left.namespaceName.localeCompare(right.namespaceName));
};
