import {handler, type IMeta} from '@feasibleone/blong';

/**
 * `ticket.ticket.remove` — delete a ticket here and its issue on the mirror (`@@D-1102`).
 *
 * A ticket deleted only locally is not deleted: the issue still carries the
 * sync tag, so the next pull imports it again with a fresh identity. The mirror
 * therefore hears about the removal first, and the local row goes only after the
 * issue is gone (or was already gone). A failure keeps the ticket, which is what
 * a person can retry; answering the removal anyway would trade an error message
 * for a ticket that comes back on its own.
 *
 * `externalId` is what says a mirror ever held the ticket. A ticket created while
 * the mirror was off has none, and a ticket with no mirror is local — both are
 * deleted here alone.
 *
 * The db handler does the transaction (the ticket, its tags, its assignees and
 * its history); this file only decides whether the other side is told.
 */
export interface ITicketRemoveParams {
    ticketId: string;
}

export default handler(
    ({
        handler: {
            'db/ticketTicketGet': ticketTicketGet,
            'db/ticketMirrorGet': ticketMirrorGet,
            'db/ticketTicketRemove': ticketTicketRemove,
            githubIssueDelete,
        },
    }) => ({
        async ticketTicketRemove(
            params: ITicketRemoveParams,
            $meta: IMeta,
        ): Promise<{removed: boolean}> {
            let ticket: Record<string, unknown>;
            try {
                ({ticket} = (await ticketTicketGet({ticketId: params.ticketId}, $meta)) as {
                    ticket: Record<string, unknown>;
                });
            } catch {
                // Already gone: the db handler answers `{removed: false}` and the caller learns
                // the deletion has happened rather than an error.
                return ticketTicketRemove(params, $meta) as Promise<{removed: boolean}>;
            }

            const mirrorId = ticket.mirrorId ? String(ticket.mirrorId) : '';
            const externalId = ticket.externalId ? String(ticket.externalId) : '';
            const issueNumber = Number(externalId);
            if (mirrorId && Number.isFinite(issueNumber) && issueNumber > 0) {
                const {mirror} = (await ticketMirrorGet({mirrorId}, $meta)) as {
                    mirror: Record<string, unknown>;
                };
                const [owner, repo] = String(mirror.mirrorScope ?? '').split('/');
                if (owner && repo) {
                    try {
                        await githubIssueDelete({owner, repo, issueNumber}, $meta);
                    } catch (error) {
                        // An issue the mirror no longer holds is the outcome this wanted;
                        // anything else is a removal that did not happen.
                        if ((error as {type?: string}).type !== 'github.notFound') throw error;
                    }
                }
            }

            return ticketTicketRemove(params, $meta) as Promise<{removed: boolean}>;
        },
    }),
);
