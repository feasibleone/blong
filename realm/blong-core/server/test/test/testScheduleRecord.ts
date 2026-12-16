import {handler} from '@feasibleone/blong';

/**
 * `test.schedule.record` — a job a schedule row can point at.
 *
 * It answers the params it was dispatched with, so the port's recorded result proves the params
 * reached the method unchanged.
 */
export default handler(() => ({
    async testScheduleRecord(params: Record<string, unknown>) {
        return params;
    },
}));
