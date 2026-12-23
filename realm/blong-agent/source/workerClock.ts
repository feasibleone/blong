/**
 * `orchestrator/workerClock.ts` — the timer that makes the worker tick (`@@D-704`).
 *
 * The clock lives in its own module because what it does about a failing pass is a decision worth
 * proving: a rejection that escapes a timer callback is an **unhandled rejection**, and Node ends the
 * process for it. That is not a theoretical hazard — a deployed worker claimed a ticket, asked a
 * question the chat platform refused, and the exception travelled out of `agent.worker.tick` and took
 * the process with it (`@@F-934`). So the tick is always caught, the first failure is reported once,
 * and the in-flight guard is released whatever happened, because a guard that stayed set would stop
 * the worker for good.
 */

/** One pass of the worker, as the clock dispatches it. */
export type WorkerTick = () => Promise<unknown>;

export interface IWorkerClockParams {
    /** The port's dispatch of `agent.worker.tick`, which is what a pass actually is. */
    tick: WorkerTick;
    /** How long between passes. */
    tickMs: number;
    /** Where a failure is reported; the port's own `log`. */
    warn?: (entry: {message: string; error: string}) => void;
}

export interface IWorkerClock {
    /** Stop the clock. Safe to call twice, and called by the port's `stop()`. */
    stop: () => void;
    /** Run one pass now, as the timer would — what a test drives instead of waiting. */
    pass: () => Promise<void>;
}

/**
 * Start the clock.
 *
 * The timer is `unref`'d, so a worker that is the only thing left running does not keep a process
 * alive past the work. An in-flight guard means a slow pass delays the next one rather than stacking a
 * second beside it, and it is cleared in `finally` for the same reason the failure is caught: one
 * broken pass must not be the last.
 */
export const startWorkerClock = ({tick, tickMs, warn}: IWorkerClockParams): IWorkerClock => {
    let inFlight = false;
    let reported = false;
    const pass = async (): Promise<void> => {
        if (inFlight) return;
        inFlight = true;
        try {
            await tick();
        } catch (error) {
            // Once: a worker whose group failed to load fails every five seconds, and fifty identical
            // lines an hour hide the first one instead of reporting it.
            if (!reported) {
                reported = true;
                warn?.({
                    message:
                        'agent.worker.tick could not be dispatched; the worker is not claiming',
                    error: error instanceof Error ? error.message : String(error),
                });
            }
        } finally {
            inFlight = false;
        }
    };
    const timer = setInterval(() => void pass(), Math.max(Number(tickMs) || 0, 1));
    (timer as unknown as {unref?: () => void}).unref?.();
    return {
        pass,
        stop: () => clearInterval(timer),
    };
};
