/**
 * The schedule loop: one pass over the record list through injected effects.
 *
 * Everything that touches the outside world — the store, the dispatch, the clock, the signal sink
 * and the log — is supplied by the factory, so a test drives a whole pass with a fake dispatch and
 * a fake clock and never waits on a timer (@@D-1129).
 */
import type {
    IMeta,
    IScheduleClaimParams,
    IScheduleCompleteParams,
    IScheduleRecord,
    IScheduleRunResult,
    IScheduleSettings,
    IScheduleTickResult,
    IScheduleRefreshResult,
} from '@feasibleone/blong/types';

import {cronNext} from './scheduleCron.ts';
import type {IScheduleStateClient} from './scheduleMemory.ts';
import {schedulePlan} from './schedulePlan.ts';

export interface IScheduleSignal {
    frameworkScheduleJobStarted?: (params: Record<string, unknown>) => unknown;
    frameworkScheduleJobFinished?: (params: Record<string, unknown>) => unknown;
    frameworkScheduleJobFailed?: (params: Record<string, unknown>) => unknown;
    frameworkScheduleClaimRefused?: (params: Record<string, unknown>) => unknown;
    frameworkScheduleRefreshFailed?: (params: Record<string, unknown>) => unknown;
}

export interface IScheduleLogger {
    debug?: (...args: unknown[]) => void;
    info?: (...args: unknown[]) => void;
    warn?: (...args: unknown[]) => void;
    error?: (...args: unknown[]) => void;
}

export interface IScheduleLoopSettings {
    refreshMs: number;
    leaseMs: number;
    heartbeatMs: number;
    retryMs: number;
    timeZone: string;
    resultMaxBytes: number;
    start: boolean;
    state: NonNullable<IScheduleSettings['state']>;
    job: NonNullable<IScheduleSettings['job']>;
}

/** Resolve the defaults for a port's configuration block. */
export function scheduleSettings(settings?: IScheduleSettings | false | null): IScheduleLoopSettings {
    const config = settings && typeof settings === 'object' ? settings : {};
    return {
        refreshMs: Number(config.refreshMs ?? 30_000),
        leaseMs: Number(config.leaseMs ?? 60_000),
        heartbeatMs: Number(config.heartbeatMs ?? 20_000),
        retryMs: Number(config.retryMs ?? 5_000),
        timeZone: config.timeZone ?? 'UTC',
        resultMaxBytes: Number(config.resultMaxBytes ?? 8192),
        start: config.start !== false,
        state: config.state ?? {},
        job: config.job ?? {},
    };
}

export interface IScheduleLoop {
    tick($meta?: IMeta): Promise<IScheduleTickResult>;
    refresh($meta?: IMeta): Promise<IScheduleRefreshResult>;
    run(name: string, $meta?: IMeta): Promise<IScheduleRunResult>;
    nextDelayMs(now?: Date | number): number;
    stop(): void;
}

export interface IScheduleLoopOptions {
    settings?: IScheduleSettings;
    state: IScheduleStateClient;
    dispatch: (params: unknown, $meta: IMeta) => unknown | Promise<unknown>;
    now?: () => Date | number;
    signal?: IScheduleSignal;
    log?: IScheduleLogger;
}

function keyOf(record: IScheduleRecord): string {
    return String(record.scheduleId ?? record.scheduleName);
}

function maybeBool(value: unknown): boolean | undefined {
    if (value === undefined || value === null) return undefined;
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;
    if (typeof value === 'string') return value !== '' && value !== '0' && value !== 'false';
    return Boolean(value);
}

function storedIso(date: Date): string {
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString();
}

function isoOrNull(value: unknown): string | null {
    if (value === null || value === undefined || value === '') return null;
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? String(value) : storedIso(value);
    }
    const text = String(value).trim();
    const sql = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d+)?)$/.exec(text);
    if (sql) return new Date(`${sql[1]}T${sql[2]}Z`).toISOString();
    const date = new Date(text);
    if (Number.isNaN(date.getTime())) return text;
    return date.toISOString();
}

