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

/** `fs.fs.roots` — the root aliases the target pod serves. */
export default handler(({errors, config, handler: {k8sPodFind, k8sPodProxy}}) => ({
    async fsFsRoots(params: {pod: string}, $meta: IMeta) {
        const settings = fsHandlerSettings(config, this);
        fsRequireEnabled(errors, settings);
        const pod = params.pod;
        const local = fsLocalPod();
        if (pod === local) {
            fsLocalAnswer($meta, local);
            return {roots: Object.keys(settings.roots)};
        }
        await fsRequireTarget(errors, k8sPodFind, settings, pod, $meta);
        const response = await fsForward(
            errors,
            k8sPodProxy,
            settings,
            {
                pod,
                method: 'GET',
                path: fsOperationPath(pod, 'roots'),
                headers: fsHeadersOf($meta),
            },
            $meta,
        );
        return fsForwardAnswer(response, $meta, pod);
    },
}));
