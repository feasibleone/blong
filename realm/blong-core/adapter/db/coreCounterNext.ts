import {type IMeta} from '@feasibleone/blong';

import {COUNTER_AT_LEAST_MAX, COUNTER_COUNT_MAX} from './core.ts';
import {handler} from './handlerGroup.ts';

type KnexQb = any;

/**
 * `core.counter.next` — reserve a range of values from a named counter.
 *
 * The route is the generic allocator (`D-1237`): the name is passed through
 * unchanged, and only the caller's capability decides what it may name. The
 * bounds on `count` and `atLeast` are checked here as well as in the gateway
 * validation, so an in-process caller gets the same typed refusal.
 */
export default handler(({lib: {allocateCounter}, errors}) => ({
    async coreCounterNext(
        params: {counterName?: string; count?: number; atLeast?: number},
        _meta: IMeta,
    ): Promise<{first: number; last: number}> {
        const qb: KnexQb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const counterName = params?.counterName ?? '';
        if (typeof counterName !== 'string' || counterName.trim() === '') {
            throw errors.counterInvalidRange({
                params: {maxCount: COUNTER_COUNT_MAX, maxAtLeast: COUNTER_AT_LEAST_MAX},
            });
        }
        const count = params.count ?? 1;
        const atLeast = params.atLeast ?? 0;
        if (
            !Number.isInteger(count) ||
            count < 1 ||
            count > COUNTER_COUNT_MAX ||
            !Number.isInteger(atLeast) ||
            atLeast < 0 ||
            atLeast > COUNTER_AT_LEAST_MAX
        ) {
            throw errors.counterInvalidRange({
                params: {maxCount: COUNTER_COUNT_MAX, maxAtLeast: COUNTER_AT_LEAST_MAX},
            });
        }
        return allocateCounter(qb, counterName, {count, atLeast});
    },
}));
