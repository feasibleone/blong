import type {IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';

/**
 * `agent.session.find` — the sessions a caller can list, newest first.
 *
 * Two readers share one route, and the route serves both shapes:
 *
 * - the **worker and the tests** page by `updatedAt` with a `before` cursor, which keeps a session
 *   that just moved to the top from shifting a page under a reader;
 * - the **browse page** sends the model table's `paging` (`pageSize`/`pageNumber`/`count`), its
 *   `orderBy`, its column `filterBy` and its `search`. A paged read answers the page and the size of
 *   the whole result, which is what the paginator needs (`@@D-1054`).
 *
 * A timestamp alone cannot be a cursor: the projection's columns keep whole seconds, so every
 * session written in one second ties, and a page that asked for `updatedAt <` that second would skip
 * the rest of it. `next` is therefore `<iso>|<sessionId>`, and a bare timestamp still pages a
 * caller that passes one (`@@D-1007`).
 */
/** A page cursor: the `updatedAt` of the last row a reader has, and the row itself. */
const parseCursor = (before: string): {at: Date; sessionId?: string} => {
    const separator = before.lastIndexOf('|');
    if (separator < 0) return {at: new Date(before)};
    return {at: new Date(before.slice(0, separator)), sessionId: before.slice(separator + 1)};
};

/**
 * The part of the query builder a grouped OR needs, as the two call shapes it uses.
 *
 * Narrowed here rather than reached as `any`: the builder arrives on `config.context`, whose type is
 * the framework's, and a group of conditions is the one place the three-argument form is not enough
 * on its own.
 */
interface IWhereGroup {
    where: {
        (column: string, value: unknown): IWhereGroup;
        (column: string, operator: string, value: unknown): IWhereGroup;
        (conditions: (this: IWhereGroup) => unknown): IWhereGroup;
    };
    orWhere: IWhereGroup['where'];
}

/** The columns a caller may order and filter by, as the model's browse table names them. */
const SORT_COLUMNS: Record<string, string> = {
    ticketTitle: 's.ticketTitle',
    status: 's.status',
    source: 's.source',
    workerId: 's.workerId',
    engineAccount: 's.engineAccount',
    modelName: 's.modelName',
    // The session's own counter is written once, at insert, and never moves; the feed's projection
    // is what counts turns while the run goes. A list ordered by "busy" is therefore ordered by the
    // projection, and `narrow` never filters this column (the model table gives it no filter), so
    // the count query that omits the join stays correct (`@@D-1054`).
    turnCount: 'm.turnCount',
    channelSentAt: 's.channelSentAt',
    lastActivityAt: 's.lastActivityAt',
    updatedAt: 's.updatedAt',
    createdAt: 's.createdAt',
};

/** The columns a column filter narrows exactly; everything else matches a substring. */
const EXACT_FILTERS = new Set(['status', 'source']);

export interface IAgentSessionFindParams {
    ticketId?: string;
    status?: string;
    workerId?: string;
    /** The conversation a chat session belongs to, which is how a turn finds its session. */
    channelKey?: string;
    source?: string;
    personaId?: string;
    /** The last `updatedAt` of the page the reader already has (cursor mode). */
    before?: string;
    limit?: number;
    /** The model table's page (paged mode). */
    paging?: {pageSize?: number; pageNumber?: number; count?: boolean};
    /** The model table's order, as `[{field, dir}]` or a bare field. */
    orderBy?: Array<{field?: string; dir?: string}> | string;
    /** Free text matched against the title and the ticket id. */
    search?: string;
    /** Per-column filters the browse table sends for `filter: true` columns. */
    filterBy?: Record<string, unknown>;
}

export default handler(({lib: {rowOut, uuidBuf}}) => ({
    async agentSessionFind(
        params: IAgentSessionFindParams,
        _$meta: IMeta,
    ): Promise<{
        sessions: Array<Record<string, unknown>>;
        next?: string;
        pagination?: {recordsTotal: number; pageNumber: number; pageSize: number};
    }> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const paged = params?.paging !== undefined;
        const pageSize = Math.min(Math.max(Number(params?.paging?.pageSize) || 50, 1), 500);
        const pageNumber = Math.max(Number(params?.paging?.pageNumber) || 1, 1);
        const limit = paged ? pageSize : Math.min(Math.max(Number(params?.limit) || 50, 1), 500);

        /** The conditions the page and its count share. */
        const narrow = (query: ReturnType<typeof qb>): ReturnType<typeof qb> => {
            if (params?.ticketId) query.where('s.ticketId', params.ticketId);
            if (params?.status) query.where('s.status', params.status);
            if (params?.workerId) query.where('s.workerId', params.workerId);
            if (params?.channelKey) query.where('s.channelKey', params.channelKey);
            if (params?.source) query.where('s.source', params.source);
            if (params?.personaId) query.where('s.personaId', params.personaId);
            if (params?.search) {
                const term = `%${String(params.search)}%`;
                query.where(function (this: IWhereGroup) {
                    this.where('s.ticketTitle', 'like', term).orWhere('s.ticketId', 'like', term);
                });
            }
            for (const [field, value] of Object.entries(params?.filterBy ?? {})) {
                if (value === undefined || value === null || value === '') continue;
                const column = SORT_COLUMNS[field];
                if (!column) continue;
                if (EXACT_FILTERS.has(field)) query.where(column, String(value));
                else query.where(column, 'like', `%${String(value)}%`);
            }
            if (!paged && params?.before) {
                const cursor = parseCursor(params.before);
                query.where(function (this: IWhereGroup) {
                    this.where('s.updatedAt', '<', cursor.at);
                    if (cursor.sessionId === undefined) return;
                    this.orWhere(function (this: IWhereGroup) {
                        this.where('s.updatedAt', cursor.at).where(
                            's.sessionId',
                            '<',
                            uuidBuf(cursor.sessionId!),
                        );
                    });
                });
            }
            return query;
        };

        // One row per session with the summary beside it: a session whose feed never reached a
        // broker has no metric row yet, and a left join still lists it.
        const query = narrow(
            qb('agent_session as s')
                .leftJoin('agent_sessionMetric as m', 'm.sessionId', 's.sessionId')
                .select(
                    's.sessionId',
                    's.ticketId',
                    's.ticketTitle',
                    's.source',
                    's.status',
                    's.personaId',
                    's.workerId',
                    's.engineAccount',
                    's.modelName',
                    's.kafkaPartition',
                    // Where the session works, which is what lets a page show a tool's path the way
                    // the runtime sees it rather than as an absolute one (`@@T-820`).
                    's.workspacePath',
                    // The conversation it answers in, and the plan it published: the status bar
                    // links both, and neither is derivable from the row without them
                    // (`@@D-1113`).
                    's.channelKey',
                    's.channelSentAt',
                    's.planSlug',
                    's.planTicketId',
                    's.planUrl',
                    's.turnCount',
                    's.lastActivityAt',
                    's.createdAt',
                    's.updatedAt',
                    'm.turnCount as metricTurnCount',
                    'm.messageTokens as metricMessageTokens',
                    'm.toolCount as metricToolCount',
                    'm.lastEventAt as metricLastEventAt',
                ),
        );

        // The order the table asked for, else the newest activity. The id breaks the tie, so the
        // order is total and a page boundary that lands inside one second still has one row on
        // either side of it.
        const requested = Array.isArray(params?.orderBy)
            ? params?.orderBy[0]
            : typeof params?.orderBy === 'string'
              ? {field: params.orderBy}
              : undefined;
        const orderColumn = SORT_COLUMNS[String(requested?.field ?? '')] ?? 's.updatedAt';
        const order = String(requested?.dir ?? 'DESC').toUpperCase() === 'ASC' ? 'asc' : 'desc';
        query.orderBy([
            {column: orderColumn, order},
            {column: 's.sessionId', order},
        ]);

        const rows = paged
            ? ((await query.offset((pageNumber - 1) * pageSize).limit(pageSize)) as Array<
                  Record<string, unknown>
              >)
            : ((await query.limit(limit + 1)) as Array<Record<string, unknown>>);

        const page = paged ? rows : rows.slice(0, limit);
        const sessions: Array<Record<string, unknown>> = page.map(row => {
            const {
                metricTurnCount,
                metricMessageTokens,
                metricToolCount,
                metricLastEventAt,
                ...session
            } = row;
            const out = rowOut(session) as Record<string, unknown>;
            return {
                ...out,
                // A row read by the table shows the turns the feed has seen, falling back to the
                // session's own counter for a session whose feed never reached a broker
                // (`@@D-1054`).
                turnCount: Number(metricTurnCount ?? out.turnCount ?? 0),
                metric: {
                    turnCount: Number(metricTurnCount ?? 0),
                    messageTokens: Number(metricMessageTokens ?? 0),
                    toolCount: Number(metricToolCount ?? 0),
                    lastEventAt: metricLastEventAt ?? null,
                },
            };
        });

        if (paged) {
            let recordsTotal: number | undefined;
            if (params?.paging?.count) {
                const counted = (await narrow(qb('agent_session as s')).count({
                    total: '*',
                })) as Array<{total?: number | string}>;
                recordsTotal = Number(counted?.[0]?.total ?? 0);
            }
            return {
                sessions,
                ...(recordsTotal !== undefined && {
                    pagination: {recordsTotal, pageNumber, pageSize},
                }),
            };
        }

        // The cursor is built from the row as it was *written out*: `s.sessionId` arrives as a
        // `BINARY(16)`, and turning that buffer into a string names a session no query can find.
        const last = sessions[sessions.length - 1];
        return {
            sessions,
            ...(rows.length > limit &&
                last?.updatedAt !== undefined && {
                    next: `${new Date(last.updatedAt as string).toISOString()}|${String(
                        last.sessionId,
                    )}`,
                }),
        };
    },
}));
