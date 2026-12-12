import type {IChatAccountMap, IChatChannelInfoParams} from '@feasibleone/blong/types';
import {handler} from '@feasibleone/blong/types';

/**
 * `slack.channel.info` — the name of a conversation a message only pointed at.
 *
 * A Slack message event carries the channel's id and not its name, so a conversation this realm did
 * not create arrives nameless: the row is written from the first message, and every reader after
 * that — an agent naming the channel it answers in, `plan init` deciding whether the channel already
 * is a plan's — sees `#<conversationId>` where the person sees a name (`@@D-1196`).
 *
 * `conversations.info` answers a channel and its name. Asked with the id in the body rather than the
 * query so the request is the same shape as the topic's: the port carries a descriptor, and one that
 * needs its parameters in the query is a second shape for one lookup.
 */
export default handler(({lib: {error, slackTokenGet, slackBaseGet}}) => {
    const errors = error({
        'slack.channelAccountMissing': {
            message: 'No Slack account {account} is configured',
            statusCode: 404,
        },
    });

    return function slackChannelInfoRequestSend(
        this: {config?: {accounts?: IChatAccountMap; url?: string}},
        params: IChatChannelInfoParams,
    ) {
        const token = slackTokenGet(this.config?.accounts, params.account);
        if (!token) {
            throw errors['slack.channelAccountMissing']({
                params: {account: params.account ?? ''},
            });
        }
        return {
            url: new URL(
                'conversations.info',
                slackBaseGet(this.config?.accounts, params.account, this.config?.url),
            ),
            path: 'conversations.info',
            method: 'POST',
            responseType: 'json',
            headers: {
                authorization: `Bearer ${token}`,
                'content-type': 'application/json; charset=utf-8',
            },
            json: {channel: params.conversationId},
        };
    };
});