function normalizeRecord(raw: IScheduleRecord): IScheduleRecord {
    const record: IScheduleRecord = {...raw};
    record.scheduleNextRunAt = isoOrNull(record.scheduleNextRunAt);
    record.scheduleLastStartedAt = isoOrNull(record.scheduleLastStartedAt);
    record.scheduleLastFinishedAt = isoOrNull(record.scheduleLastFinishedAt);
    record.scheduleRunningUntil = isoOrNull(record.scheduleRunningUntil);
    const enabled = maybeBool(record.scheduleEnabled);
    if (enabled !== undefined) record.scheduleEnabled = enabled;
    const catchUp = maybeBool(record.scheduleCatchUp);
    if (catchUp !== undefined) record.scheduleCatchUp = catchUp;
    if (record.scheduleParallelism !== undefined) {
        record.scheduleParallelism = Number(record.scheduleParallelism);
    }
    if (record.scheduleRunningCount !== undefined) {
        record.scheduleRunningCount = Number(record.scheduleRunningCount);
    }
    if (record.scheduleLastDurationMs !== undefined && record.scheduleLastDurationMs !== null) {
        record.scheduleLastDurationMs = Number(record.scheduleLastDurationMs);
    }
    return record;
}

function paramsOf(value: IScheduleRecord['scheduleParamsJSON']): Record<string, unknown> {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        return value as Record<string, unknown>;
    }
    if (typeof value === 'string' && value.trim()) {
        try {
            const parsed = JSON.parse(value) as unknown;
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                return parsed as Record<string, unknown>;
            }
        } catch {
            // Not JSON — an empty parameter object is the only safe dispatch.
        }
    }
    return {};
}

function resultTextOf(value: unknown): string {
    if (value === undefined) return 'null';
    try {
        const text = JSON.stringify(value);
        return text === undefined ? 'null' : text;
    } catch {
        return 'null';
    }
}

function errorTextOf(error: unknown): string {
    if (error instanceof Error) return error.message;
    return typeof error === 'string' ? error : String(error);
}

function truncateBytes(text: string, maxBytes: number): string {
    if (!Number.isFinite(maxBytes) || maxBytes <= 0) return text;
    const encoded = new TextEncoder().encode(text);
    if (encoded.length <= maxBytes) return text;
    return new TextDecoder().decode(encoded.subarray(0, maxBytes));
}

