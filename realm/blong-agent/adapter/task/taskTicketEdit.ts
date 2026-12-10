import {handler, type IMeta} from '@feasibleone/blong';

/**
 * `task.ticket.edit` — change fields the pool owns on behalf of the worker.
 *
 * The ticket realm's edit is the implementation, so a state change it would refuse is refused here
 * too: the workflow row decides what a ticket may become, not this port (`@@D-1069`).
 */
export default handler(({handler: {ticketTicketEdit}}) => ({
    async taskTicketEdit(
        params: {
            ticketId: string;
            patch?: Record<string, unknown>;
            tag?: Array<{tagName: string}>;
            /** The assignee table, in the Open page's shape: a name and a kind is a local row. */
            assignee?: Array<Record<string, unknown>>;
        },
        $meta: IMeta,
    ): Promise<{ticket?: unknown}> {
        const edited = (await ticketTicketEdit(
            {
                ticketId: params.ticketId,
                patch: params.patch ?? {},
                ...(params.tag !== undefined && {tag: params.tag}),
                ...(params.assignee !== undefined && {assignee: params.assignee}),
            },
            $meta,
        )) as {ticket?: unknown} | undefined;
        return edited?.ticket ? {ticket: edited.ticket} : {};
    },
}));
