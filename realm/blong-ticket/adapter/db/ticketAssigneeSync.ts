import {type IMeta} from '@feasibleone/blong';
import {ulid} from '@feasibleone/blong-lib';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.assignee.sync` — the identities the mirror says are assigned (`@@T-874`).
 *
 * Assignees are the mirror's field: a login set on the GitHub page is the truth, and one that is
 * gone there is gone here. The rows are replaced as a set, the way tags are — a detail list is the
 * whole list, not a delta — and the local `assigneeResourceId` of a row that survives is kept, so a
 * linked account is not lost by a pull that only repeats the login.
 */
export interface ITicketAssigneeSyncParams {
    ticketId: string;
    assignee: Array<{externalAssigneeId?: string; assigneeName?: string}>;
}

export default handler(({lib: {sqlDateTime, idBuf}, errors: {ticketNotFound}}) => ({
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
            existing.map(row => [String(row.externalAssigneeId ?? ''), row] as const),
        );
        await qb('ticket_assignee').where({ticketId: key}).delete();
        const rows = (params.assignee ?? [])
            .filter(item => item?.externalAssigneeId)
            .map(item => {
                const login = String(item.externalAssigneeId);
                const previous = keep.get(login);
                return {
                    ticketAssigneeId: previous?.ticketAssigneeId ?? idBuf(ulid()),
                    ticketId: key,
                    assigneeResourceId: previous?.assigneeResourceId ?? null,
                    externalAssigneeId: login,
                    externalAssigneeName: item.assigneeName ?? login,
                    assigneeName: previous?.assigneeName ?? null,
                    assigneeKind: previous?.assigneeKind ?? 'external',
                    assignedAt: previous?.assignedAt ?? now,
                };
            });
        if (rows.length > 0) await qb('ticket_assignee').insert(rows);
        return {assignee: rows};
    },
}));
