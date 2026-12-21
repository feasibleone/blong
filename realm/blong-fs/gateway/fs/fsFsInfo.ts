import {validation} from '@feasibleone/blong';

/** `GET /rpc/fs/:pod/info` — the pod that answered, its node, roots and gates. */
export default validation(
    async () =>
        function fsFsInfo() {
            return {
                method: 'GET' as const,
                basePath: '/rpc/fs',
                path: '/:pod/info',
                operation: {
                    parameters: [{in: 'path' as const, name: 'pod', schema: {type: 'string'}}],
                },
            };
        },
);
