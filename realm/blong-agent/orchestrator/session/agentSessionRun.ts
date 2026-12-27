import {randomUUID} from 'node:crypto';

import {handler, type IMeta} from '@feasibleone/blong';
import type {IAgentSessionResult, IAgentStepResult} from '@feasibleone/blong/types';

import {agentSignalVocabulary} from '../../lukaot/signal.ts';
import {resolveSessionChannel, type IRunChannel} from '../../source/channelSender.ts';
import {
    AGENT_ASK_TAG,
    AGENT_PROMPT_TAG,
    agentSettings,
    type IAgentDispatchPort,
} from '../../source/settings.ts';
import {agentHistory, agentToolDefinitions} from '../../source/tools.ts';
import {continuedCeiling, turnBudgetOf, turnGateOf} from '../../source/turnBudget.ts';
import {registerSessionRunControl, sessionRunControl} from './sessionControl.ts';
import {lastPromptOf, recoverEngineSession} from './sessionRecover.ts';
import {sessionSettle} from './sessionSettle.ts';

/**
 * `agent.session.run` — the loop, in whichever of the two modes the session was opened in.
 *
 * A `step` session drives itself: one model turn, the calls it asked for, a checkpoint, again. A
 * `native` session hands the prompt to the engine and reports what it did, because that engine owns its
 * own loop and a realm that re-drove it would be fighting it (`@@D-708`).
 *
 * The checkpoint is written **after** every step's calls have run, never before: a checkpoint is what a
 * resume replays, so it must describe a transcript whose tool results are all present. The one exception
 * is a pending question, which `agent.question.ask` checkpoints before it asks — that is the boundary the
 * interruption lives on (`@@D-709`).
 *
 * `engine.session.close` is in `finally` in both modes: a scripted cursor or a harness subprocess left
 * behind is a leak the next run inherits, and a failed session leaks it just as readily as a finished one.
 */
export interface IAgentSessionRunParams {
    sessionId: string;
    workerId?: string;
    /** The opening instruction, when the session has no checkpoint yet. */
    prompt?: string;
    /**
     * The caller already wrote the turn into a checkpoint before calling.
     *
     * A chat message is recorded first (`agentChatReceive`) so a cold answer can find it; a follow-up
     * prompt from the Open page's composer is not, and this run appends it (`@@D-1054`).
     */
    promptRecorded?: boolean;
    /** Replaces the built-in instruction block, so a deployment can set its own tone. */
    instructions?: string;
    /**
     * The conversation an `askHuman` asks in, and the context the model is told about it.
     *
     * The id and the name travel together because a workflow needs both: the id is what a plan
     * records as its `conversationId`, and the name (minus its `plan-` prefix) is what it uses as the
     * slug (`@@D-1159`). Absent for a ticket session, which has no channel.
     */
    channel?: IRunChannel;
    /**
     * The ticket's address on its mirror, when it has one.
     *
     * The start announcement links it, so a reader of the channel can open the work in one tap. It
     * travels from the claim, which is the only place that holds the ticket row (`@@D-1140`).
     */
    ticketUrl?: string;
    /** The answer a resume folds in as the result of the tool call that was pending. */
    answer?: {promptId: string; answerText: string; senderName?: string};
    /**
     * The tools this run may use, by name.
     *
     * Absent is every tool; an empty array is none, which is what a toolless persona asks for. A model
     * that is offered no tool cannot park the session on a question, which is the whole point of one.
     */
    tools?: string[];
    /**
     * The run is a resume, so the person has already decided this session goes on (`@@D-1134`).
     *
     * The turn budget is not put to them again: the answer that lifted the suspension is the decision
     * the gate exists to collect.
     */
    skipTurnLimit?: boolean;
    /**
     * The caller marked the row `running` before it called, so this run owns the session already.
     *
     * Two paths do that — the composer and a resume — and both would otherwise wait for a run that is
     * themselves. Everyone else waits: a session has one run at a time, and a second one starting
     * beside the first is what made two turns fight over one runtime session (`@@T-1096`).
     */
    claim?: boolean;
}

export interface IAgentSessionRunResult {
    status: 'done' | 'failed' | 'suspended' | 'stopped';
    sessionId: string;
    steps: number;
    summary?: string;
    promptId?: string;
}

const DEFAULT_INSTRUCTIONS = [
    'You are working one ticket in a workspace of your own.',
    'Read before you write, keep the change small, and say what you concluded.',
    'Use the tools you were given; there is no other way to see the workspace.',
].join(' ');

/**
 * What the model is told about the chat channel it is answering in.
 *
 * The run is the only place both facts are known and the last place they are cheap to carry: a skill
 * cannot ask the platform which channel it was started from, and a task tool that needs the id
 * (`plan init --channel`) has to find it in the conversation (`@@D-1159`). The block is additive — a
 * ticket session has no channel and gets the instructions it always got.
 */
