import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.ticket.find` — the list a browse page and a board read (`@@T-860`).
 *
 * The filter is equality on the columns a page offers, and the order is newest activity first: a
 * console opens on what is happening now. `paging` is the page contract the model's browse widget
 * already uses (`pageNumber`, `pageSize`), so the page needs no adapter of its own.
 */
export interface ITicketFindParams {
    paging?: {pageNumber?: number; pageSize?: number};
    /**
     * The order the browse table asked for — `[{field, dir}]`, which is what the
     * portal sends when a reader clicks a column header.
     *
     * A read that ignored it answered every page newest-first, so a header that
     * drew its arrow, and a page that reloaded, still showed the order the server
     * had chosen. Only a column this table has is honoured; a term naming anything
     * else is dropped rather than failing the whole statement (`@@F-908`).
     */
    orderBy?: unknown;
    /**
     * Free text the browse page's search box sends: a substring of the title or the description.
     *
     * The widget puts it on every read it makes, so an adapter that drops it answers the unfiltered
     * page however carefully a caller typed — which is what a capture of the list showed: the filter
     * box full and every row still in the table (`@@F-908`).
     */
    search?: string;
    /**
     * Only the tickets no sprint holds — what a browse page opens on.
     *
     * A named flag rather than `filterBy.sprintId: null`: a column filter is a string on the wire, so
     * a null there would have to be spelled some other way, and the table strips an empty one
     * (`@@T-884`).
     */
    backlog?: boolean;
    filterBy?: {
        ticketTitle?: string;
        ticketTypeId?: string;
        stateId?: string;
        sprintId?: string;
        assigneeKey?: string;
        /** The mirror a ticket is pushed to; the pull reads the tickets of one (`@@T-874`). */
        mirrorId?: string;
        /** The other system's number; a delivery names a ticket this way (`@@T-875`). */
        externalId?: string;
    };
}

/**
 * The columns a caller may order by — the ones this read selects, so a term
 * naming anything else (a join alias, a typo) is dropped instead of failing the
 * statement with `Unknown column` (`@@F-908`).
 */
const ORDERABLE = new Set([
    'ticketTitle',
    'ticketTypeId',
    'stateId',
    'sprintId',
    'mirrorId',
    'externalId',
    'syncState',
    'createdAt',
    'updatedAt',
    'externalUpdatedAt',
]);

/** One order term, in the shape the portal sends and knex reads. */
interface IOrderTerm {
    column: string;
    order: 'asc' | 'desc';
}

/** The terms of a caller's `orderBy`, in order, with anything unreadable dropped. */
const orderOf = (value: unknown): IOrderTerm[] => {
    if (value === undefined || value === null) return [];
    const entries = Array.isArray(value) ? value : [value];
    const terms: IOrderTerm[] = [];
    for (const entry of entries) {
        let column: unknown;
        let direction: unknown;
        if (typeof entry === 'string') {
            // `'updatedAt desc'` is knex's own shorthand and a caller may send it.
            [column, direction] = entry.trim().split(/\s+/);
        } else if (entry !== null && typeof entry === 'object') {
            const record = entry as Record<string, unknown>;
            column = record['column'] ?? record['field'];
            direction = record['order'] ?? record['dir'];
        }
        if (typeof column !== 'string' || !ORDERABLE.has(column)) continue;
        terms.push({
            column,
            order: String(direction ?? 'asc').toLowerCase() === 'desc' ? 'desc' : 'asc',
        });
    }
    return terms;
};

export default handler(({lib: {idStr}}) => ({
    async ticketTicketFind(
        params: ITicketFindParams,
        _$meta: IMeta,
    ): Promise<Array<Record<string, unknown>>> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const query = qb('ticket_ticket').select('*');
        if (params?.backlog === true) query.whereNull('sprintId');
        const search = params?.search?.trim();
        if (search) {
            // A substring of either human column: the title is what a reader names a ticket by, and
            // the description is where the rest of what they remember lives. `like` is the database's
            // own case folding, so a caller does not have to guess the stored casing.
            const like = `%${search}%`;
            query.where(builder => {
                builder.where('ticketTitle', 'like', like);
                builder.orWhere('ticketDescription', 'like', like);
            });
        }
        for (const key of [
            'ticketTitle',
            'ticketTypeId',
            'stateId',
            'sprintId',
            'mirrorId',
            'externalId',
        ] as const) {
            const value = params?.filterBy?.[key];
            if (value !== undefined && value !== null) query.where(key, value);
        }
        const pageNumber = Math.max(1, Number(params?.paging?.pageNumber ?? 1));
        const pageSize = Math.max(1, Number(params?.paging?.pageSize ?? 50));
        // The reader's order when one is readable, the console's newest-first default otherwise.
        const terms = orderOf(params?.orderBy);
        for (const term of terms.length > 0 ? terms : [{column: 'updatedAt', order: 'desc'}])
            query.orderBy(term.column, term.order);
        const rows = (await query.limit(pageSize).offset((pageNumber - 1) * pageSize)) as Array<
            Record<string, unknown>
        >;
        // The tags come with the page: a board groups by them, and a row that had to be read again
        // per card would turn one query into a card's worth of them (`@@T-886`).
        const ids = rows.map(row => row.ticketId).filter(Boolean) as string[];
        const tags =
            ids.length > 0
                ? ((await qb('ticket_tag')
                      .select('ticketId', 'tagName')
                      .whereIn('ticketId', ids)) as Array<Record<string, unknown>>)
                : [];
        const tagNames = new Map<string, string[]>();
        for (const tag of tags) {
            const key = idStr(tag.ticketId);
            if (!key) continue;
            tagNames.set(key, [...(tagNames.get(key) ?? []), String(tag.tagName)]);
        }
        for (const [key, names] of tagNames) tagNames.set(key, names.sort());
        return rows.map(row => {
            const ticketId = idStr(row.ticketId);
            const tagName = (ticketId ? tagNames.get(ticketId) : []) ?? [];
            return {
                ...row,
                ticketId,
                tagName,
                // The same list as `tagText`, joined the way the chips field reads it. The browse
                // detail panel shows the tags from the selected row, and that row is this one.
                tagText: tagName.join('\n'),
            };
        });
    },
}));
