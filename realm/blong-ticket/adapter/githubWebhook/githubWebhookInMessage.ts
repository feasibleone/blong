import {handler, type IMeta} from '@feasibleone/blong';

import {mirrorTagOf} from '../../mirrorTag.ts';

/**
 * `githubWebhook.in.message` — which ticket a delivery is about (`@@T-875`).
 *
 * `issues` and `issue_comment` are the subscribed events; anything else (a `ping`, a push) is
 * understood and answered without work, which is how a hook is saved without failing its first
 * delivery. The repository and the issue number are the ticket's `externalId` side, so the delivery
 * is reduced to the mirror, the coordinates and GitHub's action, and the destination —
 * `ticket.sync.receive` — decides whether that means a pull, an import or a removal.
 *
 * A delivery caused by this realm's own push changes nothing. Two tests recognise it, and the first
 * is the one that does not depend on who pushed (`@@D-1086`): the payload reports the issue
 * revision, and the push stored the revision it wrote as `externalUpdatedAt`, so an equal pair is
 * this realm's write coming back. The second is `selfLogin` — the account the token belongs to —
 * which is only a fallback for a delivery that carries no usable revision, and it is off when the
 * setting is empty, because the same account is what a person uses to edit a ticket on GitHub and
 * those edits must come back.
 *
 * An issue no ticket names is forwarded only when the delivery's own labels include the mirror's
 * sync tag, or when the action is a deletion (a delete is ours to follow even when the payload's
 * labels are not the ones we expect). Anything else in the repository belongs to somebody else's
 * workflow, and forwarding it would cost a read per event to learn what the payload already said
 * (`@@D-1102`).
 */
interface IInboundRequest {
    headers: Record<string, unknown>;
    body?: unknown;
}

interface IGithubDelivery {
    action?: string;
    repository?: {full_name?: string};
    issue?: {
        number?: number;
        updated_at?: string;
        labels?: Array<string | {name?: unknown}>;
    };
    sender?: {login?: string};
}

/** What the destination is handed: one delivery, reduced to what changes a ticket. */
export interface IGithubDeliveryParams {
    mirrorId: string;
    owner: string;
    repo: string;
    issueNumber: number;
    action?: string;
}

/**
 * Two clocks, one instant.
 *
 * A row keeps the revision in the database's own form (`YYYY-MM-DD HH:mm:ss`, UTC, written by
 * `sqlDateTime`); a delivery carries GitHub's ISO form. Seconds are the coarsest of the two, so a
 * match is equality to the second.
 */
const instantOf = (value: unknown): number | undefined => {
    if (value === undefined || value === null || value === '') return undefined;
    const text = value instanceof Date ? value.toISOString() : String(value);
    const utc = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text)
        ? `${text.replace(' ', 'T')}Z`
        : text;
    const milliseconds = Date.parse(utc);
    return Number.isNaN(milliseconds) ? undefined : Math.floor(milliseconds / 1000);
};

/** Whether a delivery reports the revision the realm's own push last wrote. */
const isOwnRevision = (delivered: unknown, stored: unknown): boolean => {
    const revision = instantOf(delivered);
    return revision !== undefined && revision === instantOf(stored);
};

/** The issue's labels as plain names — a delivery answers strings or `{name}` objects. */
const labelsOf = (labels: Array<string | {name?: unknown}> | undefined): string[] =>
    (labels ?? [])
        .map(label => (typeof label === 'string' ? label : String(label?.name ?? '')))
        .filter(Boolean);

export default handler(({handler: {ticketMirrorFind, ticketTicketFind}}) => ({
    async githubWebhookInMessage(
        this: {config?: {selfLogin?: string}},
        request: IInboundRequest,
        $meta: IMeta,
    ): Promise<IGithubDeliveryParams | false> {
        const event = String(request.headers['x-github-event'] ?? '');
        if (event !== 'issues' && event !== 'issue_comment') return false;
        const body = (request.body ?? {}) as IGithubDelivery;
        const self = String(this.config?.selfLogin ?? '');
        if (self && String(body.sender?.login ?? '') === self) return false;
        const fullName = String(body.repository?.full_name ?? '');
        const number = body.issue?.number;
        if (!fullName || number === undefined) return false;
        const [owner, repo] = fullName.split('/');
        const {mirrors} = (await ticketMirrorFind({limit: 50}, $meta)) as {
            mirrors: Array<Record<string, unknown>>;
        };
        const mirror = mirrors.find(item => String(item.mirrorScope ?? '') === fullName);
        if (!mirror) return false;
        const action = body.action === undefined ? undefined : String(body.action);
        const tickets = (await ticketTicketFind(
            {
                paging: {pageSize: 1, pageNumber: 1},
                filterBy: {mirrorId: String(mirror.mirrorId), externalId: String(number)},
            },
            $meta,
        )) as Array<Record<string, unknown>>;
        const ticket = tickets[0];
        if (ticket && isOwnRevision(body.issue?.updated_at, ticket.externalUpdatedAt)) return false;
        if (
            !ticket &&
            action !== 'deleted' &&
            !labelsOf(body.issue?.labels).includes(mirrorTagOf(mirror))
        )
            return false;
        return {
            mirrorId: String(mirror.mirrorId),
            owner: owner ?? '',
            repo: repo ?? '',
            issueNumber: Number(number),
            ...(action && {action}),
        };
    },
}));
