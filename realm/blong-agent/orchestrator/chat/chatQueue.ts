import {library} from '@feasibleone/blong';

/**
 * The data a queued chat turn carries in its ticket's `externalJSON` (`@@D-1343`).
 *
 * The ticket columns already hold the ticket title, the prompt and the channel
 * identifiers a person filtering the board expects to see. What they cannot hold
 * is the persona that was chosen for the conversation, the session the turn
 * belongs to, and the binding the channel carried; storing that beside the
 * prompt is what lets the worker that eventually claims the ticket answer as the
 * same persona in the same conversation.
 */
export interface IChatQueueChannel {
    platform: string;
    account?: string;
    conversationId: string;
    channelName?: string;
    bindingKind?: string;
    bindingKey?: string;
    bindingParams?: string;
}

export interface IChatQueueTurn {
    personaKey?: string;
    personaId?: string;
    sessionId?: string;
    senderName?: string;
    channel: IChatQueueChannel;
}

const stringOf = (value: unknown): string | undefined => {
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
};

/** Read and sanity-check one queued chat turn from a ticket's `externalJSON`. */
export const chatQueueTurnOf = (externalJSON: unknown): IChatQueueTurn | undefined => {
    let parsed: unknown = externalJSON;
    if (typeof parsed === 'string') {
        try {
            parsed = JSON.parse(parsed);
        } catch {
            return undefined;
        }
    }
    if (!parsed || typeof parsed !== 'object') return undefined;
    const chat = (parsed as {chat?: unknown}).chat;
    if (!chat || typeof chat !== 'object') return undefined;
    const raw = chat as Record<string, unknown>;
    const rawChannel =
        raw.channel && typeof raw.channel === 'object'
            ? (raw.channel as Record<string, unknown>)
            : {};
    const platform = stringOf(rawChannel.platform);
    const conversationId = stringOf(rawChannel.conversationId);
    if (!platform || !conversationId) return undefined;
    return {
        ...(stringOf(raw.personaKey) && {personaKey: stringOf(raw.personaKey)}),
        ...(stringOf(raw.personaId) && {personaId: stringOf(raw.personaId)}),
        ...(stringOf(raw.sessionId) && {sessionId: stringOf(raw.sessionId)}),
        ...(stringOf(raw.senderName) && {senderName: stringOf(raw.senderName)}),
        channel: {
            platform,
            conversationId,
            ...(stringOf(rawChannel.account) && {account: stringOf(rawChannel.account)}),
            ...(stringOf(rawChannel.channelName) && {channelName: stringOf(rawChannel.channelName)}),
            ...(stringOf(rawChannel.bindingKind) && {bindingKind: stringOf(rawChannel.bindingKind)}),
            ...(stringOf(rawChannel.bindingKey) && {bindingKey: stringOf(rawChannel.bindingKey)}),
            ...(stringOf(rawChannel.bindingParams) && {
                bindingParams: stringOf(rawChannel.bindingParams),
            }),
        },
    };
};

/** Serialize one queued chat turn for a ticket row. */
export const chatQueueTurnJSON = (turn: IChatQueueTurn): string => JSON.stringify({chat: turn});

/** The group's library export; the named functions stay plain imports for the handlers. */
export default library(() => ({chatQueueTurnOf, chatQueueTurnJSON}));
