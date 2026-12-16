/**
 * An in-memory schedule store: the mode a test and a single-process tool run in, and the proof the
 * port never needs a database (@@D-1124).
 *
 * Jobs come from the port's `job` block, each row is keyed by the job's name, and claims are
 * honoured against the same `scheduleRunningCount` and `scheduleRunningUntil` columns a database
 * row carries.
 */
import type {
    IMeta,
    IScheduleClaimParams,
    IScheduleCompleteParams,
    IScheduleEditParams,
    IScheduleJobSpec,
    IScheduleRecord,
    IScheduleSettings,
} from '@feasibleone/blong/types';

export interface IScheduleStateClient {
    find($meta?: IMeta): Promise<IScheduleRecord[]>;
    claim(params: IScheduleClaimParams, $meta?: IMeta): Promise<{claimed: boolean}>;
    complete(params: IScheduleCompleteParams, $meta?: IMeta): Promise<{ok: boolean}>;
    edit(params: IScheduleEditParams, $meta?: IMeta): Promise<{schedule: IScheduleRecord}>;
}

function timeOf(value: unknown): number | undefined {
    if (value === null || value === undefined || value === '') return undefined;
    const date = value instanceof Date ? value : new Date(String(value));
    const ms = date.getTime();
    return Number.isNaN(ms) ? undefined : ms;
}

function sameInstant(left: unknown, right: unknown): boolean {
    const leftMs = timeOf(left);
    const rightMs = timeOf(right);
    if (leftMs !== undefined && rightMs !== undefined) return leftMs === rightMs;
    return String(left ?? '') === String(right ?? '');
}

function jobRecord(
    name: string,
    spec: IScheduleJobSpec,
    settings: IScheduleSettings | undefined,
): IScheduleRecord {
    return {
        scheduleId: name,
        scheduleName: spec.name ?? name,
        scheduleMethod: spec.method,
        scheduleParamsJSON: spec.params ?? {},
        scheduleCron: spec.cron,
        scheduleTimeZone: spec.timeZone ?? settings?.timeZone ?? 'UTC',
        scheduleParallelism: spec.parallelism ?? 1,
        scheduleCatchUp: spec.catchUp ?? false,
        scheduleEnabled: spec.enabled ?? true,
        scheduleNextRunAt: null,
        scheduleLastStartedAt: null,
        scheduleLastFinishedAt: null,
        scheduleLastStatus: null,
        scheduleLastDurationMs: null,
        scheduleLastResult: null,
        scheduleLastError: null,
        scheduleRunningCount: 0,
        scheduleRunningUntil: null,
    };
}

function copy(record: IScheduleRecord): IScheduleRecord {
    return {...record};
}

/** Build the four store methods over a `Map`; no database and no clock of its own. */
export function scheduleMemory(settings?: IScheduleSettings): IScheduleStateClient {
    const rows = new Map<string, IScheduleRecord>();

    const ensureJobs = () => {
        for (const [name, spec] of Object.entries(settings?.job ?? {})) {
            if (!rows.has(name)) rows.set(name, jobRecord(name, spec, settings));
        }
    };

    return {
        async find() {
            ensureJobs();
            return [...rows.values()].map(copy);
        },
        async claim(params: IScheduleClaimParams) {
            ensureJobs();
            const key = String(params.scheduleId);
            const row = rows.get(key);
            if (!row) return {claimed: false};
            if (row.scheduleEnabled === false || Number(row.scheduleEnabled) === 0) {
                return {claimed: false};
            }
            if (!sameInstant(row.scheduleNextRunAt, params.occurrence)) return {claimed: false};
            const until = timeOf(row.scheduleRunningUntil);
            const now = timeOf(params.now) ?? Date.now();
            const leaseExpired = until === undefined || until < now;
            const count = Number(row.scheduleRunningCount ?? 0);
            const parallelism = Number(row.scheduleParallelism ?? 1);
            if (!leaseExpired && count >= parallelism) return {claimed: false};
            row.scheduleNextRunAt = params.scheduleNextRunAt;
            row.scheduleRunningCount = leaseExpired ? 1 : count + 1;
            row.scheduleRunningUntil = params.scheduleRunningUntil;
            row.scheduleLastStartedAt = params.now;
            return {claimed: true};
        },
        async complete(params: IScheduleCompleteParams) {
            const row = rows.get(String(params.scheduleId));
            if (!row) return {ok: false};
            const count = Math.max(Number(row.scheduleRunningCount ?? 0) - 1, 0);
            row.scheduleRunningCount = count;
            if (count === 0) row.scheduleRunningUntil = null;
            row.scheduleLastFinishedAt = params.now;
            row.scheduleLastStatus = params.status;
            row.scheduleLastDurationMs = params.durationMs;
            row.scheduleLastResult = params.resultText ?? null;
            row.scheduleLastError = params.errorText ?? null;
            return {ok: true};
        },
        async edit(params: IScheduleEditParams) {
            const id = params.schedule.scheduleId;
            const key = String(id);
            const existing = rows.get(key);
            const next: IScheduleRecord = {
                ...(existing ?? ({} as IScheduleRecord)),
                ...params.schedule,
                scheduleId: existing?.scheduleId ?? id,
            };
            rows.set(key, next);
            return {schedule: copy(next)};
        },
    };
}
