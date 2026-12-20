import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.sprint.edit` — move a sprint between planned, active and closed (`@@T-891`).
 *
 * The patch is applied as given; the row is read back so the caller sees what it now holds, and a
 * sprint id that matches nothing is the realm's typed 404 rather than a silent success.
 */
export interface ITicketSprintEditParams {
    sprintId: string;
    patch: {
        sprintName?: string;
        sprintStatus?: string;
        sprintStartAt?: string;
        sprintEndAt?: string;
        sprintSort?: number;
    };
}

export default handler(({lib: {sqlDateTime}, errors: {ticketSprintNotFound}}) => ({
    async ticketSprintEdit(
        params: ITicketSprintEditParams,
        $meta: IMeta,
    ): Promise<{sprint: Record<string, unknown>}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const {sprintId, patch} = params;
        const row: Record<string, unknown> = {};
        if (patch.sprintName !== undefined) row.sprintName = patch.sprintName;
        if (patch.sprintStatus !== undefined) row.sprintStatus = patch.sprintStatus;
        if (patch.sprintStartAt !== undefined) row.sprintStartAt = sqlDateTime(patch.sprintStartAt);
        if (patch.sprintEndAt !== undefined) row.sprintEndAt = sqlDateTime(patch.sprintEndAt);
        if (patch.sprintSort !== undefined) row.sprintSort = patch.sprintSort;
        Object.assign(
            row,
            qb.audit($meta),
        );
        if (Object.keys(row).length > 0) await qb('ticket_sprint').where({sprintId}).update(row);
        const sprint = (await qb('ticket_sprint').where({sprintId}).first()) as
            | Record<string, unknown>
            | undefined;
        if (!sprint) throw ticketSprintNotFound({sprintId}, $meta);
        return {sprint};
    },
}));
