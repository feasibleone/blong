import {handler} from './handlerGroup.ts';

/**
 * `ticket.next.peek` — the ticket a worker would take, without taking it (`@@D-1116`).
 *
 * A pass that may not start has to say so on the ticket it would have started, and the only way to
 * look at the pool was `ticket.next.claim`, which takes the lease as it answers. This is the same
 * candidate query — same filters, same order, same "free" rule — with no write, so the two cannot
 * disagree about which ticket is next.
 *
 * The row comes with its tags, because the caller's next act is an edit that replaces the tag set:
 * a caller that had to read them back would be a second round trip for a set this query already
 * knows.
 */
export interface ITicketNextPeekParams {
    ticketTypeId?: string;
    tagName?: string;
    assigneeKey?: string;
}

export default handler(({lib: {sqlDateTime, idStr}}) => ({
    async ticketNextPeek(
        params: ITicketNextPeekParams,
    ): Promise<{ticket?: Record<string, unknown>; tagName: string[]}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const nowSql = sqlDateTime(new Date().toISOString())!;

        const query = qb('ticket_ticket').select('*').orderBy('updatedAt', 'asc');
        // Free is what `ticket.next.claim` calls free: planned for work with nobody holding the
        // lease, or a lease that has run out — in whatever state its holder left the ticket.
        query.where(builder => {
            builder
                .where(inner =>
                    inner
                        .where('stateId', 'todo')
                        .andWhere(lease =>
                            lease
                                .whereNull('leaseExpiresAt')
                                .orWhere('leaseExpiresAt', '<=', nowSql),
                        ),
                )
                .orWhere('leaseExpiresAt', '<=', nowSql);
        });
        if (params?.ticketTypeId) query.where('ticketTypeId', params.ticketTypeId);
        if (params?.tagName) {
            query.whereExists(
                qb('ticket_tag')
                    .select(qb.raw('1'))
                    .whereRaw('ticket_tag.ticketId = ticket_ticket.ticketId')
                    .andWhere('tagName', params.tagName),
            );
        }
        if (params?.assigneeKey) {
            const key = params.assigneeKey;
            query.where(builder => {
                builder
                    .whereNotExists(
                        qb('ticket_assignee')
                            .select(qb.raw('1'))
                            .whereRaw('ticket_assignee.ticketId = ticket_ticket.ticketId'),
                    )
                    .orWhereExists(
                        qb('ticket_assignee')
                            .select(qb.raw('1'))
                            .whereRaw('ticket_assignee.ticketId = ticket_ticket.ticketId')
                            .andWhere(inner =>
                                inner
                                    .where('externalAssigneeId', key)
                                    .orWhere('assigneeResourceId', key),
                            ),
                    );
            });
        }
        const ticket = (await query.first()) as Record<string, unknown> | undefined;
        if (!ticket) return {tagName: []};
        const tags = (await qb('ticket_tag')
            .select('tagName')
            .where({ticketId: ticket.ticketId})) as Array<Record<string, unknown>>;
        return {
            ticket: {...ticket, ticketId: idStr(ticket.ticketId)},
            tagName: tags
                .map(row => String(row.tagName ?? ''))
                .filter(Boolean)
                .sort(),
        };
    },
}));
