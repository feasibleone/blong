import {handler} from '@feasibleone/blong';

/**
 * `github.issue.receive` — what a pull compares against the baseline (`@@T-871`).
 *
 * An issue is read into the fields the merge knows: its title and body are the ticket's, its labels
 * are the tags, its assignees are the external identities, and its state (`open`/`closed`) is the
 * external state a closed issue maps from. Nothing here is written to a ticket — the merge decides
 * which side wins — so the conversion is the whole of what the pull needs from the payload.
 */
export interface IGithubIssueReceiveParams {
    issue: {
        number?: unknown;
        title?: unknown;
        body?: unknown;
        state?: unknown;
        updated_at?: unknown;
        html_url?: unknown;
        user?: {login?: unknown} | null;
        labels?: Array<string | {name?: unknown}>;
        assignees?: Array<{login?: unknown}> | null;
        assignee?: {login?: unknown} | null;
    };
}

export interface IGithubIssueFields {
    issueNumber: number;
    ticketTitle: string;
    ticketDescription: string;
    externalState: string;
    externalUpdatedAt?: string;
    /** Where the issue lives, for a ticket that names its mirror. */
    externalUrl?: string;
    /** Who opened it on the other side, when the payload names them. */
    authorLogin?: string;
    labels: string[];
    assignees: string[];
}

export default handler(() => ({
    async githubIssueReceive(
        params: IGithubIssueReceiveParams,
        _meta: unknown,
    ): Promise<IGithubIssueFields> {
        const issue = params.issue;
        const labels = (issue.labels ?? [])
            .map(label => (typeof label === 'string' ? label : String(label?.name ?? '')))
            .filter(Boolean);
        const assignees = (issue.assignees ?? [])
            .map(assignee => String(assignee?.login ?? ''))
            .concat(issue.assignee?.login ? [String(issue.assignee.login)] : [])
            .filter((login, index, all) => Boolean(login) && all.indexOf(login) === index);
        return {
            issueNumber: Number(issue.number ?? 0),
            ticketTitle: String(issue.title ?? ''),
            ticketDescription: String(issue.body ?? ''),
            externalState: String(issue.state ?? ''),
            ...(issue.updated_at !== undefined && {externalUpdatedAt: String(issue.updated_at)}),
            ...(issue.html_url !== undefined && {externalUrl: String(issue.html_url)}),
            ...(issue.user?.login !== undefined && {authorLogin: String(issue.user.login)}),
            labels,
            assignees,
        };
    },
}));
