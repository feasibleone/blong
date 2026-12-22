import {type IMeta, handler} from '@feasibleone/blong';
import type {ISchedulePort} from '@feasibleone/blong/schedule';

/** `schedule.refresh` — re-read the schedule list by hand. */
export default handler(() => ({
    async scheduleRefresh(_params: Record<string, unknown>, $meta: IMeta) {
        return (this as unknown as ISchedulePort).refresh($meta);
    },
}));
