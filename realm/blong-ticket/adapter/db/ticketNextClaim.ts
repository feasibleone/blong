import {type IMeta} from '@feasibleone/blong';
import {ulid} from '@feasibleone/blong-lib';

import {CLAIM_CLEARED_TAGS} from '../../queueTag.ts';
import {handler} from './handlerGroup.ts';

/**
 * `ticket.next.claim` — take the next free ticket for a worker (`@@T-864`).
 *
 * The pool decides, not the caller: the filter narrows what a worker may take (a type, a tag, the
 * external assignee it answers to), the order is oldest first, and the write is one conditional
 * update on the row it selected — `where ticketId = ? and stateId = ? and leaseExpiresAt = ?` — so
 * two workers polling at once take one ticket between them rather than two.
 *
 * A ticket is claimable only in `todo` and with no lease. A lease that has run out is handed to
 * `review` with the `expired` tag before the pool is queried, because the next worker would
 * otherwise be taking over work without seeing that the previous attempt stopped; a ticket already
 * in `inProgress` belongs to whoever claimed it. A claim writes the lease and the host, never a
 * state — "somebody has it" is a column, not a status (`@@D-1107`). An empty assignee list is
 * claimable by anyone; a list that names somebody is claimable only by the login the caller was
 * given, which is what makes an assignment made on the GitHub page mean something here. Starting
 * starting work clears the marks a previous wait or failure left, including `error` and `expired`
 * (`@@D-1269`).
 */
export interface ITicketNextClaimParams {
    workerId: string;
    leaseMs?: number;
    ticketTypeId?: string;
    tagName?: string;
    /** Tags the ticket must all carry, beside a single `tagName` when both are sent. */
    tagNames?: string[];
    /**
     * The tag assigning a ticket to this worker, and the prefix every host assignment shares.
     *
     * With both set, a ticket is offered when it carries `hostTag` or carries no tag beginning with
     * `hostTagPrefix` (unassigned work any idle worker may take). A ticket assigned to another
     * host is left alone.
     */
    hostTag?: string;
    hostTagPrefix?: string;
    assigneeKey?: string;
}

export default handler(
    ({lib: {sqlDateTime, idBuf, idStr, actorBuf, expireExpiredLeases}}) => ({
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
        const actorResourceId = actorBuf($meta?.auth?.actorId as string | undefined);
        // An expired lease is a failed attempt before it is a free ticket: sweep those to
        // review first so this poll cannot quietly start work a dead host may have left half
        // done.
        await expireExpiredLeases(qb, {
            nowSql,
            idBuf,
            idStr,
            actorResourceId,
            $meta,
        });

        const candidatesQuery = qb('ticket_ticket').select('*').orderBy('updatedAt', 'asc');
        // A worker starts work only on a ticket in `todo` that nobody holds. A ticket already
        // in progress belongs to whoever claimed it, and an expired lease was moved to review
        // by the sweep above (`@@T-864`).
        candidatesQuery.where('stateId', 'todo');
        candidatesQuery.whereNull('leaseExpiresAt');
        if (params.ticketTypeId) candidatesQuery.where('ticketTypeId', params.ticketTypeId);
        const tagNames = [
            ...new Set([...(params.tagName ? [params.tagName] : []), ...(params.tagNames ?? [])]),
        ];
        for (const tagName of tagNames) {
            candidatesQuery.whereExists(
                qb('ticket_tag')
                    .select(qb.raw('1'))
                    .whereRaw('ticket_tag.ticketId = ticket_ticket.ticketId')
                    .andWhere('tagName', tagName),
            );
        }
        if (params.hostTag && params.hostTagPrefix) {
            const hostTag = params.hostTag;
            const prefix = params.hostTagPrefix;
            candidatesQuery.where(builder => {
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
                    workerId: params.workerId,
                    leaseExpiresAt,
                    claimedAt: nowSql,
                    attemptCount: Number(candidate.attemptCount ?? 0) + 1,
                    updatedAt: nowSql,
                    ...qb.audit($meta, 'update', 'ticket', 'ticket'),
                });
            if (updated !== 1) continue;
            // The wait is over: the marks a wait or failure left go with the claim.
            await qb('ticket_tag')
                .where({ticketId})
                .whereIn('tagName', CLAIM_CLEARED_TAGS)
                .delete();
            await qb('ticket_event').insert({
                eventId: idBuf(ulid()),
                ticketId,
                eventKind: 'claim',
                eventText: null,
                assetJSON: null,
                fromStateId: String(candidate.stateId),
                toStateId: null,
                actorResourceId,
                externalActorId: null,
                externalActorName: null,
                externalEventId: null,
                externalUrl: null,
                syncState: 'local',
                syncError: null,
                createdAt: nowSql,
                ...qb.audit($meta, 'create', 'ticket', 'event'),
            });
            const ticket = (await qb('ticket_ticket').where({ticketId}).first()) as Record<
                string,
                unknown
            >;
            return {ticket: {...ticket, ticketId: idStr(ticket.ticketId)}};
        }
        return {};
    },
}),
);
