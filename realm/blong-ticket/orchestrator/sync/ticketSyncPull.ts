import {type IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';
import {sqlDateTime} from '@feasibleone/blong-lib';

/**
 * `ticket.sync.pull` — take what the mirror says into the ticket (`@@T-874`).
 *
 * A pull is a three-way merge against `syncBaselineJSON`, which holds what the mirror held at the
 * last successful exchange: a field unchanged on one side takes the other, a field changed on both
 * keeps the remote value and leaves a `conflict` event holding the local one (`@@D-1070`). Assignees
 * and the external state are the mirror's alone; a closed issue is `done` and a reopened one `todo`,
 * unless a lease is live and another attempt is working it.
 *
 * One ticket or all of them: with a `ticketId` a pull is one issue (the webhook's path), without one
 * it lists each enabled mirror's issues updated since the oldest `syncedAt` it knows. A ticket whose
 * ticket's issue was not touched needs nothing.
 */
export interface ITicketSyncPullParams {
    ticketId?: string;
}

interface ISyncBaseline {
    ticketTitle?: string;
    ticketDescription?: string;
    labels?: string[];
    assignees?: string[];
}

interface IFetchedIssue {
    issueNumber: number;
    ticketTitle: string;
    ticketDescription: string;
    externalState: string;
    externalUpdatedAt?: string;
    labels: string[];
    assignees: string[];
}

const parseBaseline = (value: unknown): ISyncBaseline => {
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

const statusOf = (labels: string[]): string[] =>
    labels.filter(label => !label.startsWith('status:'));
const tagsOf = (labels: string[]): string[] => statusOf(labels).sort();

const iso = (value: unknown): string | undefined => {
    if (value === undefined || value === null || value === '') return undefined;
    const date = new Date(String(value));
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
};

export default handler(
    ({
        handler: {
            'db/ticketTicketGet': ticketTicketGet,
            'db/ticketTicketFind': ticketTicketFind,
            'db/ticketTicketChange': ticketTicketEdit,
            'db/ticketMirrorGet': ticketMirrorGet,
            'db/ticketMirrorFind': ticketMirrorFind,
            'db/ticketEventAdd': ticketEventAdd,
            'db/ticketEventFind': ticketEventFind,
            'db/ticketEventSync': ticketEventSync,
            'db/ticketAssigneeSync': ticketAssigneeSync,
            'db/ticketSyncRecord': ticketSyncRecord,
            githubIssueGet,
            githubIssueReceive,
            githubIssueFind,
            githubIssueCommentFind,
        },
    }) => {
        /**
         * Three-way merge of one field: the remote wins where both sides moved, and the local value
         * is what the conflict event keeps.
         */
        const merge = (
            local: string,
            remote: string,
            baseline: string | undefined,
        ): {value: string; conflict: boolean; local: string} => {
            const localChanged = local !== (baseline ?? '');
            const remoteChanged = remote !== (baseline ?? '');
            if (!remoteChanged) return {value: local, conflict: false, local};
            if (!localChanged || local === remote) return {value: remote, conflict: false, local};
            return {value: remote, conflict: true, local};
        };

        /** A lease another attempt is working is not one a pull may move the state of. */
        const leased = (ticket: Record<string, unknown>): boolean => {
            if (!ticket.workerId || !ticket.leaseExpiresAt) return false;
            const expires = new Date(String(ticket.leaseExpiresAt)).getTime();
            return Number.isFinite(expires) && expires > Date.now();
        };

        const pullTicket = async (
            ticketId: string,
            issue: Record<string, unknown>,
            scope: {owner: string; repo: string; issueNumber: number},
            $meta: IMeta,
        ): Promise<{merged: number; conflicts: number; comments: number}> => {
            const found = (await ticketTicketGet({ticketId}, $meta)) as {
                ticket: Record<string, unknown>;
                tag?: Array<Record<string, unknown>>;
                assignee?: Array<Record<string, unknown>>;
            };
            const ticket = found.ticket;
            const remote = (await githubIssueReceive({issue}, $meta)) as IFetchedIssue;
            const baseline = parseBaseline(ticket.syncBaselineJSON);
            const patch: Record<string, unknown> = {};
            let conflicts = 0;
            let merged = 0;
            const conflict = async (field: string, local: string, taken: string) => {
                conflicts += 1;
                await ticketEventAdd(
                    {
                        ticketId,
                        eventKind: 'conflict',
                        eventText:
                            `${field}: the mirror had "${taken}", the local value was "${local}" ` +
                            'and was kept in this event.',
                    },
                    $meta,
                );
            };

            // The mirror's own fields first: whoever wins the text, these are its truth.
            await ticketAssigneeSync(
                {
                    ticketId,
                    assignee: remote.assignees.map(login => ({externalAssigneeId: login})),
                },
                $meta,
            );
            if (remote.externalUpdatedAt)
                patch.externalUpdatedAt = sqlDateTime(remote.externalUpdatedAt);

            const title = merge(
                String(ticket.ticketTitle ?? ''),
                remote.ticketTitle,
                baseline.ticketTitle,
            );
            if (title.value !== String(ticket.ticketTitle ?? '')) {
                patch.ticketTitle = title.value;
                merged += 1;
            }
            if (title.conflict) await conflict('title', title.local, title.value);

            const description = merge(
                String(ticket.ticketDescription ?? ''),
                remote.ticketDescription,
                baseline.ticketDescription,
            );
            if (description.value !== String(ticket.ticketDescription ?? '')) {
                patch.ticketDescription = description.value;
                merged += 1;
            }
            if (description.conflict)
                await conflict('description', description.local, description.value);

            const localTags = tagsOf((found.tag ?? []).map(tag => String(tag.tagName ?? '')));
            const remoteTags = tagsOf(remote.labels);
            const baselineTags = tagsOf(baseline.labels ?? []);
            const localMoved = !same(localTags, baselineTags);
            const remoteMoved = !same(remoteTags, baselineTags);
            let tag: Array<{tagName: string}> | undefined;
            if (remoteMoved) {
                if (!same(localTags, remoteTags)) {
                    if (localMoved)
                        await conflict('tags', localTags.join(','), remoteTags.join(','));
                    tag = remoteTags.map(tagName => ({tagName}));
                    merged += 1;
                }
            }

            const stateId = String(ticket.stateId ?? '');
            if (!leased(ticket)) {
                const desired =
                    remote.externalState === 'closed'
                        ? 'done'
                        : stateId === 'done' || stateId === 'failed'
                          ? 'todo'
                          : undefined;
                if (desired && desired !== stateId) {
                    patch.stateId = desired;
                    merged += 1;
                }
            }

            if (Object.keys(patch).length > 0 || tag !== undefined) {
                await ticketTicketEdit({ticketId, patch, ...(tag !== undefined && {tag})}, $meta);
            }

            // The comments before the record: a pull that could not read them must not move the
            // ticket's `syncedAt` past the ones it never brought in.
            const comments = await ingestComments(ticketId, scope, $meta);

            // The baseline is what the mirror holds now, whatever this side did with it: a local
            // change the pull did not take stays pending for the next push.
            await ticketSyncRecord(
                {
                    ticketId,
                    patch: {
                        externalState: remote.externalState,
                        externalUpdatedAt: sqlDateTime(remote.externalUpdatedAt) ?? null,
                        externalJSON: JSON.stringify(issue),
                        syncBaselineJSON: JSON.stringify({
                            ticketTitle: remote.ticketTitle,
                            ticketDescription: remote.ticketDescription,
                            labels: remote.labels,
                            assignees: remote.assignees,
                        }),
                        syncedAt: sqlDateTime(new Date().toISOString())!,
                        syncState: 'synced',
                        syncError: null,
                    },
                },
                $meta,
            );
            return {merged, conflicts, comments};
        };

        /**
         * The comments written on the mirror, brought into the ticket's history.
         *
         * A comment this realm posted carries the mirror's identifier on its event, so it is
         * already known; anything else on the issue was typed by a person, and it is inserted
         * already `synced` so the next push does not post it back. The match is the mirror's own
         * id, so a second pull of the same issue inserts nothing (`@@D-1089`).
         */
        const ingestComments = async (
            ticketId: string,
            scope: {owner: string; repo: string; issueNumber: number},
            $meta: IMeta,
        ): Promise<number> => {
            const {events} = (await ticketEventFind({ticketId, limit: 500}, $meta)) as {
                events: Array<Record<string, unknown>>;
            };
            const known = new Set(
                events.map(event => String(event.externalEventId ?? '')).filter(Boolean),
            );
            const comments = (await githubIssueCommentFind(
                {...scope, page: 1, perPage: 100},
                $meta,
            )) as Array<Record<string, unknown>>;
            let added = 0;
            for (const comment of comments) {
                const externalEventId = String(comment.id ?? '');
                const eventText = String(comment.body ?? '');
                if (!externalEventId || !eventText || known.has(externalEventId)) continue;
                const author = (comment.user ?? {}) as {login?: unknown};
                const created = (await ticketEventAdd(
                    {ticketId, eventKind: 'comment', eventText},
                    $meta,
                )) as {event: Record<string, unknown>};
                await ticketEventSync(
                    {
                        eventId: String(created.event.eventId),
                        patch: {
                            externalEventId,
                            externalUrl: comment.html_url ? String(comment.html_url) : null,
                            // The login is what the timeline shows for a comment the other side
                            // holds: the local actor column is this realm's own graph (`@@D-1080`).
                            externalActorName: author.login ? String(author.login) : null,
                            syncState: 'synced',
                            syncError: null,
                        },
                    },
                    $meta,
                );
                added += 1;
            }
            return added;
        };

        /** The issue a ticket names, when it names one — with the coordinates a comment read needs. */
        async function issueFor(
            ticket: Record<string, unknown>,
            $meta: IMeta,
        ): Promise<
            | {
                  issue: Record<string, unknown>;
                  scope: {owner: string; repo: string; issueNumber: number};
              }
            | undefined
        > {
            const externalId = ticket.externalId ? String(ticket.externalId) : '';
            const mirrorId = ticket.mirrorId ? String(ticket.mirrorId) : '';
            if (!externalId || !mirrorId) return undefined;
            const {mirror} = (await ticketMirrorGet({mirrorId}, $meta)) as {
                mirror: Record<string, unknown>;
            };
            const [owner, repo] = String(mirror.mirrorScope ?? '').split('/');
            if (!owner || !repo) return undefined;
            const issueNumber = Number(externalId);
            const issue = (await githubIssueGet({owner, repo, issueNumber}, $meta)) as Record<
                string,
                unknown
            >;
            return {issue, scope: {owner, repo, issueNumber}};
        }

        return {
            async ticketSyncPull(
                params: ITicketSyncPullParams,
                $meta: IMeta,
            ): Promise<{pulled: number; merged: number; conflicts: number; comments: number}> {
                const result = {pulled: 0, merged: 0, conflicts: 0, comments: 0};
                if (params.ticketId) {
                    const {ticket} = (await ticketTicketGet(
                        {ticketId: params.ticketId},
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    const found = await issueFor(ticket, $meta);
                    if (!found) return result;
                    const one = await pullTicket(params.ticketId, found.issue, found.scope, $meta);
                    return {pulled: 1, ...one};
                }

                const {mirrors} = (await ticketMirrorFind(
                    {filter: {mirrorEnabled: true}},
                    $meta,
                )) as {mirrors: Array<Record<string, unknown>>};
                for (const mirror of mirrors) {
                    const scope = String(mirror.mirrorScope ?? '');
                    const [owner, repo] = scope.split('/');
                    if (!owner || !repo) continue;
                    const tickets = (await ticketTicketFind(
                        {
                            paging: {pageSize: 500, pageNumber: 1},
                            filterBy: {mirrorId: String(mirror.mirrorId)},
                        },
                        $meta,
                    )) as Array<Record<string, unknown>>;
                    const mirrored = tickets.filter(ticket => ticket.externalId);
                    if (mirrored.length === 0) continue;
                    const since = oldest(mirrored);
                    let issues: Array<Record<string, unknown>>;
                    try {
                        issues = (await githubIssueFind(
                            {owner, repo, state: 'all', ...(since && {since})},
                            $meta,
                        )) as Array<Record<string, unknown>>;
                    } catch {
                        continue;
                    }
                    const byNumber = new Map(
                        mirrored.map(ticket => [String(ticket.externalId), ticket] as const),
                    );
                    for (const issue of issues) {
                        const ticket = byNumber.get(String(issue.number));
                        if (!ticket) continue;
                        const one = await pullTicket(
                            String(ticket.ticketId),
                            issue,
                            {owner, repo, issueNumber: Number(issue.number)},
                            $meta,
                        );
                        result.pulled += 1;
                        result.merged += one.merged;
                        result.conflicts += one.conflicts;
                        result.comments += one.comments;
                    }
                }
                return result;
            },
        };
    },
);

/** The oldest `syncedAt` a mirror's tickets carry, as the listing's `since`. */
const oldest = (tickets: Array<Record<string, unknown>>): string | undefined => {
    const dated = tickets
        .map(ticket => iso(ticket.syncedAt))
        .filter((value): value is string => Boolean(value))
        .sort();
    return dated[0];
};
