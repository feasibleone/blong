import {handler, type IMeta} from '@feasibleone/blong';

/**
 * `task.ticket.renew` — keep the lease this host holds (`@@D-1107`).
 *
 * The ticket realm's own renew is the write; this is the pool's name for it, beside `task.next.claim`
 * and `task.ticket.claim`, so the session loop never reaches into another realm's adapter group.
 */
export default handler(({handler: {ticketTicketRenew}}) => ({
    async taskTicketRenew(
        params: {ticketId: string; workerId: string; leaseMs?: number},
        $meta: IMeta,
    ): Promise<{ticket?: unknown}> {
        const renewed = (await ticketTicketRenew(
            {
                ticketId: params.ticketId,
                workerId: params.workerId,
                ...(params.leaseMs !== undefined && {leaseMs: params.leaseMs}),
            },
            $meta,
        )) as {ticket?: unknown} | undefined;
        return renewed?.ticket ? {ticket: renewed.ticket} : {};
    },
}));
