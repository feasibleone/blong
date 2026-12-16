import {type IMeta, handler} from '@feasibleone/blong';
import type {ISchedulePort} from '@feasibleone/blong/schedule';

/** `schedule.run` — dispatch one job now and answer the outcome it recorded. */
export default handler(() => ({
    async scheduleRun(
        params: {name?: string; scheduleName?: string; scheduleId?: string | number},
        $meta: IMeta,
    ) {
        const name =
            params?.name ??
            params?.scheduleName ??
            (params?.scheduleId === undefined ? '' : String(params.scheduleId));
        if (!name) throw new Error('schedule.run needs a name');
        return (this as unknown as ISchedulePort).run(name, $meta);
    },
}));
