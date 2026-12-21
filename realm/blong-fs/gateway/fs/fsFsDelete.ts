import {validation} from '@feasibleone/blong';

/** `DELETE /rpc/fs/:pod/delete/<root>/*?recursive=` — remove a file or directory. */
export default validation(
    async () =>
        function fsFsDelete() {
            return {
                method: 'DELETE' as const,
                basePath: '/rpc/fs',
                path: '/:pod/delete/*',
                operation: {
                    parameters: [
                        {in: 'path' as const, name: 'pod', schema: {type: 'string'}},
                        {in: 'path' as const, name: '*', schema: {type: 'string'}},
                        {in: 'query' as const, name: 'recursive', schema: {type: 'string'}},
                    ],
                },
            };
        },
);
