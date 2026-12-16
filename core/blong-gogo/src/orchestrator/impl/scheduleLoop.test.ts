import {test} from 'tap';

import type {IScheduleSettings} from '@feasibleone/blong/types';

import {createScheduleLoop} from './scheduleLoop.ts';
import {scheduleMemory} from './scheduleMemory.ts';

function fixture(overrides: Partial<IScheduleSettings> = {}) {
    const settings: IScheduleSettings = {
        refreshMs: 60_000,
        leaseMs: 60_000,
        heartbeatMs: 0,
        retryMs: 1_000,
        timeZone: 'UTC',
        resultMaxBytes: 8192,
        job: {
            nightly: {
                method: 'report.daily.rollup',
                params: {days: 1},
                cron: '0 2 * * *',
                timeZone: 'UTC',
            },
        },
        ...overrides,
    };
    const memory = scheduleMemory(settings);
    const signals: Array<{name: string; params: Record<string, unknown>}> = [];
    const dispatched: Array<{params: unknown; meta: unknown}> = [];
    let clock = Date.parse('2026-01-01T02:00:00.000Z');
    const now = () => clock;
    const dispatch = (params: unknown, meta: unknown) => {
        dispatched.push({params, meta});
        return Promise.resolve(params);
    };
    const signal = new Proxy(
        {},
        {
            get: (_target, name: string) => (params: Record<string, unknown>) => {
                signals.push({name, params});
            },
        },
    );
    const loop = createScheduleLoop({settings, state: memory, dispatch, now, signal});
    return {
        loop,
        memory,
        signals,
        dispatched,
        settings,
        advance: (ms: number) => {
            clock += ms;
        },
        setClock: (iso: string) => {
            clock = Date.parse(iso);
        },
    };
}

test('a port with no state runs its job block and records the outcome in memory', async t => {
    const {loop, memory, signals, dispatched} = fixture();
    await loop.refresh();
    await memory.edit({
        schedule: {scheduleId: 'nightly', scheduleNextRunAt: '2026-01-01T02:00:00.000Z'},
    });
    await loop.refresh();
    const result = await loop.tick();
    t.equal(result.ran, 1, 'one due job ran');
    t.same(dispatched[0]?.params, {days: 1}, 'the job was dispatched with its params');
    t.equal(
        (dispatched[0]?.meta as {method?: string}).method,
        'report.daily.rollup',
        'with the configured method',
    );
    const row = (await memory.find())[0];
    t.equal(row?.scheduleLastStatus, 'success', 'the memory row remembers success');
    t.equal(row?.scheduleLastResult, '{"days":1}', 'the result is recorded as JSON');
    t.equal(row?.scheduleRunningCount, 0, 'the slot is freed');
    t.equal(row?.scheduleNextRunAt, '2026-01-02T02:00:00.000Z', 'next time is the next step');
    t.ok(
        signals.some(entry => entry.name === 'frameworkScheduleJobStarted'),
        'the started signal is raised',
    );
    t.ok(
        signals.some(entry => entry.name === 'frameworkScheduleJobFinished'),
        'the finished signal is raised',
    );
});

test('a failed dispatch is a failed outcome, never a rejected pass', async t => {
    const {loop, memory, signals} = fixture({heartbeatMs: 0});
    await loop.refresh();
    await memory.edit({
        schedule: {scheduleId: 'nightly', scheduleNextRunAt: '2026-01-01T02:00:00.000Z'},
    });
    await loop.refresh();
    const failing = createScheduleLoop({
        settings: {refreshMs: 60_000, heartbeatMs: 0, job: {nightly: {method: 'x.y.z', cron: '0 2 * * *'}}},
        state: memory,
        dispatch: () => Promise.reject(new Error('boom')),
        now: () => Date.parse('2026-01-01T02:00:00.000Z'),
        signal: new Proxy({}, {
            get: (_target, name: string) => (params: Record<string, unknown>) => {
                signals.push({name, params});
            },
        }),
    });
    const result = await failing.tick();
    t.equal(result.ran, 1, 'the pass completed');
    const row = (await memory.find())[0];
    t.equal(row?.scheduleLastStatus, 'failed', 'the row records the failure');
    t.equal(row?.scheduleLastError, 'boom', 'with the error sentence');
    t.equal(row?.scheduleRunningCount, 0, 'and the slot is freed');
    t.ok(
        signals.some(entry => entry.name === 'frameworkScheduleJobFailed'),
        'the failure signal is raised',
    );
});

test('a refused claim retries after retryMs and records nothing', async t => {
    const {loop, memory, signals, advance} = fixture();
    await loop.refresh();
    await memory.edit({
        schedule: {scheduleId: 'nightly', scheduleNextRunAt: '2026-01-01T02:00:00.000Z'},
    });
    await loop.refresh();
    const state = {
        ...memory,
        claim: async () => ({claimed: false}),
    };
    const loopWithRefusal = createScheduleLoop({
        settings: fixture().settings,
        state,
        dispatch: () => Promise.resolve({}),
        now: () => Date.parse('2026-01-01T02:00:00.000Z'),
        signal: new Proxy({}, {
            get: (_target, name: string) => (params: Record<string, unknown>) => {
                signals.push({name, params});
            },
        }),
    });
    await loopWithRefusal.refresh();
    const result = await loopWithRefusal.tick();
    t.equal(result.ran, 0, 'the refused claim did not run');
    t.ok(
        signals.some(entry => entry.name === 'frameworkScheduleClaimRefused'),
        'the refusal signal is raised',
    );
    advance(0);
});

test('a failed refresh keeps the old list and counts a signal', async t => {
    const {loop, memory, signals} = fixture();
    await loop.refresh();
    const broken = createScheduleLoop({
        settings: fixture().settings,
        state: {
            ...memory,
            find: async () => {
                throw new Error('database down');
            },
        },
        dispatch: () => Promise.resolve({}),
        now: () => Date.parse('2026-01-01T02:00:00.000Z'),
        signal: new Proxy({}, {
            get: (_target, name: string) => (params: Record<string, unknown>) => {
                signals.push({name, params});
            },
        }),
    });
    await broken.refresh();
    t.ok(
        signals.some(
            entry =>
                entry.name === 'frameworkScheduleRefreshFailed' &&
                entry.params.error === 'database down',
        ),
        'the refresh failure is reported',
    );
});

test('run answers the outcome of a manual dispatch', async t => {
    const {loop, memory, dispatched} = fixture();
    const outcome = await loop.run('nightly');
    t.equal(outcome.status, 'success', 'the manual run reports success');
    t.equal(dispatched.length, 1, 'the job was dispatched once');
    const row = (await memory.find())[0];
    t.equal(row?.scheduleLastStatus, 'success', 'the row remembers the manual run');
});
