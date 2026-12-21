import {validation} from '@feasibleone/blong';

/**
 * `POST /rpc/fs/:pod/shell` — run a bounded command, streamed as server-sent events.
 *
 * `stream: {encrypt: false}` keeps the readable envelope and the gateway hands the handler
 * `$meta.abort` when the reader leaves (`@@D-948`). The frames carry no secret: the command output
 * is already inside the caller's container.
 */
export default validation(
    async ({lib: {type}}) =>
        function fsFsShell() {
            return {
                method: 'POST' as const,
                basePath: '/rpc/fs',
                path: '/:pod/shell',
                stream: {encrypt: false},
                body: type.Object({
                    root: type.String({minLength: 1}),
                    command: type.String({minLength: 1}),
                    cwd: type.Optional(type.String()),
                }),
                operation: {
                    parameters: [
                        {in: 'path' as const, name: 'pod', schema: {type: 'string'}},
                        {
                            in: 'body' as const,
                            name: 'body',
                            schema: {additionalProperties: true},
                        },
                    ],
                },
            };
        },
);
