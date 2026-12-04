import {type IMeta} from '@feasibleone/blong';
import {ulid} from '@feasibleone/blong-lib';

import {handler} from './handlerGroup.ts';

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
 * `assignee` arrives with that form shape and is **not** applied here: an assignee row names a
 * `core.resource` id, and who holds a ticket is written by `ticket.assignee.sync` — the agent's and
 * the mirror's path. A table showing names cannot rewrite that without inventing the id.
 *
 * The workflow check (`@@T-863`) wraps this handler once it lands.
 */
export interface ITicketChangeParams {
    /** The master record an Open page saves; its `ticketId` names the ticket. */
    ticket?: {
        ticketId: string;
        ticketTitle?: string;
        ticketDescription?: string | null;
        ticketTypeId?: string;
        stateId?: string;
        sprintId?: string | null;
        mirrorId?: string | null;
        /** The tags as one space-separated string — the chips field's view of them (`@@T-892`). */
        tagText?: string | null;
    };
    ticketId?: string;
    patch?: {
        ticketTitle?: string;
        ticketDescription?: string | null;
        ticketTypeId?: string;
        stateId?: string;
        sprintId?: string | null;
        mirrorId?: string | null;
        tagText?: string | null;
    };
    tag?: Array<{tagName: string}>;
    /** Accepted from the form and ignored — see the note above. */
    assignee?: Array<Record<string, unknown>>;
}

/** The fields a form may change, in the order the update writes them. */
const PATCH_FIELDS = [
    'ticketTitle',
    'ticketDescription',
    'ticketTypeId',
    'stateId',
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
        ): Promise<{ticket: Record<string, unknown>; tag: Array<Record<string, unknown>>}> {
            const qb = this.config?.context?.queryBuilder;
            if (!qb) throw new Error('Database not available');
            const now = sqlDateTime(new Date().toISOString())!;
            const ticketId = String(params.ticket?.ticketId ?? params.ticketId ?? '');
            const key = idBuf(ticketId);
            const patch = patchOf(params) as ITicketChangeParams['patch'];

            return qb.transaction(async trx => {
                const current = (await trx('ticket_ticket').where({ticketId: key}).first()) as
                    | Record<string, unknown>
                    | undefined;
                if (!current) throw ticketNotFound({ticketId}, $meta);

                const row: Record<string, unknown> = {updatedAt: now};
                for (const field of PATCH_FIELDS) {
                    if (patch?.[field] !== undefined) row[field] = patch[field];
                }
                await trx('ticket_ticket').where({ticketId: key}).update(row);

                const stateChanged =
                    patch?.stateId !== undefined && patch.stateId !== String(current.stateId);
                if (
                    stateChanged &&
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
                              .split(/\s+/)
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
                    }));
                    if (tagRows.length > 0) await trx('ticket_tag').insert(tagRows);
                }

                const ticket = (await trx('ticket_ticket')
                    .where({ticketId: key})
                    .first()) as Record<string, unknown>;
                const tag = (await trx('ticket_tag').where({ticketId: key})) as Array<
                    Record<string, unknown>
                >;
                return {
                    ticket: {...ticket, ticketId: idStr(ticket.ticketId)},
                    tag: tag.map(item => ({
                        ...item,
                        tagId: idStr(item.tagId),
                        ticketId: idStr(item.ticketId),
                    })),
                };
            });
        },
    }),
);
