import {type IMeta} from '@feasibleone/blong';
import {ulid} from '@feasibleone/blong-lib';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.ticket.claim` — take one named ticket (`@@T-864`).
 *
 * The same lease as `ticket.next.claim`, for a caller that already knows which ticket it wants — a
 * person asking an agent to start on this one. The conditional update is what makes the answer
 * honest: a ticket another worker holds a live lease on is refused with the realm's typed 409 rather
 * than taken twice.
 */
export interface ITicketClaimParams {
    ticketId: string;
    workerId: string;
    leaseMs?: number;
}

export default handler(
    ({
        lib: {sqlDateTime, idBuf, idStr, actorBuf},
        errors: {ticketNotClaimable, ticketNotFound},
    }) => ({
        async ticketTicketClaim(
            params: ITicketClaimParams,
            $meta: IMeta,
        ): Promise<{ticket: Record<string, unknown>}> {
            const qb = this.config?.context?.queryBuilder;
            if (!qb) throw new Error('Database not available');
            const {ticketId, workerId} = params;
            const key = idBuf(ticketId);
            const now = new Date();
            const nowSql = sqlDateTime(now.toISOString())!;
            const leaseExpiresAt = sqlDateTime(
                new Date(now.getTime() + (params.leaseMs ?? 60_000)).toISOString(),
            )!;

            const current = (await qb('ticket_ticket').where({ticketId: key}).first()) as
                | Record<string, unknown>
                | undefined;
            if (!current) throw ticketNotFound({ticketId}, $meta);
            // A datetime column arrives as a `Date`; MySQL compares strings, so it is normalised.
            const leaseAt = (value: unknown) =>
                value === null || value === undefined
                    ? null
                    : sqlDateTime(new Date(value as string | Date).toISOString());
            const leaseValue = leaseAt(current.leaseExpiresAt);
            const expired = leaseValue !== null && leaseValue <= nowSql;
            const claimable =
                current.stateId === 'todo' || (current.stateId === 'claimed' && expired);
            if (!claimable) {
                throw ticketNotClaimable(
                    {
                        ticketId,
                        workerId,
                        reason: `it is ${String(current.stateId)}${
                            current.workerId ? ` (held by ${String(current.workerId)})` : ''
                        }`,
                    },
                    $meta,
                );
            }

            const updated = await qb('ticket_ticket')
                .where({ticketId: key, stateId: current.stateId})
                .whereRaw(
                    leaseValue === null
                        ? 'ticket_ticket.leaseExpiresAt is null'
                        : 'ticket_ticket.leaseExpiresAt = ?',
                    leaseValue === null ? [] : [leaseValue],
                )
                .update({
                    stateId: 'claimed',
                    workerId,
                    leaseExpiresAt,
                    claimedAt: nowSql,
                    attemptCount: Number(current.attemptCount ?? 0) + 1,
                    updatedAt: nowSql,
                });
            if (updated !== 1) {
                throw ticketNotClaimable(
                    {ticketId, workerId, reason: 'another worker took it'},
                    $meta,
                );
            }

            await qb('ticket_event').insert({
                eventId: idBuf(ulid()),
                ticketId: key,
                eventKind: 'claim',
                eventText: null,
                assetJSON: null,
                fromStateId: String(current.stateId),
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
            const ticket = (await qb('ticket_ticket').where({ticketId: key}).first()) as Record<
                string,
                unknown
            >;
            return {ticket: {...ticket, ticketId: idStr(ticket.ticketId)}};
        },
    }),
);
