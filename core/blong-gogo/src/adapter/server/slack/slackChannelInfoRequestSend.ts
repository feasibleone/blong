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
 * `conversations.info` answers a channel and its name. The parameters travel as a form rather than a
 * JSON body because this method is one of the few that refuses JSON: a JSON request is answered
 * `ok: false, error: 'invalid_arguments'`, which reads like a bad channel id and is not one — the
 * same call with `application/x-www-form-urlencoded` answers the channel (`@@D-1253`). Other
 * `conversations.*` methods accept both, so the encoding here is about this call and not the family.
 */
/**
 * The request `conversations.info` is called with, pure so a test can read its body (`@@D-1253`).
 *
 * Slack answers a JSON body to this method with `invalid_arguments`, which reads like a bad channel
 * id; the same call as a form answers the channel. Nothing else in the request matters as much, so
 * the body is built here rather than inside the handler, where only a running adapter could see it.
 */
export const slackChannelInfoRequest = (
    token: string,
    params: IChatChannelInfoParams,
    base: string | URL,
) => ({
    url: new URL('conversations.info', base),
    path: 'conversations.info',
    method: 'POST',
    responseType: 'json' as const,
    headers: {
        authorization: `Bearer ${token}`,
    },
    // The one method in this group that will not read a JSON body (`@@D-1253`).
    form: {channel: params.conversationId},
});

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
        return slackChannelInfoRequest(
            // The lib proxy hands a library function back without its signature, so the token and the
            // base arrive untyped here even though both are strings at run time.
            String(token),
            params,
            String(slackBaseGet(this.config?.accounts, params.account, this.config?.url)),
        );
    };
});
