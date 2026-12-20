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

/**
 * What a deployment says about the mirror.
 *
 * The seed ships the row off, because a dev run has no token and the adapter should not reach
 * GitHub by accident. A deployment that has one says so in its own configuration — under this port's
 * own slice (`ticket.db`), which is the block a db handler reads — and the seed writes that answer.
 * Otherwise every boot would write `false` back over a row somebody enabled by hand, which is how a
 * mirror that worked yesterday is off today (`@@F-916`).
 */
export interface ITicketMirrorConfig {
    mirror?: {enabled?: boolean};
}

export default handler(() => ({
    async ticketMirrorMerge(
        params: ITicketMirrorMergeParams,
        $meta: IMeta,
    ): Promise<{merged: number}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const enabled = (this.config as ITicketMirrorConfig | undefined)?.mirror?.enabled;
        const rows = (params?.mirror ?? []).map(row =>
            enabled === undefined ? row : {...row, mirrorEnabled: enabled},
        );
        if (rows.length > 0)
            await super.exec({...params, mirror: rows}, {...$meta, method: 'ticket.mirror.merge'});
        return {merged: rows.length};
    },
}));
