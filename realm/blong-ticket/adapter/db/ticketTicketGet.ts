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
        // Tags are a set — the table's key is `(ticketId, tagName)` — so the order is the read's
        // own, and sorting it keeps the chips field from reordering itself between two reads.
        const names = tag
            .map(row => String(row.tagName ?? ''))
            .filter(Boolean)
            .sort();
        const sorted = [...tag].sort((left, right) =>
            String(left.tagName ?? '').localeCompare(String(right.tagName ?? '')),
        );
        return {
            // The tags twice, on purpose: `tag` is the rows a caller may read, and `tagText` is
            // the same list as one newline-separated string, which is what the model's chips field
            // edits (`@@T-892`). A page that had to join them itself would be a second place the
            // separator is decided; a newline rather than a space because a mirror label such as
            // `autorelease: pending` holds a space and is still one tag.
            ticket: {
                ...ticket,
                ticketId: idStr(ticket.ticketId),
                tagText: names.join('\n'),
            },
            tag: sorted.map(row => ({
                ...row,
                tagId: idStr(row.tagId),
                ticketId: idStr(row.ticketId),
            })),
            assignee: assignee.map(row => ({
                ...row,
                ticketAssigneeId: idStr(row.ticketAssigneeId),
                ticketId: idStr(row.ticketId),
            })),
        };
    },
}));
