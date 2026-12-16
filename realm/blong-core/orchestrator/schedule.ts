import {orchestrator} from '@feasibleone/blong';
import type {IScheduleSettings} from '@feasibleone/blong/schedule';

/**
 * `core.schedule` — the first schedule instance, pointed at the core table.
 *
 * The port answers its own `schedule.*` verbs only; the four store names are `core.schedule.*` and
 * reach the db adapter through the realm's subject port (@@D-1131). Integration runs with the
 * clock off so a test drives `schedule.tick`/`refresh`/`run` by hand.
 */
export default orchestrator<IScheduleSettings>(() => ({
    extends: 'orchestrator.schedule',
    activation: {
        default: {
            namespace: 'schedule',
            imports: [/\.schedule$/],
            refreshMs: 30_000,
            leaseMs: 60_000,
            heartbeatMs: 20_000,
            state: {
                find: 'core.schedule.find',
                claim: 'core.schedule.claim',
                complete: 'core.schedule.complete',
                edit: 'core.schedule.edit',
            },
        },
        integration: {start: false},
    },
}));
