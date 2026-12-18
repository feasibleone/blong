import {handler, type IMeta} from '@feasibleone/blong';

import {chatHostTag} from '../worker/workerPool.ts';
import {chatQueueTurnJSON, type IChatQueueChannel} from './chatQueue.ts';

/**
 * `agent.chat.enqueue` — put a chat turn on the ticket-backed queue (`@@D-1343`).
 *
 * The queue is the ticket table so an operator can see the work waiting on the
 * board, but a chat turn is not an issue: the ticket is created with an explicit
 * `mirrorId: null`, so the deployment's default mirror never turns a queued
 * Slack message into a GitHub issue. A persona or existing session that pins a
 * worker also gets a `chat-host:<account>` tag, which the ticket pool's
 * host-tag filter reads when a worker asks for the next chat ticket.
 */
export interface IAgentChatEnqueueParams {
    prompt: string;
    channel: IChatQueueChannel;
    personaKey?: string;
    personaId?: string;
    sessionId?: string;
    senderName?: string;
    /** The worker account this turn is pinned to; omitted for the shared pool. */
    account?: string;
    title?: string;
}

export interface IAgentChatEnqueueResult {
    queued: boolean;
    ticketId?: string;
    reason?: string;
}

const titleOf = (text: string, params: IAgentChatEnqueueParams): string => {
    const firstLine = text.split(/\r?\n/)[0]?.trim() ?? '';
    return (
        params.title?.trim() ||
        params.channel.channelName?.trim() ||
        firstLine ||
        `#${params.channel.conversationId}`
    ).slice(0, 240);
};

export default handler(({handler: {taskTicketAdd}}) => ({
    async agentChatEnqueue(
        params: IAgentChatEnqueueParams,
        $meta: IMeta,
    ): Promise<IAgentChatEnqueueResult> {
        const prompt = String(params?.prompt ?? '').trim();
        if (!prompt) return {queued: false, reason: 'empty prompt'};
        const account = String(params.account ?? '').trim();
        const stored = (await taskTicketAdd(
            {
                ticket: {
                    ticketTitle: titleOf(prompt, params),
                    ticketDescription: prompt,
                    ticketTypeId: 'chat',
                    workflowId: 'plan',
                    stateId: 'todo',
                    mirrorId: null,
                    platformName: params.channel.platform,
                    ...(params.channel.account && {accountAlias: params.channel.account}),
                    ...(params.channel.conversationId && {
                        conversationId: params.channel.conversationId,
                    }),
                    externalJSON: chatQueueTurnJSON({
                        ...(params.personaKey && {personaKey: params.personaKey}),
                        ...(params.personaId && {personaId: params.personaId}),
                        ...(params.sessionId && {sessionId: params.sessionId}),
                        ...(params.senderName && {senderName: params.senderName}),
                        channel: params.channel,
                    }),
                },
                ...(account && {tag: [{tagName: chatHostTag(account)}]}),
            },
            $meta,
        )) as {ticket?: Record<string, unknown>};
        const rawId = stored?.ticket?.ticketId;
        const ticketId =
            rawId === undefined || rawId === null || rawId === '' ? undefined : String(rawId);
        return {queued: true, ...(ticketId && {ticketId})};
    },
}));
