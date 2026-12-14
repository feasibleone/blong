import {randomUUID} from 'node:crypto';

import {type IAssert, type IMeta, handler} from '@feasibleone/blong';

type Range = {first: number; last: number};

/**
 * `test.counter.allocation` — the named-counter allocator, in process.
 *
 * Proves the range arithmetic, the caller's floor and the concurrent case:
 * two callers that ask for the same counter never receive overlapping values,
 * and the mark lives in `core_counter`, so the next call after the first
 * transaction still continues above it.
 */
export default handler(({lib: {group}, handler: {coreCounterNext}}) => ({
    testCounterAllocation: ({name = 'counter allocation'}: {name?: string} = {}) =>
        group(name)([
            async function allocatesRangesAndRespectsTheFloor(
                assert: IAssert,
                {$meta}: {$meta: IMeta},
            ) {
                const counterName = `core.test.counter.${randomUUID()}`;
                const first = await coreCounterNext<Range>({counterName}, $meta);
                assert.deepStrictEqual(first, {first: 1, last: 1}, 'an absent counter starts at one');

                const five = await coreCounterNext<Range>({counterName, count: 5}, $meta);
                assert.deepStrictEqual(five, {first: 2, last: 6}, 'a range continues from the mark');

                const floor = await coreCounterNext<Range>(
                    {counterName, count: 2, atLeast: 20},
                    $meta,
                );
                assert.deepStrictEqual(floor, {first: 21, last: 22}, 'the caller floor raises the next value');

                const other = `core.test.counter.${randomUUID()}`;
                const independent = await coreCounterNext<Range>({counterName: other}, $meta);
                assert.deepStrictEqual(independent, {first: 1, last: 1}, 'another name has its own mark');
                return {counterName, highest: 22};
            },

            async function refusesAnOutOfRangeRequest(
                assert: IAssert,
                {$meta, allocatesRangesAndRespectsTheFloor: previous}: {$meta: IMeta} & {
                    allocatesRangesAndRespectsTheFloor: Promise<{counterName: string}>;
                },
            ) {
                const {counterName} = await previous;
                const refusal = async (run: unknown): Promise<string> => {
                    try {
                        await run;
                        return '';
                    } catch (error) {
                        const failure = error as {type?: string; message?: string};
                        return String(failure.type ?? failure.message ?? error);
                    }
                };
                const zero = await refusal(coreCounterNext({counterName, count: 0}, $meta));
                assert.ok(zero, 'count: 0 is refused');
                const negative = await refusal(
                    coreCounterNext({counterName, atLeast: -1}, $meta),
                );
                assert.ok(negative, 'atLeast: -1 is refused');
                const tooMany = await refusal(
                    coreCounterNext({counterName, count: 1001}, $meta),
                );
                assert.ok(tooMany, 'a range above the cap is refused');
                return {refused: true};
            },

            async function concurrentAllocationsNeverRepeat(assert: IAssert, {$meta}: {$meta: IMeta}) {
                const counterName = `core.test.counter.${randomUUID()}`;
                const workers = 12;
                const ranges = await Promise.all(
                    Array.from({length: workers}, () =>
                        coreCounterNext<Range>({counterName, count: 2}, $meta),
                    ),
                );
                const values = ranges.flatMap(range => [range.first, range.last]);
                assert.equal(
                    new Set(values).size,
                    values.length,
                    'no value is handed out twice across concurrent allocations',
                );
                const highest = Math.max(...values);
                const lowest = Math.min(...values);
                assert.equal(lowest, 1, 'the ranges start at one');
                assert.equal(highest, workers * 2, 'and cover one contiguous block');
                const next = await coreCounterNext<Range>({counterName}, $meta);
                assert.equal(next.first, highest + 1, 'a fresh transaction continues above the mark');
                return {highest};
            },
        ]),
}));
