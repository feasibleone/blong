import {randomUUID} from 'node:crypto';

import {handler, type IMeta} from '@feasibleone/blong';

import {agentSettings, type IAgentDispatchPort} from '../settings.ts';

/**
 * `agent.ticket.claim` — take one ticket and open the session beside it.
 *
 * The claim and the session are one step because a claimed ticket nobody runs is a ticket the pool
 * has taken out of circulation until its lease runs out: the claim decides, the workspace is prepared,
 * and the session is the record of who is running it (`@@D-707`).
 *
 * A ticket that names a workspace of its own is only taken when that workspace is the one this host
 * prepared. The pool is shared and the workspace is not, so a ticket claimed on the wrong host would
 * edit a directory nobody deploys and report success — refusing it and handing the ticket back is the
 * only answer that keeps the pool honest (`@@D-707`).
 *
 * A caller that names a ticket takes that one instead of the next free one: the session page's
 * "start on this" is the same claim with a different entry (`@@D-1067`).
 */
export interface IAgentTicketClaimParams {
    workerId: string;
    /** The ticket to take; the next free one when absent. */
    ticketId?: string;
    /** The engine adapter instance that will run it, as the account map is keyed (`@@D-712`). */
    engineAdapter?: string;
    engineAccount?: string;
    engineMode?: 'step' | 'native';
    /** How long the claim holds; the port's own default when absent. */
    leaseMs?: number;
}

