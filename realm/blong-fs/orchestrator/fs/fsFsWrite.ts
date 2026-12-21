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
import {fsWriteStream} from '../../fs/fsOps.ts';
import {handler} from './handlerGroup.ts';

/** `fs.fs.write` — stream a raw request body into a file, bounded by `maxFileSize`. */
export default handler(({errors, config, handler: {k8sPodFind, k8sPodProxy}}) => ({
    async fsFsWrite(
        params: {
            pod: string;
            '*': string;
            root?: string;
            path?: string;
            body?: NodeJS.ReadableStream;
        },
        $meta: IMeta,
    ) {
        const settings = fsHandlerSettings(config, this);
        fsRequireEnabled(errors, settings);
        const {root, path} = fsRootSplit(params);
        const pod = params.pod;
        const local = fsLocalPod();
        if (pod === local) {
            if (!params.body) {
                throw errors['fs.invalidRequest']({params: {reason: 'a raw body is required'}});
            }
            try {
                const {size} = await fsWriteStream(
                    settings.roots,
                    root,
                    path,
                    params.body,
                    settings.maxFileSize,
                );
                fsLocalAnswer($meta, local);
                return {success: true, size};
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
                method: 'POST',
                path: fsOperationPath(pod, 'write', root, path),
                headers: {
                    ...fsHeadersOf($meta),
                    'content-type': 'application/octet-stream',
                },
                ...(params.body && {body: params.body}),
            },
            $meta,
        );
        return fsForwardAnswer(response, $meta, pod);
    },
}));
