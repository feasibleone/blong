import {validation} from '@feasibleone/blong';

import {FS_DEFAULTS} from '../../fs/fsConfig.ts';

/**
 * `POST /rpc/fs/:pod/write/<root>/*` — the raw body streamed into a file.
 *
 * `rawBody: true` mounts the route in an encapsulated context that accepts any content type;
 * `bodyLimit` is declared for the record and the handler counts the bytes as it pipes them
 * (`@@D-860`).
 */
export default validation(
    async ({config}) =>
        function fsFsWrite() {
            const maxBytes = (config as {maxFileSize?: number} | undefined)?.maxFileSize;
            return {
                method: 'POST' as const,
                basePath: '/rpc/fs',
                path: '/:pod/write/*',
                rawBody: true as const,
                bodyLimit: maxBytes ?? FS_DEFAULTS.maxFileSize,
                operation: {
                    parameters: [
                        {in: 'path' as const, name: 'pod', schema: {type: 'string'}},
                        {in: 'path' as const, name: '*', schema: {type: 'string'}},
                    ],
                },
            };
        },
);
