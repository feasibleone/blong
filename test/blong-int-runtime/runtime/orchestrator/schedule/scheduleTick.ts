import {type IMeta, handler} from '@feasibleone/blong';
import type {ISchedulePort} from '@feasibleone/blong/schedule';

/** `schedule.tick` — one pass of the core schedule clock, by hand. */
export default handler(() => ({
    async scheduleTick(_params: Record<string, unknown>, $meta: IMeta) {
        return (this as unknown as ISchedulePort).tick($meta);
    },
}));
