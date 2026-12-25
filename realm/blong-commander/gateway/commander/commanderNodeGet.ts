import {validation} from '@feasibleone/blong';

/**
 * commanderNodeGet — gateway schema for `commander.node.get`.
 * Registers the RPC route for fetching a leaf node's content.
 */
export default validation(
    async ({lib: {type}}) =>
        function commanderNodeGet() {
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
                    level: type.Number(),
                    node: type.Optional(type.Union([nodeRecord, openRecord])),
                }),
                // The leaf content belongs to the backend that owns the node (`@@D-1471`).
                result: openRecord,
            };
        },
);
