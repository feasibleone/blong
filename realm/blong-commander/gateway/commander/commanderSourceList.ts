import {validation} from '@feasibleone/blong';

/**
 * commanderSourceList — gateway schema for `commander.source.list`.
 * Registers the RPC route so the browser can fetch the permission-filtered
 * source descriptors (the commander page calls `commanderSourceList`).
 */
export default validation(
    async ({lib: {type}}) =>
        function commanderSourceList() {
            const openRecord = type.Object({}, {additionalProperties: true});
            const params = type.Object({
                method: type.String(),
                resultSet: type.Optional(type.String()),
                params: type.Optional(openRecord),
            });
            const level = type.Object(
                {
                    resourceType: type.String(),
                    label: type.Optional(type.String()),
                    keyField: type.Optional(type.String()),
                    labelField: type.Optional(type.String()),
                    viewer: type.Optional(type.String()),
                    model: type.Optional(
                        type.Object({
                            subject: type.String(),
                            object: type.String(),
                        }),
                    ),
                    permission: type.Optional(type.String()),
                    include: type.Optional(type.Array(type.String())),
                    exclude: type.Optional(type.Array(type.String())),
                    list: params,
                    open: type.Optional(
                        type.Object({
                            method: type.String(),
                            params: type.Optional(openRecord),
                        }),
                    ),
                },
                {additionalProperties: true},
            );
            const source = type.Object(
                {
                    name: type.String(),
                    label: type.String(),
                    icon: type.Optional(type.String()),
                    permission: type.Optional(type.String()),
                    levels: type.Array(level),
                },
                {additionalProperties: true},
            );
            return {
                params: type.Object({}),
                result: type.Object({items: type.Array(source)}),
            };
        },
);
