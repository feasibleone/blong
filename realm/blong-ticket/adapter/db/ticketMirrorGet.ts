import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.mirror.get` — one mirror instance by id (`@@T-872`).
 *
 * The push reads the row a ticket names: whether it is enabled, and the scope its issues live in.
 * The id is the table's own string key, so nothing is converted. A mirror a ticket names but the
 * table does not hold is the realm's typed 404: a ticket pointing at a system nobody configured is a
 * fault the push records rather than a reason to create an issue somewhere.
 */
export default handler(({errors: {ticketNotFound}}) => ({
    async ticketMirrorGet(
        params: {mirrorId: string},
        $meta: IMeta,
    ): Promise<{mirror: Record<string, unknown>}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const mirror = (await qb('ticket_mirror').where({mirrorId: params.mirrorId}).first()) as
            | Record<string, unknown>
            | undefined;
        if (!mirror) throw ticketNotFound({ticketId: params.mirrorId}, $meta);
        return {mirror};
    },
}));
