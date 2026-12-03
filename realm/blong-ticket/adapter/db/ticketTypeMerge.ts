import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.type.merge` — the type dropdown's rows, upserted by id (`@@T-859`).
 *
 * A seed (`meta/db/ticketTypeMerge.yaml`) dispatches this at start. The lookup has no model, so the
 * generic subject merge has nothing to bind to and the write lives here; `onConflict` on the key is
 * what makes a second start an update rather than a duplicate.
 */
export interface ITicketTypeMergeParams {
    type?: Array<{typeId: string; typeName: string; sortOrder: number}>;
}

export default handler(() => ({
    async ticketTypeMerge(
        params: ITicketTypeMergeParams,
        _$meta: IMeta,
    ): Promise<{merged: number}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const rows = params?.type ?? [];
        if (rows.length > 0) await qb('ticket_type').insert(rows).onConflict('typeId').merge();
        return {merged: rows.length};
    },
}));
