import {handler, type IMeta} from '@feasibleone/blong';

import type {ITicketStoreParams} from '../../adapter/db/ticketTicketStore.ts';

/**
 * `ticket.ticket.add` — create a ticket and put it on the mirror (`@@T-860` `@@F-916`).
 *
 * Two steps, because they are two jobs: `db/ticketTicketStore` writes the ticket, its tags, its
 * assignees and its opening event in one transaction, and this orchestrator decides whether the
 * mirror hears about it. A db handler that also called the github adapter would be an adapter
 * coordinating adapters, which is what this layer is for.
 *
 * `ticket.mirror.default` is the deployment's answer for a caller that names no mirror: the portal's
 * New form has no mirror field, so without it a ticket a person creates would stay local and no
 * issue would exist for it. It is read from this port's own slice (`ticket.ticketDispatch`), which is
 * the block an orchestrator handler reads.
 */
export interface ITicketMirrorConfig {
    mirror?: {
        /** The mirror a ticket names when its caller names none. */
        default?: string;
    };
}

export type ITicketAddParams = ITicketStoreParams;

export default handler(
    ({handler: {ticketSyncPush, 'db/ticketTicketStore': ticketTicketStore}}) => ({
        async ticketTicketAdd(
            params: ITicketAddParams,
            $meta: IMeta,
        ): Promise<{
            ticket: Record<string, unknown>;
            tag: Array<Record<string, unknown>>;
            assignee: Array<Record<string, unknown>>;
        }> {
            const defaultMirror = (this.config as ITicketMirrorConfig | undefined)?.mirror?.default;
            // An explicit `null` means local-only; only an omitted mirror falls back to the deployment default.
            const mirrorId = params.ticket?.mirrorId !== undefined ? params.ticket.mirrorId : defaultMirror;
            const stored = (await ticketTicketStore(
                mirrorId ? {...params, ticket: {...params.ticket, mirrorId}} : params,
                $meta,
            )) as {
                ticket: Record<string, unknown>;
                tag: Array<Record<string, unknown>>;
                assignee: Array<Record<string, unknown>>;
            };
            // Creation-time mirroring is a fact the caller can assert: a ticket with a mirror has
            // its `externalId` by the time this answers. The push records its own failure on the
            // row, so a mirror that is down leaves a ticket that was stored successfully (`@@T-872`).
            if (!stored.ticket.mirrorId) return stored;
            try {
                const pushed = (await ticketSyncPush(
                    {ticketId: String(stored.ticket.ticketId)},
                    $meta,
                )) as {ticket?: Record<string, unknown>};
                // The push answers the row it recorded, which does not carry the chips text the
                // form sent: a page that replaced its value with this answer would empty the tags
                // until it was reopened (`@@T-892`).
                return {
                    ...stored,
                    ticket: pushed?.ticket
                        ? {...pushed.ticket, tagText: stored.ticket.tagText}
                        : stored.ticket,
                };
            } catch {
                // The push answers a failure rather than throwing; a throw here is a defect, and
                // failing the add because of it would lose a ticket the transaction committed.
                return stored;
            }
        },
    }),
);
