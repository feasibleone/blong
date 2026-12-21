import {validation} from '@feasibleone/blong';

/** `POST /rpc/fs/:pod/mkdir/<root>/*` — create a directory recursively. */
export default validation(
    async () =>
        function fsFsMkdir() {
            return {
                method: 'POST' as const,
                basePath: '/rpc/fs',
                path: '/:pod/mkdir/*',
                operation: {
                    parameters: [
                        {in: 'path' as const, name: 'pod', schema: {type: 'string'}},
                        {in: 'path' as const, name: '*', schema: {type: 'string'}},
                    ],
                },
            };
        },
);
