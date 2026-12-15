import {handler, type IMeta} from '@feasibleone/blong';

/**
 * `task.ticket.expire` — move expired leases to review before the worker asks the pool for work.
 *
 * The ticket realm owns the query and the write; this is the task adapter's name for it, so the
 * worker tick does not reach into the ticket realm's db group itself.
 */
export default handler(({handler: {ticketTicketExpire}}) => ({
    async taskTicketExpire(
        params: {limit?: number} = {},
        $meta: IMeta,
    ): Promise<{
        expired: Array<{
            ticketId: string;
            previousStateId: string;
            previousWorkerId: string | null;
        }>;
    }> {
        const settled = (await ticketTicketExpire(
            {...(params?.limit !== undefined && {limit: params.limit})},
            $meta,
        )) as
            | {
                  expired: Array<{
                      ticketId: string;
                      previousStateId: string;
                      previousWorkerId: string | null;
                  }>;
              }
            | undefined;
        return {expired: settled?.expired ?? []};
    },
}));
