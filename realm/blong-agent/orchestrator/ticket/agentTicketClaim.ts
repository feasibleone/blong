import {randomUUID} from 'node:crypto';

import {handler, type IMeta} from '@feasibleone/blong';

import {updateChannelTitle} from '../../source/channelTitle.ts';
import {
    AGENT_ASK_TAG,
    AGENT_PROMPT_TAG,
    agentSettings,
    ticketFilterOf,
    type IAgentDispatchPort,
} from '../../source/settings.ts';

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
    /**
     * The worker that claims, defaulting to the engine account.
     *
     * A worker's identity is the account it runs, because that is the host a plan claim names and the
     * value its own pool filter looks for (`@@D-1236`). A caller that names a ticket names itself
     * only where it is not the process that will run it — a test, or a page asking for one ticket.
     */
    workerId?: string;
    /** The ticket to take; the next free one when absent. */
    ticketId?: string;
    /** The engine adapter instance that will run it, as the account map is keyed (`@@D-712`). */
    engineAdapter?: string;
    engineAccount?: string;
    engineMode?: 'step' | 'native';
    /** How long the claim holds; the port's own default when absent. */
    leaseMs?: number;
    /**
     * The pool filters this claim uses, overriding the deployment's block.
     *
     * A caller that narrows the pool further — a test that owns one host's tickets — names the
     * filters it means; the worker's host eligibility still applies beside them (`@@D-1236`).
     */
    ticket?: {ticketTypeId?: string; tagName?: string; assigneeKey?: string};
}

