import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.ticket.remove` — forget a ticket and what belonged to it (`@@D-1098`).
 *
 * The browse page deletes the selected row, and the same method answers a mirror
 * that deleted its issue: one ticket row, its tags, its assignees and its
 * history. The lookups (type, workflow, sprint, mirror) are reference data and
 * stay — a removal takes the ticket, not the vocabulary it used.
 *
 * The answer is `{removed}` rather than a 404 for an id that is not there: a
 * delivery can arrive after another delivery removed the same ticket, and a
 * delete that has already happened is not a failure. The rows are one
 * transaction, so a ticket is never left with a history that points at nothing.
 */
export interface ITicketRemoveParams {
    ticketId: string;
}

export default handler(({lib: {idBuf}}) => ({
    async ticketTicketRemove(
        params: ITicketRemoveParams,
        _$meta: IMeta,
    ): Promise<{removed: boolean}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const key = idBuf(params.ticketId);
        return qb.transaction(async trx => {
            const current = (await trx('ticket_ticket').where({ticketId: key}).first()) as
                | Record<string, unknown>
                | undefined;
            if (!current) return {removed: false};
            await trx('ticket_event').where({ticketId: key}).delete();
            await trx('ticket_assignee').where({ticketId: key}).delete();
            await trx('ticket_tag').where({ticketId: key}).delete();
            await trx('ticket_ticket').where({ticketId: key}).delete();
            return {removed: true};
        });
    },
}));
