import {readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {handler, type IAssert} from '@feasibleone/blong';
import type {
    IScheduleRecord,
    IScheduleSettings,
    IScheduleTickResult,
} from '@feasibleone/blong/schedule';

import {cronNext, cronParse, cronValidate} from '../../../../../core/blong-gogo/src/orchestrator/impl/scheduleCron.ts';
import {createScheduleLoop} from '../../../../../core/blong-gogo/src/orchestrator/impl/scheduleLoop.ts';
import {scheduleMemory} from '../../../../../core/blong-gogo/src/orchestrator/impl/scheduleMemory.ts';
import {schedulePlan} from '../../../../../core/blong-gogo/src/orchestrator/impl/schedulePlan.ts';

interface IRuntimeScheduleState {
    calls: Array<{mode?: string; marker?: string}>;
}

const state = (): IRuntimeScheduleState => {
    const global = globalThis as {__runtimeScheduleState?: IRuntimeScheduleState};
    return (global.__runtimeScheduleState ??= {calls: []});
};

type StepMeta = {$meta: Record<string, unknown>};

export default handler(
    ({lib: {group}, handler: {scheduleRefresh, scheduleTick, scheduleRun}}) => ({
        testRuntimeSchedule: ({name = 'runtime schedule'}: {name?: string} = {}) =>
            group(name)([
                async function portRefreshAndRun(assert: IAssert, {$meta}: StepMeta) {
                    state().calls = [];
                    const refreshed = (await scheduleRefresh({}, $meta)) as {
                        count?: number;
                        nextDelayMs?: number;
                    };
                    assert.equal(refreshed.count, 2, 'two configured jobs are scheduled');
                    assert.ok(
                        typeof refreshed.nextDelayMs === 'number' && refreshed.nextDelayMs >= 0,
                        'refresh reports the next delay',
                    );
                    const success = (await scheduleRun({name: 'runtimeSuccess'}, $meta)) as {
                        status?: string;
                        resultText?: string;
                        scheduleId?: string;
                    };
                    assert.equal(success.status, 'success', 'successful job records success');
                    assert.equal(success.scheduleId, 'runtimeSuccess');
                    assert.match(String(success.resultText), /"marker":"success"/);
                    const failed = (await scheduleRun({name: 'runtimeFailing'}, $meta)) as {
                        status?: string;
                        errorText?: string;
                    };
                    assert.equal(failed.status, 'failed', 'failing job records failure');
                    assert.match(String(failed.errorText), /scheduled failure/);
                    const afterFailure = (await scheduleRun(
                        {name: 'runtimeSuccess'},
                        $meta,
                    )) as {status?: string};
                    assert.equal(
                        afterFailure.status,
                        'success',
                        'a failed job does not stop the next run',
                    );
                    const ticked = (await scheduleTick({}, $meta)) as IScheduleTickResult;
                    assert.equal(typeof ticked.ran, 'number');
                    assert.equal(typeof ticked.skipped, 'number');
                    assert.equal(typeof ticked.nextDelayMs, 'number');
                    await assert.rejects(
                        async () => scheduleRun({name: 'missing-job'}, $meta),
                        /schedule job 'missing-job' not found/,
                    );
                    return {refreshed, success, failed, ticked};
                },

                async function loopRestartFromFile(
                    assert: IAssert,
                    {$meta, portRefreshAndRun}: StepMeta & {portRefreshAndRun: Promise<unknown>},
                ) {
                    await portRefreshAndRun;
                    const base = new Date('2030-01-01T00:00:00.000Z');
                    const settings: IScheduleSettings = {
                        refreshMs: 60_000,
                        leaseMs: 60_000,
                        heartbeatMs: 0,
                        retryMs: 1_000,
                        timeZone: 'UTC',
                        resultMaxBytes: 8192,
                        start: true,
                        state: {},
                        job: {
                            persisted: {
                                method: 'test.runtime.scheduleTarget',
                                params: {mode: 'success', marker: 'persisted'},
                                cron: '* * * * *',
                                timeZone: 'UTC',
                            },
                        },
                    };
                    const file = join(tmpdir(), `blong-int-runtime-schedule-${process.pid}.json`);
                    const calls: Array<Record<string, unknown>> = [];
                    const dispatch = async (params: unknown, meta: {method?: string}) => {
                        calls.push({params, method: meta.method});
                        return {ok: true};
                    };
                    let clock = base;
                    const firstMemory = scheduleMemory(settings);
                    const first = createScheduleLoop({
                        settings,
                        state: firstMemory,
                        dispatch,
                        now: () => clock,
                    });
                    const refreshed = await first.refresh($meta as never);
                    assert.equal(refreshed.count, 1, 'loop refreshes the job block');
                    clock = new Date('2030-01-01T00:01:00.000Z');
                    const due = await first.tick($meta as never);
                    assert.equal(due.ran, 1, 'due job runs from the refreshed schedule');
                    assert.equal(calls.length, 1);
                    assert.deepEqual(calls[0]?.params, {mode: 'success', marker: 'persisted'});
                    const persisted = (await firstMemory.find()) as IScheduleRecord[];
                    assert.equal(persisted.length, 1, 'one record is persisted');
                    assert.equal(persisted[0]?.scheduleNextRunAt, '2030-01-01T00:02:00.000Z');
                    await writeFile(file, JSON.stringify(persisted), 'utf8');
                    first.stop();
                    const stoppedTick = await first.tick($meta as never);
                    assert.deepEqual(stoppedTick, {ran: 0, skipped: 0, nextDelayMs: 60_000});
                    await assert.rejects(
                        async () => first.run('persisted', $meta as never),
                        /schedule loop is stopped/,
                    );

                    const seeded = JSON.parse(await readFile(file, 'utf8')) as IScheduleRecord[];
                    const restartedMemory = scheduleMemory(settings);
                    for (const row of seeded) await restartedMemory.edit({schedule: row});
                    const second = createScheduleLoop({
                        settings,
                        state: restartedMemory,
                        dispatch,
                        now: () => new Date('2030-01-01T00:02:00.000Z'),
                    });
                    const afterRestart = await second.tick($meta as never);
                    assert.equal(afterRestart.ran, 1, 'restart resumes from persisted state');
                    assert.equal(calls.length, 2, 'second tick dispatched again');
                    const after = (await restartedMemory.find()) as IScheduleRecord[];
                    assert.equal(after[0]?.scheduleLastStatus, 'success');
                    second.stop();
                    await rm(file, {force: true});
                    return {persisted, afterRestart};
                },

                async function cronAndPlanEdges(
                    assert: IAssert,
                    {loopRestartFromFile}: StepMeta & {loopRestartFromFile: Promise<unknown>},
                ) {
                    await loopRestartFromFile;
                    const parsed = cronParse('*/15 9-17 * * 1-5');
                    assert.deepEqual(parsed.minute.values, [0, 15, 30, 45]);
                    assert.equal(cronValidate('0 0 * * *'), true);
                    assert.equal(cronValidate('not a cron'), false);
                    assert.throws(() => cronParse('0 0 * * MON'), /numbers only/);
                    const next = cronNext('*/15 * * * *', new Date('2030-01-01T00:07:30Z'), 'UTC');
                    assert.equal(next.toISOString(), '2030-01-01T00:15:00.000Z');
                    const future = schedulePlan({
                        record: {
                            scheduleId: 'p',
                            scheduleMethod: 'x',
                            scheduleCron: '* * * * *',
                            scheduleNextRunAt: '2030-01-01T00:05:00.000Z',
                        } as IScheduleRecord,
                        now: '2030-01-01T00:01:00.000Z',
                        settings: {timeZone: 'UTC'},
                    });
                    assert.equal(future.action, 'wait');
                    const missed = schedulePlan({
                        record: {
                            scheduleId: 'p',
                            scheduleMethod: 'x',
                            scheduleCron: '* * * * *',
                            scheduleNextRunAt: '2029-12-31T23:00:00.000Z',
                            scheduleCatchUp: false,
                        } as IScheduleRecord,
                        now: '2030-01-01T00:01:00.000Z',
                        settings: {timeZone: 'UTC'},
                    });
                    assert.equal(missed.action, 'skip');
                    const catchUp = schedulePlan({
                        record: {
                            scheduleId: 'p',
                            scheduleMethod: 'x',
                            scheduleCron: '* * * * *',
                            scheduleNextRunAt: '2029-12-31T23:00:00.000Z',
                            scheduleCatchUp: true,
                        } as IScheduleRecord,
                        now: '2030-01-01T00:01:00.000Z',
                        settings: {timeZone: 'UTC'},
                    });
                    assert.equal(catchUp.action, 'run');
                    assert.throws(
                        () =>
                            schedulePlan({
                                record: {scheduleCron: '* * * * *'} as IScheduleRecord,
                                now: 'not a date' as never,
                            }),
                        /valid now/,
                    );
                    return {next};
                },

                async function loopOverlapAndCancellation(
                    assert: IAssert,
                    {$meta, cronAndPlanEdges}: StepMeta & {cronAndPlanEdges: Promise<unknown>},
                ) {
                    await cronAndPlanEdges;
                    let release: (() => void) | undefined;
                    const gate = new Promise<void>(resolve => {
                        release = resolve;
                    });
                    let started = 0;
                    let finished = 0;
                    const settings: IScheduleSettings = {
                        refreshMs: 120_000,
                        leaseMs: 60_000,
                        heartbeatMs: 0,
                        retryMs: 1_000,
                        timeZone: 'UTC',
                        resultMaxBytes: 8192,
                        start: true,
                        state: {},
                        job: {
                            overlap: {
                                method: 'test.runtime.scheduleTarget',
                                params: {mode: 'slow'},
                                cron: '* * * * *',
                                timeZone: 'UTC',
                                parallelism: 1,
                            },
                        },
                    };
                    let clock = new Date('2030-02-01T00:00:00.000Z');
                    const memory = scheduleMemory(settings);
                    const dispatch = async () => {
                        started += 1;
                        await gate;
                        finished += 1;
                        return {ok: true};
                    };
                    const firstLoop = createScheduleLoop({
                        settings,
                        state: memory,
                        dispatch,
                        now: () => clock,
                    });
                    const secondLoop = createScheduleLoop({
                        settings,
                        state: memory,
                        dispatch,
                        now: () => clock,
                    });
                    await firstLoop.refresh($meta as never);
                    await secondLoop.refresh($meta as never);
                    clock = new Date('2030-02-01T00:01:00.000Z');
                    const first = firstLoop.tick($meta as never);
                    while (started === 0) await new Promise(resolve => setTimeout(resolve, 5));
                    const second = await secondLoop.tick({
                        ...($meta as Record<string, unknown>),
                        method: 'overlap',
                    } as never);
                    assert.equal(second.ran, 0, 'overlapping tick runs nothing');
                    assert.ok(second.skipped >= 1, 'overlapping tick records a refusal');
                    assert.equal(started, 1, 'producer started once');
                    release?.();
                    const firstResult = await first;
                    assert.equal(firstResult.ran, 1);
                    assert.equal(finished, 1);
                    firstLoop.stop();
                    secondLoop.stop();
                    const cancelled = await firstLoop.tick($meta as never);
                    assert.equal(cancelled.ran, 0, 'stopped loop cancels ticks');
                    assert.equal(cancelled.nextDelayMs, 120_000);

                    const leaseMemory = scheduleMemory(settings);
                    await leaseMemory.find();
                    const occurrence = new Date('2030-02-01T00:01:00.000Z').toISOString();
                    await leaseMemory.edit({
                        schedule: {scheduleId: 'overlap', scheduleNextRunAt: occurrence},
                    });
                    const nextOccurrence = new Date('2030-02-01T00:02:00.000Z').toISOString();
                    const nowIso = new Date('2030-02-01T00:01:00.000Z').toISOString();
                    const liveUntil = new Date('2030-02-01T00:02:00.000Z').toISOString();
                    const claimed = await leaseMemory.claim({
                        scheduleId: 'overlap',
                        occurrence,
                        scheduleNextRunAt: nextOccurrence,
                        scheduleRunningUntil: liveUntil,
                        now: nowIso,
                    });
                    assert.equal(claimed.claimed, true, 'first claim takes the slot');
                    const refused = await leaseMemory.claim({
                        scheduleId: 'overlap',
                        occurrence: nextOccurrence,
                        scheduleNextRunAt: new Date('2030-02-01T00:03:00.000Z').toISOString(),
                        scheduleRunningUntil: new Date('2030-02-01T00:04:00.000Z').toISOString(),
                        now: nowIso,
                    });
                    assert.equal(refused.claimed, false, 'live lease refuses a parallel claim');
                    const expired = await leaseMemory.claim({
                        scheduleId: 'overlap',
                        occurrence: nextOccurrence,
                        scheduleNextRunAt: new Date('2030-02-01T00:03:00.000Z').toISOString(),
                        scheduleRunningUntil: new Date('2030-02-01T00:05:00.000Z').toISOString(),
                        now: new Date('2030-02-01T00:03:00.000Z').toISOString(),
                    });
                    assert.equal(expired.claimed, true, 'expired lease allows a new claim');
                    return {started, finished, second};
                },
            ]),
    }),
);
