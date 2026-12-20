import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.ticket.renew` — extend the lease a worker already holds (`@@D-1107`).
 *
 * A claim is a lease of one minute, and a session outlives that by orders of magnitude: a model
 * runs tools for minutes, and a question parks for as long as a person takes. A worker that could
 * only claim would lose its ticket mid-run and a second host would take work already in progress, so
 * the hold is renewable — and only by the host that holds it, which is why this is a verb of its own
 * rather than a `ticket.ticket.claim` a second worker could also call.
 *
 * An expired lease is renewable by its own holder as well: the row still names the worker, and the
 * window between two heartbeats is not a reason to hand a live session's ticket to somebody else.
 */
export interface ITicketRenewParams {
    ticketId: string;
    workerId: string;
    leaseMs?: number;
}

export default handler(
    ({lib: {sqlDateTime, idBuf, idStr}, errors: {ticketNotClaimable, ticketNotFound}}) => ({
        async ticketTicketRenew(
            params: ITicketRenewParams,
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
            if (String(current.workerId ?? '') !== workerId) {
                throw ticketNotClaimable(
                    {
                        ticketId,
                        workerId,
                        reason: `it is held by ${String(current.workerId ?? 'nobody')}`,
                    },
                    $meta,
                );
            }
            await qb('ticket_ticket')
                .where({ticketId: key, workerId})
                .update({
                    leaseExpiresAt,
                    updatedAt: nowSql,
                    ...qb.audit($meta, 'update'),
                });
            const ticket = (await qb('ticket_ticket').where({ticketId: key}).first()) as Record<
                string,
                unknown
            >;
            return {ticket: {...ticket, ticketId: idStr(ticket.ticketId)}};
        },
    }),
);
