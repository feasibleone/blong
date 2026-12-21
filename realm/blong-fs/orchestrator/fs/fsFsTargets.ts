import type {IMeta} from '@feasibleone/blong';

import {
    fsHandlerSettings,
    fsLocalAnswer,
    fsLocalPod,
    fsRequireEnabled,
} from '../../fs/fsDispatch.ts';
import {FS_POD_SELECTOR} from '../../fs/fsConfig.ts';
import {handler} from './handlerGroup.ts';

/**
 * `fs.fs.targets` — the suite pods that can serve the fs realm.
 *
 * The answer comes from the cluster adapter's pod list when the process has a Kubernetes API
 * configuration; a process with none answers itself so a local run still lists its pod and roots.
 */
export default handler(({errors, config, handler: {k8sPodFind}}) => ({
    async fsFsTargets(_params: unknown, $meta: IMeta) {
        const settings = fsHandlerSettings(config, this);
        fsRequireEnabled(errors, settings);
        const local = fsLocalPod();
        const listed = (await k8sPodFind(
            {scope: settings.targetScope},
            $meta,
        )) as {configured?: boolean; pods?: unknown[]};
        let targets: unknown[];
        if (listed?.configured) {
            targets = listed.pods ?? [];
        } else {
            targets = [
                {
                    podName: local,
                    ...(settings.nodeName && {nodeName: settings.nodeName}),
                    labels: {
                        [FS_POD_SELECTOR.split('=')[0] as string]: 'true',
                    },
                    ready: true,
                },
            ];
        }
        fsLocalAnswer($meta, local);
        return {targets};
    },
}));
