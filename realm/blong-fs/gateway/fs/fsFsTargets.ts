import {validation} from '@feasibleone/blong';

/** `GET /rpc/fs/targets` — suite pods that can serve the fs realm. */
export default validation(
    async () =>
        function fsFsTargets() {
            return {
                method: 'GET' as const,
                basePath: '/rpc/fs',
                path: '/targets',
                operation: {parameters: []},
            };
        },
);
