import {type IMeta} from '@feasibleone/blong';
import {ulid} from '@feasibleone/blong-lib';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.event.add` — one row of a ticket's history (`@@T-861`).
 *
 * Events are append-only: a comment is text, a transition is two states, and neither is edited or
 * deleted afterwards, because the timeline is the record rather than a view of one. `assetJSON`
 * carries a `blong-blob` asset id or an external URL, so a comment can point at a picture without
 * the row holding it.
 *
 * `syncState: 'local'` says the event has not been mirrored; the push reads the events that are
 * still local (`@@T-873`). The actor is the caller, converted here next to the column it fills.
 */
export interface ITicketEventAddParams {
    ticketId: string;
    /** `comment` today; the realm's own handlers write `claim`, `release`, `sync` and `conflict`. */
    eventKind: string;
    eventText?: string;
    assetJSON?: string;
}

export default handler(
    ({lib: {sqlDateTime, actorBuf, idBuf, idStr}, errors: {ticketNotFound}}) => ({
        async ticketEventAdd(
            params: ITicketEventAddParams,
            $meta: IMeta,
        ): Promise<{event: Record<string, unknown>}> {
            const qb = this.config?.context?.queryBuilder;
            if (!qb) throw new Error('Database not available');
            const {ticketId} = params;
            const key = idBuf(ticketId);
            const ticket = (await qb('ticket_ticket').where({ticketId: key}).first()) as
                | Record<string, unknown>
                | undefined;
            if (!ticket) throw ticketNotFound({ticketId}, $meta);
            const now = sqlDateTime(new Date().toISOString())!;
            const eventBuf = idBuf(ulid());
            const actor = actorBuf($meta?.auth?.actorId as string | undefined);
            const row = {
                eventId: eventBuf,
                ticketId: key,
                eventKind: params.eventKind,
                eventText: params.eventText ?? null,
                assetJSON: params.assetJSON ?? null,
                fromStateId: null,
                toStateId: null,
                actorResourceId: actor,
                externalActorId: null,
                externalActorName: null,
                externalEventId: null,
                externalUrl: null,
                syncState: 'local',
                syncError: null,
                createdAt: now,
            };
            await qb('ticket_event').insert({
                ...row,
                ...qb.audit($meta),
            });
            return {
                event: {
                    ...row,
                    eventId: idStr(eventBuf),
                    ticketId,
                    actorResourceId: idStr(actor),
                },
            };
        },
    }),
);
