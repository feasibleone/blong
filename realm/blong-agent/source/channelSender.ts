import type {IMeta} from '@feasibleone/blong';

/**
 * The key a conversation is remembered under: platform, account and conversation, in one string.
 */
export const channelKeyOf = (address: {
    platform: string;
    account?: string;
    conversationId: string;
}): string => `${address.platform}:${address.account ?? ''}:${address.conversationId}`;

/** The conversation a deployment keeps for questions that have no plan channel (`@@D-823`). */
export interface IQuestionFallback {
    platform?: string;
    account?: string;
    conversationId?: string;
}

/** Whether an address is the deployment's question fallback (`@@D-1546`). */
export const isFallbackAddress = (
    address: {platform?: string; account?: string; conversationId?: string},
    fallback: IQuestionFallback | undefined,
): boolean => {
    const conversationId = String(fallback?.conversationId ?? '').trim();
    if (conversationId === '') return false;
    if (String(address.conversationId ?? '').trim() !== conversationId) return false;
    const platform = String(fallback?.platform ?? '').trim();
    if (platform !== '' && String(address.platform ?? '').trim() !== platform) return false;
    const account = String(fallback?.account ?? '').trim();
    if (account !== '' && String(address.account ?? '').trim() !== account) return false;
    return true;
};

/** Whether a stored channel key names the question fallback. */
export const channelKeyIsFallback = (
    channelKey: string,
    fallback: IQuestionFallback | undefined,
): boolean => {
    if (!fallback?.conversationId) return false;
    const first = channelKey.indexOf(':');
    const last = channelKey.lastIndexOf(':');
    if (first < 0 || last <= first) return false;
    return isFallbackAddress(
        {
            platform: channelKey.slice(0, first),
            account: channelKey.slice(first + 1, last),
            conversationId: channelKey.slice(last + 1),
        },
        fallback,
    );
};

/** The session edit shape the sender stamp uses. */
export type AgentSessionEdit = (
    params: {
        sessionId: string;
        patch: {channelKey?: string | null; channelSentAt?: string | null};
    },
    $meta: IMeta,
) => unknown;

/**
 * Record that a session last spoke in a channel, so an inbound message continues it (`@@D-1375`).
 *
 * Best-effort: the message has already been delivered, so a failed stamp is logged and swallowed.
 */
export async function recordChannelSender(
    agentSessionEdit: AgentSessionEdit,
    sessionId: string | undefined,
    address: {platform?: string; account?: string; conversationId?: string},
    $meta: IMeta,
    warn?: (entry: unknown) => void,
    fallback?: IQuestionFallback,
): Promise<void> {
    const platform = String(address.platform ?? '');
    const conversationId = String(address.conversationId ?? '');
    if (!sessionId || !platform || !conversationId) return;
    if (isFallbackAddress(address, fallback)) return;
    const channelKey = channelKeyOf({
        platform,
        ...(address.account !== undefined && {account: address.account}),
        conversationId,
    });
    try {
        await agentSessionEdit(
            {sessionId, patch: {channelKey, channelSentAt: new Date().toISOString()}},
            $meta,
        );
    } catch (error) {
        warn?.({
            message: 'the session could not stamp its last channel send',
            sessionId,
            channelKey,
            error: error instanceof Error ? error.message : String(error),
        });
    }
}
