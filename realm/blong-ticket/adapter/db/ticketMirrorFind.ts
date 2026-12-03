import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.mirror.find` — the mirror instances there are (`@@T-874`).
 *
 * The pull has no ticket to start from, so it asks this for the systems a deployment configured and
 * reads each one's scope. `filter.enabled` narrows it to the ones a push would also use.
 */
export interface ITicketMirrorFindParams {
    filter?: {mirrorEnabled?: boolean};
    limit?: number;
}

export default handler(() => ({
    async ticketMirrorFind(
        params: ITicketMirrorFindParams,
        _$meta: IMeta,
    ): Promise<{mirrors: Array<Record<string, unknown>>}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const query = qb('ticket_mirror').select('*');
        if (params?.filter?.mirrorEnabled !== undefined)
            query.where('mirrorEnabled', params.filter.mirrorEnabled);
        const mirrors = (await query.orderBy('mirrorId').limit(params?.limit ?? 50)) as Array<
            Record<string, unknown>
        >;
        return {mirrors};
    },
}));
