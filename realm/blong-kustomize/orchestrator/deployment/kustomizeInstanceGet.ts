import {handler, type IMeta} from '@feasibleone/blong';

import {instanceGet, type IKustomizeInstanceRow} from '../../instances.ts';

type ClusterCall = (params: unknown, $meta: IMeta) => Promise<unknown>;

/**
 * kustomize.instance.get — the one BlongDeployment row the Open page loads by its `instanceId`.
 *
 * The Instances page's name column opens `component/kustomize.instance.open`, whose `loadAction`
 * is this method; the gateway validation names it so the portal's encrypted call has a route that
 * decodes MLE.
 */
export default handler(({handler}) => {
    const call = (name: string): ClusterCall | undefined => {
        const candidate = (handler as Record<string, unknown>)[name];
        return typeof candidate === 'function' ? (candidate as ClusterCall) : undefined;
    };
    return {
        async kustomizeInstanceGet(
            params: {instanceId?: string; instanceName?: string; namespace?: string} = {},
            $meta?: IMeta,
        ): Promise<{instance?: IKustomizeInstanceRow}> {
            return instanceGet(params, call('clusterCustomFind'), $meta);
        },
    };
});
