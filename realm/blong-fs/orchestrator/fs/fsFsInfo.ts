import type {IMeta} from '@feasibleone/blong';

import {
    fsForward,
    fsForwardAnswer,
    fsHandlerSettings,
    fsHeadersOf,
    fsLocalAnswer,
    fsLocalPod,
    fsOperationPath,
    fsRequireEnabled,
    fsRequireTarget,
} from '../../fs/fsDispatch.ts';
import {handler} from './handlerGroup.ts';

/** `fs.fs.info` — identity of the pod that answered: pod, node, roots and shell gate. */
export default handler(({errors, config, handler: {k8sPodFind, k8sPodProxy}}) => ({
    async fsFsInfo(params: {pod: string}, $meta: IMeta) {
        const settings = fsHandlerSettings(config, this);
        fsRequireEnabled(errors, settings);
        const pod = params.pod;
        const local = fsLocalPod();
        if (pod === local) {
            fsLocalAnswer($meta, local);
            return {
                podName: local,
                ...(settings.nodeName !== undefined && {nodeName: settings.nodeName}),
                roots: Object.keys(settings.roots),
                shellEnabled: settings.shell.enabled,
                enabled: settings.enabled,
            };
        }
        await fsRequireTarget(errors, k8sPodFind, settings, pod, $meta);
        const response = await fsForward(
            errors,
            k8sPodProxy,
            settings,
            {
                pod,
                method: 'GET',
                path: fsOperationPath(pod, 'info'),
                headers: fsHeadersOf($meta),
            },
            $meta,
        );
        return fsForwardAnswer(response, $meta, pod);
    },
}));
