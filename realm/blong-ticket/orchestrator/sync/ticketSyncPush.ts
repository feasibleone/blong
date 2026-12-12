import {handler, type IMeta} from '@feasibleone/blong';
import {sqlDateTime} from '@feasibleone/blong-lib';

import {mirrorLabels, mirrorTagOf} from '../../mirrorTag.ts';
import {issueStateOf, statusNameOf} from '../../stateStatus.ts';

/**
 * `ticket.sync.push` — make the mirror hold what the ticket says (`@@T-872` `@@T-873`).
 *
 * A ticket names a mirror row; the row says whether it is on and which repository its issues live
 * in, and the adapter's own activation holds the token. A ticket without a mirror is local and
 * nothing leaves the realm. With one, one push is one exchange:
 *
 *  - no `externalId` yet → the issue is created, and the identity, the baseline and the state are
 *    stored;
 *  - `externalId` set → only the fields that differ from the baseline are sent (a value the pull has
 *    just applied is not echoed back), each unsynced comment event is posted once, the state label
 *    follows the workflow, and `done`/`failed` closes the issue.
 *
 * Every issue this pushes carries the mirror's sync tag — the label that says the issue belongs to
 * this realm, which is also what makes an issue created on the other side importable (`@@D-1102`).
 *
 * Whatever the exchange produced is written to the sync columns rather than thrown, because a mirror
 * that is down must not cost a ticket that was created successfully (`@@D-1072`). The handler is the
 * subject's own: the shared subject orchestrator forwards `ticket.sync.push` here (`@@D-1080`).
 */
export interface ITicketSyncPushParams {
    ticketId: string;
}

interface ISyncBaseline {
    ticketTitle?: string;
    ticketDescription?: string;
    labels?: string[];
    assignees?: string[];
    /** The status name the last exchange left on the issue — what says the state has not moved. */
    status?: string;
}

const failureOf = (error: unknown): string => {
    const first = Array.isArray(error) ? error[0] : error;
    const failure = first as {type?: string; code?: string; message?: string} | undefined;
    return String(failure?.type ?? failure?.code ?? failure?.message ?? 'unknown');
};

const iso = (value: unknown): string | undefined => {
    if (value === undefined || value === null || value === '') return undefined;
    const date = new Date(String(value));
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
};

const baselineOf = (value: unknown): ISyncBaseline => {
    if (!value) return {};
    if (typeof value === 'object') return value as ISyncBaseline;
    try {
        return JSON.parse(String(value)) as ISyncBaseline;
    } catch {
        return {};
    }
};

const same = (left: unknown, right: unknown): boolean =>
    JSON.stringify(left ?? null) === JSON.stringify(right ?? null);

/** `done` and `failed` are a closed issue; anything else is open, as the table pairs them. */
const externalStateOf = (stateId: string): 'open' | 'closed' => issueStateOf(stateId) ?? 'open';

