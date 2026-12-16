import {test} from 'tap';

import type {IScheduleRecord} from '@feasibleone/blong/types';

import {schedulePlan} from './schedulePlan.ts';

const record = (overrides: Partial<IScheduleRecord> = {}): IScheduleRecord => ({
    scheduleId: 1,
    scheduleName: 'nightly',
    scheduleMethod: 'report.daily.rollup',
    scheduleCron: '*/5 * * * *',
    scheduleTimeZone: 'UTC',
    scheduleParallelism: 1,
    scheduleCatchUp: false,
    scheduleEnabled: true,
    scheduleNextRunAt: '2026-01-01T10:00:00.000Z',
    ...overrides,
});

test('a future next run time waits', async t => {
    const plan = schedulePlan({
        record: record({scheduleNextRunAt: '2026-01-01T10:00:00.000Z'}),
        now: '2026-01-01T09:59:00.000Z',
    });
    t.same(plan, {
        action: 'wait',
        scheduleNextRunAt: '2026-01-01T10:00:00.000Z',
    });
});

test('a single due occurrence runs and advances to the next cron step', async t => {
    const plan = schedulePlan({
        record: record(),
        now: '2026-01-01T10:04:00.000Z',
    });
    t.same(plan, {
        action: 'run',
        occurrence: '2026-01-01T10:00:00.000Z',
        scheduleNextRunAt: '2026-01-01T10:05:00.000Z',
    });
});

test('a null next time is scheduled without running', async t => {
    const plan = schedulePlan({
        record: record({scheduleNextRunAt: null}),
        now: '2026-01-01T10:04:00.000Z',
    });
    t.same(plan, {
        action: 'skip',
        scheduleNextRunAt: '2026-01-01T10:05:00.000Z',
    });
});

test('several missed occurrences run once with catch-up and skip without it', async t => {
    const missed = record({
        scheduleCron: '*/1 * * * *',
        scheduleNextRunAt: '2026-01-01T10:00:00.000Z',
    });
    const now = '2026-01-01T10:03:30.000Z';
    t.same(schedulePlan({record: missed, now}), {
        action: 'skip',
        scheduleNextRunAt: '2026-01-01T10:04:00.000Z',
    });
    t.same(schedulePlan({record: {...missed, scheduleCatchUp: true}, now}), {
        action: 'run',
        occurrence: '2026-01-01T10:00:00.000Z',
        scheduleNextRunAt: '2026-01-01T10:04:00.000Z',
    });
});

test('a long gap is treated as many rather than counted minute by minute', async t => {
    const plan = schedulePlan({
        record: record({
            scheduleCron: '* * * * *',
            scheduleCatchUp: true,
            scheduleNextRunAt: '2023-01-01T00:00:00.000Z',
        }),
        now: '2026-01-01T10:00:30.000Z',
    });
    t.equal(plan.action, 'run');
    t.equal(plan.scheduleNextRunAt, '2026-01-01T10:01:00.000Z');
});
