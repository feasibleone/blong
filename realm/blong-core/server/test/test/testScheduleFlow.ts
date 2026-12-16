/* spell-checker: disable */
import {randomUUID} from 'node:crypto';

import {type IAssert, type IMeta, handler} from '@feasibleone/blong';

type ScheduleRow = Record<string, unknown> & {scheduleId: string | number};

const iso = (value: unknown): string => {
    if (value instanceof Date) {
        return new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString();
    }
    const text = String(value).trim();
    const sql = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d+)?)$/.exec(text);
    if (sql) return new Date(`${sql[1]}T${sql[2]}Z`).toISOString();
    return new Date(text).toISOString();
};

const addRow = async (
    add: (params: object, $meta: IMeta) => unknown,
    $meta: IMeta,
    overrides: Record<string, unknown>,
): Promise<ScheduleRow> => {
    const name =
        typeof overrides.scheduleName === 'string'
            ? overrides.scheduleName
            : `core-test-schedule-${randomUUID()}`;
    const result = (await add(
        {
            schedule: {
                scheduleName: name,
                scheduleMethod: 'test.schedule.record',
                scheduleParamsJSON: {marker: name},
                scheduleCron: '*/1 * * * *',
                scheduleTimeZone: 'UTC',
                scheduleParallelism: 1,
                scheduleCatchUp: false,
                scheduleEnabled: true,
                scheduleNextRunAt: null,
                ...overrides,
            },
        },
        $meta,
    )) as {schedule: ScheduleRow};
    return result.schedule;
};

