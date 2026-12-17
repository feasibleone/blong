import {handler, type IMeta} from '@feasibleone/blong';

/**
 * `agent.session.key` — keep the engine's own session id the moment the engine has one.
 *
 * A runtime creates or resumes its session before the first model turn, and the run would otherwise
 * learn the id only when the turn returned. A process killed during the turn then left the transcript
 * on the runtime while the row had no way to name it, so the recovery had nothing to resume. The
 * engine hands the id over here, before it starts working; a repeated id is a no-op so a step loop
 * does not touch the row on every turn.
 */
export interface IAgentSessionKeyParams {
    sessionId: string;
    engineSessionId?: string;
}

export default handler(
    ({
        handler: {'db/agentSessionGet': agentSessionGet, 'db/agentSessionEdit': agentSessionEdit},
    }) => ({
        async agentSessionKey(
            params: IAgentSessionKeyParams,
            $meta: IMeta,
        ): Promise<{stored: boolean; sessionId?: string; engineSessionId?: string}> {
            const engineSessionId = String(params.engineSessionId ?? '').trim();
            if (engineSessionId === '') return {stored: false};
            const found = (await agentSessionGet({sessionId: params.sessionId}, $meta)) as {
                session?: Record<string, unknown>;
            };
            if (!found.session) return {stored: false};
            if (String(found.session.engineSessionId ?? '') === engineSessionId)
                return {stored: true, sessionId: params.sessionId, engineSessionId};
            await agentSessionEdit({sessionId: params.sessionId, patch: {engineSessionId}}, $meta);
            return {stored: true, sessionId: params.sessionId, engineSessionId};
        },
    }),
);