export default handler(
    ({
        handler: {
            'db/ticketTicketGet': ticketTicketGet,
            'db/ticketMirrorGet': ticketMirrorGet,
            'db/ticketEventFind': ticketEventFind,
            'db/ticketEventSync': ticketEventSync,
            'db/ticketSyncRecord': ticketSyncRecord,
            githubIssueSend,
            githubIssueAdd,
            githubIssueEdit,
            githubIssueGet,
            githubIssueCommentAdd,
        },
    }) => {
        /**
         * Write the failure once, and answer it rather than throwing.
         *
         * `syncAttempts` is counted by the database so two failures in a row are two, and the reason
         * is the declared identifier the call failed with — a person reading the ticket sees
         * `github.unauthorized` rather than a sentence the realm invented.
         */
        const recordFailure = async (
            ticketId: string,
            mirrorId: string,
            reason: string,
            $meta: IMeta,
        ): Promise<{ticket?: Record<string, unknown>; pushed: boolean; reason: string}> => {
            const recorded = (await ticketSyncRecord(
                {
                    ticketId,
                    patch: {mirrorId, syncState: 'failed', syncError: reason},
                    attempt: true,
                },
                $meta,
            )) as {ticket: Record<string, unknown>};
            return {ticket: recorded.ticket, pushed: false, reason};
        };

        /**
         * The ticket after a successful exchange: the identity it learned, the baseline it now
         * matches, and when.
         *
         * `issue` is the answer the mirror gave, and it is absent when the exchange changed nothing
         * on the other side: the revision then stays the stored one rather than being replaced by a
         * local clock the next delivery could never match (`@@D-1100`).
         */
        async function pushedAnswer(
            ticketId: string,
            mirrorId: string,
            issue: Record<string, unknown> | undefined,
            desired: ISyncBaseline,
            $meta: IMeta,
        ): Promise<{ticket: Record<string, unknown>; pushed: boolean}> {
            const now = sqlDateTime(new Date().toISOString())!;
            const revision = iso(issue?.updated_at);
            const recorded = (await ticketSyncRecord(
                {
                    ticketId,
                    patch: {
                        mirrorId,
                        ...(issue && {
                            externalId: String(issue.number ?? ''),
                            externalUrl: issue.html_url ? String(issue.html_url) : null,
                            externalState: issue.state ? String(issue.state) : 'open',
                            externalJSON: JSON.stringify(issue),
                            ...(revision && {externalUpdatedAt: sqlDateTime(revision)}),
                        }),
                        syncBaselineJSON: JSON.stringify(desired),
                        syncedAt: now,
                        syncState: 'synced',
                        syncError: null,
                    },
                },
                $meta,
            )) as {ticket: Record<string, unknown>};
            return {ticket: recorded.ticket, pushed: true};
        }

        return {
            async ticketSyncPush(
                params: ITicketSyncPushParams,
                $meta: IMeta,
            ): Promise<{
                ticket?: Record<string, unknown>;
                pushed: boolean;
                reason?: string;
            }> {
                const {ticket, tag, assignee} = (await ticketTicketGet(
                    {ticketId: params.ticketId},
                    $meta,
                )) as {
                    ticket: Record<string, unknown>;
                    tag?: Array<Record<string, unknown>>;
                    assignee?: Array<Record<string, unknown>>;
                };
                const mirrorId = ticket.mirrorId ? String(ticket.mirrorId) : '';
                if (!mirrorId) return {ticket, pushed: false, reason: 'no-mirror'};

                let mirror: Record<string, unknown>;
                try {
                    mirror = (
                        (await ticketMirrorGet({mirrorId}, $meta)) as {
                            mirror: Record<string, unknown>;
                        }
                    ).mirror;
                } catch (error) {
                    return recordFailure(params.ticketId, mirrorId, failureOf(error), $meta);
                }
                if (!mirror.mirrorEnabled) {
                    // Disabled is a deployment's decision, not a failure: the ticket stays local and
                    // its mirror is named, so a later push knows where it was going.
                    return {ticket, pushed: false, reason: 'mirror-disabled'};
                }

                try {
                    const payload = (await githubIssueSend(
                        {ticket, tag: tag ?? [], assignee: assignee ?? [], mirror},
                        $meta,
                    )) as {
                        owner: string;
                        repo: string;
                        title: string;
                        body: string;
                        labels: string[];
                        assignees: string[];
                    };
                    // The status is the state, said in GitHub's vocabulary: the issue's own field
                    // rather than a `status:` label, which the pull still reads only for an issue
                    // an older push wrote (`@@D-1109`). The mirror's sync tag rides on every issue,
                    // which is also the mark a delivery on the other side must carry to be imported
                    // (`@@D-1102`).
                    const stateId = String(ticket.stateId ?? '');
                    const syncTag = mirrorTagOf(mirror);
                    const labels = mirrorLabels(payload.labels, syncTag);
                    const status = statusNameOf(stateId);
                    const desired = {
                        ticketTitle: payload.title,
                        ticketDescription: payload.body,
                        labels,
                        assignees: payload.assignees,
                        ...(status && {status}),
                    };

                    if (!ticket.externalId) {
                        const issue = (await githubIssueAdd(
                            {...payload, labels, ...(status && {status})},
                            $meta,
                        )) as Record<string, unknown>;
                        return pushedAnswer(params.ticketId, mirrorId, issue, desired, $meta);
                    }

                    // The update path: what the baseline does not already hold is what this side
                    // changed, and only that is sent.
                    const baseline = baselineOf(ticket.syncBaselineJSON);
                    const issueNumber = Number(ticket.externalId);
                    const changing: Record<string, unknown> = {
                        owner: payload.owner,
                        repo: payload.repo,
                        issueNumber,
                    };
                    if (!same(desired.ticketTitle, baseline.ticketTitle))
                        changing.title = desired.ticketTitle;
                    if (!same(desired.ticketDescription, baseline.ticketDescription))
                        changing.body = desired.ticketDescription;
                    if (!same(desired.labels, baseline.labels)) {
                        // A push owns the labels it wrote last time and nothing else. Everything
                        // else on the issue — a plan's `plan-claimed`, a person's triage label, a
                        // bot's — was written by somebody who is not this mirror, and replacing the
                        // whole list deleted them: a plan claimed by a host read as unclaimed in
                        // every list by the next sync. The labels this mirror wrote
                        // before and no longer wants are the ones it removes.
                        const owned = new Set(baseline.labels ?? []);
                        const held = (await githubIssueGet(
                            {owner: payload.owner, repo: payload.repo, issueNumber},
                            $meta,
                        )) as {labels?: Array<string | {name?: unknown}>} | undefined;
                        const present = (held?.labels ?? [])
                            .map(label =>
                                typeof label === 'string'
                                    ? label
                                    : String((label as {name?: unknown})?.name ?? ''),
                            )
                            .filter(Boolean);
                        changing.labels = [
                            ...present.filter(label => !owned.has(label)),
                            ...labels,
                        ].filter((label, index, all) => all.indexOf(label) === index);
                    }
                    if (!same(desired.assignees, baseline.assignees))
                        changing.assignees = desired.assignees;
                    const externalState = externalStateOf(stateId);
                    if (externalState !== String(ticket.externalState ?? 'open'))
                        changing.state = externalState;
                    // The status travels when it moved: a state change is what this side knows about,
                    // and the baseline is what says the last exchange left it alone.
                    if (status && status !== baseline.status) changing.status = status;
                    // The answer is the issue as GitHub now holds it, with GitHub's own revision —
                    // not the local clock. The echo guard compares a delivery's `updated_at` with
                    // the revision the push stored, and a locally invented instant only matches when
                    // the two clocks agree to the second, which they do not when the same push also
                    // posted a comment (`@@D-1100`).
                    let issued: Record<string, unknown> | undefined;
                    if (Object.keys(changing).length > 3)
                        issued = (await githubIssueEdit(changing, $meta)) as Record<
                            string,
                            unknown
                        >;

                    // Each unsynced comment is posted once; a comment that is already the mirror's own
                    // carries an `externalEventId` and is skipped by that.
                    const {events} = (await ticketEventFind(
                        {ticketId: params.ticketId, limit: 200},
                        $meta,
                    )) as {events: Array<Record<string, unknown>>};
                    let commented = false;
                    for (const event of events) {
                        if (event.eventKind !== 'comment') continue;
                        if (event.externalEventId) continue;
                        if (String(event.syncState ?? '') === 'synced') continue;
                        const eventId = String(event.eventId ?? '');
                        try {
                            const comment = (await githubIssueCommentAdd(
                                {
                                    owner: payload.owner,
                                    repo: payload.repo,
                                    issueNumber,
                                    body: String(event.eventText ?? ''),
                                },
                                $meta,
                            )) as Record<string, unknown>;
                            commented = true;
                            await ticketEventSync(
                                {
                                    eventId,
                                    patch: {
                                        externalEventId: String(comment.id ?? ''),
                                        externalUrl: comment.html_url
                                            ? String(comment.html_url)
                                            : null,
                                        syncState: 'synced',
                                        syncError: null,
                                    },
                                },
                                $meta,
                            );
                        } catch (error) {
                            await ticketEventSync(
                                {
                                    eventId,
                                    patch: {syncState: 'failed', syncError: failureOf(error)},
                                },
                                $meta,
                            );
                            throw error;
                        }
                    }

                    // A comment moves the issue's revision again, so the issue is read once after
                    // one was posted; without a comment the edit's own answer is the revision, and
                    // with neither the stored one stands (`@@D-1100`).
                    if (commented) {
                        issued = (await githubIssueGet(
                            {owner: payload.owner, repo: payload.repo, issueNumber},
                            $meta,
                        )) as Record<string, unknown>;
                    }

                    return pushedAnswer(params.ticketId, mirrorId, issued, desired, $meta);
                } catch (error) {
                    return recordFailure(params.ticketId, mirrorId, failureOf(error), $meta);
                }
            },
        };
    },
);
