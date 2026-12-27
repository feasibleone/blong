import type {IMeta} from '@feasibleone/blong';
import {chatChannelTitle} from '@feasibleone/blong/chat';

import {isFallbackAddress} from './channelSender.ts';
import {agentSettings, type IAgentDispatchPort, type IAgentDispatchSettings} from './settings.ts';

/**
 * `source/channelTitle.ts` — keep a ticket or plan channel's readable title in step with the work
 * (`@@D-1545`).
 *
 * The title is composed by the shared `chatChannelTitle` helper, so the plan tooling, the chat realm
 * and this realm cannot drift apart. Every update is best-effort: a channel that refuses the purpose
 * is warned about and never blocks the work.
 */
export interface IChannelTitleUpdate {
    title: string;
    ticketState?: string;
    sessionStatus?: string;
    channel?: {platform?: string; account?: string; conversationId?: string};
    /** The session's stored channel key, when the caller did not carry an address. */
    channelKey?: string;
}

/** Parse a stored `platform:account:conversationId` channel key back into its address. */
export const addressOfChannelKey = (
    channelKey: string | undefined,
): {platform: string; account?: string; conversationId: string} | undefined => {
    const key = String(channelKey ?? '');
    const first = key.indexOf(':');
    const last = key.lastIndexOf(':');
    if (first <= 0 || last <= first) return undefined;
    const platform = key.slice(0, first);
    const account = key.slice(first + 1, last);
    const conversationId = key.slice(last + 1);
    if (!platform || !conversationId) return undefined;
    return {
        platform,
        ...(account !== '' && {account}),
        conversationId,
    };
};

/** Update a channel's title, skipping the question fallback and never throwing. */
export async function updateChannelTitle(
    port: IAgentDispatchPort,
    settings: IAgentDispatchSettings | undefined,
    $meta: IMeta,
    input: IChannelTitleUpdate,
): Promise<boolean> {
    if (!port.dispatch) return false;
    const resolved = agentSettings(settings);
    const method = String(resolved.channelTitleMethod ?? '').trim();
    if (method === '') return false;
    const address = input.channel?.conversationId
        ? input.channel
        : addressOfChannelKey(input.channelKey);
    const conversationId = String(address?.conversationId ?? '').trim();
    if (conversationId === '') return false;
    const platform = String(address?.platform ?? resolved.questionFallback.platform ?? 'slack');
    const account = address?.account ?? resolved.questionFallback.account;
    if (isFallbackAddress({platform, account, conversationId}, resolved.questionFallback)) {
        return false;
    }
    const title = String(input.title ?? '').trim() || 'the ticket';
    const purpose = chatChannelTitle({
        title,
        ...(input.ticketState && {ticketState: input.ticketState}),
        ...(input.sessionStatus && {sessionStatus: input.sessionStatus}),
    });
    try {
        await port.dispatch(
            {
                platform,
                ...(account && {account}),
                conversationId,
                purpose,
            },
            {...$meta, method, mtid: 'request'},
        );
        return true;
    } catch (error) {
        port.log?.warn?.({
            message: 'the channel title could not be updated',
            conversationId,
            purpose,
            error: error instanceof Error ? error.message : String(error),
        });
        return false;
    }
}
