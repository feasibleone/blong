import {handler, type IMeta} from '@feasibleone/blong';

import {sessionRunControl, type SessionSteerMode} from './sessionControl.ts';

/**
 * `agent.session.steer` — send a prompt into a run that is already working.
 *
 * A steering prompt is not a new turn: for a native engine it is injected into the turn in progress,
 * and for a step engine it is appended before the next model request. The live run is what knows how
 * to deliver it, so the handler finds that run's control and hands the prompt over. A session with no
 * live run in this process refuses instead of pretending a turn it cannot reach will change.
 */
export interface IAgentSessionSteerParams {
    sessionId: string;
    prompt: string;
    mode?: SessionSteerMode;
}

export default handler(
    ({handler: {'db/agentSessionGet': agentSessionGet}, errors: {errorAgentSessionNotFound}}) => ({
        async agentSessionSteer(
            params: IAgentSessionSteerParams,
            $meta: IMeta,
        ): Promise<{
            steered: boolean;
            sessionId: string;
            mode?: SessionSteerMode;
            delivered?: 'immediate' | 'queued';
            reason?: string;
        }> {
            const found = (await agentSessionGet({sessionId: params.sessionId}, $meta)) as {
                session?: Record<string, unknown>;
            };
            if (!found.session) throw errorAgentSessionNotFound({sessionId: params.sessionId});
            const prompt = String(params.prompt ?? '').trim();
            if (prompt === '')
                return {
                    steered: false,
                    sessionId: params.sessionId,
                    reason: 'the steering prompt is empty',
                };
            const control = sessionRunControl(params.sessionId);
            if (!control)
                return {
                    steered: false,
                    sessionId: params.sessionId,
                    reason: 'the session is not running in this process',
                };
            const mode: SessionSteerMode = params.mode ?? 'immediate';
            const result = await control.requestSteer(prompt, mode);
            if (!result.accepted)
                return {
                    steered: false,
                    sessionId: params.sessionId,
                    reason: result.reason ?? 'the run refused the prompt',
                };
            return {
                steered: true,
                sessionId: params.sessionId,
                mode,
                delivered: result.delivered,
            };
        },
    }),
);
