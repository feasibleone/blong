import {handler} from '@feasibleone/blong';

/** A stream route whose handler answers a non-iterable value. */
export default handler(
    () =>
        async function subjectStreamBroken() {
            return {not: 'iterable'};
        },
);
