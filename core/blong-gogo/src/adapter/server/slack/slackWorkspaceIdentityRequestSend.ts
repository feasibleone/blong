import type {IChatAccountMap} from '@feasibleone/blong/types';
import {handler} from '@feasibleone/blong/types';

/**
 * `slack.workspace.identity` — which workspace an account's token belongs to (`@@D-1252`).
 *
 * A channel link has to name the workspace or a reader signed in to several lands in whichever one
 * their client used last; Slack answers that with `auth.test`, which names the team by id, by name
 * and by address. Asked of the platform rather than configured, because the name an account row
 * carries is this repository's own record key and not the workspace's Slack name — the two are not
 * the same string, and a link built from the record opens nothing.
 *
 * `auth.test` takes no parameters, so the request has no body: the token alone is the question.
 */
export const slackWorkspaceIdentityRequest = (token: string, base: string | URL) => ({
    url: new URL('auth.test', base),
    path: 'auth.test',
    method: 'POST',
    responseType: 'json' as const,
    headers: {
        authorization: `Bearer ${token}`,
    },
});

export default handler(({lib: {error, slackTokenGet, slackBaseGet}}) => {
    const errors = error({
        'slack.channelAccountMissing': {
            message: 'No Slack account {account} is configured',
            statusCode: 404,
        },
    });

    return function slackWorkspaceIdentityRequestSend(
        this: {config?: {accounts?: IChatAccountMap; url?: string}},
        params: {account?: string},
    ) {
        const token = slackTokenGet(this.config?.accounts, params.account);
        if (!token) {
            throw errors['slack.channelAccountMissing']({
                params: {account: params.account ?? ''},
            });
        }
        return slackWorkspaceIdentityRequest(
            // The lib proxy hands a library function back without its signature, so the token and the
            // base arrive untyped here even though both are strings at run time.
            String(token),
            String(slackBaseGet(this.config?.accounts, params.account, this.config?.url)),
        );
    };
});
