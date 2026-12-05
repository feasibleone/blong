import {handler, type IMeta} from '@feasibleone/blong';

/**
 * `ticket.sync.receive` — what a delivery from the mirror means (`@@D-1102`).
 *
 * The webhook's message hook answers which repository and issue a delivery is
 * about; this is the part that changes data, because the three outcomes are
 * three different jobs and two of them need the orchestrator layer:
 *
 *  - an issue deleted on the mirror deletes its ticket — a ticket that stayed
 *    here would be re-imported by the next pull, so the deletion has to travel;
 *  - an issue no ticket names is imported when it carries the mirror's sync tag,
 *    and understood-and-ignored when it does not;
 *  - an issue a ticket already names is pulled, which is the merge the webhook
 *    has always fed.
 *
 * The message hook still answers `false` for a delivery that is this realm's own
 * write coming back, so nothing reaches here for an echo.
 */
export interface ITicketReceiveParams {
    /** The mirror the repository belongs to; resolved from the scope when absent. */
    mirrorId?: string;
    owner?: string;
    repo?: string;
    issueNumber: number;
    /** GitHub's `action`: `opened`, `edited`, `deleted`, … */
    action?: string;
}

export interface ITicketReceiveAnswer {
    ticketId?: string;
    pulled?: boolean;
    imported?: boolean;
    removed?: boolean;
    reason?: string;
}

export default handler(
    ({
        handler: {
            'db/ticketTicketFind': ticketTicketFind,
            'db/ticketTicketRemove': ticketTicketRemove,
            'db/ticketMirrorFind': ticketMirrorFind,
            ticketSyncImport,
            ticketSyncPull,
        },
    }) => ({
        async ticketSyncReceive(
            params: ITicketReceiveParams,
            $meta: IMeta,
        ): Promise<ITicketReceiveAnswer> {
            const issueNumber = String(params.issueNumber ?? '');
            if (!issueNumber) return {reason: 'no-issue'};
            let mirrorId = params.mirrorId ? String(params.mirrorId) : '';
            if (!mirrorId) {
                const scope = `${params.owner ?? ''}/${params.repo ?? ''}`;
                const {mirrors} = (await ticketMirrorFind({limit: 50}, $meta)) as {
                    mirrors: Array<Record<string, unknown>>;
                };
                const mirror = mirrors.find(item => String(item.mirrorScope ?? '') === scope);
                if (!mirror) return {reason: 'no-mirror'};
                mirrorId = String(mirror.mirrorId);
            }

            const found = (await ticketTicketFind(
                {
                    paging: {pageSize: 1, pageNumber: 1},
                    filterBy: {mirrorId, externalId: issueNumber},
                },
                $meta,
            )) as Array<Record<string, unknown>>;
            const ticketId = found[0]?.ticketId ? String(found[0].ticketId) : '';

            if (params.action === 'deleted') {
                if (!ticketId) return {removed: false, reason: 'no-ticket'};
                const removed = (await ticketTicketRemove({ticketId}, $meta)) as {
                    removed?: boolean;
                };
                return {ticketId, removed: removed?.removed !== false};
            }

            if (!ticketId) {
                const imported = (await ticketSyncImport(
                    {
                        mirrorId,
                        owner: String(params.owner ?? ''),
                        repo: String(params.repo ?? ''),
                        issueNumber: Number(issueNumber),
                    },
                    $meta,
                )) as {ticketId?: string; imported?: boolean; reason?: string};
                if (!imported?.imported || !imported.ticketId)
                    return {imported: false, reason: imported?.reason ?? 'not-imported'};
                await ticketSyncPull({ticketId: imported.ticketId}, $meta);
                return {ticketId: imported.ticketId, imported: true, pulled: true};
            }

            await ticketSyncPull({ticketId}, $meta);
            return {ticketId, pulled: true};
        },
    }),
);
