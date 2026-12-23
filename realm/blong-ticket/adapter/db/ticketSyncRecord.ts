import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.sync.record` — what the last exchange with the mirror did (`@@T-872`).
 *
 * The sync columns are one group because they describe one thing: where the ticket stands with its
 * external system. A push or a pull writes the whole outcome here — the external identity it learned,
 * the baseline it compared against, and the state and error a person reads. `syncAttempts` is
 * incremented by the database, so two failed attempts in a row count as two whatever either caller
 * believed it read.
 */
export interface ITicketSyncRecordParams {
    ticketId: string;
    patch: {
        mirrorId?: string | null;
        externalId?: string | null;
        externalUrl?: string | null;
        externalState?: string | null;
        externalUpdatedAt?: string | null;
        externalJSON?: string | null;
        syncBaselineJSON?: string | null;
        syncedAt?: string | null;
        syncState?: 'local' | 'pending' | 'synced' | 'failed';
        syncError?: string | null;
    };
    /** Count this write as an attempt — a push or a pull that failed sets it. */
    attempt?: boolean;
}

export default handler(({lib: {idBuf, idStr}, errors: {ticketNotFound}}) => ({
    async ticketSyncRecord(
        params: ITicketSyncRecordParams,
        $meta: IMeta,
    ): Promise<{ticket: Record<string, unknown>}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const key = idBuf(params.ticketId);
        // Sync bookkeeping is not an edit to the ticket: the sync columns are what say when the
        // exchange happened, and stamping the audit pair here moved the legacy `updatedAt` the
        // browse model shows as "Updated" on every pull even when the merge changed nothing
        // (`@@D-1492`).
        const row: Record<string, unknown> = {};
        for (const column of [
            'mirrorId',
            'externalId',
            'externalUrl',
            'externalState',
            'externalUpdatedAt',
            'externalJSON',
            'syncBaselineJSON',
            'syncedAt',
            'syncState',
            'syncError',
        ] as const) {
            if (params.patch?.[column] !== undefined) row[column] = params.patch[column];
        }
        const updated = await qb('ticket_ticket')
            .where({ticketId: key})
            .update(params.attempt ? {...row, syncAttempts: qb.raw('syncAttempts + 1')} : row);
        if (updated !== 1) throw ticketNotFound({ticketId: params.ticketId}, $meta);
        const ticket = (await qb('ticket_ticket').where({ticketId: key}).first()) as Record<
            string,
            unknown
        >;
        return {ticket: {...ticket, ticketId: idStr(ticket.ticketId)}};
    },
}));
