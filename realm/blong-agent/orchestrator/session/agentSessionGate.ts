import {handler, type IMeta} from '@feasibleone/blong';

import type {IAgentDispatchPort} from '../../source/settings.ts';

/**
 * `agent.session.gate` — may this session touch its workspace?
 *
 * The question a runtime's hooks ask before the first tool call of a run (`@@D-1138`). It exists
 * because the directory belongs to the runtime host: this process never sees it, and the survey that
 * would have answered "is another hand's work in there" cannot run here at all. So the person decides,
 * and the answer is the first thing the session is told.
 *
 * The gate is the *last* moment a decision can be taken cleanly — the instructions, the skills and
 * the ticket are already in the conversation, and a read is enough to pick up a file somebody else
 * changed — which is why it holds every tool rather than only the ones that write.
 *
 * A question nobody answered parks the session: the caller denies the tool call, the engine aborts,
 * and the run ends suspended with the pending checkpoint the resume needs. Nobody is asked twice: the
 * gate is decided once per run, and a resumed run does not ask at all.
 */
export interface IAgentSessionGateParams {
    sessionId: string;
    /** The ticket the session works, when it works one. */
    ticketId?: string;
    /** The directory the runtime works in, so the question names what it is about. */
    workspacePath?: string;
    /** The conversation a person answers in. */
    channel?: {platform?: string; account?: string; conversationId?: string};
    /** The tool the session was about to use, for the record. */
    toolName?: string;
}

export default handler(
    ({handler: {agentQuestionAsk}}) => ({
        async agentSessionGate(
            params: IAgentSessionGateParams,
            $meta: IMeta,
        ): Promise<{
            allow: boolean;
            suspended?: boolean;
            promptId?: string;
            question?: string;
            reason?: string;
        }> {
            const port = this as unknown as IAgentDispatchPort;
            const where = params.workspacePath ? ` (${params.workspacePath})` : '';
            const question =
                'Let this session start working on the workspace? ' +
                `I cannot see it${where}, so if another hand's work is in there say stop.`;
            const asked = (await agentQuestionAsk(
                {
                    sessionId: params.sessionId,
                    ticketId: params.ticketId ?? params.sessionId,
                    question,
                    options: ['continue', 'stop'],
                    ...(params.channel?.platform && {platform: params.channel.platform}),
                    ...(params.channel?.account && {account: params.channel.account}),
                    ...(params.channel?.conversationId && {
                        conversationId: params.channel.conversationId,
                    }),
                },
                $meta,
            )) as {promptId: string; answerText?: string; suspended?: boolean; undelivered?: boolean};
            if (asked.suspended)
                return {allow: false, suspended: true, promptId: asked.promptId, question};
            const go = /continue|yes|go on|proceed|ok/i.test(String(asked.answerText ?? ''));
            port.signal?.agentSessionGated?.({
                sessionId: params.sessionId,
                allow: go,
                toolName: params.toolName,
            });
            return go
                ? {allow: true}
                : {allow: false, reason: 'the person stopped the session before it touched the workspace'};
        },
    }),
);
