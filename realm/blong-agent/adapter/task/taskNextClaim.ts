import {handler, type IMeta} from '@feasibleone/blong';

/**
 * `task.next.claim` — take the next free ticket for a worker.
 *
 * The namespace and the name are the agent's, the pool is the ticket realm's, and this handler is the
 * seam that keeps the loop from knowing which realm answers (`@@D-707` `@@D-1067`). The filter is
 * passed through as the caller sends it: a worker that names no type, tag or assignee takes whatever
 * the pool hands out.
 */
export default handler(({handler: {ticketNextClaim: nextClaim}}) => ({
    async taskNextClaim(
        params: {
            workerId: string;
            leaseMs?: number;
            ticketTypeId?: string;
            tagName?: string;
            tagNames?: string[];
            hostTag?: string;
            hostTagPrefix?: string;
            assigneeKey?: string;
        },
        $meta: IMeta,
    ): Promise<{ticket?: unknown}> {
        const claimed = (await nextClaim(
            {
                workerId: params.workerId,
                ...(params.leaseMs !== undefined && {leaseMs: params.leaseMs}),
                ...(params.ticketTypeId && {ticketTypeId: params.ticketTypeId}),
                ...(params.tagName && {tagName: params.tagName}),
                ...(params.tagNames && params.tagNames.length > 0 && {tagNames: params.tagNames}),
                ...(params.hostTag && {hostTag: params.hostTag}),
                ...(params.hostTagPrefix && {hostTagPrefix: params.hostTagPrefix}),
                ...(params.assigneeKey && {assigneeKey: params.assigneeKey}),
            },
            $meta,
        )) as {ticket?: unknown} | undefined;
        // An empty pool is an ordinary answer, and the loop reads it as "nothing to do".
        return claimed?.ticket ? {ticket: claimed.ticket} : {};
    },
}));
