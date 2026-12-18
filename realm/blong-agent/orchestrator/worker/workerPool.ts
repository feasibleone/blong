import {library} from '@feasibleone/blong';

/**
 * The process-local reservation a chat turn holds on a worker between choosing
 * it and writing the session row that makes it busy (`@@D-1343`).
 *
 * The databases are the pool's source of truth, and a session in flight is what
 * marks a worker busy there. A reservation covers the short gap before that row
 * exists, so two Slack messages arriving together do not both pick the same
 * idle worker. It is deliberately in-process: a second process claims through
 * the ticket pool's own conditional update, which is where the cross-process
 * race is settled.
 */
const reservations = new Map<string, number>();

/** The tag that pins a queued chat ticket to one worker account. */
export const CHAT_HOST_TAG_PREFIX = 'chat-host:';

export const chatHostTag = (account: string): string =>
    `${CHAT_HOST_TAG_PREFIX}${account}`;

export const reserveWorker = (account: string): void => {
    reservations.set(account, (reservations.get(account) ?? 0) + 1);
};

export const releaseWorker = (account: string): void => {
    const count = reservations.get(account) ?? 0;
    if (count <= 1) reservations.delete(account);
    else reservations.set(account, count - 1);
};

export const isWorkerReserved = (account: string): boolean =>
    (reservations.get(account) ?? 0) > 0;

/** One account as the selector evaluated it. */
export interface IWorkerCandidateState {
    account: string;
    reachable?: boolean;
    peak?: boolean;
    reserved?: boolean;
    busy?: boolean;
    latestAt?: number;
    note?: string;
}

export interface IWorkerChoice {
    selected: boolean;
    account?: string;
    reason?: string;
}

/**
 * Pick the least recently used eligible account from the evaluated candidates.
 *
 * The candidates are already narrowed to the pool or the one hard-pinned
 * account; this only applies the rules every candidate shares — reachable,
 * outside peak, unreserved, no fresh active session — and breaks ties by name
 * so the choice is deterministic.
 */
export const chooseIdleWorker = (
    candidates: IWorkerCandidateState[],
): IWorkerChoice => {
    const eligible = candidates.filter(
        candidate =>
            candidate.account.trim() !== '' &&
            candidate.reachable !== false &&
            !candidate.peak &&
            !candidate.reserved &&
            !candidate.busy,
    );
    if (eligible.length === 0) {
        const reasons = candidates.map(
            candidate =>
                candidate.note ??
                `${candidate.account}: ${
                    candidate.reachable === false
                        ? 'unreachable'
                        : candidate.peak
                          ? 'peak hours'
                          : candidate.reserved
                            ? 'reserved'
                            : candidate.busy
                              ? 'busy'
                              : 'unavailable'
                }`,
        );
        return {selected: false, reason: reasons.join('; ') || 'no eligible worker account'};
    }
    eligible.sort(
        (left, right) =>
            (left.latestAt ?? 0) - (right.latestAt ?? 0) ||
            (left.account < right.account ? -1 : left.account > right.account ? 1 : 0),
    );
    return {selected: true, account: eligible[0]!.account};
};

/** The group's library export; the named functions stay plain imports for the handlers. */
export default library(() => ({
    CHAT_HOST_TAG_PREFIX,
    chatHostTag,
    reserveWorker,
    releaseWorker,
    isWorkerReserved,
    chooseIdleWorker,
}));
