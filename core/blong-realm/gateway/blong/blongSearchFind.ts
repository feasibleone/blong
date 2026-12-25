import {validation} from '@feasibleone/blong';

/**
 * `blong.search.find` — free-text search over what the service has observed.
 *
 * Declared in the `gateway` layer because that is what puts the method on the
 * RPC route (see `blongFlowFind.ts`).
 */
export default validation(
    async ({lib: {type}}) =>
        function blongSearchFind() {
            const signalHit = type.Object(
                {
                    kind: type.Literal('signal'),
                    ref: type.String(),
                    score: type.Number(),
                    service: type.String(),
                    message: type.Union([type.String(), type.Null()]),
                    count: type.Number(),
                },
                {additionalProperties: true},
            );
            const recordHit = type.Object(
                {
                    kind: type.Literal('record'),
                    record: type.String(),
                    score: type.Number(),
                    service: type.String(),
                    signal: type.String(),
                    message: type.Union([type.String(), type.Null()]),
                    time: type.Number(),
                },
                {additionalProperties: true},
            );
            return {
                params: type.Object({
                    query: type.Optional(type.String()),
                    limit: type.Optional(type.Number()),
                }),
                result: type.Array(type.Union([signalHit, recordHit])),
            };
        },
);
