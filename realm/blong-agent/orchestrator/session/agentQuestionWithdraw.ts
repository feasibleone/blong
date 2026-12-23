import {handler, type IMeta} from '@feasibleone/blong';

import {agentSettings, type IAgentDispatchPort} from '../../source/settings.ts';

/**
 * `agent.question.withdraw` — take back a question the session has moved past (`@@D-1142`).
 *
 * A question outlives the run that asked it: the run parks after half an hour and the card stays
 * answerable for days. If something else resumes the session first — a follow-up prompt from the
 * page, an operator's prompt, a second answer — the question is stale, and leaving it live means a
 * person can answer something nobody is waiting for. So the resume withdraws it, and the channel
 * says the session moved on.
 *
 * The verb is the ask's counterpart and named the same way: `chat.prompt.ask` closes through
 * `chat.prompt.close`, which is the deployment's setting (`questionCloseMethod`). An empty setting
 * is a deployment whose question method has nothing to close, which is what a test's stub is.
 *
 * Nothing here is allowed to fail the resume: a question that cannot be withdrawn is a stale card,
 * and the session going on is the point.
 */
export interface IAgentQuestionWithdrawParams {
    sessionId: string;
    /** The question to take back, when the caller knows it; otherwise the checkpoint's pending one. */
    promptId?: string;
    /** What the channel says about it, in the caller's words. */
    notice?: string;
}

export default handler(({handler: {'db/agentCheckpointLastGet': agentCheckpointLastGet}}) => ({
    async agentQuestionWithdraw(
        params: IAgentQuestionWithdrawParams,
        $meta: IMeta,
    ): Promise<{withdrawn: boolean; promptId?: string; reason?: string}> {
        const port = this as unknown as IAgentDispatchPort;
        const settings = agentSettings(port.config);
        const method = settings.questionCloseMethod;
        if (!method) return {withdrawn: false, reason: 'this deployment closes no questions'};
        let promptId = params.promptId ?? '';
        if (!promptId) {
            const last = (await agentCheckpointLastGet({sessionId: params.sessionId}, $meta)) as {
                checkpoint?: Record<string, unknown>;
            };
            promptId = String(last.checkpoint?.pendingPromptId ?? '');
        }
        if (!promptId) return {withdrawn: false, reason: 'the session has no pending question'};
        if (!port.dispatch) return {withdrawn: false, reason: 'this port cannot call the chat'};
        try {
            const closed = (await port.dispatch(
                {
                    promptId,
                    ...(params.notice && {notice: params.notice}),
                },
                {...$meta, method, mtid: 'request'},
            )) as {closed?: boolean};
            return {withdrawn: Boolean(closed?.closed), promptId};
        } catch (error) {
            port.log?.warn?.({
                message: 'the question the session moved past could not be withdrawn',
                sessionId: params.sessionId,
                promptId,
                error: error instanceof Error ? error.message : String(error),
            });
            return {withdrawn: false, promptId, reason: 'the chat refused the withdrawal'};
        }
    },
}));
