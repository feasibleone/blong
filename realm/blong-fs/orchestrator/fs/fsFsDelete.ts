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
import {fsDelete} from '../../fs/fsOps.ts';
import {handler} from './handlerGroup.ts';

/** `fs.fs.delete` — remove a file or directory (`recursive` for a non-empty directory). */
export default handler(({errors, config, handler: {k8sPodFind, k8sPodProxy}}) => ({
    async fsFsDelete(
        params: {pod: string; '*': string; recursive?: string | boolean; root?: string; path?: string},
        $meta: IMeta,
    ) {
        const settings = fsHandlerSettings(config, this);
        fsRequireEnabled(errors, settings);
        const {root, path} = fsRootSplit(params);
        const pod = params.pod;
        const recursive = params.recursive === true || params.recursive === 'true';
        const local = fsLocalPod();
        if (pod === local) {
            try {
                await fsDelete(settings.roots, root, path, recursive);
                fsLocalAnswer($meta, local);
                return {success: true};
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
                method: 'DELETE',
                path: fsOperationPath(pod, 'delete', root, path),
                query: `recursive=${recursive ? 'true' : 'false'}`,
                headers: fsHeadersOf($meta),
            },
            $meta,
        );
        return fsForwardAnswer(response, $meta, pod);
    },
}));
