import {validation} from '@feasibleone/blong';

/**
 * commanderNodeAction — gateway schema for `commander.node.action`.
 * Registers the RPC route for generic node actions (open/refresh/copy path).
 */
export default validation(
    async ({lib: {type}}) =>
        function commanderNodeAction() {
            const scalar = type.Union([
                type.String(),
                type.Number(),
                type.Boolean(),
                type.Null(),
            ]);
            const nodeRecord = type.Record(type.String(), scalar);
            const openRecord = type.Object({}, {additionalProperties: true});
            const action = type.Object({
                name: type.String(),
                title: type.String(),
            });
            return {
                params: type.Object({
                    source: type.String(),
                    level: type.Number(),
                    node: type.Optional(type.Union([nodeRecord, openRecord])),
                    action: type.String(),
                }),
                result: type.Union([
                    type.Object({items: type.Array(action)}),
                    action,
                    type.Object({error: type.String()}),
                ]),
            };
        },
);
