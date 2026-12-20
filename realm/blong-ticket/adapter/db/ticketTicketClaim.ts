import {type IMeta} from '@feasibleone/blong';
import {ulid} from '@feasibleone/blong-lib';

import {CLAIM_CLEARED_TAGS} from '../../queueTag.ts';
import {handler} from './handlerGroup.ts';

/**
 * `ticket.ticket.claim` — take one named ticket (`@@T-864`).
 *
 * The same lease as `ticket.next.claim`, for a caller that already knows which ticket it wants — a
 * person asking an agent to start on this one. The conditional update is what makes the answer
 * honest: a ticket another worker holds a live lease on is refused with the realm's typed 409 rather
 * than taken twice. An expired lease is first handed to review with the `expired` tag; only a
 * ticket a person can see there (or one still in `todo` with no lease) is claimable. Starting work
 * clears the marks a wait or failure left, including `error` and `expired` (`@@D-1269`).
 */
export interface ITicketClaimParams {
    ticketId: string;
    workerId: string;
    leaseMs?: number;
}

export default handler(
    ({
        lib: {sqlDateTime, idBuf, idStr, actorBuf, expireExpiredLeases},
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
            const actorResourceId = actorBuf($meta?.auth?.actorId as string | undefined);
            const before = (await qb('ticket_ticket').where({ticketId: key}).first()) as
                | Record<string, unknown>
                | undefined;
            if (!before) throw ticketNotFound({ticketId}, $meta);
            // A datetime column arrives as a `Date`; MySQL compares strings, so it is normalised.
            const leaseAt = (value: unknown) =>
                value === null || value === undefined
                    ? null
                    : sqlDateTime(new Date(value as string | Date).toISOString());
            const leaseBefore = leaseAt(before.leaseExpiresAt);
            const wasExpired = leaseBefore !== null && leaseBefore <= nowSql;
            await expireExpiredLeases(qb, {
                nowSql,
                idBuf,
                idStr,
                actorResourceId,
                $meta,
            });
            if (wasExpired) {
                throw ticketNotClaimable(
                    {
                        ticketId,
                        workerId,
                        reason: 'the lease expired and the ticket was sent to review',
                    },
                    $meta,
                );
            }

            const current = (await qb('ticket_ticket').where({ticketId: key}).first()) as
                | Record<string, unknown>
                | undefined;
            if (!current) throw ticketNotFound({ticketId}, $meta);
            const leaseValue = leaseAt(current.leaseExpiresAt);
            /**
             * A claim is free when nobody holds the lease, and then only where work is planned. A
             * live lease refuses everybody, including a second caller for a ticket still in `todo`:
             * the state no longer says who holds it, the lease does. An expired lease was handed to
             * review above rather than silently taken over (`@@D-1107`).
             *
             * `review` is claimable here and nowhere else. The pool never hands out a ticket a
             * person finished (`@@F-936`), but a person asking the same worker for more work on one
             * is a named claim, and it is the lease that lets the run's own release land — a
             * prompted run that took no lease left the ticket in review while the work happened
             * (`@@D-1236`).
             */
            const liveLease = leaseValue !== null && leaseValue > nowSql;
            const claimable =
                !liveLease && (current.stateId === 'todo' || current.stateId === 'review');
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
                    workerId,
                    leaseExpiresAt,
                    claimedAt: nowSql,
                    attemptCount: Number(current.attemptCount ?? 0) + 1,
                    updatedAt: nowSql,
                    ...qb.audit($meta, 'update'),
                });
            if (updated !== 1) {
                throw ticketNotClaimable(
                    {ticketId, workerId, reason: 'another worker took it'},
                    $meta,
                );
            }

            // A claim is what the queue was waiting for: the marks a wait or failure left belong to
            // the pause, not to the ticket, so they go with the lease change.
            await qb('ticket_tag')
                .where({ticketId: key})
                .whereIn('tagName', CLAIM_CLEARED_TAGS)
                .delete();

            await qb('ticket_event').insert({
                eventId: idBuf(ulid()),
                ticketId: key,
                eventKind: 'claim',
                eventText: null,
                assetJSON: null,
                fromStateId: String(current.stateId),
                // A claim moves no state: the lease and the host are the row's columns, and the
                // timeline says who took it without inventing a column for it (`@@D-1107`).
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
            const ticket = (await qb('ticket_ticket').where({ticketId: key}).first()) as Record<
                string,
                unknown
            >;
            return {ticket: {...ticket, ticketId: idStr(ticket.ticketId)}};
        },
    }),
);
