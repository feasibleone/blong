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
    /** Tags the ticket must all carry, beside a single `tagName` when both are sent. */
    tagNames?: string[];
    /** The host assignment the caller owns, and the prefix every host assignment shares. */
    hostTag?: string;
    hostTagPrefix?: string;
    assigneeKey?: string;
}

export default handler(({lib: {idStr}}) => ({
    async ticketNextPeek(
        params: ITicketNextPeekParams,
    ): Promise<{ticket?: Record<string, unknown>; tagName: string[]}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');

        const query = qb('ticket_ticket').select('*').orderBy('updatedAt', 'asc');
        // Free is what `ticket.next.claim` calls free: only a ticket in `todo` with no lease. A
        // lease that ran out is swept to review before the pool is read, and is never offered as
        // the next ticket.
        query.where('stateId', 'todo');
        query.whereNull('leaseExpiresAt');
        if (params?.ticketTypeId) query.where('ticketTypeId', params.ticketTypeId);
        const tagNames = [
            ...new Set([...(params?.tagName ? [params.tagName] : []), ...(params?.tagNames ?? [])]),
        ];
        for (const tagName of tagNames) {
            query.whereExists(
                qb('ticket_tag')
                    .select(qb.raw('1'))
                    .whereRaw('ticket_tag.ticketId = ticket_ticket.ticketId')
                    .andWhere('tagName', tagName),
            );
        }
        if (params?.hostTag && params?.hostTagPrefix) {
            const hostTag = params.hostTag;
            const prefix = params.hostTagPrefix;
            query.where(builder => {
                builder
                    .whereNotExists(
                        qb('ticket_tag')
                            .select(qb.raw('1'))
                            .whereRaw('ticket_tag.ticketId = ticket_ticket.ticketId')
                            .andWhere('tagName', 'like', `${prefix}%`),
                    )
                    .orWhereExists(
                        qb('ticket_tag')
                            .select(qb.raw('1'))
                            .whereRaw('ticket_tag.ticketId = ticket_ticket.ticketId')
                            .andWhere('tagName', hostTag),
                    );
            });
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
