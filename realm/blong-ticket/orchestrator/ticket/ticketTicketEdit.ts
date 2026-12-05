import {handler, type IMeta} from '@feasibleone/blong';

import type {ITicketChangeParams} from '../../adapter/db/ticketTicketChange.ts';

/**
 * `ticket.ticket.edit` — change a ticket and put the change on the mirror (`@@T-860` `@@F-916`).
 *
 * `db/ticketTicketChange` applies the patch, the transition and the tags; this orchestrator pushes
 * what it changed afterwards. A page that saves a ticket does not know the mirror exists, and a
 * change that stayed local until somebody called `ticket.sync.push` would be a mirror that drifts —
 * so the push belongs to the method that changes the ticket, not to its caller.
 *
 * A ticket with no mirror is local: nothing leaves the realm.
 */
export type ITicketEditParams = ITicketChangeParams;

export default handler(
    ({handler: {ticketSyncPush, 'db/ticketTicketChange': ticketTicketChange}}) => ({
        async ticketTicketEdit(
            params: ITicketEditParams,
            $meta: IMeta,
        ): Promise<{
            ticket: Record<string, unknown>;
            tag: Array<Record<string, unknown>>;
            assignee: Array<Record<string, unknown>>;
        }> {
            const changed = (await ticketTicketChange(params, $meta)) as {
                ticket: Record<string, unknown>;
                tag: Array<Record<string, unknown>>;
                assignee: Array<Record<string, unknown>>;
            };
            if (!changed.ticket.mirrorId) return changed;
            try {
                const pushed = (await ticketSyncPush(
                    {ticketId: String(changed.ticket.ticketId)},
                    $meta,
                )) as {ticket?: Record<string, unknown>};
                // The push answers the row it recorded, which does not carry the chips text the
                // form saved: a page that replaced its value with this answer would empty the
                // tags until it was reopened (`@@T-892`).
                return {
                    ...changed,
                    ticket: pushed?.ticket
                        ? {...pushed.ticket, tagText: changed.ticket.tagText}
                        : changed.ticket,
                };
            } catch {
                // The push records its own failure on the row; a throw here is a defect and must
                // not undo a change the transaction committed.
                return changed;
            }
        },
    }),
);
