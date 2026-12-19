import type {IMeta} from '@feasibleone/blong';

/**
 * The key a conversation is remembered under: platform, account and conversation, in one string.
 */
export const channelKeyOf = (address: {
    platform: string;
    account?: string;
    conversationId: string;
}): string => `${address.platform}:${address.account ?? ''}:${address.conversationId}`;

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
): Promise<void> {
    const platform = String(address.platform ?? '');
    const conversationId = String(address.conversationId ?? '');
    if (!sessionId || !platform || !conversationId) return;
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
