import type {IAgentPeakHours} from '@feasibleone/blong';
import {handler, type IMeta} from '@feasibleone/blong';

import {agentSignalVocabulary} from '../../lukaot/signal.ts';
import {inPeakWindow} from '../../source/peakWindow.ts';
import type {IAgentSessionRunResult} from '../session/agentSessionRun.ts';
import {
    AGENT_ACTIVE_STATUSES,
    agentSettings,
    sessionIsStale,
    ticketFilterOf,
    type IAgentDispatchPort,
} from '../../source/settings.ts';
import {isWorkerReserved} from './workerPool.ts';

/**
 * `agent.worker.tick` — one pass per worker: the inbox, then a claim.
 *
 * A worker is a `kind: copilot` account in `agent.engine.accounts`, one per runtime host; the tick
 * calls `engine.account.list` and runs each account as its own worker identity, with the account
 * alias as both `workerId` and the `plan-host:` name. A call that names `workerId` or `engineAccount`
 * asks for one pass under that identity instead — a test or a manual claim. The inbox comes first
 * because an answer that has already arrived is work this host can finish without taking anything
 * new, and a tick that claimed before looking would leave a resumed session waiting behind a fresh
 * ticket (`@@D-704`).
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
 * How many stale sessions one pass may revive.
 *
 * A recovery is a full run, and a database that accumulated stale rows must not make one pass pretend
 * to be a week of work: the rest wait for the next tick, newest first.
 */
const MAX_REVIVES_PER_PASS = 5;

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

/** One worker an automatic tick owns: the copilot account alias is both its host and its account. */
export interface IWorkerIdentity {
    workerId: string;
    engineAccount: string;
}

/**
 * Whether a failed lease renewal says the ticket is no longer this worker's (`@@D-1491`).
 *
 * `ticket.ticket.renew` refuses a ticket that names another holder or nobody, and one that is gone:
 * the lease expired and the ticket was handed to review (`@@D-1269`), or another worker claimed it.
 * A declared error arrives thrown in-process, as an array from the error factory, or rendered in a
 * row across a dispatch, so the identifier is read from any of the three shapes.
 */
const leaseLost = (error: unknown): boolean => {
    const first = Array.isArray(error) ? error[0] : error;
    const failure = first as {type?: string; code?: string; message?: string} | undefined;
    const id = String(failure?.type ?? failure?.code ?? '');
    if (id === 'ticketNotClaimable' || id === 'ticketNotFound') return true;
    if (id !== '') return false;
    return /cannot be claimed by|does not exist/i.test(String(failure?.message ?? ''));
};

/** What one worker's pass answered; the aggregate tick keeps one of these per worker. */
export interface IWorkerTickResult {
    workerId: string;
    engineAccount: string;
    claimed: boolean;
    resumed: number;
    /** Stale sessions of this host that the pass revived before it looked for work. */
    revived?: number;
    reason?: string;
    sessionId?: string;
    status?: string;
    steps?: number;
}

/**
 * Which workers a tick pass owns.
 *
 * An explicit `workerId` or `engineAccount` asks for one pass under that identity (a test, a manual
 * call, or a deployment that runs one account). The clock calls the tick with neither, and then the
 * workers are the configured `kind: copilot` accounts: each alias is one runtime host and one
 * `plan-host:` name, so a deployment carrying `nuc` and `minisforum` runs both workers without one
 * taking the other's ticket. A non-copilot account is not a worker; an account list that cannot be
 * read falls back to the deployment's default so a process with an older engine adapter still ticks
 * (`@@D-1270`).
 */
