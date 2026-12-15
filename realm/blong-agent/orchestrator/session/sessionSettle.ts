import type {IMeta} from '@feasibleone/blong';
import {library} from '@feasibleone/blong';

/**
 * Wait for the run that owns a session to let go of it.
 *
 * A session has one run at a time, and "running" is the row saying so. A caller that arrives while
 * the row says `running` is looking at work it did not start: a channel message that followed a
 * question is the case this exists for — the question is withdrawn first, the run that was waiting
 * on it parks within a few hundred milliseconds, and the message's own run can then claim the row
 * instead of starting a second one beside it.
 *
 * The row is a lease, not a fact: a process that died leaves `running` behind, and waiting for a
 * corpse would refuse work for ever. So a row untouched for longer than `freshMs` is not a live run
 * and the caller proceeds — the same window the worker's own busy check uses.
 */
export interface ISessionSettleOptions {
    /** How long a `running` row still counts as live, measured from its last activity. */
    freshMs: number;
    /** The longest to wait for the run that owns the row before giving up. */
    waitMs?: number;
    /** How often the row is read while waiting. */
    pauseMs?: number;
    /** Stands in for the timer, so a test does not have to sleep. */
    pause?: (ms: number) => Promise<void>;
}

const pauseFor = (ms: number): Promise<void> =>
    new Promise<void>(resolve => {
        const timer = setTimeout(resolve, ms);
        (timer as unknown as {unref?: () => void}).unref?.();
    });

/** Whether the session may be run: `true` when the owner let go, `false` when the wait expired. */
export const sessionSettle = async (
    read: (sessionId: string, $meta: IMeta) => Promise<Record<string, unknown> | undefined>,
    sessionId: string,
    options: ISessionSettleOptions,
    $meta: IMeta,
): Promise<boolean> => {
    const waitMs = options.waitMs ?? 60_000;
    const pauseMs = options.pauseMs ?? 500;
    const pause = options.pause ?? pauseFor;
    const deadline = Date.now() + waitMs;
    for (;;) {
        const session = await read(sessionId, $meta);
        if (!session) return false;
        if (String(session.status ?? '') !== 'running') return true;
        const touched = new Date(
            String(session.updatedAt ?? session.lastActivityAt ?? ''),
        ).getTime();
        if (!Number.isNaN(touched) && Date.now() - touched >= options.freshMs) return true;
        if (Date.now() >= deadline) return false;
        await pause(pauseMs);
    }
};

/**
 * The group's library export.
 *
 * A file in a handler-group folder needs a `library()`/`handler()` default or the loader reports
 * it as generic source code in the folder. The function stays a plain import for the two routes
 * that use it; the export makes the folder's shape legal.
 */
export default library(() => ({sessionSettle}));
