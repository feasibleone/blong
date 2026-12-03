import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.ticket.get` — one ticket with its tags and assignees (`@@T-860`).
 *
 * The model is not public (the realm owns `add`/`edit`), so the read the Open page makes is this
 * handler. A ticket that does not exist is the realm's typed 404 rather than `undefined`, because
 * every caller of `get` already has the id and needs to know why it is not there.
 */
export interface ITicketGetParams {
    ticketId: string;
}

export default handler(({lib: {idBuf, idStr}, errors: {ticketNotFound}}) => ({
    async ticketTicketGet(
        params: ITicketGetParams,
        $meta: IMeta,
    ): Promise<{
        ticket: Record<string, unknown>;
        tag: Array<Record<string, unknown>>;
        assignee: Array<Record<string, unknown>>;
    }> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const {ticketId} = params;
        const key = idBuf(ticketId);
        const ticket = (await qb('ticket_ticket').where({ticketId: key}).first()) as
            | Record<string, unknown>
            | undefined;
        if (!ticket) throw ticketNotFound({ticketId}, $meta);
        const tag = (await qb('ticket_tag').where({ticketId: key})) as Array<
            Record<string, unknown>
        >;
        const assignee = (await qb('ticket_assignee').where({ticketId: key})) as Array<
            Record<string, unknown>
        >;
        return {
            // The tags twice, on purpose: `tag` is the rows a caller may read, and `tagText` is
            // the same list as one space-separated string, which is what the model's chips field
            // edits (`@@T-892`). A page that had to join them itself would be a second place the
            // separator is decided.
            ticket: {
                ...ticket,
                ticketId: idStr(ticket.ticketId),
                tagText: tag
                    .map(row => String(row.tagName ?? ''))
                    .filter(Boolean)
                    .join(' '),
            },
            tag: tag.map(row => ({...row, tagId: idStr(row.tagId), ticketId: idStr(row.ticketId)})),
            assignee: assignee.map(row => ({
                ...row,
                ticketAssigneeId: idStr(row.ticketAssigneeId),
                ticketId: idStr(row.ticketId),
            })),
        };
    },
}));
