import {validation} from '@feasibleone/blong';

/**
 * `core.counter.next` — reserve a contiguous range from a named counter.
 *
 * The route knows nothing about memory kinds (`D-1237`); `counterName` is
 * whatever the caller named. The bounds keep a caller mistake from inflating
 * the mark without limit (`D-1239`).
 */
export default validation(
    async ({lib: {type}}) =>
        function coreCounterNext() {
            return {
                params: type.Object({
                    counterName: type.String({minLength: 1}),
                    count: type.Optional(type.Integer({minimum: 1, maximum: 1000})),
                    atLeast: type.Optional(type.Integer({minimum: 0, maximum: 10_000_000})),
                }),
                result: type.Object({
                    first: type.Integer(),
                    last: type.Integer(),
                }),
            };
        },
);
