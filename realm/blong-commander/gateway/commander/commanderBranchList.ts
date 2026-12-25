import {validation} from '@feasibleone/blong';

/**
 * commanderBranchList — gateway schema for `commander.branch.list`.
 * Registers the RPC route for generic children dispatch.
 */
export default validation(
    async ({lib: {type, pagingOf}}) =>
        function commanderBranchList() {
            const scalar = type.Union([
                type.String(),
                type.Number(),
                type.Boolean(),
                type.Null(),
            ]);
            const nodeRecord = type.Record(type.String(), scalar);
            const openRecord = type.Object({}, {additionalProperties: true});
            return {
                params: type.Object({
                    source: type.String(),
                    level: type.Optional(type.Number()),
                    parent: type.Optional(type.Union([nodeRecord, openRecord])),
                    paging: type.Optional(pagingOf()),
                }),
                result: type.Object({
                    items: type.Array(type.Union([nodeRecord, openRecord])),
                }),
            };
        },
);
