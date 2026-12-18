import {handler, type IMeta} from '@feasibleone/blong';

/**
 * `task.ticket.add` — create a ticket through the ticket realm's own add.
 *
 * The queue a chat turn waits in is a ticket, and this is the pool's name for
 * creating one, so this realm never reaches into another realm's orchestrator
 * group directly. The caller decides whether the ticket is mirrored; a chat
 * queue ticket names `mirrorId: null` on purpose.
 */
export interface ITaskTicketAddParams {
    ticket: Record<string, unknown> & {
        ticketTitle: string;
        ticketTypeId: string;
        mirrorId?: string | null;
    };
    tag?: Array<{tagName: string}>;
    assignee?: Array<Record<string, unknown>>;
}

export default handler(({handler: {ticketTicketAdd}}) => ({
    async taskTicketAdd(
        params: ITaskTicketAddParams,
        $meta: IMeta,
    ): Promise<{
        ticket: Record<string, unknown>;
        tag: Array<Record<string, unknown>>;
        assignee: Array<Record<string, unknown>>;
    }> {
        return (await ticketTicketAdd(params, $meta)) as {
            ticket: Record<string, unknown>;
            tag: Array<Record<string, unknown>>;
            assignee: Array<Record<string, unknown>>;
        };
    },
}));
