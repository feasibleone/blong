import {type IMeta} from '@feasibleone/blong';
import {ulid} from '@feasibleone/blong-lib';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.next.claim` — take the next free ticket for a worker (`@@T-864`).
 *
 * The pool decides, not the caller: the filter narrows what a worker may take (a type, a tag, the
 * external assignee it answers to), the order is oldest first, and the write is one conditional
 * update on the row it selected — `where ticketId = ? and stateId = ? and leaseExpiresAt = ?` — so
 * two workers polling at once take one ticket between them rather than two.
 *
 * A ticket is claimable when it is `todo`, or `claimed` with a lease that has run out: the second is
 * how a worker that died returns its work without anybody sweeping the pool. An empty assignee list
 * is claimable by anyone; a list that names somebody is claimable only by the login the caller was
 * given, which is what makes an assignment made on the GitHub page mean something here.
 */
export interface ITicketNextClaimParams {
    workerId: string;
    leaseMs?: number;
    ticketTypeId?: string;
    tagName?: string;
    assigneeKey?: string;
}

export default handler(({lib: {sqlDateTime, idBuf, idStr, actorBuf}}) => ({
    async ticketNextClaim(
        params: ITicketNextClaimParams,
        $meta: IMeta,
    ): Promise<{ticket?: Record<string, unknown>}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const now = new Date();
        const nowSql = sqlDateTime(now.toISOString())!;
        const leaseExpiresAt = sqlDateTime(
            new Date(now.getTime() + (params.leaseMs ?? 60_000)).toISOString(),
        )!;

        const candidatesQuery = qb('ticket_ticket').select('*').orderBy('updatedAt', 'asc');
        candidatesQuery.where(builder => {
            builder
                .where('stateId', 'todo')
                .orWhere(inner =>
                    inner.where('stateId', 'claimed').andWhere('leaseExpiresAt', '<=', nowSql),
                );
        });
        if (params.ticketTypeId) candidatesQuery.where('ticketTypeId', params.ticketTypeId);
        if (params.tagName) {
            candidatesQuery.whereExists(
                qb('ticket_tag')
                    .select(qb.raw('1'))
                    .whereRaw('ticket_tag.ticketId = ticket_ticket.ticketId')
                    .andWhere('tagName', params.tagName),
            );
        }
        if (params.assigneeKey) {
            const key = params.assigneeKey;
            candidatesQuery.where(builder => {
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
                                inner.where('externalAssigneeId', key).orWhere('assigneeName', key),
                            ),
                    );
            });
        }
        const candidates = (await candidatesQuery.limit(25)) as Array<Record<string, unknown>>;
        // A datetime column arrives as a `Date`; MySQL compares strings, so it is normalised first.
        const leaseAt = (value: unknown) =>
            value === null || value === undefined
                ? null
                : sqlDateTime(new Date(value as string | Date).toISOString());

        for (const candidate of candidates) {
            const ticketId = candidate.ticketId as Buffer;
            const leaseValue = leaseAt(candidate.leaseExpiresAt);
            const updated = await qb('ticket_ticket')
                .where({ticketId, stateId: candidate.stateId})
                .whereRaw(
                    leaseValue === null
                        ? 'ticket_ticket.leaseExpiresAt is null'
                        : 'ticket_ticket.leaseExpiresAt = ?',
                    leaseValue === null ? [] : [leaseValue],
                )
                .update({
                    stateId: 'claimed',
                    workerId: params.workerId,
                    leaseExpiresAt,
                    claimedAt: nowSql,
                    attemptCount: Number(candidate.attemptCount ?? 0) + 1,
                    updatedAt: nowSql,
                });
            if (updated !== 1) continue;
            await qb('ticket_event').insert({
                eventId: idBuf(ulid()),
                ticketId,
                eventKind: 'claim',
                eventText: null,
                assetJSON: null,
                fromStateId: String(candidate.stateId),
                toStateId: 'claimed',
                actorResourceId: actorBuf($meta?.auth?.actorId as string | undefined),
                externalActorId: null,
                externalActorName: null,
                externalEventId: null,
                externalUrl: null,
                syncState: 'local',
                syncError: null,
                createdAt: nowSql,
            });
            const ticket = (await qb('ticket_ticket').where({ticketId}).first()) as Record<
                string,
                unknown
            >;
            return {ticket: {...ticket, ticketId: idStr(ticket.ticketId)}};
        }
        return {};
    },
}));
