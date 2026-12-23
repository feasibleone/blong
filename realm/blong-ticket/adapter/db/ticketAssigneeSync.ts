import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.assignee.sync` — the identities the mirror says are assigned (`@@T-874`).
 *
 * Assignees are the mirror's field: a login set on the GitHub page is the truth, and one that is
 * gone there is gone here. The rows are replaced as a set, the way tags are — a detail list is the
 * whole list, not a delta — and the local `assigneeResourceId` of a row that survives is kept, so a
 * linked account is not lost by a pull that only repeats the login.
 *
 * Only the rows the mirror owns (the ones with an `externalAssigneeId`) are replaced. A row a
 * person added on the Open page — a name and a kind, no external identity — is a local
 * assignment the mirror knows nothing about, and a sync that deleted it would erase the same
 * assignment on every pull.
 *
 * A login is also the row's display name until somebody gives it another one, because a table
 * showing a blank name beside a mirror identity reads as an empty card (`@@D-1102`).
 */
export interface ITicketAssigneeSyncParams {
    ticketId: string;
    assignee: Array<{externalAssigneeId?: string; assigneeName?: string}>;
}

export default handler(
    ({lib: {ulid, sqlDateTime, idBuf, idStr}, errors: {ticketNotFound}}) => ({
        async ticketAssigneeSync(
            params: ITicketAssigneeSyncParams,
            $meta: IMeta,
        ): Promise<{assignee: Array<Record<string, unknown>>}> {
            const qb = this.config?.context?.queryBuilder;
            if (!qb) throw new Error('Database not available');
            const key = idBuf(params.ticketId);
            const existing = (await qb('ticket_assignee').where({ticketId: key})) as Array<
                Record<string, unknown>
            >;
            if (existing.length === 0 && !(await qb('ticket_ticket').where({ticketId: key}).first()))
                throw ticketNotFound({ticketId: params.ticketId}, $meta);
            const now = sqlDateTime(new Date().toISOString())!;
            const keep = new Map(
                existing
                    .filter(row => row.externalAssigneeId)
                    .map(row => [String(row.externalAssigneeId), row] as const),
            );
            // The mirror's rows are the ones it may replace; a local assignment stays.
            await qb('ticket_assignee')
                .where({ticketId: key})
                .whereNotNull('externalAssigneeId')
                .delete();
            const rows = (params.assignee ?? [])
                .filter(item => item?.externalAssigneeId)
                .map(item => {
                    const login = String(item.externalAssigneeId);
                    const previous = keep.get(login);
                    const name = item.assigneeName ?? login;
                    return {
                        ticketAssigneeId: previous?.ticketAssigneeId ?? idBuf(ulid()),
                        ticketId: key,
                        assigneeResourceId: previous?.assigneeResourceId ?? null,
                        externalAssigneeId: login,
                        externalAssigneeName: item.assigneeName ?? login,
                        assigneeName: previous?.assigneeName ?? name,
                        assigneeKind: previous?.assigneeKind ?? 'external',
                        assignedAt: previous?.assignedAt ?? now,
                        ...qb.audit($meta, 'create'),
                    };
                });
            if (rows.length > 0) await qb('ticket_assignee').insert(rows);
            // Read the rows back rather than returning the insert payload: the audit stamp carries the
            // adapter's own `CURRENT_TIMESTAMP` expression, which is a query builder and not a value a
            // gateway can serialize (`@@D-1493`).
            const stored = (await qb('ticket_assignee').where({ticketId: key})) as Array<
                Record<string, unknown>
            >;
            return {
                assignee: stored.map(row => ({
                    ...row,
                    ticketAssigneeId: idStr(row.ticketAssigneeId),
                    ticketId: idStr(row.ticketId),
                    assigneeResourceId: idStr(row.assigneeResourceId),
                })),
            };
        },
    }),
);
