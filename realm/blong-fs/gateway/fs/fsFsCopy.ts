import {validation} from '@feasibleone/blong';

/** `POST /rpc/fs/:pod/copy` — copy a file or directory within one root. */
export default validation(
    async ({lib: {type}}) =>
        function fsFsCopy() {
            return {
                method: 'POST' as const,
                basePath: '/rpc/fs',
                path: '/:pod/copy',
                body: type.Object({
                    root: type.String({minLength: 1}),
                    source: type.String(),
                    destination: type.String(),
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
