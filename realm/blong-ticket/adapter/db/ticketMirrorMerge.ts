import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.mirror.merge` — the external systems a ticket may name (`@@T-859`).
 *
 * The row carries the identity and the non-secret configuration; the token belongs to the adapter's
 * activation, never here. A mirror seeded disabled stays disabled until a deployment turns it on —
 * the adapter being off without a token is what keeps a dev run from reaching GitHub by accident.
 */
export interface ITicketMirrorMergeParams {
    mirror?: Array<{
        mirrorId: string;
        mirrorKind: string;
        mirrorName: string;
        mirrorScope?: string;
        mirrorConfigJSON?: unknown;
        mirrorEnabled: boolean;
        createdAt: string;
        updatedAt: string;
    }>;
}

export default handler(() => ({
    async ticketMirrorMerge(
        params: ITicketMirrorMergeParams,
        _$meta: IMeta,
    ): Promise<{merged: number}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const rows = params?.mirror ?? [];
        if (rows.length > 0) await qb('ticket_mirror').insert(rows).onConflict('mirrorId').merge();
        return {merged: rows.length};
    },
}));
