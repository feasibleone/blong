/**
 * The vocabulary both halves of the schedule base share: the row a store keeps, the job a port
 * declares, the settings that point at a store, and the verbs a realm's handlers answer on.
 *
 * A realm imports these from `@feasibleone/blong/schedule` and never from `blong-gogo`, which is
 * what lets the port live in the runtime while the types stay with the rest of the framework
 * contract (@@D-1122 @@D-1124).
 */
import type {IMeta} from './types.ts';

/** The outcome of one dispatched occurrence. */
export type ScheduleStatus = 'success' | 'failed';

/**
 * One schedule row — the shape `core.schedule.find` answers and `core.schedule.add`/`edit` take.
 *
 * Dates are ISO strings on the wire, whether the store is the MySQL table or the memory map, and
 * `scheduleParamsJSON` is the parsed parameters object when the store decodes JSON columns.
 */
export interface IScheduleRecord {
    scheduleId: string | number;
    scheduleName: string;
    scheduleMethod: string;
    scheduleParamsJSON?: Record<string, unknown> | string | null;
    scheduleCron: string;
    scheduleTimeZone?: string;
    scheduleParallelism?: number;
    scheduleCatchUp?: boolean;
    scheduleEnabled?: boolean;
    scheduleNextRunAt?: string | null;
    scheduleLastStartedAt?: string | null;
    scheduleLastFinishedAt?: string | null;
    scheduleLastStatus?: ScheduleStatus | string | null;
    scheduleLastDurationMs?: number | null;
    scheduleLastResult?: string | null;
    scheduleLastError?: string | null;
    scheduleRunningCount?: number;
    scheduleRunningUntil?: string | null;
}

/** A job declared in a port's `job` block, for a port that keeps no store of its own. */
export interface IScheduleJobSpec {
    /** Defaults to the key the job is declared under. */
    name?: string;
    method: string;
    params?: Record<string, unknown>;
    cron: string;
    timeZone?: string;
    parallelism?: number;
    catchUp?: boolean;
    enabled?: boolean;
}

/** The four method names a port's store is reached through; any member absent means memory. */
export interface IScheduleState {
    find?: string;
    claim?: string;
    complete?: string;
    edit?: string;
}

/** The port's configuration block. */
export interface IScheduleSettings {
    /** Re-read the schedule list at least this often; also the longest sleep. */
    refreshMs?: number;
    /** A claim nobody renews becomes free again after this. */
    leaseMs?: number;
    /** Renewed well inside the lease. */
    heartbeatMs?: number;
    /** A refused claim is tried again this soon. */
    retryMs?: number;
    /** The zone a job that names none is evaluated in. */
    timeZone?: string;
    /** The most bytes of a result or error text a store is asked to keep. */
    resultMaxBytes?: number;
    /** Whether the port arms its own clock on start; a test turns it off. */
    start?: boolean;
    state?: IScheduleState;
    job?: Record<string, IScheduleJobSpec>;
}

export interface IScheduleClaimParams {
    scheduleId: string | number;
    occurrence: string;
    scheduleNextRunAt: string;
    scheduleRunningUntil: string;
    now: string;
}

export interface IScheduleCompleteParams {
    scheduleId: string | number;
    occurrence: string;
    status: ScheduleStatus;
    durationMs: number;
    resultText?: string | null;
    errorText?: string | null;
    now: string;
}

export interface IScheduleEditParams {
    schedule: Partial<IScheduleRecord> & {scheduleId: string | number};
}

export interface IScheduleRunResult {
    scheduleId: string | number;
    scheduleName?: string;
    occurrence?: string;
    status: ScheduleStatus;
    durationMs: number;
    resultText?: string | null;
    errorText?: string | null;
}

export interface IScheduleTickResult {
    ran: number;
    skipped: number;
    nextDelayMs: number;
}

export interface IScheduleRefreshResult {
    count: number;
    nextDelayMs: number;
}

/** The port's own verbs, beside the `core.schedule.*` store names it calls. */
export interface ISchedulePort {
    tick($meta?: IMeta): Promise<IScheduleTickResult>;
    refresh($meta?: IMeta): Promise<IScheduleRefreshResult>;
    run(name: string, $meta?: IMeta): Promise<IScheduleRunResult>;
}
