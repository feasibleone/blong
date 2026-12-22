import {type IMeta, handler} from '@feasibleone/blong';

/** A plain stream route: yields a few values, or stays open until the reader leaves. */
export default handler(
    () =>
        async function* subjectStreamWatch(
            params: {count?: number; hang?: boolean},
            $meta: IMeta,
        ): AsyncIterable<{n: number}> {
            const count = params?.count ?? 2;
            for (let index = 1; index <= count; index++) {
                yield {n: index};
            }
            if (!params?.hang) return;
            await new Promise<void>(resolve => {
                const signal = $meta.abort;
                if (!signal || signal.aborted) {
                    (globalThis as {__gatewayStreamAborted?: boolean}).__gatewayStreamAborted =
                        true;
                    return resolve();
                }
                signal.addEventListener(
                    'abort',
                    () => {
                        (
                            globalThis as {__gatewayStreamAborted?: boolean}
                        ).__gatewayStreamAborted = true;
                        resolve();
                    },
                    {once: true},
                );
            });
        },
);
