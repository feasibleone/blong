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
import {fsReadOpen} from '../../fs/fsOps.ts';
import {handler} from './handlerGroup.ts';

/** `fs.fs.read` — stream a file's bytes within the configured size bound. */
export default handler(({errors, config, handler: {k8sPodFind, k8sPodProxy}}) => ({
    async fsFsRead(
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
                const {stream, size} = await fsReadOpen(
                    settings.roots,
                    root,
                    path,
                    settings.maxFileSize,
                );
                fsLocalAnswer($meta, local, {
                    type: 'application/octet-stream',
                    header: [['content-length', String(size)]],
                });
                return stream;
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
                path: fsOperationPath(pod, 'read', root, path),
                headers: fsHeadersOf($meta),
            },
            $meta,
        );
        return fsForwardAnswer(response, $meta, pod);
    },
}));