export default handler(
    ({
        handler: {
            taskNextClaim,
            taskTicketClaim,
            taskTicketRelease,
            taskTicketEdit,
            taskTicketAssign,
            workspaceRepoPrepare,
            workspaceRepoRollback,
            'db/agentSessionAdd': agentSessionAdd,
            'db/agentSessionEdit': agentSessionEdit,
            'db/agentSessionFind': agentSessionFind,
            agentQuestionAsk,
            agentSessionSuspend,
            engineAccountCheck,
        },
        errors: {errorAgentWorkspaceMissing, errorAgentWorkerUnnamed},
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
            const account = params.engineAccount ?? settings.engineAccount;
            const workerId = params.workerId?.trim() || account;
            /** The GitHub login an account acts as, when its engine answers one. */
            const githubLoginOf = async (engineAccount: unknown): Promise<string> => {
                const name = String(engineAccount ?? '').trim();
                if (!name) return '';
                try {
                    const checked = (await engineAccountCheck({account: name}, $meta)) as {
                        githubLogin?: unknown;
                    };
                    return String(checked?.githubLogin ?? '').trim();
                } catch {
                    return '';
                }
            };
            // A worker with no identity cannot take a ticket: it would claim under an empty host tag,
            // which no pool filter matches and no claim can be recognised by (`@@D-1236`).
            if (workerId === '') throw errorAgentWorkerUnnamed({});
            const filters = ticketFilterOf(params.ticket ?? settings.ticket, workerId);
            const claimed = (await (params.ticketId
                ? taskTicketClaim(
                      {
                          ticketId: params.ticketId,
                          workerId,
                          leaseMs: params.leaseMs ?? settings.leaseMs,
                      },
                      $meta,
                  )
                : taskNextClaim(
                      {
                          workerId,
                          leaseMs: params.leaseMs ?? settings.leaseMs,
                          ...filters,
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
             * Whether a person can be reached about this ticket at all.
             *
             * A question travels `chat.prompt.ask`, which needs a conversation. A ticket that names
             * none — a hand-made one, or a mirror row whose channel was never recorded — would have
             * its ticket id sent as a conversation, and the platform answers `the conversation is
             * not one the app can see`. Asking anyway is how the deployed worker died: the refusal
             * came back as an exception out of the tick. So the question is only asked where somebody
             * can answer it, and the claim takes the answer it would have preferred, saying so.
             */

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
            const previousLogin = previous ? await githubLoginOf(previous.engineAccount) : '';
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
                    /**
                     * A question nobody can receive must not cost the host anything.
                     *
                     * The ask travels the deployment's question method, and that method can refuse:
                     * Slack answers `the conversation is not one the app can see` when the bot was
                     * never invited to the ticket's channel. Thrown from here it took the whole worker
                     * down — and even guarded it would leave the ticket leased to a host that can
                     * never finish it. So an undeliverable question hands the ticket back, says why in
                     * the log, and the next pass is another host's chance.
                     */
                    let asked: {
                        promptId: string;
                        answerText?: string;
                        suspended?: boolean;
                        undelivered?: boolean;
                    };
                    try {
                        asked = (await agentQuestionAsk(
                            {
                                sessionId: previousId,
                                ticketId,
                                // The question leads, because the card's title is the first
                                // sentence and a statement there reads as a question nobody can
                                // answer (`@@F-935`). The third answer exists because the truth is
                                // often that the work is over: a session left `running` by a process
                                // that died long ago is not work anybody wants continued (`@@F-936`).
                                question:
                                    'Continue the last session of this ticket? ' +
                                    `It ended as ${previousStatus} — resume it, start a new one, ` +
                                    'or close the ticket if the work is already done.',
                                options: ['resume', 'restart', 'close'],
                                ...channel,
                            },
                            $meta,
                        )) as {
                            promptId: string;
                            answerText?: string;
                            suspended?: boolean;
                            undelivered?: boolean;
                        };
                    } catch (error) {
                        port.log?.warn?.({
                            message: 'a question about the last session could not be asked',
                            ticketId,
                            sessionId: previousId,
                            error: error instanceof Error ? error.message : String(error),
                        });
                        await Promise.resolve(
                            taskTicketRelease(
                                {
                                    ticketId,
                                    workerId,
                                    ticketStatus: 'todo',
                                    ...(previousLogin && {githubLogin: previousLogin}),
                                },
                                $meta,
                            ),
                        ).catch(() => undefined);
                        return {};
                    }
                    if (asked.suspended) {
                        // The question is out — in the ticket's channel, or in the transcript when the
                        // ticket names none — and the session parks on it: the answer resumes it like
                        // any other, and the mark says which kind of wait this is (`@@D-1133`
                        // `@@T-956`).
                        await agentSessionSuspend(
                            {
                                sessionId: previousId,
                                promptId: asked.promptId,
                                reason: 'question',
                                tag: asked.undelivered ? AGENT_PROMPT_TAG : AGENT_ASK_TAG,
                            },
                            $meta,
                        );
                        return {ticket};
                    }
                    const answer = String(asked.answerText ?? '');
                    if (/close|done|finish|drop|nothing/i.test(answer)) {
                        // The work is over: the row that never reported an end is settled and the
                        // ticket is closed, which is what a person saying so means (`@@F-936`).
                        await Promise.resolve(
                            agentSessionEdit(
                                {sessionId: previousId, patch: {status: 'done'}},
                                $meta,
                            ),
                        ).catch(() => undefined);
                        await Promise.resolve(
                            taskTicketRelease(
                                {
                                    ticketId,
                                    workerId,
                                    ticketStatus: 'done',
                                    ...(previousLogin && {githubLogin: previousLogin}),
                                },
                                $meta,
                            ),
                        ).catch(() => undefined);
                        return {};
                    }
                    const restart = /restart|discard|new|fresh/i.test(answer);
                    if (!restart) return {ticket, session: previous, resume: true};
                }
            }
            // The account decides who owns the loop and, for a kind whose workspace lives on a runtime
            // host, where that workspace is (`@@D-708`, `@@D-978`).
            const checked = account
                ? ((await engineAccountCheck({account}, $meta)) as {
                      mode?: string;
                      workspaceRoot?: string;
                      githubLogin?: string;
                  })
                : undefined;
            const remoteRoot = checked?.workspaceRoot;
            /** What the claim knows about the directory before the run, whichever kind it is. */
            type PreparedWorkspace = {
                workspacePath: string;
                baseCommit?: string;
                branch?: string;
                changes?: string[];
                templateBranch?: string;
            };
            const prepared: PreparedWorkspace = remoteRoot
                ? // The runtime host owns this directory and the runtime refuses a session in one that
                  // does not exist, so the folder the deployment keeps for the host is the workspace
                  // itself; the agent clones and pulls into it (`@@D-978`). It is not surveyed here:
                  // the directory belongs to the runtime host and this process cannot read it, so the
                  // reading is a hook the runtime runs and the question is the session's (`@@T-956`).
                  {workspacePath: remoteRoot.replace(/\/+$/, '')}
                : ((await workspaceRepoPrepare({ticketId}, $meta)) as PreparedWorkspace);
            const source = workspaceSourceOf(ticket);
            if (source && source !== prepared.workspacePath) {
                // Hand it back before refusing: a ticket this host will not run has to be free for the
                // host that can.
                await taskTicketRelease(
                    {
                        ticketId,
                        workerId,
                        ticketStatus: 'todo',
                        ...(checked?.githubLogin && {githubLogin: checked.githubLogin}),
                    },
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
                    workerId,
                    workspacePath: prepared.workspacePath,
                    workspaceKind: remoteRoot ? 'remote' : 'local',
                    baseCommit: prepared.baseCommit,
                    // The ticket's own budget becomes the session's ceiling, so a limit is a property
                    // of the work rather than of the deployment that happens to run it (`@@D-1134`).
                    ...(ticket.maxTurns !== undefined &&
                        ticket.maxTurns !== null && {turnLimit: Number(ticket.maxTurns)}),
                },
                $meta,
            )) as {session: Record<string, unknown>};
            /**
             * The work has started, so the ticket says so on the board (`@@D-1141`).
             *
             * A claim is a lease on a host, which the row records in `workerId` and nobody sees on a
             * board; the state is what a person reads. A ticket that stays `todo` while a session
             * works it looks like work nobody picked up, and a release could only hand it to review
             * from a state it never left. So the claim moves it to `inProgress` before the run, and
             * the release's `review` is the row's own next step rather than a jump the workflow has
             * to allow. A ticket already there — a resumed session, a person who moved it — is left
             * alone: the move has to be one the row lists, and the same state is not a move.
             */
            /**
             * Who the work is done as, on the ticket and its GitHub issue (`@@D-1113` `@@D-1356`).
             *
             * The account names a GitHub login, and the claim is the moment that login becomes the
             * ticket's external assignee; the ticket realm pushes the assignment to the issue so
             * the person watching the board and the person watching GitHub see the same worker.
             */
            if (checked?.githubLogin)
                await Promise.resolve(
                    taskTicketAssign({ticketId, githubLogin: checked.githubLogin}, $meta),
                ).catch((error: unknown) => {
                    port.log?.warn?.({
                        agentTicketClaim: ticketId,
                        message: 'the ticket could not be assigned to the account login',
                        error: error instanceof Error ? error.message : String(error),
                    });
                });
            const startedFrom = String(ticket.stateId ?? '');
            await updateChannelTitle(port, port.config, $meta, {
                title: ticket.ticketTitle ? String(ticket.ticketTitle) : ticketId,
                ticketState: 'inProgress',
                ...(channel.conversationId && {channel}),
            });
            if (startedFrom === 'todo' || startedFrom === 'backlog') {
                await Promise.resolve(
                    taskTicketEdit({ticketId, patch: {stateId: 'inProgress'}}, $meta),
                ).catch((error: unknown) => {
                    // A workflow that does not list the move is the deployment's row, not a reason to
                    // refuse the work: the run goes ahead and the state stays what it was.
                    port.log?.warn?.({
                        agentTicketClaim: ticketId,
                        message: 'the ticket could not be moved to in progress',
                        error: error instanceof Error ? error.message : String(error),
                    });
                });
            }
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
                let asked: {
                    promptId: string;
                    answerText?: string;
                    suspended?: boolean;
                    undelivered?: boolean;
                };
                try {
                    asked = (await agentQuestionAsk(
                        {
                            sessionId,
                            ticketId,
                            question:
                                'Use this workspace as it stands? ' +
                                `It is not clean (${what}) — discard that work and start from the ` +
                                'last known state, or continue on top of it.',
                            options: ['discard', 'continue'],
                            ...channel,
                        },
                        $meta,
                    )) as {
                        promptId: string;
                        answerText?: string;
                        suspended?: boolean;
                        undelivered?: boolean;
                    };
                } catch (error) {
                    // The same rule as the question above: a channel that refuses the ask gives the
                    // ticket back, and the session this claim opened settles rather than waiting for
                    // an answer nobody was asked for.
                    port.log?.warn?.({
                        message: 'a question about the workspace could not be asked',
                        ticketId,
                        sessionId,
                        error: error instanceof Error ? error.message : String(error),
                    });
                    await Promise.resolve(
                        agentSessionEdit({sessionId, patch: {status: 'failed'}}, $meta),
                    ).catch(() => undefined);
                    await Promise.resolve(
                        taskTicketRelease(
                            {
                                ticketId,
                                workerId,
                                ticketStatus: 'todo',
                                ...(checked?.githubLogin && {githubLogin: checked.githubLogin}),
                            },
                            $meta,
                        ),
                    ).catch(() => undefined);
                    return {};
                }
                if (asked.suspended) {
                    // Nobody answered yet: the session parks with the question, and the answer
                    // resumes it — asked in the channel, or written into the transcript when the
                    // ticket has none (`@@T-956`).
                    await agentSessionSuspend(
                        {
                            sessionId,
                            promptId: asked.promptId,
                            reason: 'question',
                            tag: asked.undelivered ? AGENT_PROMPT_TAG : AGENT_ASK_TAG,
                        },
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
