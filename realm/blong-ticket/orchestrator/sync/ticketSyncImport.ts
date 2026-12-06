import {handler, type IMeta} from '@feasibleone/blong';
import {sqlDateTime} from '@feasibleone/blong-lib';

import {mirrorTagOf, mirrorTags} from '../../mirrorTag.ts';
import {stateIdOf} from '../../stateStatus.ts';

/**
 * `ticket.sync.import` — make a ticket out of an issue this realm did not create (`@@D-1102`).
 *
 * An issue that carries the mirror's sync tag belongs to this realm even when no
 * ticket here names it: a person opened it on GitHub, or a webhook was lost
 * before the ticket was written. This handler reads the issue and writes the
 * ticket, its labels as tags, its assignees as the mirror's identities, and the
 * issue's identity on the sync columns.
 *
 * It does not merge: the issue is the only side there is, so the caller pulls
 * afterwards (or with the same payload) to record the baseline and bring the
 * comments in. Importing is one write, and a ticket that exists already is
 * answered with its id rather than written twice — the unique `(mirrorId,
 * externalId)` key is the backstop, not the plan.
 */
export interface ITicketImportParams {
    mirrorId: string;
    owner: string;
    repo: string;
    issueNumber: number;
    /** The issue, when the caller already read it — a listing hands it over. */
    issue?: Record<string, unknown>;
}

export interface ITicketImportAnswer {
    ticketId?: string;
    imported: boolean;
    reason?: string;
}

export default handler(
    ({
        handler: {
            'db/ticketTicketFind': ticketTicketFind,
            'db/ticketTicketStore': ticketTicketStore,
            'db/ticketSyncRecord': ticketSyncRecord,
            'db/ticketMirrorGet': ticketMirrorGet,
            githubIssueGet,
            githubIssueReceive,
        },
    }) => ({
        async ticketSyncImport(
            params: ITicketImportParams,
            $meta: IMeta,
        ): Promise<ITicketImportAnswer> {
            const {mirrorId, owner, repo, issueNumber} = params;
            const existing = (await ticketTicketFind(
                {
                    paging: {pageSize: 1, pageNumber: 1},
                    filterBy: {mirrorId, externalId: String(issueNumber)},
                },
                $meta,
            )) as Array<Record<string, unknown>>;
            if (existing[0]?.ticketId)
                return {ticketId: String(existing[0].ticketId), imported: false, reason: 'exists'};

            const {mirror} = (await ticketMirrorGet({mirrorId}, $meta)) as {
                mirror: Record<string, unknown>;
            };
            const issue =
                params.issue ??
                ((await githubIssueGet({owner, repo, issueNumber}, $meta)) as Record<
                    string,
                    unknown
                >);
            const remote = (await githubIssueReceive({issue}, $meta)) as {
                issueNumber: number;
                ticketTitle: string;
                ticketDescription: string;
                externalState: string;
                statusName?: string;
                externalUpdatedAt?: string;
                externalUrl?: string;
                authorLogin?: string;
                labels: string[];
                assignees: string[];
            };
            // The issues endpoint answers pull requests too, and a pull request is not a ticket.
            if (issue.pull_request) return {imported: false, reason: 'pull-request'};
            const syncTag = mirrorTagOf(mirror);
            if (!remote.labels.includes(syncTag)) return {imported: false, reason: 'not-tagged'};

            const created = (await ticketTicketStore(
                {
                    ticket: {
                        ticketTitle: remote.ticketTitle,
                        ticketDescription: remote.ticketDescription,
                        ticketTypeId: 'issue',
                        mirrorId,
                        // A mirrored issue arrives in the state its status names; an issue with no
                        // status (a repository without them) is `done` when closed and otherwise
                        // starts where a ticket starts (`@@D-1109`).
                        ...((stateIdOf(remote.statusName) ??
                            (remote.externalState === 'closed' ? 'done' : undefined)) && {
                            stateId: stateIdOf(remote.statusName) ?? 'done',
                        }),
                        ...(remote.authorLogin && {
                            externalAuthorId: remote.authorLogin,
                            externalAuthorName: remote.authorLogin,
                        }),
                        externalJSON: JSON.stringify(issue),
                    },
                    tag: mirrorTags(remote.labels, syncTag).map(tagName => ({tagName})),
                    assignee: remote.assignees.map(login => ({
                        externalAssigneeId: login,
                        externalAssigneeName: login,
                        assigneeName: login,
                        assigneeKind: 'external',
                    })),
                },
                $meta,
            )) as {ticket: Record<string, unknown>};
            const ticketId = String(created.ticket.ticketId);

            await ticketSyncRecord(
                {
                    ticketId,
                    patch: {
                        externalId: String(remote.issueNumber || issueNumber),
                        externalUrl: remote.externalUrl ?? null,
                        externalState: remote.externalState,
                        ...(remote.externalUpdatedAt && {
                            externalUpdatedAt: sqlDateTime(remote.externalUpdatedAt),
                        }),
                        externalJSON: JSON.stringify(issue),
                        syncState: 'synced',
                        syncError: null,
                    },
                },
                $meta,
            );
            return {ticketId, imported: true};
        },
    }),
);
