import {type IMeta} from '@feasibleone/blong';
import {ulid} from '@feasibleone/blong-lib';

import {handler} from './handlerGroup.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type KnexQb = any;

/**
 * `ticket.ticket.edit` — change what a ticket says, or the state it is in (`@@T-860`).
 *
 * The handler is the public method (the subject dispatches `ticket.ticket.edit` to the `db`
 * adapter), and it is also where a state change becomes an event: it reads the row it is about to
 * change, so `from` is a fact rather than the caller's memory. Tags are replaced as a set when the
 * patch names them — a detail array is the whole list, not a delta.
 *
 * Two shapes reach it, and both are the realm's:
 *
 * - `{ticketId, patch}` is the narrow one an agent and a test use — say what changes;
 * - `{ticket: {...}, tag: [...]}` is what a **generated Open page** saves, because the form hands
 *   back the master-detail value it loaded. The master record is the patch, and its `ticketId` is
 *   the ticket. A page that posted a shape the handler refused could be filled in and never saved,
 *   which is what the Playwright spec found (`@@T-892`).
 *
 * `assignee` arrives with that form shape too: a row the mirror owns keeps its
 * `externalAssigneeId` and is left alone, while a row a person added — a name and a
 * kind, no external identity — is the local assignment, and the set of those is
 * replaced. Who the mirror says is assigned is `ticket.assignee.sync`'s to write.
 *
 * The workflow check (`@@T-863`) wraps this handler once it lands.
 */
export interface ITicketAssigneeInput {
    ticketAssigneeId?: string;
    assigneeResourceId?: string;
    externalAssigneeId?: string;
    externalAssigneeName?: string;
    assigneeName?: string;
    assigneeKind?: string;
}

export interface ITicketChangeParams {
    /** The master record an Open page saves; its `ticketId` names the ticket. */
    ticket?: {
        ticketId: string;
        ticketTitle?: string;
        ticketDescription?: string | null;
        ticketTypeId?: string;
        stateId?: string;
        /** The ticket's own turn budget, or null for the deployment's (`@@D-1134`). */
        maxTurns?: number | null;
        /** The chat channel the ticket's session asks in, when it has one. */
        platformName?: string | null;
        accountAlias?: string | null;
        conversationId?: string | null;
        sprintId?: string | null;
        mirrorId?: string | null;
        /** The tags as one string — the chips field's view of them (`@@T-892`). */
        tagText?: string | null;
    };
    ticketId?: string;
    patch?: {
        ticketTitle?: string;
        ticketDescription?: string | null;
        ticketTypeId?: string;
        stateId?: string;
        /** The ticket's own turn budget, or null for the deployment's (`@@D-1134`). */
        maxTurns?: number | null;
        /** The chat channel the ticket's session asks in, when it has one. */
        platformName?: string | null;
        accountAlias?: string | null;
        conversationId?: string | null;
        sprintId?: string | null;
        mirrorId?: string | null;
        tagText?: string | null;
    };
    tag?: Array<{tagName: string}>;
    /**
     * The Open page's assignee table. The mirror's rows are kept as they are, and
     * the local ones (a name a person gave, no external identity) become the set.
     */
    assignee?: ITicketAssigneeInput[];
    /**
     * The change comes from the mirror, which is the authority on its own issue's state.
     *
     * A pull writes the state the issue carries, and GitHub lets an issue move between any two
     * statuses — the workflow's transitions are what a person may drag, not what another system may
     * report, so the move is written without asking the row (`@@D-1115`).
     */
    fromMirror?: boolean;
}

/** The fields a form may change, in the order the update writes them. */
const PATCH_FIELDS = [
    'ticketTitle',
    'ticketDescription',
    'ticketTypeId',
    'stateId',
    'maxTurns',
    'platformName',
    'accountAlias',
    'conversationId',
    'sprintId',
    'mirrorId',
] as const;

/** What changes: the narrow patch when it is given, else the fields of the form's record. */
const patchOf = (
    params: ITicketChangeParams,
): Partial<Record<(typeof PATCH_FIELDS)[number], unknown>> => {
    const source = params.patch ?? params.ticket ?? {};
    return Object.fromEntries(
        PATCH_FIELDS.filter(field => source[field] !== undefined).map(field => [
            field,
            source[field],
        ]),
    );
};

