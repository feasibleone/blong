import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.sprint.merge` — the sprints a board is drawn from, upserted by id (`@@T-891`).
 *
 * A sprint is not reference data: a deployment starts with none and creates its first through
 * `ticket.sprint.add`. The test seeds one active sprint so a test board has something to draw, and
 * this handler is what writes it — the same upsert the lookup seeds use.
 */
export interface ITicketSprintMergeParams {
    sprint?: Array<{
        sprintId: string;
        sprintName: string;
        sprintStatus: string;
        sprintStartAt?: string;
        sprintEndAt?: string;
        sprintSort: number;
    }>;
}

export default handler(() => ({
    async ticketSprintMerge(
        params: ITicketSprintMergeParams,
        $meta: IMeta,
    ): Promise<{merged: number}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const rows = params?.sprint ?? [];
        if (rows.length > 0)
            await super.exec(params, {...$meta, method: 'ticket.sprint.merge'});
        return {merged: rows.length};
    },
}));
