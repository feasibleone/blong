import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

type KnexQb = any;

/**
 * `core.schedule.complete` — record the outcome and free the slot.
 *
 * MySQL evaluates `SET` left to right, so `scheduleRunningUntil` is cleared after
 * `scheduleRunningCount` has been decremented: the last finishing run clears the lease, a
 * concurrent sibling keeps it. A missing row answers `{ok: false}` rather than an error.
 */
export default handler(({lib: {sqlDateTime}}) => ({
    async coreScheduleComplete(
        params: {
            scheduleId: string | number;
            occurrence: string;
            status: 'success' | 'failed';
            durationMs: number;
            resultText?: string | null;
            errorText?: string | null;
            now: string;
        },
        _meta: IMeta,
    ): Promise<{ok: boolean}> {
        const qb: KnexQb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const nowSql = sqlDateTime(params.now);
        if (!nowSql) return {ok: false};
        const affected = await qb('core_schedule')
            .where('scheduleId', params.scheduleId)
            .update({
                scheduleRunningCount: qb.raw('GREATEST(scheduleRunningCount - 1, 0)'),
                scheduleRunningUntil: qb.raw('IF(scheduleRunningCount = 0, NULL, scheduleRunningUntil)'),
                scheduleLastFinishedAt: nowSql,
                scheduleLastStatus: params.status,
                scheduleLastDurationMs: Number(params.durationMs ?? 0),
                scheduleLastResult: params.resultText ?? null,
                scheduleLastError: params.errorText ?? null,
            });
        return {ok: Number(affected) > 0};
    },
}));
