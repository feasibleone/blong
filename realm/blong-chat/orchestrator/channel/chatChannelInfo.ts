import {handler, type IMeta} from '@feasibleone/blong';

/**
 * `chat.channel.info` — a conversation's name, asked of the platform and remembered.
 *
 * A Slack message names its channel by id and nothing else, so a conversation this realm did not
 * create has no title until somebody asks: the agent that answers there writes `#<conversationId>` into its
 * instructions and cannot tell whether the channel is already a plan's, and `plan init` cannot take the
 * plan's name from it. One lookup fills the row in, and every reader after that has the
 * name the person sees (`@@D-1196`).
 *
 * The platform call is the port's; what this adds is the store — a name learned once is not asked for
 * again — and the refusal of a platform that answers `ok: false`, which is a conversation the bot
 * cannot see rather than an error worth failing a message over.
 */
export interface IChatChannelInfoResult {
    conversationId: string;
    channelName?: string;
}

export default handler(
    ({
        handler: {
            slackChannelInfo,
            'db/chatChannelFind': chatChannelFind,
            'db/chatChannelEdit': chatChannelEdit,
        },
    }) => ({
        async chatChannelInfo(
            params: {platform?: string; account?: string; conversationId: string},
            $meta: IMeta,
        ): Promise<IChatChannelInfoResult> {
            const platform = params.platform ?? 'slack';
            // Only Slack has a name to look up: a platform with no such call has no nameless rows to
            // repair either.
            if (platform !== 'slack') return {conversationId: params.conversationId};
            const answer = (await slackChannelInfo(
                {account: params.account, conversationId: params.conversationId},
                $meta,
            )) as {ok?: boolean; channel?: {name?: unknown}; error?: unknown} | undefined;
            const channelName = String(answer?.channel?.name ?? '').trim();
            if (answer?.ok === false || channelName === '') {
                // The name is optional, so the message is still answered; the refusal is reported
                // because it is otherwise invisible and leaves the session titled `#<id>`. A token
                // missing `channels:read` answers `missing_scope` here (`@@D-1196`).
                if (answer?.ok === false)
                    this.signal?.chatChannelNameUnavailable?.({
                        platform,
                        account: params.account ?? '',
                        conversationId: params.conversationId,
                        error: String(answer.error ?? 'no name'),
                    });
                return {conversationId: params.conversationId};
            }
            // A row that already exists says the name from now on; a conversation nobody has stored
            // yet keeps it in the answer only, because storing a row is the consumer's decision
            // (`@@D-725`).
            const found = (await chatChannelFind(
                {
                    platform,
                    account: params.account ?? '',
                    conversationId: params.conversationId,
                },
                $meta,
            )) as {channel?: {channelId?: string; conversationTitle?: string}};
            const channelId = found.channel?.channelId;
            if (channelId && found.channel?.conversationTitle !== channelName) {
                await chatChannelEdit({channelId, patch: {conversationTitle: channelName}}, $meta);
            }
            return {conversationId: params.conversationId, channelName};
        },
    }),
);
