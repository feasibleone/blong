import {type IMeta} from '@feasibleone/blong';
import {ulid} from '@feasibleone/blong-lib';

import {handler} from './handlerGroup.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type KnexQb = any;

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
export interface ITicketStoreParams {
    ticket: {
        ticketTitle: string;
        ticketDescription?: string;
        ticketTypeId: string;
        workflowId?: string;
        stateId?: string;
        /** The turns a session on this ticket may spend, when the ticket sets its own (`@@D-1134`). */
        maxTurns?: number;
        /** The chat channel the ticket's session asks in, when it has one. */
        platformName?: string;
        accountAlias?: string;
        conversationId?: string;
        sprintId?: string;
        /** `null` deliberately keeps the ticket local; omitting it lets the deployment default decide. */
        mirrorId?: string | null;
        externalAuthorId?: string;
        externalAuthorName?: string;
        /** The external ticket's own properties, as JSON; the mirror and a claim may read them. */
        externalJSON?: string;
        /**
         * The tags as one string — what the model's chips field edits.
         *
         * It is a second way to say what `tag` says, not a column: the realm splits it into
         * `ticket_tag` rows beside the array, so a page and an API caller write the same table
         * (`@@T-892`). One tag per line, because a mirror label may itself contain a space.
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
    ({lib: {sqlDateTime, actorBuf, idBuf, idStr, workflowInitialState}}) => ({
    async ticketTicketStore(
        params: ITicketStoreParams,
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
                      .split(/\r?\n/)
                      .map(tagName => tagName.trim())
                      .filter(Boolean)
                      .map(tagName => ({tagName}))
                : (params.tag ?? []);
        const workflowId = ticket.workflowId ?? 'plan';
        const ticketBuf = idBuf(ulid());
        const ticketId = idStr(ticketBuf);
        const authorResourceId = actorBuf($meta?.auth?.actorId as string | undefined);
        const mirrorId = ticket.mirrorId ?? null;

        return qb.transaction(async (trx: KnexQb) => {
            const stateId = ticket.stateId ?? (await workflowInitialState(trx, workflowId));
            const row = {
                ticketId,
                ticketTitle: ticket.ticketTitle,
                ticketDescription: ticket.ticketDescription ?? null,
                ticketTypeId: ticket.ticketTypeId,
                workflowId,
                stateId,
                maxTurns: ticket.maxTurns ?? null,
                platformName: ticket.platformName ?? null,
                accountAlias: ticket.accountAlias ?? null,
                conversationId: ticket.conversationId ?? null,
                sprintId: ticket.sprintId ?? null,
                mirrorId,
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
            await trx('ticket_ticket').insert({
                ...row,
                ticketId: ticketBuf,
                ...trx.audit($meta, 'create'),
            });
            const tagRows = tag
                .filter(item => item?.tagName)
                .map(item => ({tagId: ulid(), ticketId, tagName: item.tagName}));
            if (tagRows.length > 0)
                await trx('ticket_tag').insert(
                    tagRows.map(item => ({
                        ...item,
                        tagId: idBuf(item.tagId),
                        ticketId: ticketBuf,
                        ...trx.audit($meta, 'create', 'ticket', 'tag'),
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
                        ...trx.audit($meta, 'create', 'ticket', 'assignee'),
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
                ...trx.audit($meta, 'create', 'ticket', 'event'),
            });
            return {
                // `tagText` is what the chips field put in and what it reads back, so the page
                // that saved the ticket does not have to join the rows itself — and a form that
                // replaced its value with this answer keeps showing the tags (`@@T-892`).
                ticket: {...row, tagText: tagRows.map(item => item.tagName).join('\n')},
                tag: tagRows,
                assignee: assigneeRows,
            };
        });
    },
}),
);
