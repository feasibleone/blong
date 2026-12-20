import {randomUUID} from 'node:crypto';

import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.sprint.add` — a board's unit, created by a person (`@@T-891`).
 *
 * The id is minted here rather than by the caller: a sprint is named by its board's address, and a
 * value a caller does not have to invent is one it cannot collide.
 */
export interface ITicketSprintAddParams {
    sprint: {
        sprintName: string;
        /** `planned`, `active` or `closed`. */
        sprintStatus: string;
        sprintStartAt?: string;
        sprintEndAt?: string;
        sprintSort?: number;
    };
}

export default handler(({lib: {sqlDateTime}}) => ({
    async ticketSprintAdd(
        params: ITicketSprintAddParams,
        $meta: IMeta,
    ): Promise<{sprint: Record<string, unknown>}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const sprint = {
            sprintId: randomUUID(),
            sprintName: params.sprint.sprintName,
            sprintStatus: params.sprint.sprintStatus,
            sprintStartAt: sqlDateTime(params.sprint.sprintStartAt),
            sprintEndAt: sqlDateTime(params.sprint.sprintEndAt),
            sprintSort: params.sprint.sprintSort ?? 0,
        };
        await qb('ticket_sprint').insert({
            ...sprint,
            ...qb.audit($meta),
        });
        return {sprint};
    },
}));
