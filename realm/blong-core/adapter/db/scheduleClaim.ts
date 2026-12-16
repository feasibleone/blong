import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

type KnexQb = any;

/**
 * `core.schedule.claim` — take one due occurrence only when a slot is free.
 *
 * One conditional `UPDATE` decides everything (@@D-1125 @@D-1127): matching the caller's
 * `occurrence` against the stored `scheduleNextRunAt` makes a second instance lose the race, an
 * expired lease frees the slot a crashed process held, and the row's own parallelism opens the
 * extra slots an opt-in job asked for.
 */
export default handler(({lib: {sqlDateTime}}) => ({
    async coreScheduleClaim(
        params: {
            scheduleId: string | number;
            occurrence: string;
            scheduleNextRunAt: string;
            scheduleRunningUntil: string;
            now: string;
        },
        _meta: IMeta,
    ): Promise<{claimed: boolean}> {
        const qb: KnexQb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const nowSql = sqlDateTime(params.now);
        const occurrenceSql = sqlDateTime(params.occurrence);
        const nextSql = sqlDateTime(params.scheduleNextRunAt);
        const untilSql = sqlDateTime(params.scheduleRunningUntil);
        if (!nowSql || !occurrenceSql || !nextSql || !untilSql) return {claimed: false};

        const affected = await qb('core_schedule')
            .where('scheduleId', params.scheduleId)
            .andWhere('scheduleEnabled', 1)
            .andWhereRaw('scheduleNextRunAt = ?', [occurrenceSql])
            .andWhereRaw(
                '(scheduleRunningUntil IS NULL OR scheduleRunningUntil < ? ' +
                    'OR scheduleRunningCount < scheduleParallelism)',
                [nowSql],
            )
            .update({
                scheduleNextRunAt: nextSql,
                scheduleRunningCount: qb.raw(
                    'IF(scheduleRunningUntil IS NULL OR scheduleRunningUntil < ?, ' +
                        '1, scheduleRunningCount + 1)',
                    [nowSql],
                ),
                scheduleRunningUntil: untilSql,
                scheduleLastStartedAt: nowSql,
            });
        return {claimed: Number(affected) === 1};
    },
}));
