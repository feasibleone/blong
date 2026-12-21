import {validation} from '@feasibleone/blong';

/** `GET /rpc/fs/:pod/stat/<root>/*` — file or directory metadata. */
export default validation(
    async () =>
        function fsFsStat() {
            return {
                method: 'GET' as const,
                basePath: '/rpc/fs',
                path: '/:pod/stat/*',
                operation: {
                    parameters: [
                        {in: 'path' as const, name: 'pod', schema: {type: 'string'}},
                        {in: 'path' as const, name: '*', schema: {type: 'string'}},
                    ],
                },
            };
        },
);
