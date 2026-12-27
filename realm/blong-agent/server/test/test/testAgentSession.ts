import {randomUUID} from 'node:crypto';
import {hostname} from 'node:os';

import type {IAssert, IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';

import {chatQueueTurnOf} from '../../../orchestrator/chat/chatQueue.ts';
import {channelTitleCalls, channelTitleStubReset} from '../../../source/channelTitleStub.ts';
import {gateStage, seedTicket, seedTickets} from '../../../source/ticketSeed.ts';

/**
 * The session, as the worker and the answer path experience it.
 *
 * Every step drives the realm's own methods — a tick claims and runs, an answer is delivered the way a
 * platform delivers one — and reads the session, its checkpoints and its events afterwards. That is the
 * contract a deployment and a person behind `blong-chat` share, so the test asserts on the rows rather
 * than on what a handler returned on the way (`@@T-570`).
 *
 * The engine is the `sim` account: the three turns and the tool calls are a script, so the loop,
 * the checkpoint-per-step and the human question are observable without a key or a network.
 */
interface IClaimResult {
    ticket?: {ticketId?: string};
    session?: Record<string, unknown>;
}

interface ITickResult {
    claimed?: boolean;
    status?: string;
    steps?: number;
    sessionId?: string;
    resumed?: number;
}

const thisHost = (): string => process.env.HOSTNAME ?? hostname();

export default handler(context => {
    const {group} = context.lib;
    const {
        agentWorkerTick,
        agentSessionGet,
        agentSessionFind,
        agentSessionStart,
        agentSessionLink,
        agentSessionPrompt,
        agentSessionRun,
        agentSessionSteer,
        agentSessionStop,
        agentPersonaAdd,
        agentChatReceive,
        agentChatEnqueue,
        agentSessionAnnounce,
        agentQuestionAsk,
        engineSessionSteer,
        engineSessionStop,
        agentSessionAdd,
        agentSessionEdit,
        agentSessionExport,
        agentSessionSuspend,
        agentAnswerReceive,
        agentAnswerAdd,
        agentSessionGate,
        agentTicketClaim,
        agentTicketRelease,
        ticketTicketGet,
        agentCheckpointLastGet,
        agentEventFind,
        ticketTicketAdd,
    } = context.handler;
    const $meta = {} as IMeta;
    /** A failure, as the identifier or the sentence the caller met. */
    const refused = async (run: unknown): Promise<string> => {
        try {
            await run;
            return '';
        } catch (error) {
            const first = Array.isArray(error) ? error[0] : error;
            const failure = first as {code?: string; message?: string; type?: string};
            return String(failure?.type ?? failure?.code ?? failure?.message ?? error);
        }
    };
    const refusedMessage = async (run: unknown): Promise<string> => {
        try {
            await run;
            return '';
        } catch (error) {
            const first = Array.isArray(error) ? error[0] : error;
            const failure = first as {message?: string; print?: string};
            return String(failure?.message ?? failure?.print ?? error);
        }
    };
    const kinds = async (sessionId: string): Promise<string[]> => {
        const found = (await agentEventFind({sessionId, limit: 100}, $meta)) as {
            events: Array<Record<string, unknown>>;
        };
        return found.events.map(event => String(event.kind));
    };
    const statusOf = async (sessionId: string): Promise<string> => {
        const found = (await agentSessionGet({sessionId}, $meta)) as {
            session?: Record<string, unknown>;
        };
        return String(found.session?.status ?? '');
    };
    /** Wait for a detached run to move the row, bounded so a hung loop fails the test rather than the run. */
    const settle = async (sessionId: string): Promise<string> => {
        let status = '';
        for (let attempt = 0; attempt < 200; attempt += 1) {
            status = await statusOf(sessionId);
            if (status === 'done' || status === 'failed' || status === 'stopped') return status;
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        return status;
    };
    /**
     * Wait for this host to have nothing running.
     *
     * The busy refusal is the worker's own rule, so a tick that asserts `claimed: true` asserts a race
     * when a run an earlier step started is still in flight: a slower runner kept one alive past the
     * test that started it and the next tick was refused, which is a test asserting the wrong thing
     * rather than the realm misbehaving. Bounded, so a session that never ends fails here with a
     * sentence instead of hanging.
     */
    const idle = async (): Promise<void> => {
        for (let attempt = 0; attempt < 200; attempt += 1) {
            const found = (await agentSessionFind(
                {workerId: thisHost(), status: 'running', limit: 5},
                $meta,
            )) as {sessions?: Array<Record<string, unknown>>};
            if ((found.sessions ?? []).length === 0) return;
            await new Promise(resolve => setTimeout(resolve, 50));
        }
    };
    /**
     * The session the previous step left, when no ticket was left to claim.
     *
     * This host's own session, **and one that can be resumed**: a session with no checkpoint has
     * nothing to continue from, and the answer path refuses it with `agentCheckpointMissing` — a
     * fixture another group wrote, a row standing in for a busy host, is not this step's session
     * even when it is the newest of the host's (`@@F-931`).
     */
    const latestSessionId = async (): Promise<string | undefined> => {
        const found = (await agentSessionFind({workerId: thisHost(), limit: 5}, $meta)) as {
            sessions: Array<Record<string, unknown>>;
        };
        for (const session of found.sessions ?? []) {
            const sessionId = String(session.sessionId ?? '');
            if (sessionId === '') continue;
            const last = (await agentCheckpointLastGet({sessionId}, $meta)) as {
                checkpoint?: Record<string, unknown>;
            };
            if (last.checkpoint) return sessionId;
        }
        return undefined;
    };
    /** The ticket as the follow-up assertions read it. */
    type FollowTicket = {
        ticket?: Record<string, unknown>;
        tag?: Array<{tagName?: string}>;
        assignee?: Array<Record<string, unknown>>;
    };
    const tagNames = (read: FollowTicket): string[] =>
        (read.tag ?? []).map(row => String(row.tagName ?? '')).sort();
    const hasAssignee = (read: FollowTicket, login: string): boolean =>
        (read.assignee ?? []).some(
            row => String(row.externalAssigneeId ?? '').toLowerCase() === login.toLowerCase(),
        );
    /**
     * A ticket claimed by the `followUp` account and released to review, with its session parked on a
     * work channel — the state a follow-up starts from.
     */
    const releasedTicket = async (
        label: string,
    ): Promise<{ticketId: string; sessionId: string; conversationId: string; channelKey: string}> => {
        const conversationId = `F${randomUUID().slice(0, 8)}`;
        const created = (await ticketTicketAdd(
            {
                ticket: {
                    ticketTitle: `Follow-up ${label}`,
                    ticketTypeId: 'plan',
                    workflowId: 'plan',
                    stateId: 'todo',
                    mirrorId: null,
                    platformName: 'slack',
                    accountAlias: 'demo',
                    conversationId,
                },
                tag: [{tagName: 'agent-test'}],
            },
            $meta,
        )) as {ticket: Record<string, unknown>};
        const ticketId = String(created.ticket.ticketId);
        const claimed = (await agentTicketClaim(
            {ticketId, engineAccount: 'followUp'},
            $meta,
        )) as IClaimResult;
        const sessionId = String(claimed.session?.sessionId ?? '');
        if (!sessionId) throw new Error(`releasedTicket(${label}): no session was opened`);
        await agentTicketRelease(
            {ticketId, workerId: 'followUp', ticketStatus: 'review'},
            $meta,
        );
        const channelKey = `slack:demo:${conversationId}`;
        await agentSessionEdit(
            {
                sessionId,
                patch: {channelKey, channelSentAt: new Date().toISOString()},
            },
            $meta,
        );
        return {ticketId, sessionId, conversationId, channelKey};
    };
    /** Wait until the follow-up's activation wrote the ticket, or answer the last read. */
    const activated = (read: FollowTicket): boolean =>
        String(read.ticket?.stateId ?? '') === 'inProgress' &&
        String(read.ticket?.workerId ?? '') === 'followUp' &&
        tagNames(read).includes('plan-host:followUp') &&
        hasAssignee(read, 'blong-efate');
    const waitTicket = async (
        ticketId: string,
        wanted: (read: FollowTicket) => boolean,
    ): Promise<FollowTicket> => {
        let read: FollowTicket = {};
        for (let attempt = 0; attempt < 200; attempt += 1) {
            read = (await ticketTicketGet({ticketId}, $meta)) as FollowTicket;
            if (wanted(read)) return read;
            await new Promise(resolve => setTimeout(resolve, 25));
        }
        return read;
    };
    const assertActivated = (assert: IAssert, read: FollowTicket, what: string): void => {
        assert.equal(
            String(read.ticket?.stateId ?? ''),
            'inProgress',
            `${what}: the ticket is in progress`,
        );
        assert.equal(
            String(read.ticket?.workerId ?? ''),
            'followUp',
            `${what}: under the worker lease`,
        );
        const lease = Date.parse(String(read.ticket?.leaseExpiresAt ?? ''));
        assert.ok(
            Number.isFinite(lease) && lease > Date.now(),
            `${what}: with a live lease`,
        );
        assert.ok(
            tagNames(read).includes('plan-host:followUp'),
            `${what}: and the worker's plan-host tag`,
        );
        assert.ok(
            hasAssignee(read, 'blong-efate'),
            `${what}: and the account login assigned`,
        );
    };
    return {
        testAgentSession: ({name = 'agent session'}: {name?: string} = {}) =>
            group(name)([
                // A probe rather than an assertion about the realm: it says whether the persistence
                // handlers answer at all, which is what separates a registration problem from a
                // dispatch one when a step below cannot find one (`@@T-570`).
                async function thePersistenceHandlersAnswer(assert: IAssert) {
                    // Each group starts from tickets of its own, so the order the groups run in cannot
                    // decide what a claim gets (`@@D-1067`).
                    await seedTickets(ticketTicketAdd, $meta, 1);
                    const found = (await agentSessionFind({limit: 1}, $meta)) as {
                        sessions?: unknown[];
                    };
                    assert.ok(Array.isArray(found.sessions), 'agent.session.find answers a list');
                },

                /**
                 * The plan a session published, on the row its transcript reads.
                 *
                 * A chat session's `ticketId` is its channel, so the plan it publishes has nowhere to
                 * sit until `agent.session.link` writes it — and a row that names the plan is what the
                 * status bar turns into a button. A call with nothing to record is answered, not
                 * refused: the publish it follows has already happened.
                 */
                async function aSessionNamesThePlanItPublished(assert: IAssert) {
                    await seedTickets(ticketTicketAdd, $meta, 1);
                    await idle();
                    const tick = (await agentWorkerTick(
                        {workerId: thisHost(), engineAccount: 'local'},
                        $meta,
                    )) as ITickResult;
                    const sessionId = String(tick.sessionId ?? '');
                    assert.ok(sessionId, 'a session to link');

                    const empty = (await agentSessionLink({sessionId}, $meta)) as {
                        linked?: boolean;
                    };
                    assert.equal(empty.linked, false, 'nothing to record is not a failure');

                    const linked = (await agentSessionLink(
                        {
                            sessionId,
                            planSlug: 'schema-table-order',
                            planTicketId: '01M9TICKET0000000000000000',
                            planUrl: 'https://example.test/ticket/01M9',
                        },
                        $meta,
                    )) as {linked?: boolean};
                    assert.equal(linked.linked, true, 'the row takes the plan');
                    const row = (await agentSessionGet({sessionId}, $meta)) as {
                        session?: Record<string, unknown>;
                    };
                    assert.equal(
                        row.session?.planSlug,
                        'schema-table-order',
                        'the plan a reader recognises it by',
                    );
                    assert.equal(
                        row.session?.planTicketId,
                        '01M9TICKET0000000000000000',
                        'and the ticket the status bar opens',
                    );
                    assert.equal(
                        row.session?.planUrl,
                        'https://example.test/ticket/01M9',
                        'and where the plan is read',
                    );
                },

                async function aTickClaimsARunsAndCheckpointsEveryStep(assert: IAssert) {
                    await seedTickets(ticketTicketAdd, $meta, 1);
                    await idle();
                    const tick = (await agentWorkerTick(
                        {workerId: thisHost(), engineAccount: 'local'},
                        $meta,
                    )) as ITickResult;
                    assert.equal(tick.claimed, true, 'a free ticket is claimed');
                    assert.equal(tick.status, 'done', 'and the session finishes');
                    assert.equal(tick.steps, 3, 'the sim drove three turns');
                    assert.equal(
                        await statusOf(tick.sessionId!),
                        'done',
                        'the session row says so',
                    );
                    const seen = await kinds(tick.sessionId!);
                    assert.equal(
                        seen.filter(kind => kind === 'step').length,
                        3,
                        'one step event per turn',
                    );
                    assert.equal(
                        seen.filter(kind => kind === 'tool').length,
                        2,
                        'one tool event per call the model asked for',
                    );
                    const checkpoint = (await agentCheckpointLastGet(
                        {sessionId: tick.sessionId!},
                        $meta,
                    )) as {checkpoint?: Record<string, unknown>};
                    assert.equal(
                        Number(checkpoint.checkpoint?.sequence),
                        3,
                        'a checkpoint follows every step',
                    );
                },

                async function aQuestionIsAnsweredAndTheLoopContinues(assert: IAssert) {
                    await seedTickets(ticketTicketAdd, $meta, 1);
                    await idle();
                    const tick = (await agentWorkerTick(
                        {workerId: thisHost(), engineAccount: 'asking'},
                        $meta,
                    )) as ITickResult;
                    assert.equal(tick.claimed, true, 'a free ticket is claimed');
                    assert.equal(
                        tick.status,
                        'done',
                        'the asked question is answered and the loop carries on',
                    );
                    const seen = await kinds(tick.sessionId!);
                    assert.ok(
                        seen.includes('tool'),
                        'the ask reached the tool boundary like any other call',
                    );
                },

                async function anAnswerResumesASuspendedSessionExactlyOnce(assert: IAssert) {
                    // No claim here: the step needs a session to suspend, and a ticket taken for that
                    // would leave the steps below without one. The pool is a fixture, not a factory.
                    const sessionId = await latestSessionId();
                    assert.ok(sessionId, 'a session to suspend exists');
                    // A fresh prompt per run: the answer row is idempotent on this id, and a run that
                    // reused a literal would read the previous run's row as "already stored".
                    const promptId = `prompt-${randomUUID()}`;
                    await agentSessionSuspend(
                        {sessionId: sessionId!, promptId, reason: 'question'},
                        $meta,
                    );
                    assert.equal(
                        await statusOf(sessionId!),
                        'suspended',
                        'the session is suspended',
                    );
                    const first = (await agentAnswerReceive(
                        {
                            promptId,
                            answerText: 'the chosen fix',
                            sessionId: sessionId!,
                        },
                        $meta,
                    )) as {stored?: boolean; resumed?: boolean; reason?: string};
                    assert.equal(first.stored, true, 'the answer is stored');
                    assert.equal(
                        first.resumed,
                        true,
                        `and the host that owns it resumes the session (${first.reason})`,
                    );
                    const second = (await agentAnswerReceive(
                        {
                            promptId,
                            answerText: 'the chosen fix',
                            sessionId: sessionId!,
                        },
                        $meta,
                    )) as {stored?: boolean; resumed?: boolean};
                    assert.equal(second.stored, true, 'a redelivered answer is acknowledged');
                    assert.equal(second.resumed, false, 'and never resumed twice');
                },

                async function aStoredAnswerIsResumedByTheNextTick(assert: IAssert) {
                    await seedTickets(ticketTicketAdd, $meta, 1);
                    await idle();
                    const tick = (await agentWorkerTick(
                        {workerId: thisHost(), engineAccount: 'local'},
                        $meta,
                    )) as ITickResult;
                    const sessionId = String(tick.sessionId);
                    const found = (await agentSessionGet({sessionId}, $meta)) as {
                        session?: Record<string, unknown>;
                    };
                    await agentSessionSuspend(
                        {sessionId, promptId: `tick-${randomUUID()}`, reason: 'question'},
                        $meta,
                    );
                    // The row is written the way a platform's answer is, but with no host awake to act
                    // on it: the inbox pass of the next tick is what has to find it (`@@T-571`).
                    await agentAnswerAdd(
                        {
                            answerId: randomUUID(),
                            promptId: `tick-${randomUUID()}`,
                            ticketId: String(found.session?.ticketId ?? ''),
                            sessionId,
                            answerText: 'carry on',
                        },
                        $meta,
                    );
                    await idle();
                    const next = (await agentWorkerTick(
                        {workerId: thisHost(), engineAccount: 'local'},
                        $meta,
                    )) as ITickResult;
                    assert.ok(
                        (next.resumed ?? 0) >= 1,
                        'the tick resumes the session whose answer is waiting',
                    );
                    assert.notEqual(
                        await statusOf(sessionId),
                        'suspended',
                        'and the session is no longer suspended',
                    );
                },

                async function aQueuedChatTurnIsAnsweredByTheWorkerTick(assert: IAssert) {
                    await idle();
                    const personaKey = `queued${Date.now()}`;
                    await agentPersonaAdd(
                        {
                            personaKey,
                            title: 'Queued chat',
                            enabled: true,
                            engineAccount: 'chat',
                            workspaceMode: 'none',
                            tools: '[]',
                        },
                        $meta,
                    );
                    const conversationId = `C${randomUUID().slice(0, 8)}`;
                    const queued = (await agentChatEnqueue(
                        {
                            prompt: 'answer this from the queue',
                            personaKey,
                            channel: {
                                platform: 'slack',
                                account: 'demo',
                                conversationId,
                                channelName: 'queued-chat',
                            },
                            account: 'chat',
                        },
                        $meta,
                    )) as {queued?: boolean; ticketId?: string};
                    assert.equal(queued.queued, true, 'the chat turn is queued');
                    assert.ok(queued.ticketId, 'as a ticket on the board');
                    const waiting = (await ticketTicketGet(
                        {ticketId: String(queued.ticketId)},
                        $meta,
                    )) as {
                        ticket?: Record<string, unknown>;
                        tag?: Array<{tagName?: string}>;
                    };
                    assert.equal(String(waiting.ticket?.ticketTypeId ?? ''), 'chat');
                    assert.equal(String(waiting.ticket?.stateId ?? ''), 'todo');
                    assert.equal(
                        waiting.ticket?.mirrorId ?? null,
                        null,
                        'and stays local rather than mirroring to an issue',
                    );
                    assert.ok(
                        (waiting.tag ?? []).some(tag => tag.tagName === 'chat-host:chat'),
                        'the pinned worker account is a host tag',
                    );
                    const tick = (await agentWorkerTick(
                        {workerId: thisHost(), engineAccount: 'chat'},
                        $meta,
                    )) as ITickResult;
                    assert.equal(tick.claimed, true, 'the tick claims the queued chat ticket');
                    const sessionId = String(tick.sessionId ?? '');
                    assert.ok(sessionId, 'and opens a chat session');
                    const session = (await agentSessionGet({sessionId}, $meta)) as {
                        session?: Record<string, unknown>;
                    };
                    assert.equal(String(session.session?.source ?? ''), 'chat');
                    assert.equal(
                        String(session.session?.channelKey ?? ''),
                        `slack:demo:${conversationId}`,
                    );
                    const last = (await agentCheckpointLastGet({sessionId}, $meta)) as {
                        checkpoint?: Record<string, unknown>;
                    };
                    assert.ok(
                        JSON.stringify(last.checkpoint?.historyJSON ?? '').includes(
                            'answer this from the queue',
                        ),
                        'the prompt is in the session transcript',
                    );
                    const done = (await ticketTicketGet(
                        {ticketId: String(queued.ticketId)},
                        $meta,
                    )) as {ticket?: {stateId?: string}};
                    assert.notEqual(
                        String(done.ticket?.stateId ?? ''),
                        'todo',
                        'the queue ticket leaves the pool',
                    );
                },

                async function aQuestionThatIsNeverAnsweredSuspendsTheSession(assert: IAssert) {
                    // A worker of its own: the echo stub answers six seconds later, after the five
                    // second timeout, and a resume under this host would land in the next step.
                    const slowWorker = `${thisHost()}-slow-${randomUUID().slice(0, 8)}`;
                    await seedTickets(ticketTicketAdd, $meta, 1, 'Agent ticket', slowWorker);
                    const tick = (await agentWorkerTick(
                        {workerId: slowWorker, engineAccount: 'slow'},
                        $meta,
                    )) as ITickResult;
                    assert.equal(
                        tick.claimed,
                        true,
                        'the ticket that asks into the void is claimed',
                    );
                    assert.equal(
                        tick.status,
                        'suspended',
                        'a question nobody answers suspends the session rather than failing it',
                    );
                    assert.ok(
                        (await kinds(tick.sessionId!)).includes('suspend'),
                        'and the suspension is recorded as an event',
                    );
                },

                // A turn that throws is a session that stopped without saying so (`@@D-1133`).
                //
                // Left at that, the row stayed `running` and the ticket went back to the pool when
                // its lease lapsed, so one ticket produced a fresh session every ten minutes and the
                // page had nothing to show for any of them. The end is written instead, and the
                // ticket leaves the pool as a failure rather than waiting to be taken again.
                async function aRunThatThrowsIsWrittenDownAndLeavesThePool(assert: IAssert) {
                    await seedTickets(ticketTicketAdd, $meta, 1, 'A run that fails');
                    const failure = await refused(
                        agentWorkerTick({workerId: thisHost(), engineAccount: 'failing'}, $meta),
                    );
                    assert.match(
                        failure,
                        /runtime went away/,
                        'the worker pass reports the failure it met',
                    );
                    // Whichever ticket the pool handed the claim, the session it opened is the one
                    // that failed — the account is what identifies it, because a step earlier in the
                    // group may have left a ticket of its own in the pool (`@@D-1079`).
                    const found = (await agentSessionFind(
                        {workerId: thisHost(), limit: 20},
                        $meta,
                    )) as {
                        sessions?: Array<Record<string, unknown>>;
                    };
                    const session = (found.sessions ?? []).find(
                        row => String(row.engineAccount ?? '') === 'failing',
                    );
                    assert.ok(session?.sessionId, 'the session the claim opened is readable');
                    assert.equal(
                        String(session?.status ?? ''),
                        'failed',
                        'and it is terminal rather than left running',
                    );
                    assert.ok(
                        (await kinds(String(session?.sessionId ?? ''))).includes('failed'),
                        'with the reason as an event the page can show',
                    );
                    const ticket = (await ticketTicketGet(
                        {ticketId: String(session?.ticketId ?? '')},
                        $meta,
                    )) as {
                        ticket?: {stateId?: string; workerId?: string};
                        tag?: Array<{tagName?: string}>;
                    };
                    // A failed run is not a finished ticket: it hands the work to a person and
                    // marks it, because a runtime that died is not somebody deciding the work will
                    // not happen (`@@D-1141`).
                    assert.equal(
                        String(ticket.ticket?.stateId ?? ''),
                        'review',
                        'the ticket is waiting for a person rather than closed',
                    );
                    assert.ok(
                        (ticket.tag ?? []).some(row => row.tagName === 'error'),
                        'and it carries the tag that says why it is there',
                    );
                    assert.equal(
                        ticket.ticket?.workerId ?? '',
                        '',
                        'and its lease is gone with the run',
                    );
                },

                /**
                 * Extra work a person asks for on a reviewed ticket is work in progress (`@@D-1236`).
                 *
                 * A ticket the run handed to review holds no lease, so a prompt on it has to take one
                 * and move the state before the run: otherwise the pool may offer the ticket to
                 * another worker while this run is still going, and a claim that sees the previous
                 * session `running` — not abandoned — opens a second session beside it.
                 */
                async function aPromptOnAReviewedTicketMovesItBackToInProgress(assert: IAssert) {
                    const ticketId = await seedTicket(ticketTicketAdd, $meta, {
                        ticketTitle: 'A ticket a person prompts again',
                        pool: false,
                    });
                    const claim = (await agentTicketClaim(
                        {ticketId, workerId: 'host-p', engineAccount: 'local'},
                        $meta,
                    )) as IClaimResult;
                    const sessionId = String(claim.session?.sessionId ?? '');
                    assert.ok(sessionId, 'the ticket is claimed and the session is open');
                    await agentSessionRun(
                        {sessionId, workerId: 'host-p', prompt: 'Work the ticket.'},
                        $meta,
                    );
                    const reviewed = (await ticketTicketGet({ticketId}, $meta)) as {
                        ticket?: {stateId?: string; workerId?: string};
                    };
                    assert.equal(
                        String(reviewed.ticket?.stateId ?? ''),
                        'review',
                        'the finished run handed the ticket to a person',
                    );
                    assert.equal(reviewed.ticket?.workerId ?? '', '', 'with no lease on it');
                    const accepted = (await agentSessionPrompt(
                        {sessionId, prompt: 'Please do one more thing.'},
                        $meta,
                    )) as {accepted?: boolean};
                    assert.equal(accepted.accepted, true, 'the prompt is taken');
                    // Read once: the run is detached, so a second read can already see the release
                    // that ends it.
                    const prompted = (await ticketTicketGet({ticketId}, $meta)) as {
                        ticket?: {stateId?: string; workerId?: string};
                    };
                    assert.equal(
                        String(prompted.ticket?.stateId ?? ''),
                        'inProgress',
                        'and the ticket says work is happening again',
                    );
                    assert.equal(
                        prompted.ticket?.workerId ?? '',
                        'host-p',
                        'under the worker that started it',
                    );
                },

                // The gate a runtime's hooks ask before a session touches its workspace (`@@D-1139`).
                // It is the one question whose answer decides whether the work starts at all, so both
                // answers are proven against the real ask rather than a stub of the decision.
                async function aGateThatIsAllowedLetsTheSessionStart(assert: IAssert) {
                    // The ticket this step seeded, by id: a claim off the pool can land on a ticket an
                    // earlier step left parked, and that claim answers the ticket **without** a
                    // session — which is right for a worker and leaves this step nothing to gate
                    // (`@@F-936`).
                    const ticketId = await seedTicket(ticketTicketAdd, $meta, {
                        ticketTitle: 'A gated start',
                    });
                    const claim = (await agentTicketClaim(
                        {ticketId, workerId: thisHost(), engineAccount: 'local'},
                        $meta,
                    )) as IClaimResult;
                    const sessionId = String(claim.session?.sessionId ?? '');
                    assert.ok(sessionId, 'a session is open to gate');
                    const verdict = (await agentSessionGate(
                        {
                            sessionId,
                            ticketId: String(claim.ticket?.ticketId ?? ''),
                            workspacePath: '/srv/blong-agent/workspaces',
                            toolName: 'writeFile',
                        },
                        $meta,
                    )) as {allow?: boolean; reason?: string};
                    assert.equal(
                        verdict.allow,
                        true,
                        'a person granting the work lets the tool run',
                    );
                    assert.equal(verdict.reason, undefined, 'and gives no refusal');
                },

                async function aGateThatIsStoppedDeniesTheToolCall(assert: IAssert) {
                    const ticketId = await seedTicket(ticketTicketAdd, $meta, {
                        ticketTitle: 'A refused start',
                    });
                    const claim = (await agentTicketClaim(
                        {ticketId, workerId: thisHost(), engineAccount: 'local'},
                        $meta,
                    )) as IClaimResult;
                    const sessionId = String(claim.session?.sessionId ?? '');
                    assert.ok(sessionId, 'a session is open to gate');
                    const staged = gateStage.answer;
                    gateStage.answer = 'stop';
                    try {
                        const verdict = (await agentSessionGate(
                            {
                                sessionId,
                                ticketId: String(claim.ticket?.ticketId ?? ''),
                                workspacePath: '/srv/blong-agent/workspaces',
                                toolName: 'writeFile',
                            },
                            $meta,
                        )) as {allow?: boolean; reason?: string};
                        assert.equal(verdict.allow, false, 'a person saying stop denies the tool');
                        assert.match(
                            String(verdict.reason ?? ''),
                            /stopped/,
                            'and the refusal says who stopped it',
                        );
                    } finally {
                        // The stub is a module-level stage: a refusal left behind would stop every
                        // later question of the run (`@@D-1079`).
                        gateStage.answer = staged;
                    }
                },

                async function aNativeSessionRecordsItsEngineIdAndEvents(assert: IAssert) {
                    await seedTickets(ticketTicketAdd, $meta, 1);
                    await idle();
                    const tick = (await agentWorkerTick(
                        {workerId: thisHost(), engineAccount: 'native'},
                        $meta,
                    )) as ITickResult;
                    assert.equal(tick.claimed, true, 'the native ticket is claimed');
                    assert.equal(tick.status, 'done', 'the engine runs its own loop to the end');
                    const found = (await agentSessionGet({sessionId: tick.sessionId!}, $meta)) as {
                        session?: Record<string, unknown>;
                    };
                    assert.match(
                        String(found.session?.engineSessionId ?? ''),
                        /^sim-/,
                        'the engine session id is stored, which is what a later resume names',
                    );
                    assert.ok(
                        (await kinds(tick.sessionId!)).includes('text'),
                        'the events the engine reported are recorded in the realm',
                    );
                },

                async function aPromptOpensASessionAndTheLoopSettles(assert: IAssert) {
                    const started = (await agentSessionStart(
                        {
                            prompt: 'Draft a note\nand keep it short.',
                            engineAccount: 'local',
                        },
                        $meta,
                    )) as {session?: Record<string, unknown>; existing?: boolean};
                    const sessionId = String(started.session?.sessionId ?? '');
                    assert.ok(sessionId, 'a prompt opens a session');
                    assert.equal(started.existing, undefined, 'nothing was there to continue');
                    assert.equal(
                        started.session?.source,
                        'prompt',
                        'the row says where the session came from',
                    );
                    assert.equal(
                        started.session?.ticketTitle,
                        'Draft a note',
                        'the first line titles the row the browse page lists',
                    );
                    assert.equal(
                        await settle(sessionId),
                        'done',
                        'the detached run moves the row out of running',
                    );
                },

                async function aFollowUpPromptContinuesTheConversation(assert: IAssert) {
                    const started = (await agentSessionStart(
                        {prompt: 'Open the conversation.', engineAccount: 'local'},
                        $meta,
                    )) as {session?: Record<string, unknown>};
                    const sessionId = String(started.session?.sessionId ?? '');
                    assert.equal(await settle(sessionId), 'done', 'the opening turn finishes');
                    const accepted = (await agentSessionPrompt(
                        {sessionId, prompt: 'A follow-up turn'},
                        $meta,
                    )) as {accepted?: boolean};
                    assert.equal(
                        accepted.accepted,
                        true,
                        'the follow-up is accepted without waiting for the turn',
                    );
                    assert.equal(await settle(sessionId), 'done', 'and it runs to its end');
                    const last = (await agentCheckpointLastGet({sessionId}, $meta)) as {
                        checkpoint?: Record<string, unknown>;
                    };
                    // The column comes back as the text that was written or as the parsed array
                    // (the driver recognises JSON columns), so the transcript is stringified rather
                    // than assumed to be a string.
                    assert.ok(
                        JSON.stringify(last.checkpoint?.historyJSON ?? '').includes(
                            'A follow-up turn',
                        ),
                        'the follow-up is part of the transcript',
                    );
                },

                async function aFollowUpPromptKeepsTheSessionsChannel(assert: IAssert) {
                    await idle();
                    await seedTickets(ticketTicketAdd, $meta, 1);
                    const claimed = (await agentTicketClaim(
                        {workerId: thisHost(), engineAccount: 'channelProof'},
                        $meta,
                    )) as IClaimResult;
                    const sessionId = String(claimed.session?.sessionId ?? '');
                    assert.ok(sessionId, 'a session is open beside the claim');
                    const conversationId = `C${randomUUID().slice(0, 8)}`;
                    await agentSessionEdit(
                        {
                            sessionId,
                            patch: {
                                channelKey: `slack:demo:${conversationId}`,
                                status: 'done',
                                lastActivityAt: new Date().toISOString(),
                            },
                        },
                        $meta,
                    );
                    const accepted = (await agentSessionPrompt(
                        {sessionId, prompt: 'Report the channel you answer in.'},
                        $meta,
                    )) as {accepted?: boolean};
                    assert.equal(accepted.accepted, true, 'the follow-up prompt is accepted');
                    assert.equal(await settle(sessionId), 'done', 'and the run finishes');
                    const trace = (await agentEventFind({sessionId, limit: 100}, $meta)) as {
                        events?: unknown[];
                    };
                    assert.match(
                        JSON.stringify(trace.events ?? []),
                        new RegExp(conversationId),
                        'the follow-up run keeps the conversation the session last spoke in',
                    );
                },

                async function aStopEndsARunningSessionAndKeepsTheTranscript(assert: IAssert) {
                    const started = (await agentSessionStart(
                        {prompt: 'A long step', engineAccount: 'sleepy'},
                        $meta,
                    )) as {session?: Record<string, unknown>};
                    const sessionId = String(started.session?.sessionId ?? '');
                    assert.ok(sessionId, 'a session opens');
                    const stopped = (await agentSessionStop(
                        {sessionId, reason: 'test stop'},
                        $meta,
                    )) as {stopped?: boolean; live?: boolean; settled?: boolean; status?: string};
                    assert.equal(stopped.stopped, true, 'the running session is stopped');
                    assert.equal(stopped.live, true, 'through its live run control');
                    assert.equal(stopped.settled, true, 'and the run lets go');
                    assert.equal(await statusOf(sessionId), 'stopped', 'the row says stopped');
                    const last = (await agentCheckpointLastGet({sessionId}, $meta)) as {
                        checkpoint?: Record<string, unknown>;
                    };
                    assert.ok(
                        JSON.stringify(last.checkpoint?.historyJSON ?? '').includes('A long step'),
                        'the transcript is kept for a later prompt',
                    );
                    assert.ok(
                        (await kinds(sessionId)).includes('status'),
                        'the stop is recorded as a status event',
                    );
                },

                async function aSteeringPromptJoinsTheRunningStepLoop(assert: IAssert) {
                    const started = (await agentSessionStart(
                        {prompt: 'A steerable step', engineAccount: 'sleepy'},
                        $meta,
                    )) as {session?: Record<string, unknown>};
                    const sessionId = String(started.session?.sessionId ?? '');
                    assert.ok(sessionId, 'a session opens');
                    let steered: {steered?: boolean; delivered?: string} | undefined;
                    for (let attempt = 0; attempt < 80; attempt += 1) {
                        steered = (await agentSessionSteer(
                            {sessionId, prompt: 'change course', mode: 'immediate'},
                            $meta,
                        )) as {steered?: boolean; delivered?: string};
                        if (steered.steered) break;
                        await new Promise(resolve => setTimeout(resolve, 25));
                    }
                    assert.equal(steered?.steered, true, 'the live run takes the steering prompt');
                    assert.equal(
                        steered?.delivered,
                        'queued',
                        'a step run queues it to its boundary',
                    );
                    assert.equal(
                        await settle(sessionId),
                        'done',
                        'the run finishes after the steering prompt',
                    );
                    const trace = (await agentEventFind({sessionId, limit: 100}, $meta)) as {
                        events: Array<Record<string, unknown>>;
                    };
                    assert.ok(
                        trace.events.some(
                            event =>
                                event.kind === 'prompt' &&
                                JSON.stringify(event.payloadJSON ?? '').includes('change course'),
                        ),
                        'the steering prompt is in the transcript',
                    );
                    const last = (await agentCheckpointLastGet({sessionId}, $meta)) as {
                        checkpoint?: Record<string, unknown>;
                    };
                    assert.ok(
                        JSON.stringify(last.checkpoint?.historyJSON ?? '').includes(
                            'change course',
                        ),
                        'and in the checkpoint the next turn continues from',
                    );
                },

                async function aChatMessageDuringARunSteersTheTurn(assert: IAssert) {
                    // A workspace the sleepy tool can run in: the prompt session prepares it under
                    // its own id, which the chat row uses as its path-safe ticket id.
                    const seeded = (await agentSessionStart(
                        {prompt: 'prepare a workspace', engineAccount: 'chat'},
                        $meta,
                    )) as {session?: Record<string, unknown>};
                    const workspaceKey = String(seeded.session?.sessionId ?? '');
                    assert.ok(workspaceKey, 'a prepared workspace exists');
                    assert.equal(await settle(workspaceKey), 'done', 'the seeding turn finishes');
                    const personaKey = `steerable${Date.now()}`;
                    await agentPersonaAdd(
                        {
                            personaKey,
                            title: 'Steerable',
                            enabled: true,
                            engineAccount: 'sleepy',
                            workspaceMode: 'none',
                        },
                        $meta,
                    );
                    const conversationId = `C${randomUUID().slice(0, 8)}`;
                    const channelKey = `slack:demo:${conversationId}`;
                    const sessionId = randomUUID();
                    await agentSessionAdd(
                        {
                            sessionId,
                            ticketId: workspaceKey,
                            ticketTitle: 'A steerable execution session',
                            source: 'ticket',
                            channelKey,
                            channelSentAt: new Date(Date.now() + 60_000).toISOString(),
                            status: 'running',
                            engineAdapter: 'engine',
                            engineAccount: 'sleepy',
                            engineMode: 'step',
                            workerId: thisHost(),
                            workspacePath: String(seeded.session?.workspacePath ?? ''),
                        },
                        $meta,
                    );
                    // The planning session is open and newer by activity, but it has not spoken in
                    // the channel: the execution session's announcement owns the channel now.
                    const planningId = randomUUID();
                    await agentSessionAdd(
                        {
                            sessionId: planningId,
                            ticketId: channelKey,
                            ticketTitle: 'A planning conversation',
                            source: 'chat',
                            channelKey,
                            status: 'done',
                            engineAdapter: 'engine',
                            engineAccount: 'sleepy',
                            engineMode: 'step',
                            workerId: thisHost(),
                            workspacePath: '',
                        },
                        $meta,
                    );
                    await agentSessionEdit(
                        {
                            sessionId: planningId,
                            patch: {lastActivityAt: new Date().toISOString()},
                        },
                        $meta,
                    );
                    const running = agentSessionRun(
                        {
                            sessionId,
                            workerId: thisHost(),
                            prompt: 'start the slow work',
                            claim: true,
                        },
                        $meta,
                    );
                    await new Promise(resolve => setTimeout(resolve, 300));
                    const steered = (await agentChatReceive(
                        {
                            kind: 'message',
                            platform: 'slack',
                            account: 'demo',
                            conversationId,
                            text: 'change course',
                            channel: {
                                channelId: '',
                                platform: 'slack',
                                account: 'demo',
                                conversationId,
                                conversationTitle: 'steer-the-work',
                                bindingKind: 'persona',
                                bindingKey: personaKey,
                            },
                        },
                        $meta,
                    )) as {status?: string; sessionId?: string};
                    assert.equal(
                        steered.status,
                        'steered',
                        'a message while the turn works steers it',
                    );
                    assert.equal(steered.sessionId, sessionId, 'the same conversation is steered');
                    await running;
                    const trace = (await agentEventFind({sessionId, limit: 100}, $meta)) as {
                        events: Array<Record<string, unknown>>;
                    };
                    assert.ok(
                        trace.events.some(event =>
                            JSON.stringify(event.payloadJSON ?? '').includes('change course'),
                        ),
                        'the steering prompt is in the trace',
                    );
                },

                // The three steps below touch the shared chat-queue and worker state, so they
                // wait for the parallel batch above and for each other.
                [],

                async function anOutboundSendStampsTheChannelSender(assert: IAssert) {
                    await idle();
                    const sessionId = randomUUID();
                    await agentSessionAdd(
                        {
                            sessionId,
                            ticketId: 'T-sender',
                            ticketTitle: 'Sender test',
                            source: 'ticket',
                            status: 'done',
                            engineAdapter: 'engine',
                            engineAccount: 'chat',
                            engineMode: 'step',
                            workerId: thisHost(),
                            workspacePath: '',
                        },
                        $meta,
                    );
                    const conversationId = `S${randomUUID().slice(0, 8)}`;
                    const announced = (await agentSessionAnnounce(
                        {
                            sessionId,
                            ticketTitle: 'Sender test',
                            ticketId: 'T-sender',
                            channel: {platform: 'slack', account: 'demo', conversationId},
                        },
                        $meta,
                    )) as {announced?: boolean};
                    assert.equal(announced.announced, true, 'the announcement is delivered');
                    const stamped = (await agentSessionGet({sessionId}, $meta)) as {
                        session?: Record<string, unknown>;
                    };
                    assert.equal(
                        String(stamped.session?.channelKey ?? ''),
                        `slack:demo:${conversationId}`,
                        'the session records the channel it spoke in',
                    );
                    assert.ok(
                        Number.isFinite(Date.parse(String(stamped.session?.channelSentAt ?? ''))),
                        'and when it last sent',
                    );

                    const askId = randomUUID();
                    await agentSessionAdd(
                        {
                            sessionId: askId,
                            ticketId: 'T-ask',
                            ticketTitle: 'Ask test',
                            source: 'ticket',
                            status: 'done',
                            engineAdapter: 'engine',
                            engineAccount: 'chat',
                            engineMode: 'step',
                            workerId: thisHost(),
                            workspacePath: '',
                        },
                        $meta,
                    );
                    const askConversation = `Q${randomUUID().slice(0, 8)}`;
                    const asked = (await agentQuestionAsk(
                        {
                            sessionId: askId,
                            ticketId: 'T-ask',
                            question: 'Which option?',
                            options: ['yes'],
                            platform: 'slack',
                            account: 'demo',
                            conversationId: askConversation,
                        },
                        $meta,
                    )) as {promptId?: string; answerText?: string};
                    assert.ok(asked.promptId, 'the question is asked');
                    assert.equal(asked.answerText, 'yes', 'the test stub answered it');
                    const askedRow = (await agentSessionGet({sessionId: askId}, $meta)) as {
                        session?: Record<string, unknown>;
                    };
                    assert.equal(
                        String(askedRow.session?.channelKey ?? ''),
                        `slack:demo:${askConversation}`,
                        'the question stamps the channel it was asked in',
                    );
                    assert.ok(
                        Number.isFinite(Date.parse(String(askedRow.session?.channelSentAt ?? ''))),
                        'and the time it was sent',
                    );
                },

                [],

                async function anInboundMessageContinuesTheChannelsLastSender(assert: IAssert) {
                    await idle();
                    const personaKey = `routing${Date.now()}`;
                    await agentPersonaAdd(
                        {
                            personaKey,
                            title: 'Routing test',
                            enabled: true,
                            engineAccount: 'chat',
                            workspaceMode: 'none',
                            tools: '[]',
                        },
                        $meta,
                    );
                    const conversationId = `R${randomUUID().slice(0, 8)}`;
                    const channelKey = `slack:demo:${conversationId}`;
                    const planningId = randomUUID();
                    const executionId = randomUUID();
                    const now = Date.now();
                    await agentSessionAdd(
                        {
                            sessionId: planningId,
                            ticketId: channelKey,
                            ticketTitle: 'Planning conversation',
                            source: 'chat',
                            channelKey,
                            status: 'done',
                            engineAdapter: 'engine',
                            engineAccount: 'chat',
                            engineMode: 'step',
                            workerId: 'chat',
                            workspacePath: '',
                        },
                        $meta,
                    );
                    await agentSessionEdit(
                        {
                            sessionId: planningId,
                            patch: {lastActivityAt: new Date(now - 60_000).toISOString()},
                        },
                        $meta,
                    );
                    await agentSessionAdd(
                        {
                            sessionId: executionId,
                            ticketId: null,
                            ticketTitle: 'Execution session',
                            source: 'ticket',
                            channelKey,
                            channelSentAt: new Date(now - 10_000).toISOString(),
                            status: 'done',
                            engineAdapter: 'engine',
                            engineAccount: 'chat',
                            engineMode: 'step',
                            workerId: 'chat',
                            workspacePath: '',
                        },
                        $meta,
                    );
                    await agentSessionEdit(
                        {
                            sessionId: executionId,
                            patch: {lastActivityAt: new Date(now - 300_000).toISOString()},
                        },
                        $meta,
                    );
                    const answered = (await agentChatReceive(
                        {
                            kind: 'message',
                            platform: 'slack',
                            account: 'demo',
                            conversationId,
                            text: 'carry on',
                            channel: {
                                channelId: '',
                                platform: 'slack',
                                account: 'demo',
                                conversationId,
                                conversationTitle: 'routing-test',
                                bindingKind: 'persona',
                                bindingKey: personaKey,
                            },
                        },
                        $meta,
                    )) as {status?: string; sessionId?: string; message?: string};
                    assert.equal(answered.status, 'answered', 'the message was answered');
                    assert.equal(
                        answered.sessionId,
                        executionId,
                        'it continued the execution session, not the planning session',
                    );
                    const execution = (await agentSessionGet({sessionId: executionId}, $meta)) as {
                        session?: Record<string, unknown>;
                    };
                    assert.equal(
                        String(execution.session?.channelKey ?? ''),
                        channelKey,
                        'the execution session keeps the channel key',
                    );
                    assert.ok(
                        Date.parse(String(execution.session?.channelSentAt ?? '')) > now - 5_000,
                        'and its reply refreshed the outbound timestamp',
                    );
                },

                [],

                async function aQueuedInboundTurnCarriesTheExecutionSession(assert: IAssert) {
                    await idle();
                    const personaKey = `queuedRoute${Date.now()}`;
                    await agentPersonaAdd(
                        {
                            personaKey,
                            title: 'Queued routing test',
                            enabled: true,
                            engineAccount: 'chat',
                            workspaceMode: 'none',
                            tools: '[]',
                        },
                        $meta,
                    );
                    const conversationId = `K${randomUUID().slice(0, 8)}`;
                    const channelKey = `slack:demo:${conversationId}`;
                    const planningId = randomUUID();
                    const executionId = randomUUID();
                    const busyId = randomUUID();
                    const now = Date.now();
                    await agentSessionAdd(
                        {
                            sessionId: planningId,
                            ticketId: channelKey,
                            ticketTitle: 'Queued planning conversation',
                            source: 'chat',
                            channelKey,
                            status: 'done',
                            engineAdapter: 'engine',
                            engineAccount: 'chat',
                            engineMode: 'step',
                            workerId: 'chat',
                            workspacePath: '',
                        },
                        $meta,
                    );
                    await agentSessionEdit(
                        {
                            sessionId: planningId,
                            patch: {lastActivityAt: new Date(now - 60_000).toISOString()},
                        },
                        $meta,
                    );
                    await agentSessionAdd(
                        {
                            sessionId: executionId,
                            ticketId: null,
                            ticketTitle: 'Queued execution session',
                            source: 'ticket',
                            channelKey,
                            channelSentAt: new Date(now - 10_000).toISOString(),
                            status: 'done',
                            engineAdapter: 'engine',
                            engineAccount: 'chat',
                            engineMode: 'step',
                            workerId: 'chat',
                            workspacePath: '',
                        },
                        $meta,
                    );
                    await agentSessionEdit(
                        {
                            sessionId: executionId,
                            patch: {lastActivityAt: new Date(now - 300_000).toISOString()},
                        },
                        $meta,
                    );
                    await agentSessionAdd(
                        {
                            sessionId: busyId,
                            ticketId: null,
                            ticketTitle: 'Busy worker',
                            source: 'ticket',
                            status: 'running',
                            engineAdapter: 'engine',
                            engineAccount: 'chat',
                            engineMode: 'step',
                            workerId: 'chat',
                            workspacePath: '',
                        },
                        $meta,
                    );
                    let queued: {status?: string; ticketId?: string};
                    try {
                        queued = (await agentChatReceive(
                            {
                                kind: 'message',
                                platform: 'slack',
                                account: 'demo',
                                conversationId,
                                text: 'answer from the queue',
                                channel: {
                                    channelId: '',
                                    platform: 'slack',
                                    account: 'demo',
                                    conversationId,
                                    conversationTitle: 'queued-routing',
                                    bindingKind: 'persona',
                                    bindingKey: personaKey,
                                },
                            },
                            $meta,
                        )) as {status?: string; ticketId?: string};
                    } finally {
                        await agentSessionEdit(
                            {sessionId: busyId, patch: {status: 'done'}},
                            $meta,
                        );
                    }
                    assert.equal(queued.status, 'queued', 'the busy worker queues the turn');
                    assert.ok(queued.ticketId, 'the queued turn is a ticket');
                    const waiting = (await ticketTicketGet(
                        {ticketId: String(queued.ticketId)},
                        $meta,
                    )) as {ticket?: Record<string, unknown>};
                    const queuedTurn = chatQueueTurnOf(waiting.ticket?.externalJSON);
                    assert.equal(
                        queuedTurn?.sessionId,
                        executionId,
                        'the queued turn names the execution session it continues',
                    );
                    assert.equal(
                        queuedTurn?.channel.conversationId,
                        conversationId,
                        'and the channel it came from',
                    );
                    const tick = (await agentWorkerTick(
                        {workerId: thisHost(), engineAccount: 'chat'},
                        $meta,
                    )) as ITickResult;
                    assert.equal(tick.claimed, true, 'the tick claims the queued turn');
                    assert.equal(tick.sessionId, executionId, 'and continues the execution session');
                    assert.equal(await settle(executionId), 'done', 'the queued turn finishes');
                },

                [],

                async function aFollowUpOnAReviewedTicketReactivatesItForEachPath(assert: IAssert) {
                    await idle();
                    const personaKey = `followUp${Date.now()}`;
                    await agentPersonaAdd(
                        {
                            personaKey,
                            title: 'Follow-up persona',
                            enabled: true,
                            engineAccount: 'followUp',
                            workspaceMode: 'none',
                        },
                        $meta,
                    );

                    // 1. A channel message continues the ticket session and re-activates the ticket.
                    const channel = await releasedTicket('channel');
                    const channelPending = agentChatReceive(
                        {
                            kind: 'message',
                            platform: 'slack',
                            account: 'demo',
                            conversationId: channel.conversationId,
                            text: 'carry on the ticket',
                            channel: {
                                channelId: '',
                                platform: 'slack',
                                account: 'demo',
                                conversationId: channel.conversationId,
                                conversationTitle: 'follow-up-channel',
                                bindingKind: 'persona',
                                bindingKey: personaKey,
                            },
                        },
                        $meta,
                    ) as Promise<{status?: string; sessionId?: string}>;
                    const channelRead = await waitTicket(channel.ticketId, activated);
                    assertActivated(assert, channelRead, 'channel message');
                    const channelAnswer = await channelPending;
                    assert.equal(channelAnswer.status, 'answered', 'the message was answered');
                    assert.equal(channelAnswer.sessionId, channel.sessionId, 'on the ticket session');

                    // 2. A page prompt on the reviewed ticket re-activates it before the detached run.
                    const page = await releasedTicket('page');
                    channelTitleStubReset();
                    const accepted = (await agentSessionPrompt(
                        {sessionId: page.sessionId, prompt: 'One more follow-up.'},
                        $meta,
                    )) as {accepted?: boolean};
                    assert.equal(accepted.accepted, true, 'the page prompt is accepted');
                    const pageRead = await waitTicket(page.ticketId, activated);
                    assertActivated(assert, pageRead, 'page prompt');
                    const titled = channelTitleCalls.find(
                        call => call.conversationId === page.conversationId,
                    );
                    assert.ok(titled, 'the prompt updates the channel title');
                    assert.match(
                        String(titled?.purpose ?? ''),
                        /^⚙️ Follow-up page$/,
                        'with the in-progress indicator in front of the ticket title',
                    );
                    await settle(page.sessionId);

                    // 3. A queued turn continuing the ticket session re-activates it the same way.
                    const queued = await releasedTicket('queued');
                    const enqueued = (await agentChatEnqueue(
                        {
                            prompt: 'Continue the ticket from the queue.',
                            personaKey,
                            sessionId: queued.sessionId,
                            account: 'followUp',
                            channel: {
                                platform: 'slack',
                                account: 'demo',
                                conversationId: queued.conversationId,
                                channelName: 'follow-up-queued',
                                bindingKind: 'persona',
                                bindingKey: personaKey,
                            },
                        },
                        $meta,
                    )) as {queued?: boolean; ticketId?: string};
                    assert.equal(enqueued.queued, true, 'the chat turn is queued');
                    const ticking = agentWorkerTick(
                        {workerId: 'followUp', engineAccount: 'followUp'},
                        $meta,
                    ) as Promise<ITickResult>;
                    const queuedRead = await waitTicket(queued.ticketId, activated);
                    assertActivated(assert, queuedRead, 'queued turn');
                    const tick = await ticking;
                    assert.equal(tick.sessionId, queued.sessionId, 'the tick continued the ticket');
                    await settle(queued.sessionId);
                },

                [],

                async function theFallbackChannelIsNotStampedAsATicketSessionsChannel(assert: IAssert) {
                    await idle();
                    const sessionId = randomUUID();
                    const workChannelKey = 'slack:demo:C-work-fallback-proof';
                    await agentSessionAdd(
                        {
                            sessionId,
                            ticketId: null,
                            ticketTitle: 'Fallback sender proof',
                            source: 'ticket',
                            channelKey: workChannelKey,
                            status: 'done',
                            engineAdapter: 'engine',
                            engineAccount: 'chat',
                            engineMode: 'step',
                            workerId: thisHost(),
                            workspacePath: '',
                        },
                        $meta,
                    );
                    channelTitleStubReset();
                    const announced = (await agentSessionAnnounce(
                        {
                            sessionId,
                            ticketId: 'T-fallback-proof',
                            ticketTitle: 'Fallback sender proof',
                            channel: {platform: 'slack', conversationId: 'C-blong-ask'},
                        },
                        $meta,
                    )) as {announced?: boolean};
                    assert.equal(announced.announced, true, 'the fallback message is delivered');
                    assert.equal(
                        channelTitleCalls.some(call => call.conversationId === 'C-blong-ask'),
                        false,
                        'the fallback channel title is left alone',
                    );
                    const asked = (await agentQuestionAsk(
                        {
                            sessionId,
                            ticketId: 'T-fallback-proof',
                            question: 'Asked in the fallback?',
                            options: ['yes'],
                        },
                        $meta,
                    )) as {promptId?: string};
                    assert.ok(asked.promptId, 'the fallback question is asked');
                    const row = (await agentSessionGet({sessionId}, $meta)) as {
                        session?: Record<string, unknown>;
                    };
                    assert.equal(
                        String(row.session?.channelKey ?? ''),
                        workChannelKey,
                        'the fallback does not take over the ticket session channel',
                    );
                },

                async function theEngineControlHandlersAnswerForAStepAccount(assert: IAssert) {
                    const stopped = (await engineSessionStop({account: 'chat'}, $meta)) as {
                        stopped?: boolean;
                        reason?: string;
                    };
                    assert.equal(stopped.stopped, false, 'a step account has no live turn to stop');
                    const steered = (await engineSessionSteer(
                        {account: 'chat', prompt: 'change course'},
                        $meta,
                    )) as {steered?: boolean; reason?: string};
                    assert.equal(steered.steered, false, 'and no live turn to steer');
                },

                async function aStopEndsASuspendedChatSessionWithoutTouchingThePool(
                    assert: IAssert,
                ) {
                    const sessionId = randomUUID();
                    await agentSessionAdd(
                        {
                            sessionId,
                            ticketId: `slack:blong-bot:C${randomUUID().slice(0, 9)}`,
                            ticketTitle: 'A waiting conversation',
                            source: 'chat',
                            status: 'suspended',
                            engineAdapter: 'engine',
                            engineAccount: 'chat',
                            engineMode: 'step',
                            // An engine id on a step account exercises the engine stop handler's
                            // refusal path rather than skipping the call.
                            engineSessionId: 'sim-missing',
                            workerId: thisHost(),
                            workspacePath: '',
                        },
                        $meta,
                    );
                    const stopped = (await agentSessionStop({sessionId}, $meta)) as {
                        stopped?: boolean;
                        live?: boolean;
                        status?: string;
                    };
                    assert.equal(stopped.stopped, true, 'a parked conversation is stopped');
                    assert.equal(stopped.live, false, 'without a live run to interrupt');
                    assert.equal(await statusOf(sessionId), 'stopped', 'the row says stopped');
                },

                async function anExportRefusesMissingAndUnsupportedSessions(assert: IAssert) {
                    const missing = await refusedMessage(
                        agentSessionExport({sessionId: randomUUID()}, $meta),
                    );
                    assert.match(missing, /does not exist/, 'a missing session is a 404');

                    const stepId = randomUUID();
                    await agentSessionAdd(
                        {
                            sessionId: stepId,
                            // The column predates prompt sessions and is NOT NULL in a database
                            // the schema sync only ever widens.
                            ticketId: stepId,
                            ticketTitle: 'Step session',
                            status: 'done',
                            engineAdapter: 'engine',
                            engineAccount: 'local',
                            engineMode: 'step',
                            modelName: 'sim',
                            workerId: thisHost(),
                            workspacePath: '',
                        },
                        $meta,
                    );
                    const stepFailure = await refusedMessage(
                        agentSessionExport({sessionId: stepId}, $meta),
                    );
                    assert.match(
                        stepFailure,
                        /cannot be exported.*step/i,
                        'a step session has no Copilot JSONL log',
                    );

                    const noId = randomUUID();
                    await agentSessionAdd(
                        {
                            sessionId: noId,
                            ticketId: noId,
                            ticketTitle: 'Native without an engine id',
                            status: 'done',
                            engineAdapter: 'engine',
                            engineAccount: 'laptop',
                            engineMode: 'native',
                            modelName: 'deepseek-flash',
                            workerId: thisHost(),
                            workspacePath: '',
                        },
                        $meta,
                    );
                    const noIdFailure = await refusedMessage(
                        agentSessionExport({sessionId: noId}, $meta),
                    );
                    assert.match(
                        noIdFailure,
                        /no engine session id/,
                        'a native session that never ran has no engine session id',
                    );

                    const simNative = randomUUID();
                    await agentSessionAdd(
                        {
                            sessionId: simNative,
                            ticketId: simNative,
                            ticketTitle: 'Simulated native',
                            status: 'done',
                            engineAdapter: 'engine',
                            engineAccount: 'parking',
                            engineMode: 'native',
                            modelName: 'sim',
                            workerId: thisHost(),
                            workspacePath: '',
                        },
                        $meta,
                    );
                    await agentSessionEdit(
                        {sessionId: simNative, patch: {engineSessionId: 'sim-parking|remote'}},
                        $meta,
                    );
                    const simFailure = await refusedMessage(
                        agentSessionExport({sessionId: simNative}, $meta),
                    );
                    assert.match(
                        simFailure,
                        /not a copilot runtime/,
                        'only a copilot account has a runtime session log to read',
                    );
                },

                async function aPagedReadAnswersThePageAndItsSize(assert: IAssert) {
                    // The browse page's own shape (`@@D-1054`): the rows under `sessions`, the size of
                    // the whole result under `pagination`, and an order the server applied.
                    const found = (await agentSessionFind(
                        {
                            paging: {pageSize: 5, pageNumber: 1, count: true},
                            orderBy: [{field: 'updatedAt', dir: 'DESC'}],
                        },
                        $meta,
                    )) as {
                        sessions?: Array<Record<string, unknown>>;
                        pagination?: {recordsTotal?: number; pageNumber?: number};
                        next?: string;
                    };
                    assert.ok(
                        Array.isArray(found.sessions) && (found.sessions?.length ?? 0) > 0,
                        'a paged read answers the page it was asked for',
                    );
                    assert.ok(
                        (found.pagination?.recordsTotal ?? 0) >= (found.sessions?.length ?? 0),
                        'and the size of the whole result beside it',
                    );
                    assert.equal(found.next, undefined, 'a paged read has no cursor');
                    const dates = (found.sessions ?? []).map(session =>
                        Date.parse(String(session.updatedAt ?? '')),
                    );
                    assert.ok(
                        dates.every((date, index) => index === 0 || dates[index - 1]! >= date),
                        'the order the table asked for is the order it got',
                    );
                    // The header filters: a status is matched exactly, so every row carries it.
                    const filtered = (await agentSessionFind(
                        {
                            paging: {pageSize: 50, pageNumber: 1, count: true},
                            filterBy: {status: 'done'},
                        },
                        $meta,
                    )) as {
                        sessions?: Array<Record<string, unknown>>;
                        pagination?: {recordsTotal?: number};
                    };
                    assert.ok(
                        (filtered.sessions ?? []).every(
                            session => String(session.status) === 'done',
                        ),
                        'a column filter narrows the page to the value it names',
                    );
                    assert.ok(
                        (filtered.pagination?.recordsTotal ?? 0) <=
                            (found.pagination?.recordsTotal ?? 0),
                        'and the count is filtered with it',
                    );
                },
            ]),
    };
});
