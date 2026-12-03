import {type IMeta} from '@feasibleone/blong';
import {ulid} from '@feasibleone/blong-lib';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.ticket.add` — create a ticket with its tags and assignees (`@@T-860`).
 *
 * This is the db handler *and* the public method: the subject orchestrator dispatches
 * `ticket.ticket.add` to the `db` adapter, so a handler with this name is what answers it — the
 * generic table CRUD would otherwise insert exactly the params it was given and leave the identity,
 * the initial state and the opening event to nobody.
 *
 * One transaction writes the master row, its details and the `created` event: a ticket whose
 * timeline starts in the middle, or one the claim filter cannot see for want of its tags, is a
 * ticket the realm invented half of. The initial state comes from the workflow row, not from a
 * constant, so a workflow that starts elsewhere starts there.
 *
 * `authorActorId` is the raw `$meta.auth.actorId`; the conversion to the resource's BINARY(16)
 * happens here, next to the column it fills (`@@D-1075`).
 */
export interface ITicketAddParams {
    ticket: {
        ticketTitle: string;
        ticketDescription?: string;
        ticketTypeId: string;
        workflowId?: string;
        stateId?: string;
        sprintId?: string;
        mirrorId?: string;
        externalAuthorId?: string;
        externalAuthorName?: string;
        /** The external ticket's own properties, as JSON; the mirror and a claim may read them. */
        externalJSON?: string;
        /**
         * The tags as one space-separated string — what the model's chips field edits.
         *
         * It is a second way to say what `tag` says, not a column: the realm splits it into
         * `ticket_tag` rows beside the array, so a page and an API caller write the same table
         * (`@@T-892`).
         */
        tagText?: string;
    };
    tag?: Array<{tagName: string}>;
    assignee?: Array<{
        assigneeResourceId?: string;
        externalAssigneeId?: string;
        externalAssigneeName?: string;
        assigneeName?: string;
        assigneeKind?: string;
    }>;
}

export default handler(
    ({
        lib: {sqlDateTime, actorBuf, idBuf, idStr, workflowInitialState},
        handler: {ticketSyncPush},
    }) => ({
        async ticketTicketAdd(
            params: ITicketAddParams,
            $meta: IMeta,
        ): Promise<{
            ticket: Record<string, unknown>;
            tag: Array<Record<string, unknown>>;
            assignee: Array<Record<string, unknown>>;
        }> {
            const qb = this.config?.context?.queryBuilder;
            if (!qb) throw new Error('Database not available');
            const now = sqlDateTime(new Date().toISOString())!;
            const {ticket, assignee = []} = params;
            // One list of tags, said one of two ways: the chips text when the page sent it, else the
            // array. They are alternatives rather than a union — a form posts both, and merging them
            // would write every tag twice, which the table's unique key refuses (`@@T-892`).
            const tag =
                ticket.tagText !== undefined
                    ? String(ticket.tagText ?? '')
                          .split(/\s+/)
                          .filter(Boolean)
                          .map(tagName => ({tagName}))
                    : (params.tag ?? []);
            const workflowId = ticket.workflowId ?? 'plan';
            const ticketBuf = idBuf(ulid());
            const ticketId = idStr(ticketBuf);
            const authorResourceId = actorBuf($meta?.auth?.actorId as string | undefined);

            return qb
                .transaction(async trx => {
                    const stateId = ticket.stateId ?? (await workflowInitialState(trx, workflowId));
                    const row = {
                        ticketId,
                        ticketTitle: ticket.ticketTitle,
                        ticketDescription: ticket.ticketDescription ?? null,
                        ticketTypeId: ticket.ticketTypeId,
                        workflowId,
                        stateId,
                        sprintId: ticket.sprintId ?? null,
                        mirrorId: ticket.mirrorId ?? null,
                        authorResourceId,
                        externalAuthorId: ticket.externalAuthorId ?? null,
                        externalAuthorName: ticket.externalAuthorName ?? null,
                        externalId: null,
                        externalUrl: null,
                        externalState: null,
                        externalUpdatedAt: null,
                        externalJSON: ticket.externalJSON ?? null,
                        syncBaselineJSON: null,
                        syncedAt: null,
                        syncState: 'local',
                        syncError: null,
                        syncAttempts: 0,
                        workerId: null,
                        leaseExpiresAt: null,
                        claimedAt: null,
                        attemptCount: 0,
                        createdAt: now,
                        updatedAt: now,
                    };
                    await trx('ticket_ticket').insert({...row, ticketId: ticketBuf});
                    const tagRows = tag
                        .filter(item => item?.tagName)
                        .map(item => ({tagId: ulid(), ticketId, tagName: item.tagName}));
                    if (tagRows.length > 0)
                        await trx('ticket_tag').insert(
                            tagRows.map(item => ({
                                ...item,
                                tagId: idBuf(item.tagId),
                                ticketId: ticketBuf,
                            })),
                        );
                    const assigneeRows = assignee.map(item => ({
                        ticketAssigneeId: ulid(),
                        ticketId,
                        assigneeResourceId: actorBuf(item.assigneeResourceId ?? undefined),
                        externalAssigneeId: item.externalAssigneeId ?? null,
                        externalAssigneeName: item.externalAssigneeName ?? null,
                        assigneeName: item.assigneeName ?? null,
                        assigneeKind: item.assigneeKind ?? null,
                        assignedAt: now,
                    }));
                    if (assigneeRows.length > 0)
                        await trx('ticket_assignee').insert(
                            assigneeRows.map(item => ({
                                ...item,
                                ticketAssigneeId: idBuf(item.ticketAssigneeId),
                                ticketId: ticketBuf,
                            })),
                        );
                    await trx('ticket_event').insert({
                        eventId: idBuf(ulid()),
                        ticketId: ticketBuf,
                        eventKind: 'created',
                        eventText: null,
                        assetJSON: null,
                        fromStateId: null,
                        toStateId: stateId,
                        actorResourceId: authorResourceId,
                        externalActorId: null,
                        externalActorName: null,
                        externalEventId: null,
                        externalUrl: null,
                        syncState: 'local',
                        syncError: null,
                        createdAt: now,
                    });
                    return {ticket: row, tag: tagRows, assignee: assigneeRows};
                })
                .then(async created => {
                    // Creation-time mirroring is a fact the caller can assert: an added ticket with a mirror
                    // has its `externalId` by the time this answers. The push records its own failure on the
                    // row, so a mirror that is down leaves a ticket that was stored successfully (`@@T-872`).
                    if (created.ticket.mirrorId) {
                        try {
                            const pushed = (await ticketSyncPush(
                                {ticketId: String(ticketId)},
                                $meta,
                            )) as {ticket?: Record<string, unknown>};
                            // The answer carries what the exchange learned, so the caller that added the
                            // ticket already holds its external identity.
                            return {...created, ticket: pushed?.ticket ?? created.ticket};
                        } catch {
                            // The push answers a failure rather than throwing; a throw here is a defect, and
                            // failing the add because of it would lose a ticket the transaction committed.
                        }
                    }
                    return created;
                });
        },
    }),
);
