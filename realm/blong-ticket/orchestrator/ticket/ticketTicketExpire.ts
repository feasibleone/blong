import {handler, type IMeta} from '@feasibleone/blong';

import type {
    ITicketExpireParams,
    ITicketExpireResult,
} from '../../adapter/db/ticketTicketExpire.ts';

/**
 * `ticket.ticket.expire` — sweep expired leases and tell the mirror.
 *
 * The db handler moves each expired ticket to review with the `expired` tag; this wrapper pushes
 * those changes so a reader of the issue sees the status and label without waiting for a later sync.
 */
export type {ITicketExpireParams, ITicketExpireResult};

export default handler(
    ({handler: {ticketSyncPush, 'db/ticketTicketExpire': ticketTicketExpire}}) => ({
        async ticketTicketExpire(
            params: ITicketExpireParams = {},
            $meta: IMeta,
        ): Promise<ITicketExpireResult> {
            const settled = (await ticketTicketExpire(params, $meta)) as ITicketExpireResult;
            for (const item of settled.expired) {
                try {
                    await ticketSyncPush({ticketId: item.ticketId}, $meta);
                } catch {
                    // A mirror that cannot be reached must not undo the local review transition;
                    // the next sync retries the push from the row it already has.
                }
            }
            return settled;
        },
    }),
);
