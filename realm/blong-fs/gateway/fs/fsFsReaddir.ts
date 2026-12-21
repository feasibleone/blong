import {validation} from '@feasibleone/blong';

/** `GET /rpc/fs/:pod/readdir/<root>/*` — directory entries with their type. */
export default validation(
    async () =>
        function fsFsReaddir() {
            return {
                method: 'GET' as const,
                basePath: '/rpc/fs',
                path: '/:pod/readdir/*',
                operation: {
                    parameters: [
                        {in: 'path' as const, name: 'pod', schema: {type: 'string'}},
                        {in: 'path' as const, name: '*', schema: {type: 'string'}},
                    ],
                },
            };
        },
);
