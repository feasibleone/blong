import type {IMeta} from '@feasibleone/blong';

import {
    fsForward,
    fsForwardAnswer,
    fsHandlerSettings,
    fsHeadersOf,
    fsLocalAnswer,
    fsLocalPod,
    fsMapError,
    fsOperationPath,
    fsRequireEnabled,
    fsRequireTarget,
    fsRootSplit,
} from '../../fs/fsDispatch.ts';
import {fsStat} from '../../fs/fsOps.ts';
import {handler} from './handlerGroup.ts';

/** `fs.fs.stat` — file or directory metadata, confined to the named root. */
export default handler(({errors, config, handler: {k8sPodFind, k8sPodProxy}}) => ({
    async fsFsStat(
        params: {pod: string; '*': string; root?: string; path?: string},
        $meta: IMeta,
    ) {
        const settings = fsHandlerSettings(config, this);
        fsRequireEnabled(errors, settings);
        const {root, path} = fsRootSplit(params);
        const pod = params.pod;
        const local = fsLocalPod();
        if (pod === local) {
            try {
                const answer = await fsStat(settings.roots, root, path);
                fsLocalAnswer($meta, local);
                return answer;
            } catch (error) {
                fsMapError(errors, error, {root, path});
            }
        }
        await fsRequireTarget(errors, k8sPodFind, settings, pod, $meta);
        const response = await fsForward(
            errors,
            k8sPodProxy,
            settings,
            {
                pod,
                method: 'GET',
                path: fsOperationPath(pod, 'stat', root, path),
                headers: fsHeadersOf($meta),
            },
            $meta,
        );
        return fsForwardAnswer(response, $meta, pod);
    },
}));
