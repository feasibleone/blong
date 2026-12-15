import {handler, type IMeta} from '@feasibleone/blong';

/**
 * `task.next.peek` — the ticket a worker would take, without taking it.
 *
 * The delegation `task.next.claim` makes, minus the write: a pass that may not start still has to
 * name the ticket it would have taken, so the queue is a tag on that ticket rather than a promise
 * nobody recorded (`@@D-1116`). The tag list comes back with it, because the edit that adds the mark
 * replaces the whole set.
 */
export default handler(({handler: {ticketNextPeek}}) => ({
    async taskNextPeek(
        params: {
            ticketTypeId?: string;
            tagName?: string;
            tagNames?: string[];
            hostTag?: string;
            hostTagPrefix?: string;
            assigneeKey?: string;
        },
        $meta: IMeta,
    ): Promise<{ticket?: unknown; tagName: string[]}> {
        const peeked = (await ticketNextPeek(
            {
                ...(params?.ticketTypeId && {ticketTypeId: params.ticketTypeId}),
                ...(params?.tagName && {tagName: params.tagName}),
                ...(params?.tagNames && params.tagNames.length > 0 && {tagNames: params.tagNames}),
                ...(params?.hostTag && {hostTag: params.hostTag}),
                ...(params?.hostTagPrefix && {hostTagPrefix: params.hostTagPrefix}),
                ...(params?.assigneeKey && {assigneeKey: params.assigneeKey}),
            },
            $meta,
        )) as {ticket?: unknown; tagName?: string[]} | undefined;
        return {
            ...(peeked?.ticket ? {ticket: peeked.ticket} : {}),
            tagName: peeked?.tagName ?? [],
        };
    },
}));
