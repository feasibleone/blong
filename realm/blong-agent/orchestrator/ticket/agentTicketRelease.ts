import {handler, type IMeta} from '@feasibleone/blong';

import type {IAgentDispatchPort} from '../settings.ts';

/**
 * `agent.ticket.release` — finish a ticket, or hand it back.
 *
 * The release is decided by the session, not by the caller: a worker that no longer holds the session
 * has nothing to finish, and answering that with the pool's silence would leave a caller believing a
 * ticket was closed (`@@D-707`).
 *
 * Handing the ticket back (`todo`) is a failed attempt rather than a fresh one: the session that ran it
 * ended, and the next attempt is a new session beside the same ticket.
 */
export interface IAgentTicketReleaseParams {
    ticketId: string;
    workerId: string;
    /**
     * The session whose attempt this release ends.
     *
     * A ticket may have more sessions than the one that was just tried — every run of a test suite
     * leaves its own row, and a timestamp kept to whole seconds ties them. Naming the session is
     * what makes the release move *that* row rather than whichever row a tie-break happened to put
     * first; the ticket-only form stays for a caller that has no session yet.
     */
    sessionId?: string;
    /** `review` hands it to a person, `done` closes it, `failed` closes it as a failure, `todo` returns it to the pool. */
    ticketStatus?: 'todo' | 'review' | 'done' | 'failed';
    summary?: string;
}

export default handler(
    ({
        handler: {
            'db/agentSessionFind': agentSessionFind,
            'db/agentSessionGet': agentSessionGet,
            'db/agentSessionEdit': agentSessionEdit,
            taskTicketRelease,
        },
        errors: {errorAgentTicketNotClaimed},
    }) => ({
        async agentTicketRelease(
            params: IAgentTicketReleaseParams,
            $meta: IMeta,
        ): Promise<{released: boolean; sessionId?: string}> {
            const session = params.sessionId
                ? (
                      (await agentSessionGet({sessionId: params.sessionId}, $meta)) as {
                          session?: Record<string, unknown>;
                      }
                  ).session
                : (
                      (await agentSessionFind(
                          {ticketId: params.ticketId, workerId: params.workerId, limit: 1},
                          $meta,
                      )) as {sessions: Array<Record<string, unknown>>}
                  ).sessions?.[0];
            if (!session) throw errorAgentTicketNotClaimed({...params});
            const port = this as unknown as IAgentDispatchPort;
            const status = params.ticketStatus ?? 'done';
            let released: {ticket?: unknown} = {};
            try {
                released = (await taskTicketRelease(
                    {
                        ticketId: params.ticketId,
                        workerId: params.workerId,
                        ticketStatus: status,
                        // The session's last word lands on the ticket's timeline as a comment, which is
                        // what a person reading it sees (`@@D-1067`).
                        ...(params.summary !== undefined && {summary: params.summary}),
                    },
                    $meta,
                )) as {ticket?: unknown};
            } catch (error) {
                // A ticket the pool no longer holds for this worker is not a failure of the session:
                // its lease expired and another attempt took it, so this attempt ends without moving
                // the ticket. The same holds for a ticket id the pool cannot read at all — a session
                // from before the realm owned tickets. Either way the session is this realm's row and
                // it ends; what the pool could not do is reported by `released` (`@@D-1067`).
                port.log?.warn?.({
                    agentTicketRelease: params.ticketId,
                    error: String((error as Error)?.message ?? error),
                });
            }
            // A ticket the pool no longer holds for this worker is not a failure of the session: its
            // lease expired and another attempt took it, so this attempt ends without moving the
            // ticket. Refusing the release would leave a resumed session unable to close itself
            // (`@@D-1067`).
            const moved = Boolean(released?.ticket);
            const sessionId = String(session.sessionId);
            await agentSessionEdit(
                {
                    sessionId,
                    patch: {
                        // A release to `review` is a session that finished the work it was given:
                        // what happens to the ticket next is a person's decision, not a failure of
                        // this run.
                        status: status === 'failed' || status === 'todo' ? 'failed' : 'done',
                        lastEventAt: new Date().toISOString(),
                    },
                },
                $meta,
            );
            return {released: moved, sessionId};
        },
    }),
);