export default handler(
    ({
        handler: {
            taskNextClaim,
            taskTicketClaim,
            taskTicketRelease,
            workspaceRepoPrepare,
            workspaceRepoRollback,
            'db/agentSessionAdd': agentSessionAdd,
            'db/agentSessionFind': agentSessionFind,
            agentQuestionAsk,
            agentSessionSuspend,
            engineAccountCheck,
        },
        errors: {errorAgentWorkspaceMissing},
    }) => ({
        async agentTicketClaim(
            params: IAgentTicketClaimParams,
            $meta: IMeta,
        ): Promise<{
            ticket?: Record<string, unknown>;
            session?: Record<string, unknown>;
            /** The session is an earlier one to carry on, not a row this claim opened (`@@D-1133`). */
            resume?: boolean;
        }> {
            const port = this as unknown as IAgentDispatchPort;
            const settings = agentSettings(port.config);
            const claimed = (await (params.ticketId
                ? taskTicketClaim(
                      {
                          ticketId: params.ticketId,
                          workerId: params.workerId,
                          leaseMs: params.leaseMs ?? settings.leaseMs,
                      },
                      $meta,
                  )
                : taskNextClaim(
                      {
                          workerId: params.workerId,
                          leaseMs: params.leaseMs ?? settings.leaseMs,
                          ...settings.ticket,
                      },
                      $meta,
                  ))) as {ticket?: Record<string, unknown>};
            const ticket = claimed?.ticket;
            if (!ticket) return {};
            const ticketId = String(ticket.ticketId);
            const channel = {
                platform: ticket.platformName ? String(ticket.platformName) : undefined,
                account: ticket.accountAlias ? String(ticket.accountAlias) : undefined,
                conversationId: ticket.conversationId ? String(ticket.conversationId) : undefined,
            };
            /**
             * What this ticket already tried before the pool handed it over (`@@D-1133`).
             *
             * Six sessions of one ticket in an hour is what a pool does when a run ends without saying
             * so: the lease lapsed, the row stayed `running`, and the next claim opened a second
             * session beside work that was still on disk. A session that is parked is waiting for a
             * person and the answer resumes it, and one that failed is asked about before a run is
             * spent on it again — with resume as the answer this claim prefers.
             */
            const earlier = (await agentSessionFind({ticketId, limit: 1}, $meta)) as {
                sessions?: Array<Record<string, unknown>>;
            };
            const previous = earlier.sessions?.[0];
            let previousBaseCommit: string | undefined;
            if (previous) {
                const previousId = String(previous.sessionId ?? '');
                const previousStatus = String(previous.status ?? '');
                if (previous.baseCommit) previousBaseCommit = String(previous.baseCommit);
                if (previousStatus === 'suspended') return {ticket};
                const touchedAt = new Date(
                    String(previous.updatedAt ?? previous.lastActivityAt ?? 0),
                ).getTime();
                const abandoned =
                    previousStatus === 'failed' ||
                    (previousStatus === 'running' &&
                        (Number.isNaN(touchedAt) || Date.now() - touchedAt >= settings.busyTtlMs));
                if (previousId && abandoned) {
                    const asked = (await agentQuestionAsk(
                        {
                            sessionId: previousId,
                            ticketId,
                            question:
                                `The last session of this ticket ended as ${previousStatus}. ` +
                                'Continue it from where it stopped, or start a new one?',
                            options: ['resume', 'restart'],
                            ...channel,
                        },
                        $meta,
                    )) as {promptId: string; answerText?: string; suspended?: boolean};
                    if (asked.suspended) {
                        // The question is out and nobody answered yet: the session parks with the
                        // pending checkpoint, and the answer resumes it like any other (`@@D-1133`).
                        await agentSessionSuspend(
                            {sessionId: previousId, promptId: asked.promptId, reason: 'question'},
                            $meta,
                        );
                        return {ticket};
                    }
                    const restart = /restart|discard|new|fresh/i.test(
                        String(asked.answerText ?? ''),
                    );
                    if (!restart) return {ticket, session: previous, resume: true};
                }
            }
            const account = params.engineAccount ?? '';
            // The account decides who owns the loop and, for a kind whose workspace lives on a runtime
            // host, where that workspace is (`@@D-708`, `@@D-978`).
            const checked = account
                ? ((await engineAccountCheck({account}, $meta)) as {
                      mode?: string;
                      workspaceRoot?: string;
                  })
                : undefined;
            const remoteRoot = checked?.workspaceRoot;
            const prepared = remoteRoot
                ? // The runtime host owns this directory and the runtime refuses a session in one that
                  // does not exist, so the folder the deployment keeps for the host is the workspace
                  // itself; the agent clones and pulls into it (`@@D-978`).
                  {workspacePath: remoteRoot.replace(/\/+$/, '')}
                : ((await workspaceRepoPrepare({ticketId}, $meta)) as {
                      workspacePath: string;
                      baseCommit?: string;
                      branch?: string;
                      changes?: string[];
                      templateBranch?: string;
                  });
            const source = workspaceSourceOf(ticket);
            if (source && source !== prepared.workspacePath) {
                // Hand it back before refusing: a ticket this host will not run has to be free for the
                // host that can.
                await taskTicketRelease(
                    {ticketId, workerId: params.workerId, ticketStatus: 'todo'},
                    $meta,
                );
                throw errorAgentWorkspaceMissing({workspacePath: source});
            }
            const sessionId = randomUUID();
            // The account decides who owns the loop (`@@D-708`): a caller that names no mode gets the
            // one the engine reports, and `step` is only the answer when nobody says otherwise.
            const added = (await agentSessionAdd(
                {
                    sessionId,
                    ticketId,
                    ticketTitle: ticket.ticketTitle ? String(ticket.ticketTitle) : undefined,
                    status: 'claimed',
                    engineAdapter: params.engineAdapter ?? 'engine',
                    engineAccount: account,
                    engineMode: params.engineMode ?? checked?.mode ?? 'step',
                    workerId: params.workerId,
                    workspacePath: prepared.workspacePath,
                    workspaceKind: remoteRoot ? 'remote' : 'local',
                    baseCommit: prepared.baseCommit,
                },
                $meta,
            )) as {session: Record<string, unknown>};
            /**
             * A workspace with somebody else's work in it is a question, not a guess (`@@D-1135`).
             *
             * The run on the deployment started on a branch another hand had left, worked on top of
             * two conflicting changes, and the result had to be thrown away. The survey is the one
             * place that knows what the directory holds, so the claim reads it here: a tree with
             * changes nobody in this run made, or a branch the clone was not made on, is put to the
             * person with discard and continue as the answers.
             */
            const preparedBranch = prepared.branch;
            const foreignBranch =
                preparedBranch !== undefined &&
                prepared.templateBranch !== undefined &&
                preparedBranch !== prepared.templateBranch;
            const foreignChanges = prepared.changes ?? [];
            if (foreignChanges.length > 0 || foreignBranch) {
                const what = [
                    foreignBranch
                        ? `branch ${preparedBranch} instead of ${prepared.templateBranch}`
                        : '',
                    foreignChanges.length > 0
                        ? `${foreignChanges.length} changed path(s): ${foreignChanges.slice(0, 5).join(', ')}`
                        : '',
                ]
                    .filter(part => part !== '')
                    .join(', ');
                const asked = (await agentQuestionAsk(
                    {
                        sessionId,
                        ticketId,
                        question:
                            `The workspace for this ticket is not clean (${what}). ` +
                            'Discard that work and start from the last known state, or continue on top of it?',
                        options: ['discard', 'continue'],
                        ...channel,
                    },
                    $meta,
                )) as {promptId: string; answerText?: string; suspended?: boolean};
                if (asked.suspended) {
                    // Nobody answered: the session parks with the question, and the answer resumes it.
                    await agentSessionSuspend(
                        {sessionId, promptId: asked.promptId, reason: 'question'},
                        $meta,
                    );
                    return {ticket};
                }
                if (/discard|reset|revert|clean/i.test(String(asked.answerText ?? ''))) {
                    const base = previousBaseCommit ?? prepared.baseCommit;
                    await workspaceRepoRollback(
                        {ticketId, ...(base !== undefined && {baseCommit: base})},
                        $meta,
                    );
                }
            }
            return {ticket, session: added.session};
        },
    }),
);

/**
 * The workspace a ticket asks for, when it names one.
 *
 * A ticket's own columns are the realm's; anything the external system added — a workspace a mirrored
 * ticket names, for instance — travels in `externalJSON`, which is also where a caller that already
 * holds the object puts it (`@@F-898`).
 */
const workspaceSourceOf = (ticket: Record<string, unknown>): string | undefined => {
    const direct = ticket.workspaceSource ? String(ticket.workspaceSource) : undefined;
    if (direct) return direct;
    const raw = ticket.externalJSON;
    // The column is text, and a read may hand it back parsed already — a JSON column the adapter
    // decoded, or the caller's own object — so both shapes are read.
    const parsed =
        typeof raw === 'string'
            ? raw === ''
                ? undefined
                : (() => {
                      try {
                          return JSON.parse(raw) as {workspaceSource?: unknown};
                      } catch {
                          return undefined;
                      }
                  })()
            : raw && typeof raw === 'object'
              ? (raw as {workspaceSource?: unknown})
              : undefined;
    return parsed?.workspaceSource ? String(parsed.workspaceSource) : undefined;
};
