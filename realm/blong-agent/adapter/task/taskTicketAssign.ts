import {handler, type IMeta} from '@feasibleone/blong';

/**
 * `task.ticket.assign` — record the worker's GitHub login as the ticket assignee
 * (`@@D-1356`).
 *
 * The ticket realm owns the assignee row and the mirror push; this port gives
 * the agent a name for the operation that does not reach into the ticket
 * realm's db group.
 */
export default handler(({handler: {ticketTicketAssign}}) => ({
    async taskTicketAssign(
        params: {ticketId: string; githubLogin: string},
        $meta: IMeta,
    ): Promise<{assignee?: unknown}> {
        const assigned = (await ticketTicketAssign(
            {ticketId: params.ticketId, githubLogin: params.githubLogin},
            $meta,
        )) as {assignee?: unknown} | undefined;
        return assigned?.assignee ? {assignee: assigned.assignee} : {};
    },
}));