const withChannelContext = (
    instructions: string,
    channel?: IAgentSessionRunParams['channel'],
): string => {
    if (!channel?.conversationId) return instructions;
    const lines = [
        'You are answering in a chat channel.',
        `Channel id: ${channel.conversationId}`,
        // Said here because the model chooses the commands, and the environment is what saves it from
        // repeating the id: the values are exported to every command the run executes (`@@D-1159`),
        // and served on a socket in the workspace for a run whose commands live on another host
        // (`@@D-1160`).
        'Commands run here receive this channel as BLONG_CHANNEL_ID, BLONG_CHANNEL_NAME and ' +
            'BLONG_CHANNEL_PLATFORM — or can ask for it at .blong_channel.sock in the workspace — ' +
            'so tools that need a channel default to it and no flag is needed.',
    ];
    if (channel.channelName) lines.push(`Channel name: ${channel.channelName}`);
    if (channel.bindingKind === 'workflow' && channel.bindingKey)
        lines.push(`Channel workflow: ${channel.bindingKey}`);
    // A plan channel names the work it carries, so the command takes no argument here — and says so
    // in its first line, which is how a run that was never told it is in a channel finds out
    // (`@@D-1161`).
    if (channel.bindingKind === 'workflow' && channel.bindingKey === 'plan')
        lines.push(
            'This channel carries a plan: `blong-dev plan init` with no argument takes the plan ' +
                'name from the channel, and reports whether the channel named it.',
            // What approval does, said without saying what the conversation may not do: the same
            // channel is later where the owner asks for the plan to be worked, and an instruction
            // that forbade it here would be an instruction to refuse them.
            'Approval publishes the plan — `blong-dev plan init` — as a ticket in the backlog; a ' +
                'host claims it before the work starts, and `blong-dev plan claim` is how a ' +
                'session that is asked to work the plan records that it is the one working it.',
        );
    return `${instructions}\n\n${lines.join('\n')}`;
};

/**
 * The GitHub login an engine account acts as, asked once per process.
 *
 * The account names it (`agent.engine.accounts.<alias>.githubLogin`), and a published plan claims its
 * issue under that name — not under the owner of whatever `gh` token the workspace happens to hold
 * (`@@D-1113`). Asked lazily and remembered: a step run never asks the engine anything else, and a
 * lookup that failed is not remembered, so the next run tries again.
 */
const accountLogins = new Map<string, string>();
const loginOf = async (
    check: (params: {account: string}, $meta: IMeta) => Promise<unknown> | unknown,
    account: string,
    $meta: IMeta,
): Promise<string | undefined> => {
    if (account === '') return undefined;
    const known = accountLogins.get(account);
    if (known !== undefined) return known;
    try {
        const answer = (await check({account}, $meta)) as {githubLogin?: unknown};
        const login = String(answer?.githubLogin ?? '').trim();
        if (login === '') return undefined;
        accountLogins.set(account, login);
        return login;
    } catch {
        return undefined;
    }
};

