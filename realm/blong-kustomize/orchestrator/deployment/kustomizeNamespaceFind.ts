import {handler, type IMeta} from '@feasibleone/blong';

import {deploymentNamespaceRows, type IDeploymentNamespaceRow} from '../../deployments.ts';

type ClusterCall = (params: unknown, $meta: IMeta) => Promise<unknown>;

/**
 * kustomize.namespace.find — the namespaces the Deployments navigator lists.
 *
 * The rows are the namespaces this operator serves that actually hold a Deployment; a namespace
 * named by a CR only for its backing services has nothing for the Deployments table to show and is
 * not offered as a branch.
 */
export default handler(({handler}) => {
    const call = (name: string): ClusterCall | undefined => {
        const candidate = (handler as Record<string, unknown>)[name];
        return typeof candidate === 'function' ? (candidate as ClusterCall) : undefined;
    };
    return {
        async kustomizeNamespaceFind(
            _params: Record<string, unknown> = {},
            $meta?: IMeta,
        ): Promise<{items: IDeploymentNamespaceRow[]; total: number}> {
            const self = this as unknown as {config?: {suite?: {namespace?: string}}};
            const findDeployments = call('clusterDeploymentFind');
            if (!findDeployments) {
                throw new Error('kustomize.namespace.find: the cluster adapter is not loaded');
            }
            const items = await deploymentNamespaceRows(
                self.config?.suite?.namespace,
                {findDeployments, listCrs: call('clusterCustomFind')},
                $meta,
            );
            return {items, total: items.length};
        },
    };
});
