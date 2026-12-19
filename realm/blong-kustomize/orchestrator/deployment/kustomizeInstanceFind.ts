import {handler, type IMeta} from '@feasibleone/blong';

import {instanceList, type IKustomizeInstanceRow} from '../../instances.ts';

type ClusterCall = (params: unknown, $meta: IMeta) => Promise<unknown>;

/**
 * kustomize.instance.find — the BlongDeployment declarations, one row per suite instance.
 *
 * The declaration lives in the tenant namespace and the operator may serve several suites, so the
 * list is cluster-wide and the optional `namespace` narrows it to one tenant.
 */
export default handler(({handler}) => {
    const call = (name: string): ClusterCall | undefined => {
        const candidate = (handler as Record<string, unknown>)[name];
        return typeof candidate === 'function' ? (candidate as ClusterCall) : undefined;
    };
    return {
        async kustomizeInstanceFind(
            params: {namespace?: string} = {},
            $meta?: IMeta,
        ): Promise<{items: IKustomizeInstanceRow[]; total: number}> {
            const items = await instanceList(params, call('clusterCustomFind'), $meta);
            return {items, total: items.length};
        },
    };
});
