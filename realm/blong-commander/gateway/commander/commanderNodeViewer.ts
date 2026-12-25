import {validation} from '@feasibleone/blong';

/**
 * commanderNodeViewer — gateway schema for `commander.node.viewer`.
 * Registers the RPC route for viewer resolution on a leaf node.
 */
export default validation(
    async ({lib: {type}}) =>
        function commanderNodeViewer() {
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
                result: type.Object(
                    {
                        viewer: type.String(),
                        model: type.Optional(
                            type.Object({
                                subject: type.String(),
                                object: type.String(),
                            }),
                        ),
                    },
                    {additionalProperties: true},
                ),
            };
        },
);
