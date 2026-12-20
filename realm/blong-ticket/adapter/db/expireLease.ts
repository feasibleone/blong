import {library} from '@feasibleone/blong';
import type {IMeta} from '@feasibleone/blong/types';

import {EXPIRED_TAG} from '../../queueTag.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type KnexQb = any;

/** What one expired lease did to the ticket it held. */
export interface IExpiredLease {
    ticketId: string;
    previousStateId: string;
    previousWorkerId: string | null;
}

export interface IExpireLeasesParams {
    nowSql: string;
    idBuf: (value: unknown) => Buffer;
    idStr: (value: unknown) => string | null;
    actorResourceId: Buffer | null;
    $meta?: Partial<IMeta>;
    limit?: number;
}

/**
 * Move every lease that has run out to review, tag it `expired`, and clear the holder (`@@D-1269`).
 *
 * An expired lease is not a free ticket: the worker that held it may have died part way through the
 * work, so the next poll would be guessing. Moving it to `review` with the tag gives a person the
 * row to inspect, and clearing the lease is what keeps it out of the pool until the start of work
 * removes the tag again.
 */
async function expireExpiredLeases(
    qb: KnexQb,
    params: IExpireLeasesParams,
    ulid: () => string,
): Promise<IExpiredLease[]> {
    return qb.transaction(async (trx: KnexQb) => {
        const rows = (await trx('ticket_ticket')
            .select('ticketId', 'stateId', 'workerId')
            .whereNotNull('leaseExpiresAt')
            .andWhere('leaseExpiresAt', '<=', params.nowSql)
            .whereNotIn('stateId', ['done', 'failed'])
            .orderBy('leaseExpiresAt', 'asc')
            .limit(params.limit ?? 100)) as Array<Record<string, unknown>>;
        const expired: IExpiredLease[] = [];
        for (const row of rows) {
            const ticketId = row.ticketId as Buffer;
            const updated = await trx('ticket_ticket')
                .where({ticketId})
                .whereNotNull('leaseExpiresAt')
                .andWhere('leaseExpiresAt', '<=', params.nowSql)
                .update({
                    stateId: 'review',
                    workerId: null,
                    leaseExpiresAt: null,
                    updatedAt: params.nowSql,
                    ...trx.audit(params.$meta, 'update', 'ticket', 'ticket'),
                });
            if (updated !== 1) continue;
            const tagged = await trx('ticket_tag').where({ticketId, tagName: EXPIRED_TAG}).first();
            if (!tagged) {
                await trx('ticket_tag').insert({
                    tagId: params.idBuf(ulid()),
                    ticketId,
                    tagName: EXPIRED_TAG,
                });
            }
            await trx('ticket_event').insert({
                eventId: params.idBuf(ulid()),
                ticketId,
                eventKind: 'release',
                eventText: 'The lease expired before the work finished; a person should review it.',
                assetJSON: null,
                fromStateId: String(row.stateId),
                toStateId: 'review',
                actorResourceId: params.actorResourceId,
                externalActorId: null,
                externalActorName: null,
                externalEventId: null,
                externalUrl: null,
                syncState: 'local',
                syncError: null,
                createdAt: params.nowSql,
                ...trx.audit(params.$meta, 'create', 'ticket', 'event'),
            });
            expired.push({
                ticketId: params.idStr(ticketId) ?? String(ticketId),
                previousStateId: String(row.stateId),
                previousWorkerId: row.workerId ? String(row.workerId) : null,
            });
        }
        return expired;
    });
}

export type ExpireLeasesLib = {
    expireExpiredLeases: (qb: KnexQb, params: IExpireLeasesParams) => Promise<IExpiredLease[]>;
};

export default library(({lib: {ulid}}) => ({
    expireExpiredLeases: (qb: KnexQb, params: IExpireLeasesParams) =>
        expireExpiredLeases(qb, params, ulid),
}));
