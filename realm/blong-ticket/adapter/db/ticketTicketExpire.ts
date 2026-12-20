import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.ticket.expire` — hand leases that ran out to a person for review.
 *
 * A lease that passed its expiry is a claim whose worker may have stopped mid-work; handing the row
 * straight to the next poll would hide that failure. The sweep moves it to `review`, adds the
 * `expired` tag, and clears the holder so the pool leaves it alone.
 */
export interface ITicketExpireParams {
    limit?: number;
}

export interface ITicketExpireResult {
    expired: Array<{
        ticketId: string;
        previousStateId: string;
        previousWorkerId: string | null;
    }>;
}

export default handler(({lib: {sqlDateTime, idBuf, idStr, actorBuf, expireExpiredLeases}}) => ({
    async ticketTicketExpire(
        params: ITicketExpireParams = {},
        $meta: IMeta,
    ): Promise<ITicketExpireResult> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const expired = await expireExpiredLeases(qb, {
            nowSql: sqlDateTime(new Date().toISOString())!,
            idBuf,
            idStr,
            actorResourceId: actorBuf($meta?.auth?.actorId as string | undefined),
            $meta,
            ...(params?.limit !== undefined && {limit: params.limit}),
        });
        return {expired};
    },
}));