export const workerAccountsOf = (
    params: IAgentWorkerTickParams,
    settings: {engineAccount?: string},
    accounts: Array<{account?: unknown; kind?: unknown}> = [],
): IWorkerIdentity[] => {
    if (params.engineAccount !== undefined || params.workerId !== undefined) {
        const engineAccount = params.engineAccount ?? settings.engineAccount ?? '';
        return [{workerId: params.workerId ?? engineAccount, engineAccount}];
    }
    const copilots = accounts
        .filter(entry => String(entry.kind ?? '') === 'copilot')
        .map(entry => String(entry.account ?? ''))
        .filter(Boolean);
    if (copilots.length > 0) {
        return copilots.map(account => ({workerId: account, engineAccount: account}));
    }
    if (accounts.length === 0 && settings.engineAccount) {
        return [{workerId: settings.engineAccount, engineAccount: settings.engineAccount}];
    }
    return [];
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
            agentSessionRevive,
            agentSessionStop,
            agentTicketClaim,
            agentChatQueuedRun,
            agentSessionRun,
            engineAccountCheck,
            engineAccountList,
            taskNextPeek,
            taskTicketEdit,
            taskTicketExpire,
            taskTicketRenew,
        },
    }) => ({
        async agentWorkerTick(params: IAgentWorkerTickParams, $meta: IMeta) {
            const port = this as unknown as IAgentDispatchPort;
            const settings = agentSettings(port.config);
            let listed: Array<{account?: unknown; kind?: unknown}> = [];
            const explicit = params.engineAccount !== undefined || params.workerId !== undefined;
            if (!explicit) {
                try {
                    const answer = (await engineAccountList({}, $meta)) as {
                        accounts?: Array<{account?: unknown; kind?: unknown}>;
                    };
                    listed = answer?.accounts ?? [];
                } catch (error) {
                    // A process with an engine adapter that cannot answer the list keeps the old
                    // single-worker fallback instead of claiming nothing.
                    port.log?.warn?.({
                        agentWorkerTick: 'could not list the engine accounts',
                        error: error instanceof Error ? error.message : String(error),
                    });
                }
            }
            const workers = workerAccountsOf(params, settings, listed);
            if (workers.length === 0) {
                return {
                    claimed: false,
                    resumed: 0,
                    reason: 'no copilot worker account is configured',
                };
            }
            /**
             * Mark the ticket this pass would have taken, so the queue is visible while it waits.
             *
             * A peek rather than a claim (`@@D-1116`): the ticket stays free for the pass that can
             * start it, and the mark is a tag on it — the same one the claim clears when it does.
             */
            const markQueued = async (
                worker: IWorkerIdentity,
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
                port.signal?.agentTicketQueued?.({workerId: worker.workerId, ticketId});
            };
            /**
             * The inbox half of one worker's pass: resume its waiting answers, then renew its
             * parked leases. Every worker does this before the expiry sweep so one worker's sweep
             * cannot expire another worker's parked ticket that is about to be renewed.
             */
            const inboxPass = async (worker: IWorkerIdentity): Promise<number> => {
                let resumed = 0;
                // Answers are looked up through this worker's parked sessions rather than through
                // the whole answer table: a stale answer left by a previous run for another session
                // must not fill the batch and starve the answer this worker is waiting for
                // (`@@D-1344`).
                const waitingSessions = (await agentSessionFind(
                    {workerId: worker.workerId, status: 'suspended', limit: 50},
                    $meta,
                )) as {sessions?: Array<Record<string, unknown>>};
                for (const waitingSession of waitingSessions.sessions ?? []) {
                    const waitingSessionId = String(waitingSession.sessionId ?? '');
                    if (!waitingSessionId) continue;
                    const waiting = (await agentAnswerFind(
                        {sessionId: waitingSessionId, consumed: false, limit: 10},
                        $meta,
                    )) as {answers: Array<Record<string, unknown>>};
                    for (const answer of waiting.answers ?? []) {
                        const sessionId = answer.sessionId
                            ? String(answer.sessionId)
                            : waitingSessionId;
                        if (!sessionId) continue;
                        const found = (await agentSessionGet({sessionId}, $meta)) as {
                            session?: Record<string, unknown>;
                        };
                        const session = found.session;
                        if (!session) continue;
                        if (String(session.status ?? '') !== 'suspended') continue;
                        if (String(session.workerId ?? '') !== worker.workerId) continue;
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
                            if ((failure.type ?? failure.code) !== 'agentCheckpointMissing')
                                throw err;
                            port.signal?.agentSessionUnrecoverable?.({
                                sessionId: String(sessionId),
                            });
                            continue;
                        }
                        resumed += 1;
                        // The session is drawn from what its worker announced: the identifier says what
                        // happened, the checkpoint says where in the flow it happened (`@@T-717`).
                        port.signal?.agentSessionResumed?.({sessionId: String(sessionId)});
                        lib.checkpoint?.('agent.session.resumed', {sessionId: String(sessionId)});
                    }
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
                    {workerId: worker.workerId, status: 'suspended', limit: 20},
                    $meta,
                )) as {sessions?: Array<Record<string, unknown>>};
                for (const session of parked.sessions ?? []) {
                    const ticketId = String(session.ticketId ?? '');
                    if (!ticketId || String(session.source ?? 'ticket') !== 'ticket') continue;
                    try {
                        await (taskTicketRenew(
                            {ticketId, workerId: worker.workerId, leaseMs: settings.leaseMs},
                            $meta,
                        ) as Promise<unknown>);
                    } catch (error) {
                        // A lease that cannot be renewed because the ticket no longer names this
                        // worker stays lost on every later tick: retrying logs the same refusal for
                        // ever, and a parked question resumed without a lease would let the pool hand
                        // the ticket to a second worker. Stop the session so the question is
                        // withdrawn and a person continues it with a prompt (`@@D-1491`).
                        if (!leaseLost(error)) continue;
                        const sessionId = String(session.sessionId ?? '');
                        if (!sessionId) continue;
                        await Promise.resolve(
                            agentSessionStop(
                                {
                                    sessionId,
                                    reason: 'the ticket lease is no longer held by this worker',
                                },
                                $meta,
                            ),
                        ).catch(stopError => {
                            port.log?.warn?.({
                                agentWorkerTick:
                                    'a parked session whose lease was lost could not be stopped',
                                sessionId,
                                error:
                                    stopError instanceof Error
                                        ? stopError.message
                                        : String(stopError),
                            });
                        });
                    }
                }
                return resumed;
            };
            /**
             * The stale half of this worker's pass: sessions a dead process left in an active state.
             *
             * A crashed run never writes its end, so the row stays `running` and the page says it is
             * still working for ever. The heartbeat is what keeps a live run fresh, so a row past the
             * busy window is a process that is gone and its session is this host's to revive — before
             * the claim pass, so the worker does not take new work while its own session is stuck.
             */
            const revivePass = async (worker: IWorkerIdentity): Promise<number> => {
                let revived = 0;
                for (const status of AGENT_ACTIVE_STATUSES) {
                    if (revived >= MAX_REVIVES_PER_PASS) break;
                    const found = (await agentSessionFind(
                        {workerId: worker.workerId, status, limit: 50},
                        $meta,
                    )) as {sessions?: Array<Record<string, unknown>>};
                    for (const session of found.sessions ?? []) {
                        if (revived >= MAX_REVIVES_PER_PASS) break;
                        const sessionId = String(session.sessionId ?? '');
                        if (!sessionId || !sessionIsStale(session, settings.busyTtlMs)) continue;
                        try {
                            const result = (await agentSessionRevive(
                                {sessionId, workerId: worker.workerId, reason: 'crash'},
                                $meta,
                            )) as {revived?: boolean};
                            if (result?.revived) revived += 1;
                        } catch (error) {
                            port.log?.warn?.({
                                agentWorkerTick: 'a stale session could not be revived',
                                sessionId,
                                error: error instanceof Error ? error.message : String(error),
                            });
                        }
                    }
                }
                return revived;
            };
            const resumedByWorker: number[] = [];
            for (const worker of workers) resumedByWorker.push(await inboxPass(worker));
            const revivedByWorker: number[] = [];
            for (const worker of workers) revivedByWorker.push(await revivePass(worker));
            // A lease that has run out is not offered to any host: the ticket goes to review with
            // an `expired` tag so a person can see what stopped, and the pool can start something
            // else (`@@D-1269`). The renewals above keep parked work alive first.
            await (taskTicketExpire({}, $meta) as Promise<unknown>).catch(() => undefined);
            const claimPass = async (
                worker: IWorkerIdentity,
                resumed: number,
                revived: number,
            ): Promise<IWorkerTickResult> => {
                const {workerId, engineAccount: account} = worker;
                /** What this worker asks the pool for: unassigned tickets or its own host's (`@@D-1236`). */
                const filters = ticketFilterOf(params.ticket ?? settings.ticket, workerId);
                /**
                 * Whether to take a ticket, decided where each answer is announced.
                 *
                 * A decision's rationale belongs to the **next record** in the scope, so it is taken beside
                 * the line that states its consequence rather than once at the top: the claim below is an
                 * `await` over the pool, and its own records would take the rationale away from the line
                 * that says what the worker decided (`@@D-933`).
                 */
                const decideClaim = (): boolean | undefined =>
                    lib.decide(
                        {id: 'agentClaim', ...agentSignalVocabulary.decision.agentClaim},
                        {account: account.length > 0},
                        [
                            {
                                name: 'noAccount',
                                when: values => values.account === false,
                                run: () => false,
                            },
                            {name: 'claim', when: () => true, run: () => true},
                        ],
                    );
                const answer = (
                    result: Omit<IWorkerTickResult, 'workerId' | 'engineAccount' | 'resumed'>,
                ) => ({
                    workerId,
                    engineAccount: account,
                    resumed,
                    ...(revived > 0 && {revived}),
                    ...result,
                });
                if (!account) {
                    decideClaim();
                    const reason = 'no engine account is configured';
                    port.signal?.agentWorkerIdle?.({workerId, reason});
                    return answer({claimed: false, reason});
                }
                // One session at a time, and none inside the hours this account's provider charges more
                // (`@@D-1110`): a second session spends the token cache the first one warmed, and a
                // ticket that started at peak pays double for the same work. Both are refusals rather
                // than failures — the work waits for this host (`@@D-1111`).
                const accountInfo = (await engineAccountCheck({account}, $meta)) as {
                    reachable?: boolean;
                    peakHours?: IAgentPeakHours;
                    error?: string;
                };
                if (accountInfo?.reachable === false) {
                    decideClaim();
                    const reason = `the engine account ${account} is not reachable${
                        accountInfo.error ? `: ${accountInfo.error}` : ''
                    }`;
                    port.signal?.agentWorkerIdle?.({workerId, reason});
                    return answer({claimed: false, reason});
                }
                const running = (await agentSessionFind({workerId, limit: 20}, $meta)) as {
                    sessions?: Array<Record<string, unknown>>;
                };
                // A row is this host's work only while it is fresh: a session a killed process left in
                // `running` would otherwise hold the host for ever, and recovery — not the tick — is
                // what decides about a stale one (`@@F-812`).
                const staleBefore = Date.now() - settings.busyTtlMs;
                const busySession = (running.sessions ?? []).some(session => {
                    if (!BUSY_STATUSES.has(String(session.status ?? ''))) return false;
                    const touched = session.updatedAt ?? session.lastActivityAt;
                    if (touched === undefined || touched === null) return true;
                    const at = new Date(String(touched)).getTime();
                    return Number.isNaN(at) ? true : at >= staleBefore;
                });
                const reserved = isWorkerReserved(account);
                const busy = reserved || busySession;
                const peak = inPeakWindow(accountInfo?.peakHours);
                if (busy || peak) {
                    decideClaim();
                    const reason = busySession
                        ? 'a session is already running on this host'
                        : reserved
                          ? 'a chat turn is reserving this host'
                          : 'the account is inside a peak window';
                    // The wait is recorded where the person who assigned the ticket reads it: this pass
                    // looks at the ticket it would have taken and marks it, rather than taking it and
                    // handing it back (`@@D-1116`).
                    await markQueued(
                        worker,
                        {...filters, queuedTag: settings.ticket.queuedTag},
                        $meta,
                    );
                    port.signal?.agentWorkerIdle?.({workerId, reason});
                    return answer({claimed: false, reason});
                }
                // Chat turns waiting on the ticket-backed queue are answered before ordinary
                // tickets, with the same one-session / peak rules already checked above (`@@D-1343`).
                const queuedChat = (await agentChatQueuedRun(
                    {workerId, engineAccount: account},
                    $meta,
                )) as {
                    claimed?: boolean;
                    ticketId?: string;
                    sessionId?: string;
                    status?: string;
                    steps?: number;
                };
                if (queuedChat?.claimed) {
                    const ticketId = String(queuedChat.ticketId ?? '');
                    decideClaim();
                    port.signal?.agentTicketClaimed?.({workerId, ticketId});
                    lib.checkpoint?.('agent.ticket.claimed', {
                        ticketId,
                        ...(queuedChat.sessionId && {sessionId: queuedChat.sessionId}),
                    });
                    return answer({
                        claimed: true,
                        ...(queuedChat.sessionId && {sessionId: queuedChat.sessionId}),
                        ...(queuedChat.status && {status: queuedChat.status}),
                        ...(queuedChat.steps !== undefined && {steps: queuedChat.steps}),
                    });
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
                if (!claimed?.ticket || !claimed.session) return answer({claimed: false});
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
                              ticketUrl: ticket.externalUrl
                                  ? String(ticket.externalUrl)
                                  : undefined,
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
                return answer({
                    claimed: true,
                    sessionId,
                    ...(run.status !== undefined && {status: run.status}),
                    ...(run.steps !== undefined && {steps: run.steps}),
                });
            };
            const results: IWorkerTickResult[] = [];
            for (let index = 0; index < workers.length; index += 1)
                results.push(
                    await claimPass(
                        workers[index]!,
                        resumedByWorker[index] ?? 0,
                        revivedByWorker[index] ?? 0,
                    ),
                );
            if (explicit || results.length === 1) return {...results[0], workers: results};
            return {
                workers: results,
                claimed: results.some(result => result.claimed),
                resumed: results.reduce((sum, result) => sum + result.resumed, 0),
                revived: results.reduce((sum, result) => sum + (result.revived ?? 0), 0),
            };
        },
    }),
);