export default handler(
    ({
        lib: {group},
        handler: {
            coreScheduleAdd,
            coreScheduleFind,
            coreScheduleRemove,
            coreScheduleClaim,
            coreScheduleComplete,
            scheduleRefresh,
            scheduleTick,
            scheduleRun,
        },
    }) => {
        const findRow = async (name: string, $meta: IMeta): Promise<ScheduleRow | undefined> => {
            const rows = await coreScheduleFind<ScheduleRow[]>(
                {
                    filterBy: {scheduleName: name},
                    paging: {pageNumber: 1, pageSize: 10},
                },
                $meta,
            );
            return rows[0];
        };

        const removeRow = async (row: ScheduleRow | undefined, $meta: IMeta) => {
            if (!row) return;
            await coreScheduleRemove({scheduleId: row.scheduleId}, $meta);
        };

        return {
            testScheduleFlow: ({name = 'schedule flow'}: {name?: string} = {}) =>
                group(name)([
                    async function runsDueJobAndRecordsOutcome(
                        assert: IAssert,
                        {$meta}: {$meta: IMeta},
                    ) {
                        const scheduleName = `core-test-run-${randomUUID()}`;
                        const params = {marker: scheduleName, count: 2};
                        const row = await addRow(coreScheduleAdd, $meta, {
                            scheduleName,
                            scheduleParamsJSON: params,
                            scheduleNextRunAt: null,
                        });
                        try {
                            await scheduleRefresh({}, $meta);
                            const scheduled = await findRow(scheduleName, $meta);
                            assert.ok(scheduled, 'the added row is found');
                            const nextAt = Date.parse(iso(scheduled!.scheduleNextRunAt));
                            assert.ok(
                                Number.isFinite(nextAt) && nextAt > Date.now(),
                                'a null next run time is scheduled in the future',
                            );

                            const outcome = (await scheduleRun({name: scheduleName}, $meta)) as {
                                status?: string;
                            };
                            assert.equal(outcome?.status, 'success', 'run answers what it did');

                            const recorded = await findRow(scheduleName, $meta);
                            assert.equal(
                                recorded?.scheduleLastStatus,
                                'success',
                                'the row remembers the outcome',
                            );
                            assert.equal(
                                typeof recorded?.scheduleLastDurationMs,
                                'number',
                                'the row remembers how long it took',
                            );
                            assert.ok(
                                Number(recorded?.scheduleLastDurationMs) >= 0,
                                'the duration is non-negative',
                            );
                            assert.deepStrictEqual(
                                JSON.parse(String(recorded?.scheduleLastResult)),
                                params,
                                'the recorded result is the params the job answered',
                            );
                            assert.equal(
                                Number(recorded?.scheduleRunningCount),
                                0,
                                'the run freed its slot',
                            );
                            const recordedNext = Date.parse(iso(recorded?.scheduleNextRunAt));
                            assert.ok(
                                recordedNext > Date.now(),
                                'the next run time is in the future',
                            );
                            return {scheduleId: row.scheduleId, scheduleName};
                        } finally {
                            await removeRow(row, $meta);
                        }
                    },

                    async function missedOccurrencesSkipUnlessCatchUp(
                        assert: IAssert,
                        {$meta}: {$meta: IMeta},
                    ) {
                        const threeMinutesAgo = new Date(Date.now() - 3 * 60_000).toISOString();
                        const skipName = `core-test-skip-${randomUUID()}`;
                        const catchName = `core-test-catch-${randomUUID()}`;
                        const skipRow = await addRow(coreScheduleAdd, $meta, {
                            scheduleName: skipName,
                            scheduleParamsJSON: {marker: skipName},
                            scheduleCatchUp: false,
                            scheduleNextRunAt: threeMinutesAgo,
                        });
                        const catchRow = await addRow(coreScheduleAdd, $meta, {
                            scheduleName: catchName,
                            scheduleParamsJSON: {marker: catchName},
                            scheduleCatchUp: true,
                            scheduleNextRunAt: threeMinutesAgo,
                        });
                        try {
                            await scheduleRefresh({}, $meta);
                            await scheduleTick({}, $meta);

                            const skipped = await findRow(skipName, $meta);
                            assert.equal(
                                skipped?.scheduleLastStatus ?? null,
                                null,
                                'a missed occurrence without catch-up does not run',
                            );
                            assert.equal(
                                skipped?.scheduleLastResult ?? null,
                                null,
                                'and records no result',
                            );
                            assert.ok(
                                Date.parse(iso(skipped?.scheduleNextRunAt)) > Date.now(),
                                'only its next time moves forward',
                            );

                            const caught = await findRow(catchName, $meta);
                            assert.equal(
                                caught?.scheduleLastStatus,
                                'success',
                                'a job with catch-up runs once',
                            );
                            assert.deepStrictEqual(
                                JSON.parse(String(caught?.scheduleLastResult)),
                                {marker: catchName},
                                'the caught-up run used its params',
                            );
                            assert.equal(
                                Number(caught?.scheduleRunningCount),
                                0,
                                'its slot is free again',
                            );
                            assert.ok(
                                Date.parse(iso(caught?.scheduleNextRunAt)) > Date.now(),
                                'its next time skips the missed occurrences',
                            );
                            return {skipName, catchName};
                        } finally {
                            await removeRow(skipRow, $meta);
                            await removeRow(catchRow, $meta);
                        }
                    },

                    async function claimRefusesWhileSlotIsTaken(
                        assert: IAssert,
                        {$meta}: {$meta: IMeta},
                    ) {
                        const base = Math.floor(Date.now() / 1000) * 1000;
                        const occurrence = new Date(base - 60_000).toISOString();
                        const nextAt = new Date(base + 60_000).toISOString();
                        const now = new Date(base).toISOString();
                        const leaseUntil = new Date(base + 60_000).toISOString();

                        const first = await addRow(coreScheduleAdd, $meta, {
                            scheduleName: `core-test-claim-${randomUUID()}`,
                            scheduleNextRunAt: occurrence,
                        });
                        const parallel = await addRow(coreScheduleAdd, $meta, {
                            scheduleName: `core-test-parallel-${randomUUID()}`,
                            scheduleNextRunAt: occurrence,
                            scheduleParallelism: 2,
                            scheduleRunningCount: 1,
                            scheduleRunningUntil: leaseUntil,
                        });
                        try {
                            const claim = {
                                scheduleId: first.scheduleId,
                                occurrence,
                                scheduleNextRunAt: nextAt,
                                scheduleRunningUntil: leaseUntil,
                                now,
                            };
                            const won = await coreScheduleClaim<{claimed: boolean}>(
                                claim,
                                $meta,
                            );
                            assert.equal(won.claimed, true, 'the first caller claims the occurrence');
                            const lost = await coreScheduleClaim<{claimed: boolean}>(
                                claim,
                                $meta,
                            );
                            assert.equal(lost.claimed, false, 'the second caller is refused');
                            const after = await findRow(
                                String(first.scheduleName),
                                $meta,
                            );
                            assert.equal(
                                iso(after?.scheduleNextRunAt),
                                nextAt,
                                'a refused claim leaves the next time where it was',
                            );

                            const parallelClaim = {
                                scheduleId: parallel.scheduleId,
                                occurrence,
                                scheduleNextRunAt: occurrence,
                                scheduleRunningUntil: leaseUntil,
                                now,
                            };
                            const secondSlot = await coreScheduleClaim<{claimed: boolean}>(
                                parallelClaim,
                                $meta,
                            );
                            assert.equal(
                                secondSlot.claimed,
                                true,
                                'parallelism 2 opens the second slot',
                            );
                            const thirdSlot = await coreScheduleClaim<{claimed: boolean}>(
                                parallelClaim,
                                $meta,
                            );
                            assert.equal(
                                thirdSlot.claimed,
                                false,
                                'a full job refuses the third concurrent run',
                            );
                            const parallelAfter = await findRow(
                                String(parallel.scheduleName),
                                $meta,
                            );
                            assert.equal(
                                Number(parallelAfter?.scheduleRunningCount),
                                2,
                                'the refused claim did not change the count',
                            );

                            const missing = await coreScheduleComplete<{ok: boolean}>(
                                {
                                    scheduleId: -1,
                                    occurrence,
                                    status: 'success',
                                    durationMs: 0,
                                    resultText: 'null',
                                    errorText: null,
                                    now,
                                },
                                $meta,
                            );
                            assert.equal(
                                missing.ok,
                                false,
                                'completing a row that is gone answers ok: false',
                            );
                            return {scheduleId: first.scheduleId};
                        } finally {
                            await removeRow(first, $meta);
                            await removeRow(parallel, $meta);
                        }
                    },
                ]),
        };
    },
);
/* spell-checker: enable */
