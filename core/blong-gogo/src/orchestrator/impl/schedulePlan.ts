/**
 * Decide what one due record means for a single pass of the schedule loop.
 *
 * A missed occurrence is counted in cron steps from the stored `scheduleNextRunAt`, not against
 * the process start: restarting a port must not fire every job whose interval elapsed while it
 * was down, and a job due one second ago is not a miss (@@D-1128).
 */
import type {IScheduleRecord, IScheduleSettings} from '@feasibleone/blong/types';

import {cronNext} from './scheduleCron.ts';

export type SchedulePlanAction = 'wait' | 'run' | 'skip';

export interface ISchedulePlanResult {
    action: SchedulePlanAction;
    occurrence?: string;
    scheduleNextRunAt: string;
}

/** How many occurrences we count before a gap is simply "many". */
export const SCHEDULE_MAX_STEPS = 1000;

function asDate(value: unknown): Date | undefined {
    if (value === null || value === undefined || value === '') return undefined;
    const date = value instanceof Date ? value : new Date(String(value));
    return Number.isNaN(date.getTime()) ? undefined : date;
}

/**
 * Answer `wait` while the stored time is still ahead, `run` for the due occurrence (or once when
 * catch-up opts in to a missed one), and `skip` when a gap is to be moved past without a run.
 */
export function schedulePlan({
    record,
    now,
    settings,
}: {
    record: IScheduleRecord;
    now: Date | number | string;
    settings?: Pick<IScheduleSettings, 'timeZone'>;
}): ISchedulePlanResult {
    const nowDate = asDate(now);
    if (!nowDate) throw new Error('schedulePlan needs a valid now');
    const zone = record.scheduleTimeZone || settings?.timeZone || 'UTC';
    const expression = record.scheduleCron;
    const stored = asDate(record.scheduleNextRunAt);

    if (!stored) {
        return {
            action: 'skip',
            scheduleNextRunAt: cronNext(expression, nowDate, zone).toISOString(),
        };
    }

    const nowMs = nowDate.getTime();
    if (stored.getTime() > nowMs) {
        return {
            action: 'wait',
            scheduleNextRunAt: stored.toISOString(),
        };
    }

    const occurrence = stored.toISOString();
    let steps = 1;
    let cursor = stored;
    while (steps <= SCHEDULE_MAX_STEPS) {
        const next = cronNext(expression, cursor, zone);
        if (next.getTime() > nowMs) break;
        cursor = next;
        steps += 1;
    }

    if (steps === 1) {
        return {
            action: 'run',
            occurrence,
            scheduleNextRunAt: cronNext(expression, stored, zone).toISOString(),
        };
    }

    const nextAfterNow = cronNext(expression, nowDate, zone).toISOString();
    return record.scheduleCatchUp
        ? {action: 'run', occurrence, scheduleNextRunAt: nextAfterNow}
        : {action: 'skip', scheduleNextRunAt: nextAfterNow};
}
