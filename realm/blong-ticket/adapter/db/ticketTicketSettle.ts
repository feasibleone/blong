import {type IMeta} from '@feasibleone/blong';
import {ulid} from '@feasibleone/blong-lib';

import {handler} from './handlerGroup.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type KnexQb = any;

/**
 * `ticket.ticket.release` — finish a ticket, or hand it back (`@@T-865`).
 *
 * The worker that holds the lease decides the outcome, and a caller that does not hold it is
 * refused: handing the ticket to somebody else's release would close work another session is
 * running. `review` hands the work to a person, `done`/`failed` close it, `todo` returns it to the
 * pool, and the move has to be one the workflow row lists.
 *
 * A `summary` is the session's last word; it becomes a `comment` event — the same row an agent's
 * comment would be — so the timeline and the mirror see one kind of text. The lease is cleared as
 * part of the same write, which is what makes the ticket claimable again.
 */
export interface ITicketSettleParams {
    ticketId: string;
    workerId: string;
    /** `review` hands it to a person, `done` closes it, `failed` closes it as a failure, `todo` returns it to the pool. */
    ticketStatus?: 'todo' | 'review' | 'done' | 'failed';
    summary?: string;
    /** The GitHub login the finished worker added, removed from the external assignees. */
    githubLogin?: string;
}

export default handler(
    ({
        lib: {sqlDateTime, idBuf, idStr, actorBuf, workflowAllows},
        errors: {ticketNotFound, ticketNotClaimable, ticketTransitionInvalid},
    }) => ({
        async ticketTicketSettle(
            params: ITicketSettleParams,
            $meta: IMeta,
        ): Promise<{ticket: Record<string, unknown>}> {
            const qb = this.config?.context?.queryBuilder;
            if (!qb) throw new Error('Database not available');
            const {ticketId, workerId} = params;
            const key = idBuf(ticketId);
            const target = params.ticketStatus ?? 'done';
            const nowSql = sqlDateTime(new Date().toISOString())!;

            return qb.transaction(async (trx: KnexQb) => {
                const current = (await trx('ticket_ticket').where({ticketId: key}).first()) as
                    | Record<string, unknown>
                    | undefined;
                if (!current) throw ticketNotFound({ticketId}, $meta);
                if (String(current.workerId ?? '') !== workerId) {
                    throw ticketNotClaimable(
                        {
                            ticketId,
                            workerId,
                            reason: current.workerId
                                ? `held by ${String(current.workerId)}`
                                : 'not claimed',
                        },
                        $meta,
                    );
                }
                // A release whose target is the state the ticket already has moves nothing, so
                // the workflow is not asked: there is no transition to refuse (`@@D-1107`).
                const allowed =
                    target === String(current.stateId) ||
                    (await workflowAllows(
                        trx,
                        String(current.workflowId),
                        String(current.stateId),
                        target,
                    ));
                if (!allowed) {
                    throw ticketTransitionInvalid(
                        {
                            ticketId,
                            fromStateId: String(current.stateId),
                            toStateId: target,
                        },
                        $meta,
                    );
                }

                await trx('ticket_ticket').where({ticketId: key}).update({
                    stateId: target,
                    workerId: null,
                    leaseExpiresAt: null,
                    updatedAt: nowSql,
                    ...trx.audit($meta, 'update'),
                });
                const workerLogin = String(params.githubLogin ?? '').trim();
                if (workerLogin)
                    await trx('ticket_assignee')
                        .where({ticketId: key, externalAssigneeId: workerLogin})
                        .delete();
                const actorResourceId = actorBuf($meta?.auth?.actorId as string | undefined);
                await trx('ticket_event').insert({
                    eventId: idBuf(ulid()),
                    ticketId: key,
                    eventKind: 'release',
                    eventText: null,
                    assetJSON: null,
                    fromStateId: String(current.stateId),
                    toStateId: target,
                    actorResourceId,
                    externalActorId: null,
                    externalActorName: null,
                    externalEventId: null,
                    externalUrl: null,
                    syncState: 'local',
                    syncError: null,
                    createdAt: nowSql,
                    ...trx.audit($meta, 'create', 'ticket', 'event'),
                });
                if (params.summary && params.summary.trim() !== '') {
                    await trx('ticket_event').insert({
                        eventId: idBuf(ulid()),
                        ticketId: key,
                        eventKind: 'comment',
                        eventText: params.summary,
                        assetJSON: null,
                        fromStateId: null,
                        toStateId: null,
                        actorResourceId,
                        externalActorId: null,
                        externalActorName: null,
                        externalEventId: null,
                        externalUrl: null,
                        syncState: 'local',
                        syncError: null,
                        createdAt: nowSql,
                        ...trx.audit($meta, 'create', 'ticket', 'event'),
                    });
                }
                const ticket = (await trx('ticket_ticket')
                    .where({ticketId: key})
                    .first()) as Record<string, unknown>;
                return {ticket: {...ticket, ticketId: idStr(ticket.ticketId)}};
            });
        },
    }),
);
