import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.sprint.find` — the sprints a board can be drawn from (`@@T-891`).
 *
 * The active sprint answers first: a board opens on the one being worked, and the selector lists
 * the rest behind it by `sprintSort`. The ordering is the query's, not the caller's, because two
 * surfaces asking for "the sprints" must agree on which one is first.
 */
export interface ITicketSprintFindParams {
    filter?: {
        sprintStatus?: string;
    };
    limit?: number;
}

export default handler(() => ({
    async ticketSprintFind(
        params: ITicketSprintFindParams,
        _$meta: IMeta,
    ): Promise<{sprints: Array<Record<string, unknown>>}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const query = qb('ticket_sprint').select('*');
        if (params?.filter?.sprintStatus) query.where('sprintStatus', params.filter.sprintStatus);
        const sprints = (await query
            .orderByRaw("sprintStatus = 'active' DESC")
            .orderBy('sprintSort')
            .limit(params?.limit ?? 50)) as Array<Record<string, unknown>>;
        return {sprints};
    },
}));
