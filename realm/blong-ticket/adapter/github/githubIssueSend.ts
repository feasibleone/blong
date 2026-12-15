import {handler} from '@feasibleone/blong';

/**
 * `github.issue.send` — what the mirror asks GitHub to hold (`@@T-871`).
 *
 * One ticket becomes one issue: the title and the description are the issue's, the tags are its
 * labels and the external assignee logins are its assignees. A ticket has no owner or repository of
 * its own — the mirror row names them in `mirrorScope` — so the conversion reads that and nothing
 * else. It is a conversion rather than a call: a push decides *whether* to create or edit, and this
 * file only says what the payload is.
 */
export interface IGithubIssueSendParams {
    ticket: {
        ticketTitle?: unknown;
        ticketDescription?: unknown;
    };
    tag?: Array<{tagName?: unknown}>;
    assignee?: Array<{externalAssigneeId?: unknown; assigneeName?: unknown}>;
    /** The mirror row a ticket carries; its scope is `<owner>/<repo>`. */
    mirror?: {mirrorScope?: unknown; mirrorConfigJSON?: unknown} | null;
}

export interface IGithubIssuePayload {
    owner: string;
    repo: string;
    title: string;
    body: string;
    labels: string[];
    assignees: string[];
}

const scopeOf = (mirror: IGithubIssueSendParams['mirror']): {owner: string; repo: string} => {
    const scope = String(mirror?.mirrorScope ?? '');
    const [owner, repo] = scope.split('/');
    return {owner: owner ?? '', repo: repo ?? ''};
};

export default handler(() => ({
    async githubIssueSend(
        params: IGithubIssueSendParams,
        _meta: unknown,
    ): Promise<IGithubIssuePayload> {
        const {owner, repo} = scopeOf(params.mirror);
        const labels = (params.tag ?? [])
            .map(tag => (tag?.tagName === undefined ? '' : String(tag.tagName)))
            .filter(Boolean);
        // Only an external identity is a GitHub login. A local assignee row has a null
        // `externalAssigneeId`, and `String(null)` is the login `"null"` — GitHub refuses it with
        // a 422 on the `assignees` field. Absent, null and empty all mean nobody to assign.
        const assignees = (params.assignee ?? [])
            .map(assignee => String(assignee?.externalAssigneeId ?? ''))
            .filter(Boolean);
        return {
            owner,
            repo,
            title: String(params.ticket?.ticketTitle ?? ''),
            body: String(params.ticket?.ticketDescription ?? ''),
            labels,
            assignees,
        };
    },
}));
