import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.event.sync` — what the mirror did with one event (`@@T-873`).
 *
 * A comment the push posted carries the mirror's own identifier from then on, which is what keeps
 * the next push from posting it again. A failure is recorded on the event rather than on the ticket,
 * because the rest of the exchange may have succeeded; the ticket's own state says the last push did
 * not finish.
 *
 * The author columns are here for the other direction: a comment the pull brought in was written by
 * somebody with a login rather than a row in this realm's resource graph, so the name the mirror
 * gave is what the timeline shows (`@@D-1089` `@@D-1080`).
 */
export interface ITicketEventSyncParams {
    eventId: string;
    patch: {
        externalEventId?: string | null;
        externalUrl?: string | null;
        externalActorId?: string | null;
        externalActorName?: string | null;
        syncState?: 'local' | 'pending' | 'synced' | 'failed';
        syncError?: string | null;
    };
}

export default handler(({lib: {idBuf}}) => ({
    async ticketEventSync(
        params: ITicketEventSyncParams,
        _meta: IMeta,
    ): Promise<{updated: number}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const row: Record<string, unknown> = {};
        for (const column of [
            'externalEventId',
            'externalUrl',
            'externalActorId',
            'externalActorName',
            'syncState',
            'syncError',
        ] as const) {
            if (params.patch?.[column] !== undefined) row[column] = params.patch[column];
        }
        const updated = await qb('ticket_event')
            .where({eventId: idBuf(params.eventId)})
            .update(row);
        return {updated};
    },
}));
