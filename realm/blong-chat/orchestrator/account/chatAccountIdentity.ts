import {handler, type IMeta} from '@feasibleone/blong';
import type {IChatAccountIdentity} from '@feasibleone/blong/types';

/**
 * `chat.account.identity` — which Slack workspace this account's token belongs to (`@@D-1252`).
 *
 * A conversation link has to name the workspace, and the only authority for that name is the
 * platform: the account row's `workspace` is this realm's own record key (`feasible`), while Slack
 * calls the workspace `feasibleone` and gives it a team id — and a link built from the record key
 * opens nothing. So the answer is asked of Slack and remembered per process: a token belongs to one
 * workspace for as long as it lives, and a workspace does not move.
 *
 * The port call is the adapter's, which holds the token; this handler never sees it. An account that
 * names no alias is the process's only one, which is how a single-bot deployment says it.
 */
const identities = new Map<string, IChatAccountIdentity>();

export interface IChatAccountIdentityParams {
    accountAlias?: string;
}

export default handler(({handler: {slackWorkspaceIdentity}}) => ({
    async chatAccountIdentity(
        params: IChatAccountIdentityParams,
        $meta: IMeta,
    ): Promise<{identity: IChatAccountIdentity}> {
        const accountAlias = params.accountAlias?.trim() || undefined;
        const key = accountAlias ?? '';
        const known = identities.get(key);
        if (known) return {identity: known};
        const answer = (await slackWorkspaceIdentity(
            accountAlias === undefined ? {} : {account: accountAlias},
            $meta,
        )) as {team_id?: unknown; team?: unknown; url?: unknown} | undefined;
        const text = (value: unknown): string | undefined => {
            const named = typeof value === 'string' ? value.trim() : '';
            return named === '' ? undefined : named;
        };
        const identity: IChatAccountIdentity = {
            ...(text(answer?.team_id) && {teamId: text(answer?.team_id) as string}),
            ...(text(answer?.team) && {team: text(answer?.team) as string}),
            ...(text(answer?.url) && {url: text(answer?.url) as string}),
        };
        identities.set(key, identity);
        return {identity};
    },
}));
