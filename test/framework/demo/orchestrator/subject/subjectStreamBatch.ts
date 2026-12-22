import {handler} from '@feasibleone/blong';

import {coalesceStream} from '../../../../../core/blong-gogo/src/gatewayStream.ts';

/** A stream route coalescing values into batches. */
export default handler(
    () =>
        async function subjectStreamBatch(): Promise<AsyncIterable<unknown>> {
            async function* source() {
                yield {id: 'a'};
                yield {id: 'b'};
                yield {id: 'c'};
            }
            return coalesceStream(source(), {maxWaitMs: 50});
        },
);
