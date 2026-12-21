import {validation} from '@feasibleone/blong';

/** `GET /rpc/fs/:pod/read/<root>/*` — streamed file bytes. */
export default validation(
    async () =>
        function fsFsRead() {
            return {
                method: 'GET' as const,
                basePath: '/rpc/fs',
                path: '/:pod/read/*',
                operation: {
                    parameters: [
                        {in: 'path' as const, name: 'pod', schema: {type: 'string'}},
                        {in: 'path' as const, name: '*', schema: {type: 'string'}},
                    ],
                },
            };
        },
);
