import {handler, type IMeta} from '@feasibleone/blong';

import {
    deploymentNamespaces,
    deploymentRowOf,
    type IClusterDeployment,
    type IKustomizeDeploymentRow,
} from '../../deployments.ts';

type ClusterCall = (params: unknown, $meta: IMeta) => Promise<unknown>;

export interface IDeploymentGetDeps {
    findDeployments: ClusterCall;
    listCrs?: ClusterCall;
}

export interface IDeploymentGetParams {
    deploymentId?: string;
    deploymentName?: string;
    namespace?: string;
}

/**
 * Find one Deployment row across the namespaces this operator serves.
 *
 * The browse name action sends only `deploymentId`, which is the cluster object's UID, so the
 * lookup scans the managed namespaces until it finds that UID. A caller that knows where the
 * Deployment lives can pass `namespace` and `deploymentName` instead, which narrows the read to one
 * namespace and lets a refusal reach them rather than becoming an empty page.
 */
export const deploymentGet = async (
    params: IDeploymentGetParams,
    configured: string | undefined,
    deps: IDeploymentGetDeps,
    $meta?: IMeta,
): Promise<{deployment?: IKustomizeDeploymentRow}> => {
    const deploymentId = params.deploymentId?.trim();
    const deploymentName = params.deploymentName?.trim();
    if (!deploymentId && !deploymentName) return {};
    const namespaces = await deploymentNamespaces(
        params.namespace,
        configured,
        deps.listCrs,
        $meta,
    );
    for (const namespace of namespaces) {
        let result: {items?: IClusterDeployment[]};
        try {
            result = (await deps.findDeployments({namespace}, $meta as IMeta)) as {
                items?: IClusterDeployment[];
            };
        } catch (error) {
            if (params.namespace) throw error;
            continue;
        }
        for (const deployment of result?.items ?? []) {
            const row = deploymentRowOf(deployment, namespace);
            if (deploymentId && row.deploymentId === deploymentId) return {deployment: row};
            if (!deploymentId && deploymentName && row.deploymentName === deploymentName)
                return {deployment: row};
        }
    }
    return {};
};

/**
 * kustomize.deployment.get — the one row the Open page loads by its `deploymentId`.
 *
 * Without a gateway validation the portal's encrypted call to this method is answered by the
 * gateway as `gateway.mleUndecoded` and the page shows `JOSE Header missing`, so the handler and its
 * validation travel together. The row shape is exactly what `kustomize.deployment.find` returns, and
 * the page renders it read-only: a Deployment's name, status and timestamps belong to the cluster.
 */
export default handler(({handler}) => {
    const call = (name: string): ClusterCall | undefined => {
        const candidate = (handler as Record<string, unknown>)[name];
        return typeof candidate === 'function' ? (candidate as ClusterCall) : undefined;
    };
    return {
        async kustomizeDeploymentGet(
            params: IDeploymentGetParams = {},
            $meta?: IMeta,
        ): Promise<{deployment?: IKustomizeDeploymentRow}> {
            const self = this as unknown as {config?: {suite?: {namespace?: string}}};
            const findDeployments = call('clusterDeploymentFind');
            if (!findDeployments) {
                throw new Error('kustomize.deployment.get: the cluster adapter is not loaded');
            }
            return deploymentGet(
                params,
                self.config?.suite?.namespace,
                {findDeployments, listCrs: call('clusterCustomFind')},
                $meta,
            );
        },
    };
});