export function createScheduleLoop(options: IScheduleLoopOptions): IScheduleLoop {
    const settings = scheduleSettings(options.settings);
    const {state, dispatch, signal, log} = options;
    const nowFn = (): Date => {
        const value = options.now ? options.now() : new Date();
        return value instanceof Date ? value : new Date(value);
    };
    let records = new Map<string, IScheduleRecord>();
    const inFlight = new Map<string, number>();
    const retries = new Map<string, number>();
    let lastRefresh = -Infinity;
    let stopped = false;

    const emit = (name: keyof IScheduleSignal, params: Record<string, unknown>) => {
        try {
            signal?.[name]?.(params);
        } catch {
            // A signal sink that throws must not break the pass.
        }
    };

    const replaceRecord = (key: string, record: IScheduleRecord) => {
        records.set(key, normalizeRecord(record));
    };

    const nextDelayMs = (nowArg?: Date | number): number => {
        const nowMs = (nowArg instanceof Date ? nowArg : nowArg ? new Date(nowArg) : nowFn()).getTime();
        if (stopped) return settings.refreshMs;
        const refreshRemaining =
            lastRefresh === -Infinity
                ? 0
                : Math.max(0, settings.refreshMs - (nowMs - lastRefresh));
        let earliest = Infinity;
        for (const record of records.values()) {
            if (record.scheduleEnabled === false) continue;
            const key = keyOf(record);
            const retryAt = retries.get(key);
            if (retryAt !== undefined) earliest = Math.min(earliest, retryAt - nowMs);
            const due = record.scheduleNextRunAt ? Date.parse(record.scheduleNextRunAt) : NaN;
            if (Number.isFinite(due)) earliest = Math.min(earliest, due - nowMs);
        }
        const delay = Math.min(refreshRemaining, earliest);
        return Math.max(0, Number.isFinite(delay) ? delay : settings.refreshMs);
    };

    const refresh = async ($meta?: IMeta): Promise<IScheduleRefreshResult> => {
        if (stopped) return {count: 0, nextDelayMs: settings.refreshMs};
        const nowDate = nowFn();
        try {
            const found = (await state.find($meta)) as unknown;
            const list = Array.isArray(found)
                ? found
                : Array.isArray((found as {items?: unknown[]} | undefined)?.items)
                  ? ((found as {items: unknown[]}).items as unknown[])
                  : [];
            const next = new Map<string, IScheduleRecord>();
            for (const raw of list) {
                if (!raw || typeof raw !== 'object') continue;
                let record = normalizeRecord(raw as IScheduleRecord);
                const key = keyOf(record);
                if (!record.scheduleNextRunAt) {
                    try {
                        const nextRunAt = cronNext(
                            record.scheduleCron,
                            nowDate,
                            record.scheduleTimeZone || settings.timeZone,
                        ).toISOString();
                        const edited = await state.edit(
                            {
                                schedule: {
                                    scheduleId: record.scheduleId,
                                    scheduleNextRunAt: nextRunAt,
                                },
                            },
                            $meta,
                        );
                        record = normalizeRecord(edited?.schedule ?? {...record, scheduleNextRunAt: nextRunAt});
                    } catch (error) {
                        log?.warn?.({err: error}, 'schedule could not store a null next run time');
                    }
                }
                next.set(key, record);
            }
            records = next;
            lastRefresh = nowDate.getTime();
        } catch (error) {
            emit('frameworkScheduleRefreshFailed', {error: errorTextOf(error)});
            log?.warn?.({err: error}, 'schedule refresh failed');
        }
        return {count: records.size, nextDelayMs: nextDelayMs(nowDate)};
    };

    const execute = async (
        record: IScheduleRecord,
        occurrence: string,
        $meta?: IMeta,
    ): Promise<IScheduleRunResult> => {
        const key = keyOf(record);
        const startedMs = nowFn().getTime();
        inFlight.set(key, (inFlight.get(key) ?? 0) + 1);
        emit('frameworkScheduleJobStarted', {
            scheduleId: record.scheduleId,
            scheduleName: record.scheduleName,
            occurrence,
        });

        let status: 'success' | 'failed' = 'success';
        let resultText: string | null = null;
        let errorText: string | null = null;
        const dispatchMeta: IMeta = {
            ...($meta ?? {}),
            method: record.scheduleMethod,
            mtid: 'request',
        };
        let heartbeat: ReturnType<typeof setInterval> | undefined;
        if (settings.heartbeatMs > 0 && settings.leaseMs > 0 && settings.heartbeatMs < Infinity) {
            heartbeat = setInterval(() => {
                void Promise.resolve()
                    .then(() =>
                        state.edit(
                            {
                                schedule: {
                                    scheduleId: record.scheduleId,
                                    scheduleRunningUntil: new Date(
                                        nowFn().getTime() + settings.leaseMs,
                                    ).toISOString(),
                                },
                            },
                            $meta,
                        ),
                    )
                    .catch(error => {
                        log?.warn?.({err: error}, 'schedule lease heartbeat failed');
                    });
            }, settings.heartbeatMs);
            (heartbeat as unknown as {unref?: () => void}).unref?.();
        }

        try {
            const result = await dispatch(paramsOf(record.scheduleParamsJSON), dispatchMeta);
            resultText = truncateBytes(resultTextOf(result), settings.resultMaxBytes);
        } catch (error) {
            status = 'failed';
            errorText = truncateBytes(errorTextOf(error), settings.resultMaxBytes);
        } finally {
            if (heartbeat) clearInterval(heartbeat);
        }

        const finishedMs = nowFn().getTime();
        const durationMs = Math.max(0, finishedMs - startedMs);
        const finishedAt = new Date(finishedMs).toISOString();
        const complete: IScheduleCompleteParams = {
            scheduleId: record.scheduleId,
            occurrence,
            status,
            durationMs,
            resultText,
            errorText,
            now: finishedAt,
        };
        try {
            const answer = await state.complete(complete, $meta);
            if (answer && answer.ok === false) {
                log?.warn?.({scheduleId: record.scheduleId}, 'schedule completion found no row');
            }
        } catch (error) {
            log?.warn?.({err: error}, 'schedule complete failed');
        }

        const current = records.get(key) ?? record;
        replaceRecord(key, {
            ...current,
            scheduleLastStartedAt: new Date(startedMs).toISOString(),
            scheduleLastFinishedAt: finishedAt,
            scheduleLastStatus: status,
            scheduleLastDurationMs: durationMs,
            scheduleLastResult: resultText,
            scheduleLastError: errorText,
            scheduleRunningCount: Math.max(Number(current.scheduleRunningCount ?? 0) - 1, 0),
            ...(Number(current.scheduleRunningCount ?? 0) <= 1
                ? {scheduleRunningUntil: null}
                : {}),
        });
        inFlight.set(key, Math.max((inFlight.get(key) ?? 1) - 1, 0));

        if (status === 'success') {
            emit('frameworkScheduleJobFinished', {
                scheduleId: record.scheduleId,
                scheduleName: record.scheduleName,
                occurrence,
                durationMs,
            });
        } else {
            emit('frameworkScheduleJobFailed', {
                scheduleId: record.scheduleId,
                scheduleName: record.scheduleName,
                occurrence,
                durationMs,
                error: errorText ?? '',
            });
        }
        return {
            scheduleId: record.scheduleId,
            scheduleName: record.scheduleName,
            occurrence,
            status,
            durationMs,
            resultText,
            errorText,
        };
    };

    const tick = async ($meta?: IMeta): Promise<IScheduleTickResult> => {
        if (stopped) return {ran: 0, skipped: 0, nextDelayMs: settings.refreshMs};
        const passNow = nowFn();
        const passMs = passNow.getTime();
        if (passMs - lastRefresh >= settings.refreshMs) {
            await refresh($meta);
        }
        let ran = 0;
        let skipped = 0;
        for (const record of [...records.values()]) {
            if (stopped) break;
            const key = keyOf(record);
            if (record.scheduleEnabled === false) continue;
            if ((inFlight.get(key) ?? 0) > 0) continue;
            const retryAt = retries.get(key);
            if (retryAt !== undefined && passMs < retryAt) continue;

            let plan;
            try {
                plan = schedulePlan({record, now: passNow, settings});
            } catch (error) {
                log?.warn?.(
                    {err: error, scheduleId: record.scheduleId},
                    'schedule could not plan a record',
                );
                continue;
            }
            if (plan.action === 'wait') continue;
            if (plan.action === 'skip') {
                if (record.scheduleNextRunAt !== plan.scheduleNextRunAt) {
                    try {
                        const edited = await state.edit(
                            {
                                schedule: {
                                    scheduleId: record.scheduleId,
                                    scheduleNextRunAt: plan.scheduleNextRunAt,
                                },
                            },
                            $meta,
                        );
                        replaceRecord(
                            key,
                            edited?.schedule ?? {
                                ...record,
                                scheduleNextRunAt: plan.scheduleNextRunAt,
                            },
                        );
                    } catch (error) {
                        log?.warn?.({err: error}, 'schedule could not store a skipped occurrence');
                    }
                }
                skipped += 1;
                continue;
            }

            const occurrence = plan.occurrence ?? record.scheduleNextRunAt ?? undefined;
            if (!occurrence) continue;
            const claim: IScheduleClaimParams = {
                scheduleId: record.scheduleId,
                occurrence,
                scheduleNextRunAt: plan.scheduleNextRunAt,
                scheduleRunningUntil: new Date(passMs + settings.leaseMs).toISOString(),
                now: passNow.toISOString(),
            };
            let claimed = false;
            try {
                const answer = await state.claim(claim, $meta);
                claimed = answer?.claimed === true;
            } catch (error) {
                log?.warn?.({err: error}, 'schedule claim failed');
                continue;
            }
            if (!claimed) {
                retries.set(key, passMs + settings.retryMs);
                emit('frameworkScheduleClaimRefused', {
                    scheduleId: record.scheduleId,
                    scheduleName: record.scheduleName,
                    occurrence,
                });
                skipped += 1;
                continue;
            }
            retries.delete(key);
            replaceRecord(key, {...record, scheduleNextRunAt: plan.scheduleNextRunAt});
            await execute(record, occurrence, $meta);
            ran += 1;
        }
        return {ran, skipped, nextDelayMs: nextDelayMs(nowFn())};
    };

    const run = async (name: string, $meta?: IMeta): Promise<IScheduleRunResult> => {
        if (stopped) throw new Error('schedule loop is stopped');
        const findRecord = () =>
            [...records.values()].find(
                record =>
                    String(record.scheduleId) === name ||
                    record.scheduleName === name ||
                    keyOf(record) === name,
            );
        let record = findRecord();
        if (!record) {
            await refresh($meta);
            record = findRecord();
        }
        if (!record) throw new Error(`schedule job '${name}' not found`);
        const key = keyOf(record);
        if (!record.scheduleNextRunAt) {
            const nextRunAt = cronNext(
                record.scheduleCron,
                nowFn(),
                record.scheduleTimeZone || settings.timeZone,
            ).toISOString();
            try {
                const edited = await state.edit(
                    {
                        schedule: {
                            scheduleId: record.scheduleId,
                            scheduleNextRunAt: nextRunAt,
                        },
                    },
                    $meta,
                );
                record = normalizeRecord(edited?.schedule ?? {...record, scheduleNextRunAt: nextRunAt});
                replaceRecord(key, record);
            } catch (error) {
                log?.warn?.({err: error}, 'schedule could not store a null next run time');
            }
        }
        const occurrence = record.scheduleNextRunAt ?? nowFn().toISOString();
        return execute(record, occurrence, $meta);
    };

    const stop = () => {
        stopped = true;
    };

    return {tick, refresh, run, nextDelayMs, stop};
}
