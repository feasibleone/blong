import {validation} from '@feasibleone/blong';

/** `GET /rpc/fs/:pod/roots` — root aliases served by the target pod. */
export default validation(
    async () =>
        function fsFsRoots() {
            return {
                method: 'GET' as const,
                basePath: '/rpc/fs',
                path: '/:pod/roots',
                operation: {
                    parameters: [{in: 'path' as const, name: 'pod', schema: {type: 'string'}}],
                },
            };
        },
);
