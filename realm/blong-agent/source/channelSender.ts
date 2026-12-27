import type {IMeta} from '@feasibleone/blong';

import type {IAgentDispatchPort} from './settings.ts';

/**
 * The key a conversation is remembered under: platform, account and conversation, in one string.
 */
export const channelKeyOf = (address: {
    platform: string;
    account?: string;
    conversationId: string;
}): string => `${address.platform}:${address.account ?? ''}:${address.conversationId}`;

/** A conversation address, as the stored `platform:account:conversationId` key encodes it. */
export interface IChannelAddress {
    platform: string;
    account?: string;
    conversationId: string;
}

/** The channel a session run answers in, with the name and workflow binding when known. */
export interface IRunChannel {
    platform?: string;
    account?: string;
    conversationId?: string;
    channelName?: string;
    bindingKind?: string;
    bindingKey?: string;
}

/** Parse a stored `platform:account:conversationId` channel key back into its address. */
export const addressOfChannelKey = (
    channelKey: string | undefined,
): IChannelAddress | undefined => {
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

/**
 * The conversation a stored session row still belongs to.
 *
 * A follow-up run — the page's prompt, a retry, a revive — is handed no channel, while the row it
 * continues carries the one it last spoke in. `channelKey` is that address for every session that
 * wrote into a channel; a chat session also carries it in `ticketId`, which is the column the row
 * predates the key in, so a chat row without a key still resolves (`@@D-1375`).
 */
export const storedChannelAddress = (
    session: Record<string, unknown>,
): IChannelAddress | undefined =>
    addressOfChannelKey(String(session.channelKey ?? '')) ??
    (String(session.source ?? '') === 'chat'
        ? addressOfChannelKey(String(session.ticketId ?? ''))
        : undefined);

const textOf = (value: unknown): string | undefined => {
    const text = typeof value === 'string' ? value.trim() : '';
    return text === '' ? undefined : text;
};

/**
 * The channel a run answers in: what the caller passed, else the session's stored conversation.
 *
 * A resumed native session loses its channel context server when the run is handed no channel
 * (`@@D-1160`), and the model loses the instructions naming the conversation (`@@D-1159`). The
 * stored address restores both (`@@D-1579`); the chat realm is asked for the row beside it so the
 * name and workflow binding the first turn was told survive too. That lookup is best-effort: a
 * deployment without the chat realm still gets the stored address, just without the name and
 * binding.
 */
export async function resolveSessionChannel(
    port: Pick<IAgentDispatchPort, 'dispatch'>,
    session: Record<string, unknown>,
    requested: IRunChannel | undefined,
    $meta: IMeta,
): Promise<IRunChannel | undefined> {
    if (requested?.conversationId) return requested;
    const stored = storedChannelAddress(session);
    if (!stored) return requested;
    let row: Record<string, unknown> | undefined;
    if (port.dispatch) {
        try {
            const found = await port.dispatch(
                {
                    platform: stored.platform,
                    ...(stored.account && {account: stored.account}),
                    conversationId: stored.conversationId,
                },
                {...$meta, method: 'chat.channel.find', mtid: 'request'},
            );
            const value = Array.isArray(found) ? found[0] : found;
            row = (value as {channel?: Record<string, unknown>} | undefined)?.channel;
        } catch {
            // The chat realm is not a child of every deployment: the stored address still stands.
        }
    }
    const channelName =
        textOf(row?.conversationTitle) ??
        textOf(row?.channelName) ??
        textOf(requested?.channelName);
    const bindingKind = textOf(row?.bindingKind) ?? textOf(requested?.bindingKind);
    const bindingKey = textOf(row?.bindingKey) ?? textOf(requested?.bindingKey);
    return {
        platform: stored.platform,
        ...(stored.account && {account: stored.account}),
        conversationId: stored.conversationId,
        ...(channelName && {channelName}),
        ...(bindingKind && {bindingKind}),
        ...(bindingKey && {bindingKey}),
    };
}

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
