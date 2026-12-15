import type {IAgentPeakHours} from '@feasibleone/blong';
import {handler, type IMeta} from '@feasibleone/blong';
import {decide} from '@feasibleone/lukaot';

import vocabulary from '../../lukaot/signal.ts';
import {inPeakWindow} from '../peakWindow.ts';
import type {IAgentSessionRunResult} from '../session/agentSessionRun.ts';
import {agentSettings, ticketFilterOf, type IAgentDispatchPort} from '../settings.ts';

/**
 * `agent.worker.tick` — one pass: the inbox, then a claim.
 *
 * The inbox comes first because an answer that has already arrived is work this host can finish without
 * taking anything new, and a tick that claimed before looking would leave a resumed session waiting
 * behind a fresh ticket (`@@D-704`).
 *
 * A tick with no engine account configured does not claim: taking a ticket and then having nothing to
 * run it with turns a configuration mistake into a lease the pool has to wait out.
 */
export interface IAgentWorkerTickParams {
    workerId?: string;
    engineAdapter?: string;
    engineAccount?: string;
    engineMode?: 'step' | 'native';
    /**
     * The pool filters this pass uses, overriding the deployment's block.
     *
     * The same statement `agent.ticket.claim` takes (`@@D-1236`): a caller that keeps a pool of its
     * own names it, and the worker's host tag decides eligibility beside it.
     */
    ticket?: {ticketTypeId?: string; tagName?: string; assigneeKey?: string};
}

/**
 * The states a session of this host is in while it is still spending the host's attention.
 *
 * `running` and `awaiting` are a turn in flight; `suspended` is a session parked for an answer, and
 * `claimed` is a row a moment old — neither is work happening now, and counting them would let one
 * unanswered question idle a host for ever (`@@D-1111`).
 */
const BUSY_STATUSES = new Set(['running', 'awaiting']);

/**
 * The prompt a session starts with, written per kind of ticket.
 *
 * A deployment writes it (`ticket.prompt`) with the placeholders a model needs to find the ticket,
 * because the sentences that tell it to run `blong-dev plan claim` belong to the harness that
 * deploys the realm, not to the realm (`@@D-1112`). A deployment that writes none gets the ticket's
 * description, which is what this always passed.
 *
 * The map is keyed by `ticketTypeId`, with `default` for a type nobody wrote one for, because the
 * prompts are not interchangeable: a plan is a document the model fetches and works through, while a
 * task is the instruction itself. Putting a plan's text in the prompt doubles every token the plan
 * already costs when it is read, which is what a single prompt with `{ticketDescription}` did to a
 * twenty-five kilobyte plan.
 *
 * `{ticketDescription}` is the ticket's own text, and it is the placeholder a prompt for a small
 * ticket wants; a prompt for a plan leaves it out.
 */
export const promptOf = (
    template: string | Record<string, string> | undefined,
    ticket: Record<string, unknown>,
): string => {
    const description = String(ticket.ticketDescription ?? ticket.ticketTitle ?? '');
    const chosen =
        template === undefined
            ? undefined
            : typeof template === 'string'
              ? template
              : (template[String(ticket.ticketTypeId ?? '')] ?? template.default);
    if (chosen === undefined || chosen.trim() === '') return description;
    return chosen
        .replace(/\{ticketId\}/g, String(ticket.ticketId ?? ''))
        .replace(/\{ticketTitle\}/g, String(ticket.ticketTitle ?? ''))
        .replace(/\{ticketUrl\}/g, String(ticket.externalUrl ?? ''))
        .replace(/\{ticketDescription\}/g, description);
};

