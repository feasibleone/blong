import {test} from 'tap';

import {scheduleMemory} from './scheduleMemory.ts';

const settings = {
    timeZone: 'UTC',
    job: {
        nightly: {
            method: 'report.daily.rollup',
            params: {days: 1},
            cron: '0 2 * * *',
        },
    },
};

test('a memory store synthesizes its jobs from the job block', async t => {
    const memory = scheduleMemory(settings);
    const rows = await memory.find();
    t.equal(rows.length, 1, 'one job becomes one record');
    t.equal(rows[0]?.scheduleId, 'nightly', 'keyed by the job name');
    t.equal(rows[0]?.scheduleMethod, 'report.daily.rollup');
    t.same(rows[0]?.scheduleParamsJSON, {days: 1});
    t.equal(rows[0]?.scheduleNextRunAt, null);
});

test('a claim is honoured once while the lease is live and frees on completion', async t => {
    const memory = scheduleMemory(settings);
    await memory.find();
    const occurrence = '2026-01-01T02:00:00.000Z';
    const next = '2026-01-02T02:00:00.000Z';
    const until = '2026-01-01T02:01:00.000Z';
    const claim = {
        scheduleId: 'nightly',
        occurrence,
        scheduleNextRunAt: next,
        scheduleRunningUntil: until,
        now: '2026-01-01T02:00:00.000Z',
    };
    await memory.edit({schedule: {scheduleId: 'nightly', scheduleNextRunAt: occurrence}});
    t.same(await memory.claim(claim), {claimed: true}, 'the first caller wins');
    t.same(await memory.claim(claim), {claimed: false}, 'the same occurrence is refused');
    const row = (await memory.find())[0];
    t.equal(row?.scheduleNextRunAt, next, 'the claim advanced the next run');
    t.equal(row?.scheduleRunningCount, 1);
    t.equal(row?.scheduleRunningUntil, until);
    t.equal(
        (await memory.complete({
            scheduleId: 'nightly',
            occurrence,
            status: 'success',
            durationMs: 12,
            resultText: '{"ok":true}',
            errorText: null,
            now: '2026-01-01T02:00:12.000Z',
        })).ok,
        true,
    );
    const done = (await memory.find())[0];
    t.equal(done?.scheduleRunningCount, 0, 'completion frees the slot');
    t.equal(done?.scheduleRunningUntil, null, 'and clears the lease');
    t.equal(done?.scheduleLastStatus, 'success');
    t.equal(done?.scheduleLastResult, '{"ok":true}');
    t.equal(
        (await memory.complete({
            scheduleId: 'missing',
            occurrence,
            status: 'success',
            durationMs: 0,
            now: '2026-01-01T02:00:12.000Z',
        })).ok,
        false,
        'a missing row answers ok: false',
    );
});

test('parallelism and an expired lease decide a second slot', async t => {
    const memory = scheduleMemory(settings);
    await memory.edit({
        schedule: {
            scheduleId: 'nightly',
            scheduleNextRunAt: '2026-01-01T02:00:00.000Z',
            scheduleParallelism: 2,
            scheduleRunningCount: 1,
            scheduleRunningUntil: '2026-01-01T02:01:00.000Z',
        },
    });
    const claim = {
        scheduleId: 'nightly',
        occurrence: '2026-01-01T02:00:00.000Z',
        scheduleNextRunAt: '2026-01-01T02:00:00.000Z',
        scheduleRunningUntil: '2026-01-01T02:02:00.000Z',
        now: '2026-01-01T02:00:00.000Z',
    };
    t.equal((await memory.claim(claim)).claimed, true, 'the second slot opens');
    t.equal((await memory.claim(claim)).claimed, false, 'the third is refused');
    const expired = await memory.claim({
        ...claim,
        now: '2026-01-01T02:03:00.000Z',
        scheduleRunningUntil: '2026-01-01T02:04:00.000Z',
    });
    t.equal(expired.claimed, true, 'an expired lease is reclaimed');
    const row = (await memory.find())[0];
    t.equal(row?.scheduleRunningCount, 1, 'reclaiming starts a fresh count');
});
