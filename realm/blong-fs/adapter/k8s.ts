import {adapter} from '@feasibleone/blong';
import type {IComponentK8sContribution} from '@feasibleone/blong/types';

import type {IClusterConfig} from '../cluster/clusterClient.ts';

/**
 * `adapter/k8s.ts` — the realm's window on the Kubernetes API server.
 *
 * The adapter answers the realm's pod discovery (`k8s.pod.find`) and the streaming pod-proxy
 * forward (`k8s.pod.proxy`). Its config is the `fs.k8s` block: `apiServerUrl`, `namespace`,
 * `tokenFile`, `caFile` and `podSelector`, with the in-cluster service account as the default source.
 */
export default adapter<IClusterConfig & IComponentK8sContribution>(() => ({
    activation: {
        default: {
            namespace: 'k8s',
            imports: [/\.k8s$/],
        },
    },
    start() {
        super.connect();
        return super.start();
    },
}));
