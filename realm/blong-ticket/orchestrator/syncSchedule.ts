import {orchestrator} from '@feasibleone/blong';

/**
 * `orchestrator/syncSchedule.ts` — the clock the mirror is read on (`@@T-874`).
 *
 * A delivery GitHub never sent — a deployment that was down, a hook the owner has not created yet —
 * is repaired by the next pull, and this is what makes there be a next one. The interval is the
 * deployment's; `0` leaves `ticket.sync.pull` as the only way, which is what a test run wants.
 *
 * It is a port rather than a timer in a handler for the same reason the worker's clock is: a reload
 * replaces handlers, and a schedule started inside one would leave a second timer behind.
 */
export interface ISyncScheduleConfig {
    intervalMs?: number;
}

export default orchestrator<ISyncScheduleConfig>(({remote}) => ({
    activation: {
        default: {
            type: 'dispatch',
            namespace: 'syncSchedule',
            intervalMs: 0,
        },
        // A test drives `ticket.sync.pull` by hand; a deployment names its interval in its rc file.
        integration: {intervalMs: 0},
    },
    start() {
        super.connect();
        const started = super.start();
        const self = this as unknown as {
            config?: ISyncScheduleConfig;
            syncTimer?: ReturnType<typeof setInterval>;
        };
        const intervalMs = Number(self.config?.intervalMs ?? 0);
        if (intervalMs <= 0) return started;
        if (self.syncTimer) clearInterval(self.syncTimer);
        let inFlight = false;
        const timer = setInterval(() => {
            // One pass at a time: a pull slower than the interval must delay the next pass rather
            // than stack a second beside it.
            if (inFlight) return;
            inFlight = true;
            void Promise.resolve(
                remote.dispatch({}, {method: 'ticket.sync.pull', mtid: 'request'} as never),
            ).finally(() => {
                inFlight = false;
            });
        }, intervalMs);
        // A schedule is not work: it must not keep the process alive past the realm.
        (timer as unknown as {unref?: () => void}).unref?.();
        self.syncTimer = timer;
        return started;
    },
    stop() {
        const self = this as unknown as {syncTimer?: ReturnType<typeof setInterval>};
        if (self.syncTimer) clearInterval(self.syncTimer);
        self.syncTimer = undefined;
        return super.stop?.();
    },
}));
