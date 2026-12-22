import {handler} from '@feasibleone/blong';

/** A sealed stream route; the gateway seals each frame for the caller's encrypt key. */
export default handler(
    () =>
        async function* subjectStreamSealed(params: {count?: number}): AsyncIterable<{
            secret: string;
        }> {
            const count = params?.count ?? 2;
            for (let index = 1; index <= count; index++) {
                yield {secret: `value-${index}`};
            }
        },
);
