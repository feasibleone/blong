import {handler, type IMeta} from '@feasibleone/blong';

import type {ITicketSettleParams} from '../../adapter/db/ticketTicketSettle.ts';

/**
 * `ticket.ticket.release` — hand a ticket back with the session's outcome (`@@T-865` `@@F-916`).
 *
 * `db/ticketTicketSettle` moves the ticket to its target state, clears the lease and writes the
 * transition event; this orchestrator is what tells the mirror. A release is the last thing a session
 * says, so the exchange happens now rather than at the next tick — the summary becomes a comment on
 * the issue and a done ticket closes it (`@@T-882`). The push records its own failure, and a throw
 * here must not undo a ticket the transaction already moved.
 */
export type ITicketReleaseParams = ITicketSettleParams;

export default handler(
    ({handler: {ticketSyncPush, 'db/ticketTicketSettle': ticketTicketSettle}}) => ({
        async ticketTicketRelease(
            params: ITicketReleaseParams,
            $meta: IMeta,
        ): Promise<{ticket: Record<string, unknown>}> {
            const settled = (await ticketTicketSettle(params, $meta)) as {
                ticket: Record<string, unknown>;
            };
            if (!settled.ticket.mirrorId) return settled;
            try {
                const pushed = (await ticketSyncPush(
                    {ticketId: String(params.ticketId)},
                    $meta,
                )) as {ticket?: Record<string, unknown>};
                return {ticket: pushed?.ticket ?? settled.ticket};
            } catch {
                return settled;
            }
        },
    }),
);