export default handler(
    ({
        lib,
        handler: {
            'db/agentSessionGet': agentSessionGet,
            'db/agentSessionEdit': agentSessionEdit,
            'db/agentSessionMetricGet': agentSessionMetricGet,
            'db/agentCheckpointLastGet': agentCheckpointLastGet,
            'db/agentCheckpointAdd': agentCheckpointAdd,
            'db/agentEventAdd': agentEventAdd,
            'db/agentEventFind': agentEventFind,
            agentTelemetryInsert,
            agentToolRun,
            agentSessionSuspend,
            agentQuestionAsk,
            agentSessionAnnounce,
            agentTicketRelease,
            taskTicketRenew,
            engineAccountCheck,
            engineSessionFind,
            engineStepRun,
            engineSessionRun,
            engineSessionSteer,
            engineSessionStop,
            engineSessionClose,
        },
        errors: {
            errorAgentSessionNotFound,
            errorAgentSessionRunning,
            errorAgentSessionSuspended,
            errorAgentStepLimitReached,
        },
    }) => ({
        async agentSessionRun(
            params: IAgentSessionRunParams,
            $meta: IMeta,
        ): Promise<IAgentSessionRunResult> {
            const port = this as unknown as IAgentDispatchPort;
            const settings = agentSettings(port.config);
            // A live run owns the session until it lets go. The wait is what a message that followed a
            // question needs: closing the question parks that run within moments, and this one then
            // continues the transcript instead of starting a second turn beside it (`@@T-1095`). A row
            // nobody has touched for longer than the busy window is not live work, so a killed process
            // does not hold the session (`@@T-1096`).
            const owner = params.claim
                ? true
                : await sessionSettle(
                      async (sessionId, meta) =>
                          (
                              (await agentSessionGet({sessionId}, meta)) as {
                                  session?: Record<string, unknown>;
                              }
                          ).session,
                      params.sessionId,
                      {freshMs: settings.busyTtlMs},
                      $meta,
                  );
            if (!owner) throw errorAgentSessionRunning({sessionId: params.sessionId});
            const found = (await agentSessionGet({sessionId: params.sessionId}, $meta)) as {
                session?: Record<string, unknown>;
            };
            const session = found.session;
            if (!session) throw errorAgentSessionNotFound({sessionId: params.sessionId});
            const status = String(session.status ?? '');
            if (status === 'suspended' && !params.answer)
                throw errorAgentSessionSuspended({sessionId: params.sessionId});
            // One run at a time, even when the caller asserted ownership: two runs on one session
            // resume the same engine session, and the first one's close leaves the second waiting
            // for a reply that never comes (`@@F-999`).
            if (sessionRunControl(params.sessionId))
                throw errorAgentSessionRunning({sessionId: params.sessionId});
            const registered = registerSessionRunControl(params.sessionId);
            const control = registered.control;
            try {
                const ticketId = String(session.ticketId ?? '');
                /**
                 * The name the workspace adapter addresses this session's directory by.
                 *
                 * A ticket session uses its ticket; a session a person started has no ticket, and the
                 * tools still need one name — the session id is the only one every path agrees on
                 * (`@@D-1054`).
                 */
                const workspaceKey = ticketId || params.sessionId;
                /**
                 * Only a session that took a ticket from the pool gives it back: a chat session has no ticket
                 * to release, and the task adapter would be asked to release an id nobody claimed.
                 */
                const releasable =
                    ticketId.length > 0 && String(session.source ?? 'ticket') === 'ticket';
                /**
                 * The row's own end state, for a session no ticket owns.
                 *
                 * A ticket session's release moves the row (`agentTicketRelease`); a prompt or a chat
                 * session has no pool to be released to, so the loop is the only thing that can say it
                 * finished — and a page reading `running` forever is a cursor that never stops (`@@D-1054`).
                 */
                const settle = async (): Promise<void> => {
                    if (releasable) return;
                    await agentSessionEdit(
                        {
                            sessionId: params.sessionId,
                            patch: {status: 'done', lastEventAt: new Date().toISOString()},
                        },
                        $meta,
                    );
                };
                const account = String(session.engineAccount ?? '');
                const mode = String(session.engineMode ?? 'step');
                // The engine's own transcript, when a harness answered an earlier turn of this session.
                // Read once: the loop below writes it when the harness names one.
                let engineSessionId = session.engineSessionId
                    ? String(session.engineSessionId)
                    : undefined;
                const workspacePath = String(session.workspacePath ?? '');
                const workerId =
                    params.workerId ?? (session.workerId ? String(session.workerId) : undefined);
                const offered = agentToolDefinitions();
                const tools =
                    params.tools === undefined
                        ? offered
                        : offered.filter(tool => params.tools?.includes(tool.toolName));
                /**
                 * The conversation this run answers in, read from the row when the caller named none.
                 *
                 * A follow-up run — the page's prompt, a retry, a revive — keeps the stored
                 * conversation so the model still has the instructions and a native session starts
                 * its channel context server again (`@@D-1159` `@@D-1160` `@@D-1375` `@@D-1579`).
                 */
                const runChannel = await resolveSessionChannel(port, session, params.channel, $meta);
                const instructions = withChannelContext(
                    params.instructions ?? DEFAULT_INSTRUCTIONS,
                    runChannel,
                );
                // The login travels with the channel, because that is the only place a command run for
                // this session can read it: `blong-dev` exports `BLONG_CHANNEL_*` and now the account's
                // login beside them (`@@D-1113`). The session's own id travels the same way, because a
                // plan published from this conversation is linked back to the transcript it came from.
                // The worker travels too, as `BLONG_HOST`: a plan claimed from this conversation has to
                // name the host that will take its ticket, and that host is the account (`@@D-1236`).
                const githubLogin = runChannel
                    ? await loginOf(engineAccountCheck, account, $meta)
                    : undefined;
                const channel = runChannel
                    ? {
                          ...runChannel,
                          sessionId: params.sessionId,
                          ...(githubLogin && {githubLogin}),
                          // The row's worker, not the caller's: a resumed session is claimed under the
                          // account it belongs to, and `agentWorkerTick` passes no id of its own.
                          ...(workerId && {host: workerId}),
                      }
                    : runChannel;
                // A native engine can only answer for the tools its kind can bridge, and the account says
                // which those are (`@@D-974`); a kind that names none is offered what the realm always
                // offered, because a step engine runs them itself.
                const bridged =
                    mode === 'native' && account
                        ? ((await engineAccountCheck({account}, $meta)) as {
                              tools?: string[];
                              kind?: string;
                          })
                        : undefined;
                const runTools = bridged?.tools
                    ? tools.filter(tool => bridged.tools?.includes(tool.toolName))
                    : tools;
                /**
                 * A native copilot run that has spent its turn budget asks before it spends another
                 * (`@@D-1134`).
                 *
                 * The budget is the session's: the count is what the metric has accumulated and the ceiling
                 * is what a person last agreed to, so a session that was already continued carries the
                 * larger ceiling. Only the copilot kind is gated — it is the kind whose runs are long
                 * enough to need a boundary, and the others keep their own accounting until it is looked
                 * at. An unanswered question parks the session with a pending checkpoint, so a person who
                 * answers an hour later continues the same work rather than starting it again.
                 */
                // The session's own ceiling first — a ticket that carries a budget of its own gets it,
                // whether or not the deployment sets one — and the deployment's when the ticket named
                // none. There, `0` still means the deployment runs without a limit.
                /**
                 * What the session has spent, from the metric where a turn is counted.
                 *
                 * The session row's `turnCount` is written once, at insert, and never moves — the feed's
                 * projection is what counts turns while the run goes (`@@D-1054`). Reading the row alone
                 * answered zero for every session, which made the ceiling unreachable however low it was
                 * set. The arithmetic is `turnBudgetOf`, so the two numbers have one definition.
                 */
                const projected =
                    Number(session.turnLimit ?? 0) > 0 || Number(settings.maxTurns ?? 0) > 0
                        ? ((await agentSessionMetricGet({sessionId: params.sessionId}, $meta)) as {
                              metric?: {turnCount?: number};
                          })
                        : undefined;
                const budget = turnBudgetOf({
                    sessionCeiling: session.turnLimit,
                    deploymentMax: settings.maxTurns,
                    rowCount: session.turnCount,
                    projectedCount: projected?.metric?.turnCount,
                });
                const spent = budget.spent;
                const gated = turnGateOf(budget, {
                    mode,
                    kind: bridged?.kind,
                    skip: params.skipTurnLimit,
                });
                const trace = (
                    (await agentEventFind({sessionId: params.sessionId, limit: 500}, $meta)) as {
                        events: Array<Record<string, unknown>>;
                    }
                ).events;
                let sequence = trace.length;
                const logEvent = async (kind: string, payload?: unknown) => {
                    sequence += 1;
                    await agentEventAdd(
                        {
                            eventId: randomUUID(),
                            sessionId: params.sessionId,
                            sequence,
                            kind,
                            payloadJSON:
                                payload === undefined
                                    ? undefined
                                    : JSON.stringify(payload).slice(0, 8000),
                        },
                        $meta,
                    );
                };
                const logPrompt = async (text: string): Promise<void> => {
                    await logEvent('prompt', {text});
                    // The same turn goes to the live feed, because the engine reports what it answered
                    // and never what it was asked (`@@D-1054`).
                    await agentTelemetryInsert(
                        {
                            sessionId: params.sessionId,
                            events: [
                                {
                                    sessionId: params.sessionId,
                                    seq: 0,
                                    kind: 'prompt',
                                    payload: {text},
                                    at: Date.now(),
                                },
                            ],
                        },
                        $meta,
                    );
                };
                const announceEnd = async (kind: 'finished' | 'failed', text?: string) => {
                    if (!releasable) return;
                    await Promise.resolve(
                        agentSessionAnnounce(
                            {
                                sessionId: params.sessionId,
                                ticketTitle: session.ticketTitle
                                    ? String(session.ticketTitle)
                                    : undefined,
                                ticketId: ticketId || undefined,
                                ticketUrl: params.ticketUrl,
                                workerId,
                                channel,
                                kind,
                                ...(text !== undefined && {text}),
                            },
                            $meta,
                        ),
                    ).catch(() => undefined);
                };
                /**
                 * End the run at a person's request without calling it a failure.
                 *
                 * The ticket is handed back for a person to pick up again when it is the pool's; the row
                 * says `stopped`, and the engine's transcript is left on the runtime so the next prompt
                 * continues the same session rather than starting over.
                 */
                const markStopped = async (
                    steps: number,
                    text = 'Stopped by a person.',
                    reported = false,
                ): Promise<IAgentSessionRunResult> => {
                    await logEvent('status', {state: 'stopped', text}).catch(() => undefined);
                    if (!reported)
                        await Promise.resolve(
                            agentTelemetryInsert(
                                {
                                    sessionId: params.sessionId,
                                    events: [
                                        {
                                            sessionId: params.sessionId,
                                            seq: 0,
                                            kind: 'status',
                                            payload: {state: 'stopped', text},
                                            at: Date.now(),
                                        },
                                    ],
                                },
                                $meta,
                            ),
                        ).catch(() => undefined);
                    if (releasable && workerId)
                        await Promise.resolve(
                            agentTicketRelease(
                                {
                                    ticketId,
                                    sessionId: params.sessionId,
                                    workerId,
                                    ticketStatus: 'review',
                                    summary: text,
                                },
                                $meta,
                            ),
                        ).catch(() => undefined);
                    await Promise.resolve(
                        agentSessionEdit(
                            {
                                sessionId: params.sessionId,
                                patch: {status: 'stopped', lastEventAt: new Date().toISOString()},
                            },
                            $meta,
                        ),
                    ).catch(() => undefined);
                    await announceEnd('finished', text);
                    return {status: 'stopped', sessionId: params.sessionId, steps};
                };
                const last = (await agentCheckpointLastGet(
                    {sessionId: params.sessionId},
                    $meta,
                )) as {
                    checkpoint?: Record<string, unknown>;
                };
                const history = agentHistory(last.checkpoint?.historyJSON);
                let checkpointSequence = Number(last.checkpoint?.sequence ?? 0);
                let stepCount = Number(last.checkpoint?.stepCount ?? 0);
                // The question path writes a pending checkpoint of its own while a step is parked, so the
                // sequence has to be taken from the table rather than counted in memory — two writers with
                // one counter is a duplicate key waiting for the first human question.
                const nextSequence = async (): Promise<number> => {
                    const now = (await agentCheckpointLastGet(
                        {sessionId: params.sessionId},
                        $meta,
                    )) as {checkpoint?: Record<string, unknown>};
                    checkpointSequence = Number(now.checkpoint?.sequence ?? 0) + 1;
                    return checkpointSequence;
                };
                const writeHistory = async (): Promise<void> => {
                    await nextSequence();
                    await agentCheckpointAdd(
                        {
                            checkpointId: randomUUID(),
                            sessionId: params.sessionId,
                            sequence: checkpointSequence,
                            historyJSON: JSON.stringify(history),
                            stepCount,
                        },
                        $meta,
                    );
                };
                if (history.length === 0) {
                    history.push({role: 'system', text: instructions});
                    const opening =
                        params.prompt ??
                        [String(session.ticketTitle ?? ''), ''].join('\n').trim() ??
                        'Work the ticket.';
                    history.push({role: 'user', text: opening || 'Work the ticket.'});
                } else if (params.prompt && !params.promptRecorded && !params.answer) {
                    // A follow-up from the composer continues the conversation rather than opening a new
                    // one: the run starts from the last checkpoint, so the turn is appended to the
                    // history it restored and the next checkpoint keeps it (`@@D-1054`).
                    history.push({role: 'user', text: params.prompt});
                }
                if (params.answer) {
                    const pendingToolCallId = last.checkpoint?.pendingToolCallId
                        ? String(last.checkpoint.pendingToolCallId)
                        : undefined;
                    history.push({
                        role: 'tool',
                        toolName: 'askHuman',
                        toolCallId: pendingToolCallId,
                        result: {answer: params.answer.answerText},
                    });
                    await logEvent('answer', {
                        promptId: params.answer.promptId,
                        text: params.answer.answerText,
                    });
                }
                // The words this run was asked with are the reader's own turn, and the trace and feed are
                // the session's own record of them (`@@D-1056 @@D-1175`).
                if (params.prompt && !params.answer) await logPrompt(params.prompt);
                if (control.stopRequested()) {
                    await writeHistory().catch(() => undefined);
                    return await markStopped(spent);
                }
                if (gated) {
                    const asked = (await agentQuestionAsk(
                        {
                            sessionId: params.sessionId,
                            ticketId: workspaceKey,
                            // The question is the first sentence, because that is the card's title.
                            question:
                                'Should this session carry on with the ticket? ' +
                                `It has used ${spent} of the ${budget.ceiling} turns it was given.`,
                            options: ['continue', 'stop'],
                            ...channel,
                        },
                        $meta,
                    )) as {
                        promptId: string;
                        answerText?: string;
                        suspended?: boolean;
                        undelivered?: boolean;
                    };
                    if (control.stopRequested()) {
                        await writeHistory().catch(() => undefined);
                        return await markStopped(spent);
                    }
                    if (
                        asked.suspended ||
                        !/^\s*(continue|yes|y)\b/i.test(String(asked.answerText ?? ''))
                    ) {
                        const parked = (await agentSessionSuspend(
                            {
                                sessionId: params.sessionId,
                                promptId: asked.promptId,
                                reason: 'question',
                                tag: asked.undelivered ? AGENT_PROMPT_TAG : AGENT_ASK_TAG,
                            },
                            $meta,
                        )) as {promptId?: string};
                        return {
                            status: 'suspended',
                            sessionId: params.sessionId,
                            steps: spent,
                            promptId: parked?.promptId,
                        };
                    }
                    // The person granted another budget: the ceiling moves, the spent count does not.
                    await agentSessionEdit(
                        {sessionId: params.sessionId, patch: {turnLimit: continuedCeiling(budget)}},
                        $meta,
                    );
                }

                await agentSessionEdit(
                    {
                        sessionId: params.sessionId,
                        // The run is activity now, not when the first heartbeat lands (`@@F-999`).
                        patch: {status: 'running', lastActivityAt: new Date().toISOString()},
                    },
                    $meta,
                );

                /**
                 * Say in the ticket's channel that the work has started (`@@D-1140`).
                 *
                 * Only when nothing else will be said there: a run that gates asks the person a question
                 * before its first tool call, and that question is the message. A resume is not a start —
                 * the answer it carries is what the channel shows. The handler picks the conversation, so
                 * a ticket that names none still announces into the channel kept for questions
                 * (`@@D-1140`).
                 */
                if (releasable && !gated && params.answer === undefined)
                    await Promise.resolve(
                        agentSessionAnnounce(
                            {
                                sessionId: params.sessionId,
                                ticketTitle: session.ticketTitle
                                    ? String(session.ticketTitle)
                                    : undefined,
                                ticketId: ticketId || undefined,
                                ticketUrl: params.ticketUrl,
                                workerId,
                                channel,
                            },
                            $meta,
                        ),
                    ).catch(() => undefined);

                /**
                 * The hold is renewed while the run is alive (`@@D-1107`).
                 *
                 * "Busy" is a session row that moved recently, and one tool call can take longer than
                 * that window — a build, a test suite, a clone. Without this beat the host would look
                 * idle while it was working, claim a second ticket, and the lease would run out under a
                 * live session: the two things the one-session rule exists to prevent. The row is touched
                 * and the lease extended on the same beat; `unref` keeps the timer from holding the
                 * process open once the run answers.
                 */
                const beat =
                    settings.heartbeatMs > 0
                        ? setInterval(() => {
                              void Promise.resolve(
                                  agentSessionEdit(
                                      {
                                          sessionId: params.sessionId,
                                          patch: {lastActivityAt: new Date().toISOString()},
                                      },
                                      $meta,
                                  ),
                              ).catch(() => undefined);
                              if (releasable && ticketId && workerId) {
                                  void Promise.resolve(
                                      taskTicketRenew(
                                          {ticketId, workerId, leaseMs: settings.leaseMs},
                                          $meta,
                                      ),
                                  ).catch(() => undefined);
                              }
                          }, settings.heartbeatMs)
                        : undefined;
                beat?.unref?.();

                /**
                 * The engine session id the row lost, when a previous run created one and never got its id
                 * back.
                 *
                 * A crash mid-turn left the transcript on the runtime while the row had no `engineSessionId`;
                 * the runtime's own session list and event log are what let the conversation continue
                 * rather than start again. Only a session with a trace has a previous run to recover, so a
                 * fresh session pays no lookup.
                 */
                if (!engineSessionId && account && trace.length > 0) {
                    const recovered = await recoverEngineSession(
                        {
                            check: (request, meta) => engineAccountCheck(request, meta),
                            find: (request, meta) => engineSessionFind(request, meta),
                        },
                        {
                            account,
                            lastPrompt: lastPromptOf(trace) ?? params.prompt,
                            workspacePath,
                            createdAt: session.createdAt ? String(session.createdAt) : undefined,
                            lastActivityAt: session.lastActivityAt
                                ? String(session.lastActivityAt)
                                : session.updatedAt
                                  ? String(session.updatedAt)
                                  : undefined,
                        },
                        $meta,
                    );
                    if (recovered) {
                        engineSessionId = recovered;
                        await agentSessionEdit(
                            {sessionId: params.sessionId, patch: {engineSessionId: recovered}},
                            $meta,
                        );
                        await logEvent('engine', {engineSessionId: recovered, recovered: true});
                    }
                }

                // Which loop drives this session is a decision, not only a field: the record that follows
                // says which arm was taken and what the session was opened with, so a run that behaved
                // unexpectedly is answered by reading the rationale rather than by reproducing it. The two
                // arms are the declaration's, so an arm name that stopped existing is a compile error
                // (`@@D-933`).
                const driving = lib.decide(
                    {id: 'agentEngineMode', ...agentSignalVocabulary.decision.agentEngineMode},
                    {mode},
                    [
                        {name: 'native', when: values => values.mode === 'native', run: () => 'native'},
                        {name: 'step', when: () => true, run: () => 'step'},
                    ],
                );
                port.signal?.agentSessionEngineChosen?.({
                    sessionId: params.sessionId,
                    mode: driving ?? mode,
                    reason: `opened as ${mode}`,
                });

                try {
                    if (mode === 'native') {
                        let nativePrompt =
                            params.prompt ?? String(session.ticketTitle ?? 'Work the ticket.');
                        /** Arm the live hooks every engine call needs: abort and steering. */
                        const armControl = (): void => {
                            control.setAbort(async () => {
                                await Promise.resolve(
                                    engineSessionStop(
                                        {
                                            account,
                                            ...(engineSessionId ? {engineSessionId} : {}),
                                            realmSessionId: params.sessionId,
                                            workspacePath,
                                        },
                                        $meta,
                                    ),
                                ).catch(() => undefined);
                            });
                            control.setSteer(async request => {
                                const steered = (await engineSessionSteer(
                                    {
                                        account,
                                        ...(engineSessionId ? {engineSessionId} : {}),
                                        realmSessionId: params.sessionId,
                                        workspacePath,
                                        prompt: request.prompt,
                                        mode: request.mode,
                                    },
                                    $meta,
                                )) as {steered?: boolean};
                                if (!steered?.steered) return false;
                                await logPrompt(request.prompt);
                                return true;
                            });
                        };
                        armControl();
                        for (;;) {
                            if (control.stopRequested()) {
                                await writeHistory().catch(() => undefined);
                                return await markStopped(stepCount);
                            }
                            const run = (await engineSessionRun(
                                {
                                    account,
                                    prompt: nativePrompt,
                                    tools: runTools,
                                    instructions,
                                    allowShell: settings.shellEnabled,
                                    // The channel the run answers in, for the engine to publish where its own
                                    // tools read it (`@@D-1160`). A step engine exports the same values instead.
                                    ...(channel ? {channel} : {}),
                                    // Where the engine's own tool call reaches this realm (`@@D-975`).
                                    toolDispatch: {
                                        method: 'agent.tool.run',
                                        ticketId: workspaceKey,
                                        sessionId: params.sessionId,
                                        channel,
                                    },
                                    // Where what the engine reports goes (`@@D-994`). The adapter batches it
                                    // and dispatches `agent.telemetry.insert`, which publishes the batch and
                                    // folds it into the session's summary (`@@D-987`).
                                    eventDispatch: {
                                        method: 'agent.telemetry.insert',
                                        sessionId: params.sessionId,
                                        meta: $meta as unknown as Record<string, unknown>,
                                    },
                                    sessionKeyDispatch: {
                                        method: 'agent.session.key',
                                        sessionId: params.sessionId,
                                        meta: $meta as unknown as Record<string, unknown>,
                                    },
                                    sessionKey: engineSessionId ?? undefined,
                                    workspacePath,
                                    // The hook files this deployment names, which run where the workspace
                                    // is (`@@D-1138`). They survey what this process cannot read; the person
                                    // who decides is still this realm, at the gate below.
                                    ...(settings.hookDirectories.length > 0 && {
                                        hookDirectories: settings.hookDirectories,
                                    }),
                                    /**
                                     * The question asked before the session touches the workspace.
                                     *
                                     * Only a first run on a workspace this process cannot see: a resumed run
                                     * has a person's answer behind it, and a local workspace was surveyed
                                     * when it was prepared, so asking again would be asking twice.
                                     */
                                    ...(!params.answer &&
                                        !last.checkpoint &&
                                        String(session.workspaceKind ?? '') === 'remote' && {
                                            gate: {
                                                method: 'agent.session.gate',
                                                params: {
                                                    sessionId: params.sessionId,
                                                    ticketId,
                                                    workspacePath,
                                                    channel,
                                                },
                                                meta: $meta as unknown as Record<string, unknown>,
                                            },
                                        }),
                                },
                                $meta,
                            )) as IAgentSessionResult;
                            // The engine has answered: a steer that arrives now is queued for the next
                            // turn instead of racing the idle session.
                            control.setSteer(undefined);
                            if (run.sessionKey && run.sessionKey !== engineSessionId) {
                                engineSessionId = run.sessionKey;
                                await agentSessionEdit(
                                    {
                                        sessionId: params.sessionId,
                                        patch: {engineSessionId: run.sessionKey},
                                    },
                                    $meta,
                                );
                            }
                            for (const reported of run.events ?? [])
                                await logEvent(reported.kind, reported.payload);
                            await logEvent('step', {
                                text: run.text,
                                finishReason: run.finishReason,
                            });
                            const engineStopped =
                                run.stopped === true || run.finishReason === 'stopped';
                            if (control.stopRequested() || engineStopped)
                                return await markStopped(
                                    run.events?.length ?? 1,
                                    'Stopped by a person.',
                                    engineStopped,
                                );
                            if (run.suspended) {
                                // The engine parked on a question and gave its run up; the checkpoint the ask
                                // wrote is what the resume continues from, and the engine session id kept above
                                // is what the resume names (`@@D-976`). A suspension nothing in this realm asked
                                // for — an engine that parked on its own, or a runtime that died mid-question —
                                // gets its checkpoint here, or the resume would have nothing to read.
                                const pending = String(last.checkpoint?.pendingPromptId ?? '');
                                const parked = String(run.suspended.promptId ?? '');
                                if (!parked || pending !== parked) {
                                    await nextSequence();
                                    await agentCheckpointAdd(
                                        {
                                            checkpointId: randomUUID(),
                                            sessionId: params.sessionId,
                                            sequence: checkpointSequence,
                                            historyJSON: JSON.stringify(history),
                                            pendingPromptId: run.suspended.promptId,
                                            pendingQuestionText: run.suspended.question,
                                            stepCount,
                                        },
                                        $meta,
                                    );
                                }
                                const suspended = (await agentSessionSuspend(
                                    {
                                        sessionId: params.sessionId,
                                        promptId: run.suspended.promptId,
                                        reason: 'question',
                                    },
                                    $meta,
                                )) as {promptId?: string};
                                return {
                                    status: 'suspended',
                                    sessionId: params.sessionId,
                                    steps: run.events?.length ?? 1,
                                    promptId: suspended?.promptId,
                                };
                            }
                            const queued = control.takeSteers();
                            if (queued.length > 0) {
                                for (const text of queued) await logPrompt(text);
                                nativePrompt = queued.join('\n\n');
                                // Let this engine connection go before the next turn resumes the same
                                // session, so the overwritten client binding is not left open.
                                await Promise.resolve(
                                    engineSessionClose(
                                        {
                                            account,
                                            sessionKey: params.sessionId,
                                            workspacePath,
                                            ...(engineSessionId && {engineSessionId}),
                                        },
                                        $meta,
                                    ),
                                ).catch(() => undefined);
                                armControl();
                                continue;
                            }
                            if (releasable && workerId)
                                await agentTicketRelease(
                                    {
                                        ticketId,
                                        sessionId: params.sessionId,
                                        workerId,
                                        ticketStatus: 'review',
                                        summary: run.text,
                                    },
                                    $meta,
                                );
                            await announceEnd('finished', run.text);
                            await settle();
                            return {
                                status: 'done',
                                sessionId: params.sessionId,
                                steps: run.events?.length ?? 1,
                                summary: run.text,
                            };
                        }
                    }
                    /** Complete the transcript's tool calls that a stop left not run. */
                    const cancelCalls = (calls: IAgentStepResult['toolCalls']): void => {
                        for (const call of calls)
                            history.push({
                                role: 'tool',
                                toolName: call.toolName,
                                toolCallId: call.toolCallId,
                                result: {cancelled: true, reason: 'Stopped by a person.'},
                            });
                    };
                    for (let step = 0; step < settings.maxSteps; step += 1) {
                        if (control.stopRequested()) {
                            await writeHistory().catch(() => undefined);
                            return await markStopped(stepCount);
                        }
                        const steering = control.takeSteers();
                        for (const text of steering) {
                            history.push({role: 'user', text});
                            await logPrompt(text);
                        }
                        const turn = (await engineStepRun(
                            {
                                account,
                                // The dialogue is the session's own: two sessions of one scripted
                                // account run at once and each starts at its top (`@@F-899`).
                                sessionKey: params.sessionId,
                                // The engine's own transcript, when a harness answered an earlier turn
                                // of this session — a step of it is the next turn of the same
                                // conversation, not a fresh one that knows only the last message.
                                ...(engineSessionId ? {resumeKey: engineSessionId} : {}),
                                instructions,
                                history,
                                tools,
                                // A harness runs its own tools, so its `askHuman` and `finish` reach the
                                // realm the way a native run's do; without this they answer that there
                                // is no dispatch, which is what a plan channel reported (`@@D-1195`).
                                toolDispatch: {
                                    method: 'agent.tool.run',
                                    ticketId: workspaceKey,
                                    sessionId: params.sessionId,
                                    channel,
                                },
                                // The channel the turn answers in: a harness runs its own commands, so
                                // the values a `blong-dev` command reads have to be exported into it —
                                // and the context server put in the workspace — or `plan init` there
                                // creates a channel of its own.
                                ...(channel ? {channel} : {}),
                                // A turn's telemetry is the session's: the same feed, one batch at a time.
                                eventDispatch: {
                                    method: 'agent.telemetry.insert',
                                    sessionId: params.sessionId,
                                    meta: $meta as unknown as Record<string, unknown>,
                                },
                                // The harness's own session id is kept before its turn returns.
                                sessionKeyDispatch: {
                                    method: 'agent.session.key',
                                    sessionId: params.sessionId,
                                    meta: $meta as unknown as Record<string, unknown>,
                                },
                            },
                            $meta,
                        )) as IAgentStepResult;
                        if (turn.sessionKey && turn.sessionKey !== engineSessionId) {
                            // Kept on the row so the next turn of this session resumes the same
                            // transcript — `agentSessionEdit` and not a local variable, because the next
                            // message is another run.
                            engineSessionId = turn.sessionKey;
                            await agentSessionEdit(
                                {
                                    sessionId: params.sessionId,
                                    patch: {engineSessionId: turn.sessionKey},
                                },
                                $meta,
                            );
                        }
                        history.push({
                            role: 'assistant',
                            text: turn.text,
                            toolCalls: turn.toolCalls,
                        });
                        stepCount += 1;
                        await logEvent('step', {text: turn.text, finishReason: turn.finishReason});
                        const calls = (turn.toolCalls ?? []).slice(0, settings.maxToolCalls);
                        if (control.stopRequested()) {
                            cancelCalls(calls);
                            await writeHistory().catch(() => undefined);
                            return await markStopped(stepCount);
                        }
                        if (!calls.length) {
                            await writeHistory();
                            // A steering prompt that arrived while the model finished still has to be
                            // seen, so the turn before it is checkpointed and the loop continues.
                            if (control.hasSteers()) continue;
                            if (releasable && workerId)
                                await agentTicketRelease(
                                    {
                                        ticketId,
                                        sessionId: params.sessionId,
                                        workerId,
                                        ticketStatus: 'review',
                                        summary: turn.text,
                                    },
                                    $meta,
                                );
                            await announceEnd('finished', turn.text);
                            await settle();
                            return {
                                status: 'done',
                                sessionId: params.sessionId,
                                steps: stepCount,
                                summary: turn.text,
                            };
                        }
                        let finished: string | undefined;
                        for (let index = 0; index < calls.length; index += 1) {
                            const call = calls[index]!;
                            if (control.stopRequested()) {
                                cancelCalls(calls.slice(index));
                                await writeHistory().catch(() => undefined);
                                return await markStopped(stepCount);
                            }
                            const ran = (await agentToolRun(
                                {
                                    ticketId: workspaceKey,
                                    sessionId: params.sessionId,
                                    call,
                                    channel,
                                },
                                $meta,
                            )) as {
                                result?: {suspended?: boolean; promptId?: string};
                                finished?: boolean;
                            };
                            history.push({
                                role: 'tool',
                                toolName: call.toolName,
                                toolCallId: call.toolCallId,
                                result: ran?.result,
                            });
                            await logEvent('tool', {toolName: call.toolName, result: ran?.result});
                            if (ran?.result?.suspended) {
                                if (control.stopRequested()) return await markStopped(stepCount);
                                const suspended = (await agentSessionSuspend(
                                    {
                                        sessionId: params.sessionId,
                                        promptId: ran.result.promptId,
                                        reason: 'question',
                                    },
                                    $meta,
                                )) as {promptId?: string};
                                return {
                                    status: 'suspended',
                                    sessionId: params.sessionId,
                                    steps: stepCount,
                                    promptId: suspended?.promptId,
                                };
                            }
                            if (ran?.finished) {
                                finished = String(
                                    (ran.result as {summary?: string} | undefined)?.summary ?? '',
                                );
                                break;
                            }
                        }
                        await writeHistory();
                        if (finished !== undefined) {
                            if (control.hasSteers()) continue;
                            if (releasable && workerId)
                                await agentTicketRelease(
                                    {
                                        ticketId,
                                        sessionId: params.sessionId,
                                        workerId,
                                        ticketStatus: 'review',
                                        summary: finished,
                                    },
                                    $meta,
                                );
                            await announceEnd('finished', finished);
                            await settle();
                            return {
                                status: 'done',
                                sessionId: params.sessionId,
                                steps: stepCount,
                                summary: finished,
                            };
                        }
                    }
                    if (control.stopRequested()) {
                        await writeHistory().catch(() => undefined);
                        return await markStopped(stepCount);
                    }
                    await agentSessionEdit(
                        {sessionId: params.sessionId, patch: {status: 'failed'}},
                        $meta,
                    );
                    if (releasable && workerId)
                        await agentTicketRelease(
                            {
                                ticketId,
                                sessionId: params.sessionId,
                                workerId,
                                ticketStatus: 'failed',
                            },
                            $meta,
                        );
                    throw errorAgentStepLimitReached({
                        sessionId: params.sessionId,
                        maxSteps: settings.maxSteps,
                    });
                } catch (error) {
                    /**
                     * A run that threw is a session that stopped without saying so.
                     *
                     * A native engine reports its own end through a promise, and one that never resolves —
                     * a runtime the SDK stops hearing from — rejects here after the account's timeout. Left
                     * at that, the row stayed `running` and the ticket went back to the pool when its lease
                     * lapsed, so one ticket produced a fresh session every ten minutes and the page had
                     * nothing to show for any of them (`@@D-1133`). The end is written instead: the reason is
                     * an event the page reads, the row is terminal, and the ticket leaves the pool as
                     * not-planned rather than waiting to be taken again.
                     */
                    const failure = error as {
                        type?: string;
                        message?: string;
                        events?: Array<{kind: string; payload?: unknown}>;
                    };
                    if (failure.type !== 'agentStepLimitReached') {
                        // Diagnostics an engine reported before it rejected are part of the failed
                        // trace too (`@@D-1548`).
                        for (const reported of failure.events ?? []) {
                            await logEvent(reported.kind, reported.payload).catch(() => undefined);
                        }
                        await logEvent('failed', {error: failure.message ?? String(error)}).catch(
                            () => undefined,
                        );
                        await Promise.resolve(
                            agentSessionEdit(
                                {
                                    sessionId: params.sessionId,
                                    patch: {
                                        status: 'failed',
                                        lastEventAt: new Date().toISOString(),
                                    },
                                },
                                $meta,
                            ),
                        ).catch(() => undefined);
                        if (releasable && workerId) {
                            await Promise.resolve(
                                agentTicketRelease(
                                    {
                                        ticketId,
                                        sessionId: params.sessionId,
                                        workerId,
                                        ticketStatus: 'failed',
                                        summary: failure.message ?? String(error),
                                    },
                                    $meta,
                                ),
                            ).catch(() => undefined);
                        }
                        await announceEnd('failed', failure.message ?? String(error));
                    }
                    port.signal?.agentSessionRunFailed?.({
                        sessionId: params.sessionId,
                        error: failure.message ?? String(error),
                    });
                    throw error;
                } finally {
                    if (beat) clearInterval(beat);
                    // The same key the turns were driven with, so a close forgets this session's cursor and
                    // not another session's of the same account (`@@F-899`). The engine's own transcript id
                    // travels beside it: a runtime holds one session per id, and a close keyed by the
                    // workspace would disconnect whichever session shares the folder (`@@T-1096`).
                    await engineSessionClose(
                        {
                            account,
                            sessionKey: params.sessionId,
                            workspacePath,
                            ...(engineSessionId && {engineSessionId}),
                        },
                        $meta,
                    );
                }
            } finally {
                control.setAbort(undefined);
                control.setSteer(undefined);
                registered.release();
            }
        },
    }),
);