export default handler(
    ({
        lib: {sqlDateTime, actorBuf, idBuf, idStr, workflowAllows},
        errors: {ticketNotFound, ticketTransitionInvalid},
    }) => ({
        async ticketTicketChange(
            params: ITicketChangeParams,
            $meta: IMeta,
        ): Promise<{
            ticket: Record<string, unknown>;
            tag: Array<Record<string, unknown>>;
            assignee: Array<Record<string, unknown>>;
        }> {
            const qb = this.config?.context?.queryBuilder;
            if (!qb) throw new Error('Database not available');
            const now = sqlDateTime(new Date().toISOString())!;
            const ticketId = String(params.ticket?.ticketId ?? params.ticketId ?? '');
            const key = idBuf(ticketId);
            const patch = patchOf(params) as ITicketChangeParams['patch'];

            return qb.transaction(async (trx: KnexQb) => {
                const current = (await trx('ticket_ticket').where({ticketId: key}).first()) as
                    | Record<string, unknown>
                    | undefined;
                if (!current) throw ticketNotFound({ticketId}, $meta);

                const row: Record<string, unknown> = {};
                for (const field of PATCH_FIELDS) {
                    if (patch?.[field] !== undefined) row[field] = patch[field];
                }
                Object.assign(
                    row,
                    trx.audit($meta, 'update'),
                );
                await trx('ticket_ticket').where({ticketId: key}).update(row);

                const stateChanged =
                    patch?.stateId !== undefined && patch.stateId !== String(current.stateId);
                if (
                    stateChanged &&
                    params.fromMirror !== true &&
                    !(await workflowAllows(
                        trx,
                        String(current.workflowId),
                        String(current.stateId),
                        String(patch.stateId),
                    ))
                ) {
                    throw ticketTransitionInvalid(
                        {
                            ticketId,
                            fromStateId: String(current.stateId),
                            toStateId: String(patch.stateId),
                        },
                        $meta,
                    );
                }
                if (stateChanged) {
                    await trx('ticket_event').insert({
                        eventId: idBuf(ulid()),
                        ticketId: key,
                        eventKind: 'transition',
                        eventText: null,
                        assetJSON: null,
                        fromStateId: String(current.stateId),
                        toStateId: String(patch.stateId),
                        actorResourceId: actorBuf($meta?.auth?.actorId as string | undefined),
                        externalActorId: null,
                        externalActorName: null,
                        externalEventId: null,
                        externalUrl: null,
                        syncState: 'local',
                        syncError: null,
                        createdAt: now,
                        ...trx.audit($meta, 'create', 'ticket', 'event'),
                    });
                }

                // The tags arrive one of two ways and mean the same thing: the array an API
                // caller sends, or the chips field's space-separated text. Whichever is present
                // replaces the set — a detail array is the whole list, not a delta (`@@T-892`).
                // The chips text wins when it is present: a generated Open page posts the tag
                // rows it loaded *and* the text they came from, and merging the two would write
                // every tag twice — which the table's unique key refuses (`@@T-892`).
                const tagText = (params.patch ?? params.ticket)?.tagText;
                const tagNames =
                    tagText !== undefined
                        ? String(tagText ?? '')
                              .split(/\r?\n/)
                              .map(tagName => tagName.trim())
                              .filter(Boolean)
                        : params.tag !== undefined
                          ? (params.tag ?? [])
                                .map(item => item?.tagName)
                                .filter((name): name is string => Boolean(name))
                          : undefined;
                if (tagNames !== undefined) {
                    await trx('ticket_tag').where({ticketId: key}).delete();
                    const tagRows = tagNames.map(tagName => ({
                        tagId: idBuf(ulid()),
                        ticketId: key,
                        tagName,
                        ...trx.audit($meta, 'create', 'ticket', 'tag'),
                    }));
                    if (tagRows.length > 0) await trx('ticket_tag').insert(tagRows);
                }

                // The assignee table: the mirror's rows (they carry `externalAssigneeId`) are
                // its own and stay, and what a person typed becomes the local set. Deleting only
                // the local rows means a save cannot take away an assignment a pull wrote.
                if (params.assignee !== undefined) {
                    await trx('ticket_assignee')
                        .where({ticketId: key})
                        .whereNull('externalAssigneeId')
                        .delete();
                    const local = (params.assignee ?? [])
                        .filter(
                            item =>
                                !item.externalAssigneeId &&
                                String(item.assigneeName ?? '').trim() !== '',
                        )
                        .map(item => ({
                            ticketAssigneeId: item.ticketAssigneeId
                                ? idBuf(String(item.ticketAssigneeId))
                                : idBuf(ulid()),
                            ticketId: key,
                            assigneeResourceId: null,
                            externalAssigneeId: null,
                            externalAssigneeName: null,
                            assigneeName: String(item.assigneeName).trim(),
                            assigneeKind: item.assigneeKind ?? 'user',
                            assignedAt: now,
                            ...trx.audit($meta, 'create', 'ticket', 'assignee'),
                        }));
                    if (local.length > 0) await trx('ticket_assignee').insert(local);
                }

                const ticket = (await trx('ticket_ticket')
                    .where({ticketId: key})
                    .first()) as Record<string, unknown>;
                const tag = (await trx('ticket_tag').where({ticketId: key})) as Array<
                    Record<string, unknown>
                >;
                const assignee = (await trx('ticket_assignee').where({ticketId: key})) as Array<
                    Record<string, unknown>
                >;
                // A tag set has no order of its own; sorting it keeps two reads of one ticket
                // alike (`@@T-892`).
                const names = tag
                    .map(item => String(item.tagName ?? ''))
                    .filter(Boolean)
                    .sort();
                return {
                    // The saved value replaces the form's own, so it must carry every shape the
                    // form loaded: the record with its chips text, the tag rows and the assignee
                    // rows (`@@T-892`).
                    ticket: {
                        ...ticket,
                        ticketId: idStr(ticket.ticketId),
                        tagText: names.join('\n'),
                    },
                    tag: [...tag]
                        .sort((left, right) =>
                            String(left.tagName ?? '').localeCompare(String(right.tagName ?? '')),
                        )
                        .map(item => ({
                            ...item,
                            tagId: idStr(item.tagId),
                            ticketId: idStr(item.ticketId),
                        })),
                    assignee: assignee.map(item => ({
                        ...item,
                        ticketAssigneeId: idStr(item.ticketAssigneeId),
                        ticketId: idStr(item.ticketId),
                        assigneeResourceId: idStr(item.assigneeResourceId),
                    })),
                };
            });
        },
    }),
);
