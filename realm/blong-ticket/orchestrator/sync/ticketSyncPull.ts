import {handler, type IMeta} from '@feasibleone/blong';

import {mirrorTagOf, mirrorTags} from '../../mirrorTag.ts';
import {isTicketStateId, stateIdOf} from '../../stateStatus.ts';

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
 *
 * An issue that carries the mirror's sync tag and has no ticket here is imported (`@@D-1102`): the
 * pull is what makes a ticket created on GitHub appear in the realm, which is also what repairs a
 * webhook delivery that never arrived.
 */
export interface ITicketSyncPullParams {
    ticketId?: string;
}

interface ISyncBaseline {
    ticketTitle?: string;
    ticketDescription?: string;
    labels?: string[];
    assignees?: string[];
    /** The status name the last exchange left on the issue (`@@D-1109`). */
    status?: string;
}

interface IFetchedIssue {
    issueNumber: number;
    ticketTitle: string;
    ticketDescription: string;
    externalState: string;
    /** The issue's planning status, which is where the ticket is (`@@D-1109`). */
    statusName?: string;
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
const tagsOf = (labels: string[], syncTag: string): string[] =>
    mirrorTags(statusOf(labels), syncTag).sort();

/**
 * The state an old `status:<stateId>` label names.
 *
 * A push wrote that label before the issue had a status field, and an issue that was never touched
 * since still carries it — so it is read, but only when the issue answers no status of its own
 * (`@@D-1109`).
 */
const legacyStateOf = (labels: string[]): string | undefined => {
    const label = labels.find(item => item.startsWith('status:'));
    const stateId = label?.slice('status:'.length).trim();
    return isTicketStateId(stateId) ? stateId : undefined;
};

const iso = (value: unknown): string | undefined => {
    if (value === undefined || value === null || value === '') return undefined;
    const date = new Date(String(value));
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
};

export default handler(
    ({
        lib: {sqlDateTime},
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
            ticketSyncImport,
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
            syncTag: string,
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
            // The mirror's revision is a sync column, written by `ticket.sync.record` below: adding
            // it to the edit patch made every pull an edit, so the ticket's `updatedAt` (the
            // browse model's "Updated" column) moved on every scheduled pull even when the merge
            // changed nothing (`@@D-1492`).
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

            const localTags = tagsOf(
                (found.tag ?? []).map(tag => String(tag.tagName ?? '')),
                syncTag,
            );
            const remoteTags = tagsOf(remote.labels, syncTag);
            const baselineTags = tagsOf(baseline.labels ?? [], syncTag);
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

            const localState = String(ticket.stateId ?? '');
            if (!leased(ticket)) {
                // The issue's status is the mirror's word on where the ticket is. A `status:` label
                // is how a push said it before the field existed, read only when the issue answers
                // no status; a closed issue with neither closes the ticket as `done`, which is what
                // GitHub's own closing reason means (`@@D-1109`).
                const mirrored =
                    stateIdOf(remote.statusName) ??
                    legacyStateOf(remote.labels) ??
                    (remote.externalState === 'closed'
                        ? 'done'
                        : localState === 'done' || localState === 'failed'
                          ? 'todo'
                          : undefined);
                if (mirrored && mirrored !== localState) {
                    patch.stateId = mirrored;
                    merged += 1;
                }
            }

            if (Object.keys(patch).length > 0 || tag !== undefined) {
                await ticketTicketEdit(
                    {
                        ticketId,
                        patch,
                        ...(tag !== undefined && {tag}),
                        // The mirror is the authority on where its issue is, so the move is not a
                        // person's drag and the workflow does not govern it (`@@D-1115`).
                        ...(patch.stateId !== undefined && {fromMirror: true}),
                    },
                    $meta,
                );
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
                            ...(remote.statusName && {status: remote.statusName}),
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
                  syncTag: string;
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
            return {issue, scope: {owner, repo, issueNumber}, syncTag: mirrorTagOf(mirror)};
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
                    const one = await pullTicket(
                        params.ticketId,
                        found.issue,
                        found.scope,
                        found.syncTag,
                        $meta,
                    );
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
                    const syncTag = mirrorTagOf(mirror);
                    const byNumber = new Map(
                        mirrored.map(ticket => [String(ticket.externalId), ticket] as const),
                    );
                    for (const issue of issues) {
                        // The issues endpoint answers pull requests too.
                        if (issue.pull_request) continue;
                        const issueNumber = Number(issue.number);
                        const coordinates = {owner, repo, issueNumber};
                        const ticket = byNumber.get(String(issue.number));
                        if (!ticket) {
                            // An issue this realm has never seen: the sync tag is what makes it
                            // ours to import, and one without it belongs to somebody else's
                            // workflow (`@@D-1102`).
                            if (!hasLabel(issue, syncTag)) continue;
                            const imported = (await ticketSyncImport(
                                {mirrorId: String(mirror.mirrorId), ...coordinates, issue},
                                $meta,
                            )) as {ticketId?: string; imported?: boolean};
                            if (!imported?.imported || !imported.ticketId) continue;
                            const one = await pullTicket(
                                imported.ticketId,
                                issue,
                                coordinates,
                                syncTag,
                                $meta,
                            );
                            result.pulled += 1;
                            result.merged += one.merged;
                            result.conflicts += one.conflicts;
                            result.comments += one.comments;
                            continue;
                        }
                        const one = await pullTicket(
                            String(ticket.ticketId),
                            issue,
                            coordinates,
                            syncTag,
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

/** Whether a listing's issue carries a label — the list answers `{name}` objects or strings. */
const hasLabel = (issue: Record<string, unknown>, label: string): boolean =>
    ((issue.labels ?? []) as Array<string | {name?: unknown}>).some(item =>
        typeof item === 'string' ? item === label : String(item?.name ?? '') === label,
    );
