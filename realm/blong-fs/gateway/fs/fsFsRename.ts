import {validation} from '@feasibleone/blong';

/** `POST /rpc/fs/:pod/rename` — move a file or directory within one root. */
export default validation(
    async ({lib: {type}}) =>
        function fsFsRename() {
            return {
                method: 'POST' as const,
                basePath: '/rpc/fs',
                path: '/:pod/rename',
                body: type.Object({
                    root: type.String({minLength: 1}),
                    oldPath: type.String(),
                    newPath: type.String(),
                    overwrite: type.Optional(type.Boolean()),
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
