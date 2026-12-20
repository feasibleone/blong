import type {IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';

import type {IAgentSessionMetric} from '../../orchestrator/session/agentMetricProject.ts';

/** A parsed JSON column, when it is an object rather than something a fold cannot be. */
const recordOf = (value: unknown): Record<string, unknown> | undefined =>
    value !== null && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : undefined;

/**
 * `agent.session.metric.edit` — fold a batch of telemetry into the session's summary (`T-791`).
 *
 * The projector runs here, beside the insert that publishes the batch, rather than as a consumer of
 * the topic: the events are already in this process, and a second consumer would add a group member
 * to every deployment to re-read what it just wrote (`@@D-1002`). The row is what a list and a
 * header read, so neither replays anything (`@@D-992`).
 *
 * It is an upsert on the session id: the first batch creates the row, the nine-hundredth updates it,
 * and a replayed batch after a restart projects onto what is stored rather than starting over.
 */
export default handler(({lib: {uuidBuf}}) => ({
    async agentSessionMetricEdit(
        params: {sessionId: string; metric: IAgentSessionMetric},
        $meta: IMeta,
    ): Promise<{sessionId: string; metric: IAgentSessionMetric}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const metric = params.metric;
        const audit = qb.audit($meta, 'create', 'agent', 'sessionMetric');
        const row = {
            sessionId: uuidBuf(params.sessionId),
            turnCount: metric.turnCount,
            messageTokens: metric.messageTokens,
            toolCount: metric.toolCount,
            // The per-tool fold and the projection's own open-stream flag travel in one column: the
            // flag is what keeps a batch that opens with a delta from counting a turn of its own,
            // and a second column would be a schema sync for one boolean (`@@D-1055`).
            toolsJSON: JSON.stringify({
                tools: metric.tools,
                open: metric.openStream === true,
            }),
            lastEventAt: new Date(metric.lastEventAt || Date.now()),
            ...audit,
        };
        const created = new Set(
            Object.keys(audit).filter(
                key => /Created(At|By)$/.test(key) || /^created(At|By)$/.test(key),
            ),
        );
        const updateColumns = Object.keys(row).filter(column => !created.has(column));
        await qb('agent_sessionMetric')
            .insert(row)
            .onConflict(['sessionId'])
            .merge(updateColumns);
        return {sessionId: params.sessionId, metric};
    },

    /** What the summary is now, or the empty one a first batch projects onto. */
    async agentSessionMetricGet(
        params: {sessionId: string},
        _$meta: IMeta,
    ): Promise<{metric?: IAgentSessionMetric}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const row = (await qb('agent_sessionMetric')
            .where('sessionId', uuidBuf(params.sessionId))
            .first()) as
            | {
                  turnCount?: number;
                  messageTokens?: number;
                  toolCount?: number;
                  toolsJSON?: string | IAgentSessionMetric['tools'];
                  lastEventAt?: Date | string;
              }
            | undefined;
        if (!row) return {};
        // A JSON column comes back parsed on some drivers and as text on others; both are the map.
        const parsed =
            typeof row.toolsJSON === 'string'
                ? (JSON.parse(row.toolsJSON) as unknown)
                : row.toolsJSON;
        // A row written before the flag existed holds the fold itself, so both shapes are read.
        const wrapped = recordOf(parsed);
        const folded = wrapped && 'tools' in wrapped ? wrapped : {tools: parsed};
        const tools = (recordOf(folded?.tools) ?? {}) as IAgentSessionMetric['tools'];
        return {
            metric: {
                turnCount: Number(row.turnCount ?? 0),
                messageTokens: Number(row.messageTokens ?? 0),
                toolCount: Number(row.toolCount ?? 0),
                tools,
                lastEventAt: new Date(row.lastEventAt ?? 0).getTime(),
                openStream: folded?.open === true,
            },
        };
    },
}));
