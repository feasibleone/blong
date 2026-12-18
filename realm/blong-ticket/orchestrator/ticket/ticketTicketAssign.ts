import {handler, type IMeta} from '@feasibleone/blong';

/**
 * `ticket.ticket.assign` — put a GitHub login on the ticket and its mirror (`@@D-1356`).
 *
 * The agent worker's account names the GitHub login that is doing the work. The
 * row is an external assignee, which is what makes `ticket.sync.push` carry it
 * to the issue; existing assignees are kept, so a human assignment on the issue
 * is not lost when a worker picks the ticket up. A ticket without a mirror only
 * gets the local row; the push belongs to the mirror that exists.
 */
export interface ITicketAssignParams {
    ticketId: string;
    githubLogin: string;
}

export default handler(
    ({
        handler: {
            'db/ticketTicketGet': ticketTicketGet,
            'db/ticketAssigneeSync': ticketAssigneeSync,
            ticketSyncPush,
        },
    }) => ({
        async ticketTicketAssign(
            params: ITicketAssignParams,
            $meta: IMeta,
        ): Promise<{assignee: Array<Record<string, unknown>>}> {
            const read = (await ticketTicketGet(
                {ticketId: params.ticketId},
                $meta,
            )) as {
                ticket: Record<string, unknown>;
                assignee: Array<Record<string, unknown>>;
            };
            const login = String(params.githubLogin ?? '').trim();
            if (!login) return {assignee: read.assignee ?? []};
            const existing = (read.assignee ?? [])
                .map(row => String(row.externalAssigneeId ?? '').trim())
                .filter(Boolean);
            const logins = [...existing, login].filter(
                (value, index, all) =>
                    all.findIndex(other => other.toLowerCase() === value.toLowerCase()) === index,
            );
            const synced = (await ticketAssigneeSync(
                {
                    ticketId: params.ticketId,
                    assignee: logins.map(value => ({
                        externalAssigneeId: value,
                        assigneeName: value,
                    })),
                },
                $meta,
            )) as {assignee?: Array<Record<string, unknown>>};
            if (read.ticket.mirrorId) {
                try {
                    await ticketSyncPush({ticketId: params.ticketId}, $meta);
                } catch {
                    // The push records its own failure on the row; the local assignment stays true.
                }
            }
            return {assignee: synced.assignee ?? []};
        },
    }),
);
