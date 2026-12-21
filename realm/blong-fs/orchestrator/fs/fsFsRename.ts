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
} from '../../fs/fsDispatch.ts';
import {fsRename} from '../../fs/fsOps.ts';
import {handler} from './handlerGroup.ts';

/** `fs.fs.rename` — move a file or directory inside one named root. */
export default handler(({errors, config, handler: {k8sPodFind, k8sPodProxy}}) => ({
    async fsFsRename(
        params: {
            pod: string;
            root: string;
            oldPath: string;
            newPath: string;
            overwrite?: boolean;
        },
        $meta: IMeta,
    ) {
        const settings = fsHandlerSettings(config, this);
        fsRequireEnabled(errors, settings);
        const pod = params.pod;
        const overwrite = params.overwrite === true;
        const local = fsLocalPod();
        if (pod === local) {
            try {
                await fsRename(
                    settings.roots,
                    params.root,
                    params.oldPath,
                    params.newPath,
                    overwrite,
                );
                fsLocalAnswer($meta, local);
                return {success: true};
            } catch (error) {
                fsMapError(errors, error, {root: params.root, path: params.newPath});
            }
        }
        await fsRequireTarget(errors, k8sPodFind, settings, pod, $meta);
        const body = Buffer.from(
            JSON.stringify({
                root: params.root,
                oldPath: params.oldPath,
                newPath: params.newPath,
                overwrite,
            }),
            'utf8',
        );
        const response = await fsForward(
            errors,
            k8sPodProxy,
            settings,
            {
                pod,
                method: 'POST',
                path: fsOperationPath(pod, 'rename'),
                headers: {...fsHeadersOf($meta), 'content-type': 'application/json'},
                body,
            },
            $meta,
        );
        return fsForwardAnswer(response, $meta, pod);
    },
}));
