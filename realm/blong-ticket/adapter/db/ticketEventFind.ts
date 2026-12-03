import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.event.find` — a ticket's history, oldest first (`@@T-861`).
 *
 * The order is the ULID's: an event id is minted at write time and sorts by it, so a keyset page
 * (`after` = the last id a reader has seen) is one comparison rather than an offset that moves when
 * a comment arrives. A long thread is therefore read in pages without repeats or gaps.
 */
export interface ITicketEventFindParams {
    ticketId: string;
    after?: string;
    limit?: number;
}

export default handler(({lib: {idBuf, idStr}}) => ({
    async ticketEventFind(
        params: ITicketEventFindParams,
        _$meta: IMeta,
    ): Promise<{events: Array<Record<string, unknown>>}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const query = qb('ticket_event')
            .select('*')
            .where({ticketId: idBuf(params.ticketId)});
        if (params.after) query.where('eventId', '>', idBuf(params.after));
        const rows = (await query
            .orderBy('eventId')
            .limit(Math.max(1, Number(params.limit ?? 100)))) as Array<Record<string, unknown>>;
        return {
            events: rows.map(row => ({
                ...row,
                eventId: idStr(row.eventId),
                ticketId: idStr(row.ticketId),
                actorResourceId: idStr(row.actorResourceId),
            })),
        };
    },
}));
