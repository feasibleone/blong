import {handler, type IMeta} from '@feasibleone/blong';

import {
    deploymentNamespaces,
    deploymentRowOf,
    type IClusterDeployment,
    type IKustomizeDeploymentRow,
} from '../../deployments.ts';

type ClusterCall = (params: unknown, $meta: IMeta) => Promise<unknown>;

/**
 * kustomize.deployment.find — the deployments of every suite this operator serves, in the shape the
 * model expects.
 *
 * It reads through the `cluster` adapter rather than talking to the API server itself:
 * `clusterDeploymentFind` is the framework's handler for `cluster.deployment.find`, and resolving it
 * through the handler proxy keeps the IoC rule (no direct handler imports) and lets a test mock the
 * cluster. The declarations in `clusterCustomFind` supply the tenant namespaces; the configured
 * namespace stays in the list so the operator's own process is visible too.
 *
 * The cluster's own fields are mapped onto the realm's model — `deploymentId` from the object UID,
 * `deploymentNamespace` so two suites' `assets` Deployments are told apart, and `deploymentStatus`
 * from whether pods are available — so the Browse page shows something meaningful instead of the raw
 * manifest.
 */
export default handler(({handler}) => {
    const call = (name: string): ClusterCall | undefined => {
        const candidate = (handler as Record<string, unknown>)[name];
        return typeof candidate === 'function' ? (candidate as ClusterCall) : undefined;
    };
    return {
        async kustomizeDeploymentFind(
            params: {namespace?: string} = {},
            $meta?: IMeta,
        ): Promise<{items: IKustomizeDeploymentRow[]; total: number}> {
            const self = this as unknown as {config?: {suite?: {namespace?: string}}};
            const configured = self.config?.suite?.namespace;
            const findDeployments = call('clusterDeploymentFind');
            if (!findDeployments) {
                throw new Error('kustomize.deployment.find: the cluster adapter is not loaded');
            }
            const namespaces = await deploymentNamespaces(
                params.namespace,
                configured,
                call('clusterCustomFind'),
                $meta,
            );
            const items: IKustomizeDeploymentRow[] = [];
            for (const namespace of namespaces) {
                let result: {items?: IClusterDeployment[]};
                try {
                    result = (await findDeployments({namespace}, $meta as IMeta)) as {
                        items?: IClusterDeployment[];
                    };
                } catch (error) {
                    // A namespace the operator may not read is skipped for a page that named none;
                    // one the caller named is their question to answer, so its refusal is thrown.
                    if (params.namespace) throw error;
                    continue;
                }
                for (const deployment of result?.items ?? []) {
                    items.push(deploymentRowOf(deployment, namespace));
                }
            }
            items.sort(
                (left, right) =>
                    (left.deploymentNamespace ?? '').localeCompare(
                        right.deploymentNamespace ?? '',
                    ) || (left.deploymentName ?? '').localeCompare(right.deploymentName ?? ''),
            );
            return {items, total: items.length};
        },
    };
});
