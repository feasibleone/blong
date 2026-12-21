import type {IMeta} from '@feasibleone/blong';

import {
    clusterListPods,
    clusterSettings,
    type IClusterPodItem,
} from '../../cluster/clusterClient.ts';
import {fsEligiblePods, fsPodMatchesSelector, type IFsPod} from '../../fs/fsForward.ts';
import {handler} from './handlerGroup.ts';

/**
 * `k8s.pod.find` — the pods that can serve the fs realm.
 *
 * The API server answers the configured namespace's pods filtered by the fs label selector; the
 * answer is filtered again against that selector so a fake or misconfigured endpoint cannot name a
 * pod without the realm. A process with no API server configuration answers no cluster pods, which
 * lets the local process offer itself alone.
 */
export default handler(({errors}) => ({
    async k8sPodFind(
        params: {labelSelector?: string; scope?: string},
        _meta: IMeta,
    ): Promise<{configured: boolean; pods: IFsPod[]}> {
        const settings = clusterSettings(this.config as Record<string, unknown>);
        try {
            const listed = await clusterListPods(settings);
            if (!listed.configured) return {configured: false, pods: []};
            const pods = listed.pods.map((pod: IClusterPodItem) => ({
                podName: pod.podName,
                nodeName: pod.nodeName,
                labels: pod.labels,
                ready: pod.ready,
            }));
            return {
                configured: true,
                pods: fsEligiblePods(pods, settings.podSelector, params.scope)
                    .filter(pod => fsPodMatchesSelector(pod, params.labelSelector))
                    .map(pod => ({
                        podName: pod.podName,
                        nodeName: pod.nodeName,
                        labels: pod.labels,
                        ready: pod.ready,
                    })),
            };
        } catch (error) {
            throw errors['fs.forwardFailed']({
                params: {pod: '(list)', reason: (error as Error).message},
            });
        }
    },
}));
