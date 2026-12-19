import type {IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';

/**
 * `agent.session.edit` — move a session through its states.
 *
 * The engine session id is written here too, which is what makes a native resume name the session the
 * harness kept rather than a new one (`@@D-711`).
 */
export default handler(({lib: {uuidBuf}}) => ({
    async agentSessionEdit(
        params: {
            /** The realm's own shape: an id and the state fields a transition moves. */
            sessionId?: string;
            patch?: {
                status?: string;
                engineSessionId?: string | null;
                lastEventAt?: string;
                baseCommit?: string | null;
                /** When the conversation was last active, which a chat turn moves on arrival. */
                lastActivityAt?: string;
                /** The conversation this session last spoke in, and when (`@@D-1375`). */
                channelKey?: string | null;
                channelSentAt?: string | null;
                compactedAt?: string | null;
                compactionCount?: number;
                /** The turn ceiling the person last agreed to (`@@D-1134`). */
                turnLimit?: number | null;
                /** The partition the session's telemetry landed on, learned once (`@@D-987`). */
                kafkaPartition?: number | null;
                /**
                 * The plan this session published, when it published one — written by
                 * `agent.session.link` and read by the transcript's status bar (`@@D-1113`).
                 */
                planSlug?: string | null;
                planTicketId?: string | null;
                planUrl?: string | null;
            };
            /**
             * The form shape a model Open page submits — `{session: {...}}` — so a Save on the
             * generated page is a harmless no-op rather than a validation failure. Only the title is
             * taken from it: the state fields belong to the session's own transitions, never to a
             * form (`@@D-1054`).
             */
            session?: {sessionId?: string; ticketTitle?: string};
        },
        _$meta: IMeta,
    ): Promise<{updated: boolean}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const sessionId = params.sessionId ?? params.session?.sessionId;
        if (!sessionId) throw new Error('agent.session.edit needs a sessionId');
        const patch: Record<string, unknown> = {updatedAt: new Date()};
        if (params.session?.ticketTitle !== undefined)
            patch.ticketTitle = params.session.ticketTitle;
        const given = params.patch ?? {};
        if (given.status !== undefined) patch.status = given.status;
        if (given.engineSessionId !== undefined) patch.engineSessionId = given.engineSessionId;
        if (given.baseCommit !== undefined) patch.baseCommit = given.baseCommit;
        if (given.lastEventAt !== undefined) {
            patch.lastEventAt = new Date(given.lastEventAt);
            // A session that settled now is one whose last activity is now: the list's "last
            // activity" column read the start of a ten-minute run, because only the telemetry column
            // was moved (`@@D-1055`).
            patch.lastActivityAt ??= new Date(given.lastEventAt);
        }
        if (given.lastActivityAt !== undefined)
            patch.lastActivityAt = new Date(given.lastActivityAt);
        if (given.channelKey !== undefined) patch.channelKey = given.channelKey;
        if (given.channelSentAt !== undefined)
            patch.channelSentAt = given.channelSentAt ? new Date(given.channelSentAt) : null;
        if (given.compactedAt !== undefined)
            patch.compactedAt = given.compactedAt ? new Date(given.compactedAt) : null;
        if (given.compactionCount !== undefined) patch.compactionCount = given.compactionCount;
        if (given.turnLimit !== undefined) patch.turnLimit = given.turnLimit;
        if (given.kafkaPartition !== undefined) patch.kafkaPartition = given.kafkaPartition;
        if (given.planSlug !== undefined) patch.planSlug = given.planSlug;
        if (given.planTicketId !== undefined) patch.planTicketId = given.planTicketId;
        if (given.planUrl !== undefined) patch.planUrl = given.planUrl;
        const updated = await qb('agent_session')
            .where('sessionId', uuidBuf(sessionId))
            .update(patch);
        return {updated: Number(updated) > 0};
    },
}));
