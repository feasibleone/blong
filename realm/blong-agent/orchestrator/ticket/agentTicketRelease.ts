import {handler, type IMeta} from '@feasibleone/blong';

import {updateChannelTitle} from '../../source/channelTitle.ts';
import {AGENT_ERROR_TAG, type IAgentDispatchPort} from '../../source/settings.ts';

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
            taskTicketEdit,
            ticketTicketGet,
            engineAccountCheck,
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
            const asked = params.ticketStatus ?? 'review';
            /**
             * A run that failed is not a ticket that is finished (`@@D-1141`).
             *
             * Releasing it as `failed` closed the issue as *Not planned*, which is what a person says
             * about work nobody will do — not what a runtime that died in the middle of a plan means.
             * The work may well be done and one step short; a person decides. So a failed release
             * leaves the ticket open, tagged `error` — the tag a reader and the board can filter on —
             * and hands it to review with the failure recorded as the summary. The session's own row
             * is still `failed`, which is the honest record of the run.
             */
            const status = asked === 'failed' ? 'review' : asked;
            if (asked === 'failed') {
                try {
                    const read = (await ticketTicketGet({ticketId: params.ticketId}, $meta)) as {
                        tag?: Array<Record<string, unknown>>;
                    };
                    const tags = (read.tag ?? [])
                        .map(row => String(row.tagName ?? ''))
                        .filter(name => name !== '');
                    if (!tags.includes(AGENT_ERROR_TAG))
                        await taskTicketEdit(
                            {
                                ticketId: params.ticketId,
                                tag: [...tags, AGENT_ERROR_TAG].map(tagName => ({tagName})),
                            },
                            $meta,
                        );
                } catch (tagError) {
                    // A ticket that cannot be tagged is still handed to a person: the state is the
                    // part that matters, and the tag is how it is found again.
                    port.log?.warn?.({
                        agentTicketRelease: params.ticketId,
                        message: 'the failed ticket could not be tagged error',
                        error: tagError instanceof Error ? tagError.message : String(tagError),
                    });
                }
            }
            /** The login the worker's account assigns the issue as, cleared on finish (`@@D-1356`). */
            let githubLogin: string | undefined;
            const engineAccount = String(session.engineAccount ?? '').trim();
            if (engineAccount) {
                try {
                    const checked = (await engineAccountCheck({account: engineAccount}, $meta)) as {
                        githubLogin?: unknown;
                    };
                    const login = String(checked?.githubLogin ?? '').trim();
                    if (login) githubLogin = login;
                } catch {
                    // An account that cannot name its login still releases the ticket.
                }
            }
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
                        ...(githubLogin && {githubLogin}),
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
            if (String(session.source ?? 'ticket') === 'ticket') {
                await updateChannelTitle(port, port.config, $meta, {
                    title: session.ticketTitle ? String(session.ticketTitle) : params.ticketId,
                    ticketState: status,
                    sessionStatus: asked === 'failed' ? 'failed' : 'done',
                    channelKey: session.channelKey ? String(session.channelKey) : undefined,
                });
            }
            await agentSessionEdit(
                {
                    sessionId,
                    patch: {
                        // A release to `review` is a session that finished the work it was given:
                        // what happens to the ticket next is a person's decision, not a failure of
                        // this run. A run that asked to fail is still a failed session — the row says
                        // so even though the ticket stays open (`@@D-1141`).
                        status: asked === 'failed' || asked === 'todo' ? 'failed' : 'done',
                        lastEventAt: new Date().toISOString(),
                    },
                },
                $meta,
            );
            return {released: moved, sessionId};
        },
    }),
);
