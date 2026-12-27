import type {ISessionEvent} from './sessionSections.ts';

/**
 * The session's current status, derived once from the fresh row and the feed (`@@D-1552`).
 *
 * The row is the authority on whether a session is active or settled and carries everything the
 * status bar shows; the feed reports transitions inside a run sooner than the ten-second read. The
 * derivation is a small observation reducer rather than a render-time preference: it remembers the
 * previous row and feed statuses so a settled row turning active begins a new epoch, and it is the
 * one place the three orderings the two sources can produce are settled (`@@D-1550` `@@D-1553`).
 */

/** How long a running session may go without moving before the page calls it stalled. */
export const STALE_RUN_MS = 5 * 60_000;

export const isActiveStatus = (status: string | undefined): boolean =>
    status === 'running' || status === 'claimed' || status === 'awaiting';

export const isSettledStatus = (status: string | undefined): boolean =>
    status === 'done' || status === 'failed' || status === 'stopped';

export interface ISessionStatusRow {
    status?: string;
    lastActivityAt?: string;
    updatedAt?: string;
}

/** Whether an active row stopped moving long enough to belong to a process that is gone. */
export const staleRunOf = (row: ISessionStatusRow | undefined, now = Date.now()): boolean => {
    if (!row || !isActiveStatus(row.status)) return false;
    const at = Date.parse(String(row.lastActivityAt ?? row.updatedAt ?? ''));
    return Number.isFinite(at) && now - at >= STALE_RUN_MS;
};

/** Map a feed `status` event's state to the status vocabulary the page uses. */
export const feedStatusMap = (state: string | undefined): string | undefined => {
    if (state === 'running') return 'running';
    if (state === 'finished') return 'done';
    if (state === 'awaiting' || state === 'awaiting-human') return 'awaiting';
    if (state === 'failed' || state === 'stopped' || state === 'suspended' || state === 'done')
        return state;
    return undefined;
};

/** The latest status the feed reported, mapped to the page's words. */
export const feedStatusOf = (events: readonly ISessionEvent[]): string | undefined => {
    for (let index = events.length - 1; index >= 0; index -= 1) {
        const event = events[index]!;
        if (event.kind !== 'status') continue;
        const state = (event.payload as {state?: unknown} | undefined)?.state;
        const mapped = feedStatusMap(typeof state === 'string' ? state : undefined);
        if (mapped !== undefined) return mapped;
    }
    return undefined;
};

export interface ISessionStatusState {
    rowStatus?: string;
    feedStatus?: string;
    epoch: number;
}

export interface ISessionStatusObservation {
    row?: ISessionStatusRow | undefined;
    /** The latest feed status observed in the current active epoch, not a previous run's. */
    feedStatus?: string | undefined;
    now?: number;
}

export interface ISessionStatusResult {
    status: string | undefined;
    newEpoch: boolean;
    state: ISessionStatusState;
}

export const initialSessionStatus: ISessionStatusState = {epoch: 0};

/**
 * Fold one observation of the row and the feed into the next status.
 *
 * A settled row outranks a feed that still says `running` (a run that died before reporting its
 * end), while a settled feed outranks a stale active row (the feed's `finished` arrived before the
 * next poll). A row moving from settled to active is a new run: the previous run's feed status is
 * ignored and `newEpoch` lets the watch reopen from its cursor (`@@D-1056`).
 */
export const sessionStatusOf = (
    previous: ISessionStatusState,
    observation: ISessionStatusObservation,
): ISessionStatusResult => {
    const rowStatus = observation.row?.status;
    const previousRowStatus = previous.rowStatus;
    const newEpoch = isSettledStatus(previousRowStatus) && isActiveStatus(rowStatus);
    const feedStatus = newEpoch ? undefined : observation.feedStatus;
    const state: ISessionStatusState = {
        ...(rowStatus !== undefined && {rowStatus}),
        ...(feedStatus !== undefined && {feedStatus}),
        epoch: newEpoch ? previous.epoch + 1 : previous.epoch,
    };

    let status: string | undefined;
    if (isSettledStatus(rowStatus)) {
        status = rowStatus;
    } else if (isActiveStatus(rowStatus)) {
        status = isSettledStatus(feedStatus) ? feedStatus : (feedStatus ?? rowStatus);
        if (isActiveStatus(status) && staleRunOf(observation.row, observation.now))
            status = 'stalled';
    } else {
        status = feedStatus ?? rowStatus;
    }

    return {status, newEpoch, state};
};
