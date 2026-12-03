import {handler, type IMeta} from '@feasibleone/blong';

/**
 * `task.ticket.claim` — take one named ticket.
 *
 * The same lease as `task.next.claim`, for the caller that already knows which ticket it wants: a
 * person asking an agent to start on this one (`@@D-1067`). The pool's refusal is the answer, so it
 * travels as the realm's typed error rather than as an empty result — a caller that named a ticket
 * is owed the reason it did not get it.
 */
export default handler(({handler: {ticketTicketClaim}}) => ({
    async taskTicketClaim(
        params: {ticketId: string; workerId: string; leaseMs?: number},
        $meta: IMeta,
    ): Promise<{ticket?: unknown}> {
        const claimed = (await ticketTicketClaim(
            {
                ticketId: params.ticketId,
                workerId: params.workerId,
                ...(params.leaseMs !== undefined && {leaseMs: params.leaseMs}),
            },
            $meta,
        )) as {ticket?: unknown} | undefined;
        return claimed?.ticket ? {ticket: claimed.ticket} : {};
    },
}));