export default handler(
    ({
        lib,
        handler: {
            'db/agentAnswerFind': agentAnswerFind,
            'db/agentSessionGet': agentSessionGet,
            'db/agentSessionFind': agentSessionFind,
            'db/agentAnswerConsume': agentAnswerConsume,
            agentSessionResume,
            agentTicketClaim,
            agentSessionRun,
            engineAccountCheck,
            taskNextPeek,
            taskTicketEdit,
            taskTicketExpire,
            taskTicketRenew,
        },
    }) => ({
        async agentWorkerTick(params: IAgentWorkerTickParams, $meta: IMeta) {
            const port = this as unknown as IAgentDispatchPort;
            const settings = agentSettings(port.config);
            // A worker is the engine account it runs: one session at a time per account, and the
            // account alias is the host a plan claim names. The pod that happens to run this
            // process is not an identity — its name changes with every rollout, so a claim written
            // under it is one no worker ever matches (`@@D-1236`). Read before the inbox, because
            // the answer a parked session waits for is matched by the same value.
            const account = params.engineAccount ?? settings.engineAccount;
            const workerId = params.workerId ?? account;
            /** What this worker asks the pool for: unassigned tickets or its own host's (`@@D-1236`). */
            const filters = ticketFilterOf(params.ticket ?? settings.ticket, workerId);
            /**
             * Mark the ticket this pass would have taken, so the queue is visible while it waits.
             *
             * A peek rather than a claim (`@@D-1116`): the ticket stays free for the pass that can
             * start it, and the mark is a tag on it — the same one the claim clears when it does.
             */
            const markQueued = async (
                filters: {
                    ticketTypeId?: string;
                    tagNames?: string[];
                    hostTag?: string;
                    hostTagPrefix?: string;
                    assigneeKey?: string;
                    queuedTag?: string;
                },
                meta: IMeta,
            ): Promise<void> => {
                const queuedTag = filters.queuedTag ?? 'queued';
                const waiting = (await taskNextPeek(
                    {
                        ...(filters.ticketTypeId && {ticketTypeId: filters.ticketTypeId}),
                        ...(filters.tagNames &&
                            filters.tagNames.length > 0 && {tagNames: filters.tagNames}),
                        ...(filters.hostTag && {hostTag: filters.hostTag}),
                        ...(filters.hostTagPrefix && {hostTagPrefix: filters.hostTagPrefix}),
                        ...(filters.assigneeKey && {assigneeKey: filters.assigneeKey}),
                    },
                    meta,
                )) as {ticket?: Record<string, unknown>; tagName?: string[]};
                const ticketId = waiting?.ticket ? String(waiting.ticket.ticketId ?? '') : '';
                if (!ticketId) return;
                const tags = waiting.tagName ?? [];
                if (tags.includes(queuedTag)) return;
                await taskTicketEdit(
                    {ticketId, tag: [...tags, queuedTag].map(tagName => ({tagName}))},
                    meta,
                );
                port.signal?.agentTicketQueued?.({workerId, ticketId});
            };
            let resumed = 0;
            const waiting = (await agentAnswerFind({consumed: false, limit: 10}, $meta)) as {
                answers: Array<Record<string, unknown>>;
            };
            for (const answer of waiting.answers ?? []) {
                const sessionId = answer.sessionId ? String(answer.sessionId) : undefined;
                if (!sessionId) continue;
                const found = (await agentSessionGet({sessionId}, $meta)) as {
                    session?: Record<string, unknown>;
                };
                const session = found.session;
                if (!session) continue;
                if (String(session.status ?? '') !== 'suspended') continue;
                if (String(session.workerId ?? '') !== workerId) continue;
                await agentAnswerConsume({answerId: String(answer.answerId)}, $meta);
                try {
                    await agentSessionResume(
                        {
                            sessionId,
                            answer: {
                                promptId: String(answer.promptId ?? ''),
                                answerText: String(answer.answerText ?? ''),
                                senderName: answer.senderName
                                    ? String(answer.senderName)
                                    : undefined,
                            },
                        },
                        $meta,
                    );
                } catch (err) {
                    // A suspended session with no checkpoint cannot be replayed, and one such row must
                    // not stop the tick from resuming the others: recovery purges it once it is stale.
                    // The identifier a declared error carries is its `type` — `agentCheckpointMissing`
                    // is the name in `lukaot/error.ts` — and reading `code` there matched nothing, so
                    // this branch never ran and one session that could not be replayed failed the whole tick (`@@T-718`).
                    const failure = err as {type?: string; code?: string};
                    if ((failure.type ?? failure.code) !== 'agentCheckpointMissing') throw err;
                    port.signal?.agentSessionUnrecoverable?.({sessionId: String(sessionId)});
                    continue;
                }
                resumed += 1;
                // The session is drawn from what its worker announced: the identifier says what
                // happened, the checkpoint says where in the flow it happened (`@@T-717`).
                port.signal?.agentSessionResumed?.({sessionId: String(sessionId)});
                lib.checkpoint?.('agent.session.resumed', {sessionId: String(sessionId)});
            }
            /**
             * Extend the leases this host still holds for work it is not running right now.
             *
             * A parked session (`suspended`) is not busy — an unanswered question must not idle the
             * host — but its ticket is still this host's: without a renewal the lease would run out
             * while a person reads the question, and another host would start work this one will
             * resume. The run's own heartbeat covers a session that is executing; this covers the one
             * that is waiting (`@@D-1107`).
             */
            const parked = (await agentSessionFind(
                {workerId, status: 'suspended', limit: 20},
                $meta,
            )) as {sessions?: Array<Record<string, unknown>>};
            for (const session of parked.sessions ?? []) {
                const ticketId = String(session.ticketId ?? '');
                if (!ticketId || String(session.source ?? 'ticket') !== 'ticket') continue;
                await (
                    taskTicketRenew(
                        {ticketId, workerId, leaseMs: settings.leaseMs},
                        $meta,
                    ) as Promise<unknown>
                ).catch(() => undefined);
            }
            // A lease that has run out is not offered to this host: the ticket went to review with
            // an `expired` tag so a person can see what stopped, and the pool can start something
            // else (`@@D-1269`). The renewal above keeps this host's own parked work alive first.
            await (taskTicketExpire({}, $meta) as Promise<unknown>).catch(() => undefined);
            /**
             * Whether to take a ticket, decided where each answer is announced.
             *
             * A decision's rationale belongs to the **next record** in the scope, so it is taken beside
             * the line that states its consequence rather than once at the top: the claim below is an
             * `await` over the pool, and its own records would take the rationale away from the line
             * that says what the worker decided (`@@D-933`).
             */
            const decideClaim = (): boolean | undefined =>
                decide(vocabulary.decision.agentClaim, {account: account.length > 0}, [
                    {
                        name: 'noAccount',
                        when: values => values.account === false,
                        run: () => false,
                    },
                    {name: 'claim', when: () => true, run: () => true},
                ]);
            if (!account) {
                decideClaim();
                const reason = 'no engine account is configured';
                port.signal?.agentWorkerIdle?.({workerId, reason});
                return {claimed: false, resumed, reason};
            }
            // One session at a time, and none inside the hours this account's provider charges more
            // (`@@D-1110`): a second session spends the token cache the first one warmed, and a
            // ticket that started at peak pays double for the same work. Both are refusals rather
            // than failures — the work waits for this host (`@@D-1111`).
            const accountInfo = (await engineAccountCheck({account}, $meta)) as {
                peakHours?: IAgentPeakHours;
            };
            const running = (await agentSessionFind({workerId, limit: 20}, $meta)) as {
                sessions?: Array<Record<string, unknown>>;
            };
            // A row is this host's work only while it is fresh: a session a killed process left in
            // `running` would otherwise hold the host for ever, and recovery — not the tick — is
            // what decides about a stale one (`@@F-812`).
            const staleBefore = Date.now() - settings.busyTtlMs;
            const busy = (running.sessions ?? []).some(session => {
                if (!BUSY_STATUSES.has(String(session.status ?? ''))) return false;
                const touched = session.updatedAt ?? session.lastActivityAt;
                if (touched === undefined || touched === null) return true;
                const at = new Date(String(touched)).getTime();
                return Number.isNaN(at) ? true : at >= staleBefore;
            });
            const peak = inPeakWindow(accountInfo?.peakHours);
            if (busy || peak) {
                decideClaim();
                const reason = busy
                    ? 'a session is already running on this host'
                    : 'the account is inside a peak window';
                // The wait is recorded where the person who assigned the ticket reads it: this pass
                // looks at the ticket it would have taken and marks it, rather than taking it and
                // handing it back (`@@D-1116`).
                await markQueued({...filters, queuedTag: settings.ticket.queuedTag}, $meta);
                port.signal?.agentWorkerIdle?.({workerId, reason});
                return {claimed: false, resumed, reason};
            }
            const claimed = (await agentTicketClaim(
                {
                    workerId,
                    engineAdapter: params.engineAdapter ?? settings.engineAdapter,
                    engineAccount: account,
                    engineMode: params.engineMode,
                    ...(params.ticket && {ticket: params.ticket}),
                },
                $meta,
            )) as {
                ticket?: Record<string, unknown>;
                session?: Record<string, unknown>;
                resume?: boolean;
            };
            if (!claimed?.ticket || !claimed.session) return {claimed: false, resumed};
            const sessionId = String(claimed.session.sessionId);
            const ticket = claimed.ticket;
            // The claim is what opens a session's flow, so it is announced before the work starts and
            // named by the ticket and the worker that took it — with the decision that caused it.
            decideClaim();
            port.signal?.agentTicketClaimed?.({
                workerId,
                ticketId: String(ticket.ticketId ?? ''),
            });
            lib.checkpoint?.('agent.ticket.claimed', {
                ticketId: String(ticket.ticketId ?? ''),
                sessionId,
            });
            const run = (await (claimed.resume
                ? // The claim decided this ticket's work already exists, so the session is carried on
                  // from its checkpoint rather than opened again (`@@D-1133`).
                  agentSessionResume(
                      {
                          sessionId,
                          workerId,
                          channel: {
                              platform: ticket.platformName
                                  ? String(ticket.platformName)
                                  : undefined,
                              account: ticket.accountAlias
                                  ? String(ticket.accountAlias)
                                  : undefined,
                              conversationId: ticket.conversationId
                                  ? String(ticket.conversationId)
                                  : undefined,
                          },
                      },
                      $meta,
                  )
                : agentSessionRun(
                      {
                          sessionId,
                          workerId,
                          prompt: promptOf(settings.ticket?.prompt, ticket),
                          // The start announcement links it, so the work is one click away from the
                          // channel that was told about it (`@@D-1140`).
                          ticketUrl: ticket.externalUrl ? String(ticket.externalUrl) : undefined,
                          channel: {
                              platform: ticket.platformName
                                  ? String(ticket.platformName)
                                  : undefined,
                              account: ticket.accountAlias
                                  ? String(ticket.accountAlias)
                                  : undefined,
                              conversationId: ticket.conversationId
                                  ? String(ticket.conversationId)
                                  : undefined,
                          },
                      },
                      $meta,
                  ))) as IAgentSessionRunResult;
            return {claimed: true, resumed, sessionId, status: run.status, steps: run.steps};
        },
    }),
);
