import {orchestrator} from '@feasibleone/blong';
import type {IScheduleSettings} from '@feasibleone/blong/schedule';

/**
 * `schedule.*` — the in-memory clock instance used by the runtime host tests.
 *
 * Jobs are declared on the port so the state defaults to `scheduleMemory`; the integration intent
 * keeps the timer off (`start: false`) and drives `schedule.tick` / `schedule.refresh` /
 * `schedule.run` by hand.
 */
export default orchestrator<IScheduleSettings>(() => ({
    extends: 'orchestrator.schedule',
    activation: {
        default: {
            namespace: 'schedule',
            imports: [/\.schedule$/],
            refreshMs: 60_000,
            leaseMs: 60_000,
            heartbeatMs: 0,
            start: true,
            state: {},
            job: {
                runtimeSuccess: {
                    name: 'runtimeSuccess',
                    method: 'test.runtime.scheduleTarget',
                    params: {mode: 'success', marker: 'success'},
                    cron: '* * * * *',
                    timeZone: 'UTC',
                },
                runtimeFailing: {
                    name: 'runtimeFailing',
                    method: 'test.runtime.scheduleTarget',
                    params: {mode: 'fail', marker: 'fail'},
                    cron: '* * * * *',
                    timeZone: 'UTC',
                },
            },
        },
        integration: {
            start: false,
        },
    },
}));
