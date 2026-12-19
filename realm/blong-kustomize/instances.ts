import type {IMeta} from '@feasibleone/blong';

import {OPERATOR_GROUP, OPERATOR_PLURAL, OPERATOR_VERSION} from './operator.ts';
import type {IBlongDeploymentSpec} from './plan.ts';

type ClusterCall = (params: unknown, $meta: IMeta) => Promise<unknown>;

/** The BlongDeployment object the cluster adapter returns for a custom find. */
export interface IBlongDeploymentResource {
    metadata?: {name?: string; namespace?: string; uid?: string; creationTimestamp?: string};
    spec?: IBlongDeploymentSpec;
    status?: {
        phase?: string;
        observedVersion?: string;
        message?: string;
        lastResult?: {at?: string};
    };
}

/**
 * One row of the Instances page: a BlongDeployment declaration, not a Kubernetes Deployment.
 *
 * The row carries the CR's own address (name and namespace) and the status the operator wrote back,
 * so a reader sees which suites are declared and where each one says it is.
 */
export interface IKustomizeInstanceRow {
    /** The CR's UID, falling back to its name when the cluster gives no UID. */
    instanceId?: string;
    instanceName?: string;
    instanceNamespace?: string;
    instancePhase?: string;
    instanceVersion?: string;
    instanceObservedVersion?: string;
    instanceProfile?: string;
    instanceVolumeBackend?: string;
    instanceServicesNamespace?: string;
    instanceMessage?: string;
    instanceLastResultAt?: string;
    createdAt?: string;
}

/** The coordinates every BlongDeployment read uses. */
export const INSTANCE_COORDINATES = {
    group: OPERATOR_GROUP,
    version: OPERATOR_VERSION,
    plural: OPERATOR_PLURAL,
} as const;

/** Map a BlongDeployment resource onto the row the model renders. */
export const instanceRowOf = (resource: IBlongDeploymentResource): IKustomizeInstanceRow => ({
    instanceId: resource.metadata?.uid ?? resource.metadata?.name,
    instanceName: resource.metadata?.name,
    instanceNamespace: resource.metadata?.namespace,
    instancePhase: resource.status?.phase ?? (resource.spec?.draft ? 'Draft' : 'Pending'),
    instanceVersion: resource.spec?.version,
    instanceObservedVersion: resource.status?.observedVersion,
    instanceProfile: resource.spec?.profile,
    instanceVolumeBackend: resource.spec?.suiteVolume?.backend,
    instanceServicesNamespace: resource.spec?.servicesNamespace,
    instanceMessage: resource.status?.message,
    instanceLastResultAt: resource.status?.lastResult?.at,
    createdAt: resource.metadata?.creationTimestamp,
});

/**
 * Read the BlongDeployment declarations, optionally narrowed to one namespace.
 */
export const instanceList = async (
    params: {namespace?: string},
    listCrs: ClusterCall | undefined,
    $meta?: IMeta,
): Promise<IKustomizeInstanceRow[]> => {
    if (!listCrs) throw new Error('kustomize.instance.find: the cluster adapter is not loaded');
    const found = (await listCrs(
        {
            ...INSTANCE_COORDINATES,
            namespaced: false,
        },
        $meta as IMeta,
    )) as {items?: IBlongDeploymentResource[]};
    const namespace = params.namespace?.trim();
    const items = (found?.items ?? []).map(instanceRowOf);
    const filtered = namespace ? items.filter(item => item.instanceNamespace === namespace) : items;
    return filtered.sort(
        (left, right) =>
            (left.instanceNamespace ?? '').localeCompare(right.instanceNamespace ?? '') ||
            (left.instanceName ?? '').localeCompare(right.instanceName ?? ''),
    );
};

/**
 * Find one declaration by UID, or by namespace and name.
 */
export const instanceGet = async (
    params: {instanceId?: string; instanceName?: string; namespace?: string},
    listCrs: ClusterCall | undefined,
    $meta?: IMeta,
): Promise<{instance?: IKustomizeInstanceRow}> => {
    const instanceId = params.instanceId?.trim();
    const instanceName = params.instanceName?.trim();
    if (!instanceId && !instanceName) return {};
    const items = await instanceList({namespace: params.namespace}, listCrs, $meta);
    const found = items.find(item =>
        instanceId
            ? item.instanceId === instanceId
            : instanceName && item.instanceName === instanceName,
    );
    return found ? {instance: found} : {};
};
