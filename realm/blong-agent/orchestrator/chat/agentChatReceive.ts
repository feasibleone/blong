import {createHash, randomUUID} from 'node:crypto';
import {hostname} from 'node:os';

import {handler, type IMeta} from '@feasibleone/blong';
import type {IChatChannel, IChatInbound} from '@feasibleone/blong/types';

import {
    channelKeyIsFallback,
    channelKeyOf,
    recordChannelSender,
    type AgentSessionEdit,
} from '../../source/channelSender.ts';
import {sessionSettle} from '../session/sessionSettle.ts';
import {
    agentSettings,
    sessionIsActive,
    type IAgentDispatchPort,
    type IAgentDispatchSettings,
} from '../../source/settings.ts';
import {agentHistory} from '../../source/tools.ts';
import {releaseWorker, reserveWorker} from '../worker/workerPool.ts';

/**
 * `agent.chat.receive` — one message from a conversation, answered by a persona.
 *
 * This is the consumer `blong-chat` forwards to. The message arrives with the channel row the chat
 * realm keeps, and what that row binds is the only thing that decides who answers: a channel bound to a
 * persona is answered by it, a channel bound to nothing is onboarded by asking which persona to use,
 * and the answer is written back as a binding the chat realm stores without reading (`@@D-725`).
 *
 * Onboarding is triggered by an event, not by a sentence: the app being added to a channel
 * (`kind: 'event'`, `event: 'channel.join'`) asks the question, and the pick binds the channel
 * without answering anything — the person chose who answers, and their next message is the first
 * prompt (`@@D-1159`). A channel created for a workflow (a plan channel) binds that workflow's
 * persona silently and never asks.
 *
 * A turn is an append, not a new session: the conversation keeps one session while it stays inside the
 * persona's continuation window, and a turn extends that session's transcript with a user message
 * before the run continues from it. A window that has passed, or `/new`, closes the session and the
 * next message opens another (`@@D-729`).
 */
export interface IAgentChatReceiveResult {
    /**
     * `answered` when the run produced a reply, `steered` when the message was delivered into a run
     * already working, `asked` when a persona pick went out, `bound` when the channel got a persona
     * and nothing was answered, `command` for a handled slash command, `queued` when every
     * eligible worker was busy or in peak hours and the turn was put on the ticket queue.
     */
    status: 'answered' | 'steered' | 'asked' | 'bound' | 'command' | 'queued';
    sessionId?: string;
    personaKey?: string;
    message?: string;
    ticketId?: string;
    reason?: string;
}

export interface IPersona {
    personaId?: string;
    personaKey?: string;
    title?: string;
    description?: string;
    /** JSON array of tool names, as the column stores it; `[]` is a toolless persona. */
    tools?: string;
    engineAdapter?: string;
    engineAccount?: string;
    engineMode?: string;
    modelName?: string;
    instructions?: string;
    workspaceMode?: string;
    continuationMinutes?: number;
    greeting?: string;
}

const thisHost = (): string => process.env.HOSTNAME ?? hostname();

/**
 * The id of the question a channel is asked about its persona.
 *
 * Derived from the channel, so a caller can answer without being told an id, and **without a colon**:
 * a platform carries the id inside an interactive element's own id, and that one is split on colons to
 * be read back — a colon in the prompt id shifted every field after it and the click answered a prompt
 * nobody was waiting for (`@@F-671`).
 */
export const pickPromptId = (inbound: {
    platform: string;
    account?: string;
    conversationId: string;
}): string =>
    `pickpersona${createHash('sha256').update(channelKeyOf(inbound)).digest('hex').slice(0, 24)}`;

/** A persona's tool list, as the run wants it: names, with a broken JSON meaning none rather than all. */
export const personaTools = (tools: string): string[] => {
    try {
        const parsed = JSON.parse(tools) as unknown;
        return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
        return [];
    }
};

export {channelKeyOf};

/**
 * The statuses a chat message continues.
 *
 * Everything but `closed` (`@@D-1175`): a session that ended `failed` still holds the transcript the
 * next message needs — a retry that opened a fresh session carried none of the context, and the person
 * saw the work restart from nothing. A spent turn is `done` and is still the same conversation. A
 * conversation ends when somebody says so, with `/new` or a persona switch, both of which close it.
 */
const OPEN = new Set(['running', 'awaiting', 'suspended', 'claimed', 'done', 'failed', 'stopped']);

/** Whether a message continues a session in this status (`@@D-1175`). */
export const sessionIsOpen = (status: string | undefined): boolean =>
    OPEN.has(String(status ?? ''));

/**
 * What the card of a question says when a message took its place.
 *
 * The words themselves are the answer, and the run says them below the card; repeating a long answer
 * inside the question would say it twice and bury the transcript in it.
 */
export const ANSWERED_BELOW = '_Answered below._';

/**
 * Whether a session's title is one the channel's name should replace (`@@D-1175`).
 *
 * A session is named `#<conversationId>` when no channel row had a title when it opened, and the
 * channel is often named afterwards (`plan init` creates it). The rename happens on the next message
 * so a reader sees the name they know, and a title a person chose is left alone.
 */
export const takesChannelName = (current: string | undefined, conversationId: string): boolean => {
    const title = String(current ?? '').trim();
    return title === '' || title === `#${conversationId}`;
};

export default handler(
    ({
        handler: {
            'db/agentPersonaFind': agentPersonaFind,
            agentPersonaSeed,
            'db/agentSessionAdd': agentSessionAdd,
            'db/agentSessionEdit': agentSessionEdit,
            'db/agentSessionFind': agentSessionFind,
            'db/agentSessionGet': agentSessionGet,
            'db/agentCheckpointAdd': agentCheckpointAdd,
            'db/agentCheckpointLastGet': agentCheckpointLastGet,
            'db/agentEventFind': agentEventFind,
            agentWorkerSelect,
            agentChatEnqueue,
            agentSessionRun,
            agentSessionSteer,
            agentSessionStop,
            agentQuestionSupersede,
            agentTicketActivate,
            workspaceRepoPrepare,
            engineAccountCheck,
        },
    }) => ({
        async agentChatReceive(
            inbound: IChatInbound,
            $meta: IMeta,
        ): Promise<IAgentChatReceiveResult> {
            const port = this as unknown as IAgentDispatchPort;
            const settings = agentSettings(port.config);
            const text = String(inbound.text ?? '').trim();
            // A channel event carries no words, and it is still the moment onboarding happens.
            const event = inbound.kind === 'event';
            if (!text && !event) return {status: 'answered'};
            const channelKey = channelKeyOf(inbound);
            // The chat realm attaches the row when it forwards; a caller that reached this method another
            // way has not, so the row is read here too — writing the binding and reading it back must not
            // need two different callers.
            const found = inbound.channel ?? (await findChannel(port, inbound, $meta));
            // A Slack message names its channel by id, so a conversation this realm did not create is
            // stored without a title: the run that answers there is told `#<conversationId>` instead of the
            // name the person sees, and `plan init` cannot tell whether the channel is already a
            // plan's. Asked once here, before the session is opened, because the row and the
            // instructions both want it (`@@D-1196`) — and asked even when no row exists yet, since a
            // first message is exactly the case that opens the session that gets named.
            const learned = !found?.conversationTitle
                ? await channelNameOf(port, inbound, $meta)
                : undefined;
            // A conversation nobody has stored yet still has a name, and that is what the session and
            // the binding are named after: the row is what carries a binding, not what carries a
            // name, so the empty `channelId` here only says there is no row to edit yet.
            const channel: IChatChannel | undefined = found
                ? learned
                    ? {...found, conversationTitle: learned}
                    : found
                : learned
                  ? {
                        channelId: '',
                        platform: inbound.platform,
                        account: inbound.account,
                        conversationId: inbound.conversationId,
                        conversationTitle: learned,
                    }
                  : undefined;
            let persona = await personaOfBoundChannel(agentPersonaFind, channel, $meta);
            if (!persona) {
                const picked = await pickPersona(
                    port,
                    settings,
                    agentPersonaFind,
                    inbound,
                    channel,
                    $meta,
                    agentPersonaSeed,
                );
                if (!picked.persona) return {status: picked.asked ? 'asked' : 'answered'};
                persona = picked.persona;
                // A pick is not a prompt: the person chose who answers, and the conversation starts
                // with what they say next. A channel whose workflow named the persona silently is
                // answered by the message that arrived (`@@D-1159`).
                if (picked.asked) return {status: 'bound', personaKey: persona.personaKey};
            }
            // A join is the app being added, not a question: onboarding ends here.
            if (event) return {status: 'bound', personaKey: persona.personaKey};
            const command = /^\/([a-z]+)\s*(.*)$/i.exec(text);
            if (command) {
                const handled = await runCommand(
                    {
                        port,
                        settings,
                        agentPersonaFind,
                        agentSessionEdit,
                        agentSessionFind,
                        agentEventFind,
                        agentCheckpointLastGet,
                        agentSessionSteer,
                        agentSessionStop,
                    },
                    inbound,
                    {
                        persona,
                        channelKey,
                        channel,
                        verb: command[1].toLowerCase(),
                        argument: command[2].trim(),
                    },
                    $meta,
                );
                if (handled) return handled;
            }
            const existing = await findOpenChatSession(
                {agentSessionFind, settings},
                channelKey,
                persona,
                $meta,
            );
            const existingId = existing?.sessionId ? String(existing.sessionId) : undefined;
            const existingTicketId =
                existing &&
                String(existing.source ?? '') === 'ticket' &&
                existing.ticketId
                    ? String(existing.ticketId)
                    : '';
            const beforeExisting = existingId
                ? ((await agentCheckpointLastGet({sessionId: existingId}, $meta)) as {
                      checkpoint?: Record<string, unknown>;
                  })
                : undefined;
            const existingPending = beforeExisting?.checkpoint?.pendingPromptId
                ? String(beforeExisting.checkpoint.pendingPromptId)
                : '';
            /**
             * A message sent while a turn is working steers that turn instead of opening another.
             *
             * The engine's own steering is what keeps progress: a native turn receives the prompt before
             * its next model request, and a step turn appends it at the next boundary. A session that
             * is waiting on a question is not steered — the message is that question's answer, which the
             * path below handles.
             */
            if (
                existingId &&
                sessionIsActive(String(existing?.status ?? '')) &&
                existingPending === ''
            ) {
                const steered = (await agentSessionSteer(
                    {sessionId: existingId, prompt: text, mode: 'immediate'},
                    $meta,
                )) as {steered?: boolean};
                if (steered?.steered) {
                    await agentSessionEdit(
                        {sessionId: existingId, patch: {lastActivityAt: new Date().toISOString()}},
                        $meta,
                    );
                    return {
                        status: 'steered',
                        sessionId: existingId,
                        personaKey: persona.personaKey,
                    };
                }
            }
            const pinnedAccount = existingId
                ? String(existing?.engineAccount ?? existing?.workerId ?? '').trim() || undefined
                : String(persona.engineAccount ?? '').trim() || undefined;
            /**
             * A message answering a question while that same run is active belongs to the run
             * already spending this worker: it supersedes the card and settles the run below, so
             * the busy check must not queue it as another session's work.
             */
            const activeQuestionOfSameRun =
                existingId !== undefined &&
                sessionIsActive(String(existing?.status ?? '')) &&
                existingPending !== '';
            const activeAccount = pinnedAccount || settings.engineAccount;
            const selected =
                activeQuestionOfSameRun && activeAccount
                    ? {selected: true, account: activeAccount, workerId: activeAccount}
                    : ((await agentWorkerSelect(
                          pinnedAccount ? {account: pinnedAccount} : {},
                          $meta,
                      )) as {
                          selected?: boolean;
                          account?: string;
                          workerId?: string;
                          reason?: string;
                      });
            if (!selected?.selected || !selected.account) {
                const queueChannel = {
                    platform: inbound.platform,
                    ...(inbound.account && {account: inbound.account}),
                    conversationId: inbound.conversationId,
                    ...(channel?.conversationTitle && {channelName: channel.conversationTitle}),
                    ...(channel?.bindingKind && {bindingKind: channel.bindingKind}),
                    ...(channel?.bindingKey && {bindingKey: channel.bindingKey}),
                    ...(channel?.bindingParams && {bindingParams: channel.bindingParams}),
                };
                const queued = (await agentChatEnqueue(
                    {
                        prompt: text,
                        ...(persona.personaKey && {personaKey: String(persona.personaKey)}),
                        ...(persona.personaId && {personaId: String(persona.personaId)}),
                        ...(existingId && {sessionId: existingId}),
                        ...(inbound.sender?.name && {senderName: inbound.sender.name}),
                        channel: queueChannel,
                        ...(pinnedAccount && {account: pinnedAccount}),
                        ...(channel?.conversationTitle && {title: channel.conversationTitle}),
                    },
                    $meta,
                )) as {queued?: boolean; ticketId?: string; reason?: string};
                if (!queued?.queued) {
                    const message = `Could not queue this message${
                        queued?.reason ? `: ${queued.reason}` : '.'
                    }`;
                    await reply(port, settings, inbound, message, $meta, {
                        sessionId: existingId,
                        agentSessionEdit,
                        warn: entry => port.log?.warn?.(entry),
                    });
                    return {
                        status: 'answered',
                        ...(existingId && {sessionId: existingId}),
                        personaKey: persona.personaKey,
                        message,
                        ...(queued?.reason && {reason: queued.reason}),
                    };
                }
                const message = 'Queued — I will answer when a worker is free.';
                await reply(port, settings, inbound, message, $meta, {
                    sessionId: existingId,
                    agentSessionEdit,
                    warn: entry => port.log?.warn?.(entry),
                });
                return {
                    status: 'queued',
                    ...(existingId && {sessionId: existingId}),
                    personaKey: persona.personaKey,
                    message,
                    ...(queued.ticketId && {ticketId: queued.ticketId}),
                };
            }
            const account = selected.account;
            reserveWorker(account);
            try {
                const opened = await openOrCreateSession(
                    {
                        port,
                        settings,
                        agentSessionAdd,
                        agentSessionEdit,
                        agentSessionFind,
                        agentCheckpointAdd,
                        agentCheckpointLastGet,
                        workspaceRepoPrepare,
                        engineAccountCheck,
                    },
                    inbound,
                    persona,
                    channelKey,
                    channel,
                    $meta,
                    {
                        engineAccount: account,
                        ...(existing ? {existing} : {}),
                    },
                );
                const sessionId = opened.sessionId;
                if (existingTicketId !== '') {
                    await Promise.resolve(
                        agentTicketActivate(
                            {
                                ticketId: existingTicketId,
                                sessionId,
                                workerId: account,
                            },
                            $meta,
                        ),
                    ).catch((error: unknown) => {
                        port.log?.warn?.({
                            agentChatReceive: existingTicketId,
                            sessionId,
                            message: 'the ticket could not be activated for the message',
                            error: error instanceof Error ? error.message : String(error),
                        });
                    });
                }
                const beforeTurn = (await agentCheckpointLastGet({sessionId}, $meta)) as {
                    checkpoint?: Record<string, unknown>;
                };
                const pendingQuestion = beforeTurn.checkpoint?.pendingPromptId
                    ? String(beforeTurn.checkpoint.pendingPromptId)
                    : '';
                /**
                 * A question the session was carrying is closed by the message that follows it
                 * (`@@T-1095`).
                 *
                 * The words are its answer, and the card must not keep waiting for one that has
                 * arrived: a person who types instead of tapping is answering, and a card left live
                 * is a second answer nobody reads. This is the one path that had no such rule, so a
                 * message during the half hour an ask holds its run started a second run on the same
                 * session instead — which is how two turns came to fight over one runtime session
                 * (`@@T-1096`).
                 */
                const superseded = pendingQuestion
                    ? ((await agentQuestionSupersede(
                          {sessionId, notice: ANSWERED_BELOW},
                          $meta,
                      )) as {promptId?: string})
                    : undefined;
                /**
                 * Let the run that was waiting on that question finish letting go.
                 *
                 * Closing the card rejects the parked ask, the run parks within moments, and only
                 * then are the checkpoint below and this message's own run safe to write: a session
                 * has one run at a time, and the two checkpoint writes would otherwise race for the
                 * same sequence. A session this message opened is nobody else's — its row already
                 * says running because the insert wrote it that way, and waiting for it would be
                 * waiting for itself (`@@T-1096`).
                 */
                if (!opened.created) {
                    const settled = await sessionSettle(
                        async (id, meta) =>
                            (
                                (await agentSessionGet({sessionId: id}, meta)) as {
                                    session?: Record<string, unknown>;
                                }
                            ).session,
                        sessionId,
                        {freshMs: settings.busyTtlMs},
                        $meta,
                    );
                    // The wait expiring means another run still owns the session: starting a second
                    // one beside it would hang when the first closes the engine session (`@@F-999`).
                    if (!settled) {
                        const message =
                            'That conversation is still finishing the previous turn — please try ' +
                            'again in a moment.';
                        await reply(port, settings, inbound, message, $meta, {
                            sessionId,
                            agentSessionEdit,
                            warn: entry => port.log?.warn?.(entry),
                        });
                        return {
                            status: 'answered',
                            sessionId,
                            personaKey: persona.personaKey,
                            message,
                        };
                    }
                }
                // The transcript is extended before the run, because a run continues from the
                // checkpoint it finds: an opening prompt only reaches a session that has none.
                const last = (await agentCheckpointLastGet({sessionId}, $meta)) as {
                    checkpoint?: Record<string, unknown>;
                };
                if (last.checkpoint) {
                    const history = agentHistory(last.checkpoint.historyJSON);
                    history.push({role: 'user', text});
                    await agentCheckpointAdd(
                        {
                            checkpointId: randomUUID(),
                            sessionId,
                            sequence: Number(last.checkpoint.sequence ?? 0) + 1,
                            historyJSON: JSON.stringify(history),
                            stepCount: Number(last.checkpoint.stepCount ?? 0),
                        },
                        $meta,
                    );
                }
                const ran = (await agentSessionRun(
                    {
                        sessionId,
                        // The worker is the engine account, which is the host a plan claim names;
                        // a chat session with no account keeps the host as the last identity it has
                        // (`@@D-1236`).
                        workerId: account,
                        prompt: text,
                        // The session was settled above, so this run owns the row it is about to mark.
                        claim: true,
                        // The turn was written into a checkpoint above — a cold answer has to find
                        // it — so the loop must not append the same words a second time (`@@D-1054`).
                        promptRecorded: true,
                        // The message is the answer to the question it closed, so the run continues
                        // the transcript the question parked on rather than starting a turn beside it.
                        ...(superseded?.promptId && {
                            answer: {
                                promptId: superseded.promptId,
                                answerText: text,
                                ...(inbound.sender?.name && {senderName: inbound.sender.name}),
                            },
                        }),
                        // A workflow channel's instructions come from the workflow and its skills,
                        // not from a persona: the persona answers, but a deployment's chat preset —
                        // "You review code and say what to change" — read as the task itself, and a
                        // plan session went looking for code the plan never mentioned (`@@D-1175`).
                        // A persona channel keeps its own.
                        ...(persona.instructions &&
                            channel?.bindingKind !== 'workflow' && {
                                instructions: persona.instructions,
                            }),
                        // A persona that lists no tool is offered none, so the model cannot park the
                        // conversation on a question nobody is waiting to answer.
                        ...(persona.tools !== undefined && {
                            tools: personaTools(persona.tools),
                        }),
                        channel: {
                            platform: inbound.platform,
                            account: inbound.account,
                            conversationId: inbound.conversationId,
                            ...(channel?.conversationTitle && {
                                channelName: channel.conversationTitle,
                            }),
                            ...(channel?.bindingKind && {bindingKind: channel.bindingKind}),
                            ...(channel?.bindingKey && {bindingKey: channel.bindingKey}),
                        },
                    },
                    $meta,
                )) as {status?: string; summary?: string};
                await agentSessionEdit(
                    {
                        sessionId,
                        patch: {lastActivityAt: new Date().toISOString()},
                    },
                    $meta,
                );
                if (ran.summary) {
                    await reply(port, settings, inbound, ran.summary, $meta, {
                        sessionId,
                        agentSessionEdit,
                        warn: entry => port.log?.warn?.(entry),
                    });
                }
                return {
                    status: 'answered',
                    sessionId,
                    personaKey: persona.personaKey,
                    message: ran.summary,
                };
            } finally {
                releaseWorker(account);
            }
        },
    }),
);

/** The conversation this message belongs to, read from the realm that keeps conversations. */
/** Ask the chat realm what a nameless conversation is called; a platform that refuses costs the name. */
const channelNameOf = async (
    port: IAgentDispatchPort,
    inbound: IChatInbound,
    $meta: IMeta,
): Promise<string | undefined> => {
    if (!port.dispatch) return undefined;
    try {
        const answer = await port.dispatch(
            {
                platform: inbound.platform,
                account: inbound.account ?? '',
                conversationId: inbound.conversationId,
            },
            {...$meta, method: 'chat.channel.info', mtid: 'request'},
        );
        const value = Array.isArray(answer) ? answer[0] : answer;
        const name = String(
            (value as {channelName?: unknown} | undefined)?.channelName ?? '',
        ).trim();
        return name === '' ? undefined : name;
    } catch {
        return undefined;
    }
};

const findChannel = async (
    port: IAgentDispatchPort,
    inbound: IChatInbound,
    $meta: IMeta,
): Promise<IChatChannel | undefined> => {
    if (!port.dispatch) return undefined;
    const found = await port.dispatch(
        {
            platform: inbound.platform,
            account: inbound.account ?? '',
            conversationId: inbound.conversationId,
        },
        {...$meta, method: 'chat.channel.find', mtid: 'request'},
    );
    const value = Array.isArray(found) ? found[0] : found;
    const channel = (value as {channel?: IChatChannel} | undefined)?.channel;
    return channel && typeof channel === 'object' ? channel : undefined;
};

/** The personas a picker may offer: enabled, and named by a key a binding can hold. */
const enabledPersonas = async (
    agentPersonaFind: Port['find'],
    $meta: IMeta,
): Promise<IPersona[]> => {
    const found = (await agentPersonaFind({enabled: true}, $meta)) as {personas?: IPersona[]};
    return (found.personas ?? []).filter(persona => persona.personaKey);
};

/** The persona a channel is bound to, when the binding names one this deployment still offers. */
const personaOfBoundChannel = async (
    agentPersonaFind: Port['find'],
    channel: IChatChannel | undefined,
    $meta: IMeta,
): Promise<IPersona | undefined> => {
    const key =
        channel?.bindingKind === 'persona'
            ? channel.bindingKey
            : channel?.bindingKind === 'workflow'
              ? personaOfParams(channel.bindingParams)
              : undefined;
    if (!key) return undefined;
    const found = (await agentPersonaFind({personaKey: key, limit: 1}, $meta)) as {
        personas?: IPersona[];
    };
    const persona = found.personas?.[0];
    return persona?.personaKey ? persona : undefined;
};

/** The persona a binding's params name (`{"persona":"planner"}`), when they name one. */
const personaOfParams = (params?: string): string | undefined => {
    if (!params) return undefined;
    try {
        const parsed = JSON.parse(params) as {persona?: unknown};
        return typeof parsed.persona === 'string' ? parsed.persona : undefined;
    } catch {
        return undefined;
    }
};

/**
 * Ask which persona this channel talks to, and remember the answer.
 *
 * One candidate binds without asking: a deployment that ships a single persona has nothing to choose,
 * and a question with one button is a question nobody wants. A channel that carries a `workflow`
 * binding binds without asking as well — the channel was created for that work, so the persona it
 * implies is not a choice (`@@D-1159`). The bind is written back through the chat realm, so the row it
 * keeps is the only place a channel's persona is remembered.
 *
 * `asked` says a question went out, whether or not it was answered before the timeout; the caller
 * uses it to tell a channel that is waiting from one that has nothing to answer.
 */
const pickPersona = async (
    port: IAgentDispatchPort,
    settings: IAgentDispatchSettings,
    agentPersonaFind: Port['find'],
    inbound: IChatInbound,
    channel: IChatChannel | undefined,
    $meta: IMeta,
    seedPersonas?: (params: object, $meta: IMeta) => unknown,
): Promise<{persona?: IPersona; asked: boolean}> => {
    let personas = await enabledPersonas(agentPersonaFind, $meta);
    if (personas.length === 0) {
        // A run that is neither `upgrade` nor `dev` never dispatches the seed phase, so the first
        // conversation is what materialises the presets it was configured with.
        await seedPersonas?.({}, $meta);
        personas = await enabledPersonas(agentPersonaFind, $meta);
    }
    if (personas.length === 0) {
        await reply(
            port,
            settings,
            inbound,
            'No persona is configured for this deployment.',
            $meta,
        );
        return {asked: false};
    }
    const workflow = channel?.bindingKind === 'workflow' ? channel.bindingKey : undefined;
    if (workflow) {
        const chosen = workflowPersona(personas, channel) ?? personas[0];
        await bindPersona(port, inbound, channel, chosen.personaKey as string, $meta);
        return {persona: chosen, asked: false};
    }
    if (personas.length === 1) {
        await bindPersona(port, inbound, channel, personas[0].personaKey as string, $meta);
        return {persona: personas[0], asked: false};
    }
    // A pick belongs to the channel, so its id does: a repeat ask replaces the question rather than
    // leaving a second one nobody can tell apart.
    const promptId = pickPromptId(inbound);
    const answered = await ask(port, settings, inbound, $meta, {
        promptId,
        text: 'Which persona should this channel use?',
        options: personas.map(persona => ({
            value: String(persona.personaKey),
            label: String(persona.title ?? persona.personaKey),
            ...(persona.description && {description: persona.description}),
        })),
    });
    const personaKey = answered ?? '';
    if (!personaKey) return {asked: true};
    const picked = personas.find(persona => persona.personaKey === personaKey);
    if (!picked) {
        await reply(port, settings, inbound, `That persona is not available: ${personaKey}`, $meta);
        return {asked: true};
    }
    await bindPersona(port, inbound, channel, personaKey, $meta);
    return {persona: picked, asked: true};
};

/**
 * The persona a workflow channel implies.
 *
 * `bindingParams` may name one (`{"persona":"planner"}`), which is how a channel declares a
 * non-default planner; otherwise the binding key itself is tried (a `plan` workflow looks for a
 * `plan` persona), and the deployment's first enabled persona is the caller's fallback. Nothing here
 * asks a person: the workflow is the answer.
 */
const workflowPersona = (
    personas: IPersona[],
    channel: IChatChannel | undefined,
): IPersona | undefined => {
    const named = personaOfParams(channel?.bindingParams);
    const keys = [named, channel?.bindingKey, 'plan', 'planner'].filter(
        (key): key is string => typeof key === 'string' && key.length > 0,
    );
    return keys
        .map(key => personas.find(persona => persona.personaKey === key))
        .find((persona): persona is IPersona => !!persona);
};

/** Store the binding on the channel, creating the row when chat has not met this conversation yet. */
const bindPersona = async (
    port: IAgentDispatchPort,
    inbound: IChatInbound,
    channel: IChatChannel | undefined,
    personaKey: string,
    $meta: IMeta,
): Promise<void> => {
    if (!port.dispatch) return;
    // A workflow channel keeps what it is for, and the persona is a parameter of it: overwriting the
    // kind would lose the workflow the run is told about (`@@D-1159`).
    const workflow = channel?.bindingKind === 'workflow' && channel.bindingKey;
    const patch = workflow
        ? {bindingParams: JSON.stringify({persona: personaKey})}
        : {bindingKind: 'persona', bindingKey: personaKey, bindingParams: null};
    if (channel?.channelId) {
        await port.dispatch(
            {channelId: channel.channelId, patch},
            {...$meta, method: 'chat.channel.edit', mtid: 'request'},
        );
        return;
    }
    await port.dispatch(
        {
            platform: inbound.platform,
            account: inbound.account ?? '',
            conversationId: inbound.conversationId,
            consumerMethod: $meta.method,
            // The name the platform answered with, stored with the row the binding creates: the next
            // run then reads it instead of asking again (`@@D-1196`).
            ...(channel?.conversationTitle ? {conversationTitle: channel.conversationTitle} : {}),
            ...patch,
        },
        {...$meta, method: 'chat.channel.add', mtid: 'request'},
    );
};

/**
 * The open chat session a conversation is still continuing, if one is inside its
 * continuation window (`@@D-1175`).
 */
export const findOpenChatSession = async (
    ports: {
        agentSessionFind: Port['findSession'];
        settings: IAgentDispatchSettings;
    },
    channelKey: string,
    persona: IPersona,
    $meta: IMeta,
): Promise<Record<string, unknown> | undefined> => {
    const windowMinutes =
        Number(persona.continuationMinutes) || ports.settings.continuationMinutes || 1440;
    const found = (await ports.agentSessionFind(
        {channelKey, limit: 100, orderBy: [{field: 'channelSentAt', dir: 'DESC'}]},
        $meta,
    )) as {sessions?: Array<Record<string, unknown>>};
    const fallback = channelKeyIsFallback(channelKey, ports.settings.questionFallback);
    const senderTime = (session: Record<string, unknown>): number => {
        const sentAt = Date.parse(String(session.channelSentAt ?? ''));
        if (Number.isFinite(sentAt)) return sentAt;
        const activity = Date.parse(String(session.lastActivityAt ?? session.createdAt ?? ''));
        return Number.isFinite(activity) ? activity : 0;
    };
    return [...(found.sessions ?? [])]
        .filter(candidate => sessionIsOpen(String(candidate.status ?? '')))
        .filter(candidate => !fallback || String(candidate.source ?? '') === 'chat')
        .filter(candidate => {
            const at = Date.parse(String(candidate.lastActivityAt ?? candidate.createdAt ?? ''));
            return Number.isFinite(at) && Date.now() - at < windowMinutes * 60_000;
        })
        .sort((left, right) => senderTime(right) - senderTime(left))[0];
};

/**
 * The session this message continues, opening one when there is none to continue.
 *
 * A chat session is remembered by its conversation and not by a ticket, so a workspace persona gets one
 * prepared under the conversation's own key: the workspace adapter names the thing it prepares
 * `ticketId`, and a conversation is a thing it can prepare just as well.
 */
export const openOrCreateSession = async (
    ports: {
        port: IAgentDispatchPort;
        settings: IAgentDispatchSettings;
        agentSessionAdd: Port['add'];
        agentSessionEdit: Port['edit'];
        agentSessionFind: Port['findSession'];
        agentCheckpointAdd: Port['addCheckpoint'];
        agentCheckpointLastGet: Port['lastCheckpoint'];
        workspaceRepoPrepare: Port['prepare'];
        engineAccountCheck: (params: {account: string}, $meta: IMeta) => Promise<unknown> | unknown;
    },
    inbound: IChatInbound,
    persona: IPersona,
    channelKey: string,
    channel: IChatChannel | undefined,
    $meta: IMeta,
    options: {
        engineAccount?: string;
        workerId?: string;
        /** The session the caller already resolved, so a second lookup cannot pick another. */
        existing?: Record<string, unknown>;
    } = {},
): Promise<{sessionId: string; created: boolean; status?: string}> => {
    const session =
        options.existing ??
        (await findOpenChatSession(
            {agentSessionFind: ports.agentSessionFind, settings: ports.settings},
            channelKey,
            persona,
            $meta,
        ));
    if (session?.sessionId) {
        const id = String(session.sessionId);
        // A conversation nobody had seen was forwarded without a channel row, so the session that
        // opened it was named after the id. The channel is named later — `plan init` creates it — and
        // the session takes the name a reader knows it by, while it is still the id fallback
        // (`@@D-1175`).
        const title = channel?.conversationTitle?.trim();
        if (
            title &&
            takesChannelName(session.ticketTitle as string | undefined, inbound.conversationId)
        ) {
            await ports.agentSessionEdit(
                {sessionId: id, session: {sessionId: id, ticketTitle: title}},
                $meta,
            );
        }
        return {sessionId: id, created: false, status: String(session.status ?? '')};
    }
    const sessionId = randomUUID();
    const account = options.engineAccount || persona.engineAccount || ports.settings.engineAccount;
    /**
     * The account decides who owns the loop and, for a runtime-held workspace, where it lives
     * (`@@D-978`, `@@D-1369`).
     *
     * A chat session resolves the workspace the same way a claim does: the account answers a
     * `workspaceRoot` for a remote runtime, and otherwise a local persona prepares a directory under
     * its own session id. The account is asked once, so the mode and the root come from one check.
     */
    let checked: {mode?: string; workspaceRoot?: string} | undefined;
    if (account) {
        try {
            checked = (await ports.engineAccountCheck({account}, $meta)) as
                | {mode?: string; workspaceRoot?: string}
                | undefined;
        } catch {
            // An account that cannot answer leaves the realm's defaults; a chat turn must still open.
        }
    }
    const remoteRoot = checked?.workspaceRoot?.replace(/\/+$/, '');
    let workspacePath: string | undefined;
    let workspaceKind: 'remote' | 'local' | undefined;
    let baseCommit: string | undefined;
    if (remoteRoot) {
        workspacePath = remoteRoot;
        workspaceKind = 'remote';
    } else if (persona.workspaceMode !== 'none') {
        const prepared = (await ports.workspaceRepoPrepare({ticketId: sessionId}, $meta)) as {
            workspacePath?: string;
            baseCommit?: string;
        };
        workspacePath = prepared.workspacePath;
        workspaceKind = 'local';
        baseCommit = prepared.baseCommit;
    }
    /**
     * A persona that names no mode used to leave the row saying `step` even when the account was a
     * native `copilot` one — the row then disagreed with the loop that actually ran. The answer from
     * the one account check above fills it in; `step` is only the answer when nobody says otherwise.
     */
    let engineMode = String(persona.engineMode ?? '').trim();
    if (engineMode === '' && checked?.mode) engineMode = String(checked.mode);
    await ports.agentSessionAdd(
        {
            sessionId,
            // The conversation stands in for the ticket: the column predates chat sessions and the
            // schema sync adds columns rather than relaxing them, so a chat row carries its channel key
            // rather than a null the table may refuse.
            ticketId: channelKey,
            /**
             * The channel's own name, because that is what the session list shows (`@@D-1054`).
             *
             * A chat session has no ticket title, and the list names a row by it: an unset column
             * arrived as `null` beside every other row, so a conversation a person had just had was
             * the one entry nobody could identify. The conversation's title is the name a reader
             * knows it by, and the conversation id is the fallback a platform that reports none
             * leaves the session with something searchable rather than nothing.
             */
            ticketTitle: channel?.conversationTitle?.trim() || `#${inbound.conversationId}`,
            source: 'chat',
            personaId: persona.personaId,
            channelKey,
            status: 'running',
            engineAdapter: persona.engineAdapter ?? ports.settings.engineAdapter,
            engineAccount: account,
            engineMode: engineMode || 'step',
            ...(persona.modelName && {modelName: persona.modelName}),
            // The account is the worker (`@@D-1236`); the host is only what a session with no
            // account can put in a column that is not nullable.
            workerId:
                options.workerId ||
                options.engineAccount ||
                persona.engineAccount ||
                ports.settings.engineAccount ||
                thisHost(),
            workspacePath: workspacePath ?? '',
            ...(workspaceKind && {workspaceKind}),
            ...(baseCommit && {baseCommit}),
        },
        $meta,
    );
    if (persona.greeting) {
        await reply(ports.port, ports.settings, inbound, persona.greeting, $meta, {
            sessionId,
            agentSessionEdit: ports.agentSessionEdit,
            warn: entry => ports.port.log?.warn?.(entry),
        });
    }
    return {sessionId, created: true, status: 'running'};
};

/**
 * A slash command, handled here rather than sent to the model.
 *
 * Slack only intercepts the commands an app registers, so an unregistered `/new` arrives as ordinary
 * message text — which is why these are parsed and not configured (`@@D-729`). A verb nobody knows is
 * not a command: it falls through to the model, because a message that begins with a slash is still a
 * message.
 */
const runCommand = async (
    ports: {
        port: IAgentDispatchPort;
        settings: IAgentDispatchSettings;
        agentPersonaFind: Port['find'];
        agentSessionEdit: Port['edit'];
        agentSessionFind: Port['findSession'];
        agentEventFind: Port['findEvent'];
        agentCheckpointLastGet: Port['lastCheckpoint'];
        agentSessionSteer: (
            params: {sessionId: string; prompt: string; mode?: 'immediate' | 'enqueue'},
            $meta: IMeta,
        ) => unknown;
        agentSessionStop: (params: {sessionId: string; reason?: string}, $meta: IMeta) => unknown;
    },
    inbound: IChatInbound,
    request: {
        persona: IPersona;
        channelKey: string;
        channel: IChatChannel | undefined;
        verb: string;
        argument: string;
    },
    $meta: IMeta,
): Promise<IAgentChatReceiveResult | undefined> => {
    const {persona, channelKey, channel: bound, verb, argument} = request;
    /** Say it in the channel and hand the same text back, so a caller that is not a channel sees it. */
    const say = async (
        text: string,
        extra: {sessionId?: string; personaKey?: string} = {},
    ): Promise<IAgentChatReceiveResult> => {
        await reply(ports.port, ports.settings, inbound, text, $meta, {
            sessionId: extra.sessionId,
            agentSessionEdit: ports.agentSessionEdit,
            warn: entry => ports.port.log?.warn?.(entry),
        });
        return {
            status: 'command',
            message: text,
            personaKey: extra.personaKey ?? persona.personaKey,
            ...(extra.sessionId && {sessionId: extra.sessionId}),
        };
    };
    const open = async (): Promise<Record<string, unknown> | undefined> =>
        findOpenChatSession(
            {agentSessionFind: ports.agentSessionFind, settings: ports.settings},
            channelKey,
            persona,
            $meta,
        );
    if (verb === 'help') return say(HELP);
    if (verb === 'stop') {
        const session = await open();
        if (!session?.sessionId) return say('Nothing is running in this conversation.');
        const sessionId = String(session.sessionId);
        const stopped = (await ports.agentSessionStop(
            {sessionId, reason: 'stopped from chat'},
            $meta,
        )) as {stopped?: boolean; status?: string; reason?: string};
        if (stopped?.stopped) return say('Stopped. Send a message to carry on.', {sessionId});
        return say(`Nothing to stop (${stopped?.reason ?? stopped?.status ?? 'not running'}).`, {
            sessionId,
        });
    }
    if (verb === 'steer') {
        if (!argument) return say('Usage: /steer <prompt>');
        const session = await open();
        if (!session?.sessionId) return say('Nothing is running to steer.');
        const sessionId = String(session.sessionId);
        const steered = (await ports.agentSessionSteer(
            {sessionId, prompt: argument, mode: 'immediate'},
            $meta,
        )) as {steered?: boolean; reason?: string};
        if (steered?.steered) return say('Steering the running turn.', {sessionId});
        return say(`Could not steer it (${steered?.reason ?? 'not running'}).`, {sessionId});
    }
    if (verb === 'new') {
        const session = await open();
        if (session?.sessionId) {
            await ports.agentSessionEdit(
                {sessionId: String(session.sessionId), patch: {status: 'closed'}},
                $meta,
            );
        }
        return say(
            `A new conversation with ${persona.title ?? persona.personaKey} starts with your next message.`,
        );
    }
    if (verb === 'persona') {
        const found = (await ports.agentPersonaFind({enabled: true}, $meta)) as {
            personas?: IPersona[];
        };
        const personas = (found.personas ?? []).filter(candidate => candidate.personaKey);
        if (!argument)
            return say(
                [
                    'Available personas:',
                    ...personas.map(one => `- ${one.personaKey}: ${one.title}`),
                ].join('\n'),
            );
        const picked = personas.find(candidate => candidate.personaKey === argument);
        if (!picked) return say(`No such persona: ${argument}. Try /persona for the list.`);
        await bindPersona(ports.port, inbound, bound, argument, $meta);
        const session = await open();
        if (session?.sessionId) {
            await ports.agentSessionEdit(
                {sessionId: String(session.sessionId), patch: {status: 'closed'}},
                $meta,
            );
        }
        return say(`This channel now talks to ${picked.title ?? argument}.`, {
            personaKey: argument,
        });
    }
    if (verb === 'stats') {
        const session = await open();
        if (!session?.sessionId) return say('Nothing to report yet.');
        const sessionId = String(session.sessionId);
        const events = (await ports.agentEventFind({sessionId, limit: 1000}, $meta)) as {
            events?: Array<Record<string, unknown>>;
        };
        const last = (await ports.agentCheckpointLastGet({sessionId}, $meta)) as {
            checkpoint?: Record<string, unknown>;
        };
        return say(statsText(session, last.checkpoint, events.events ?? [], persona), {sessionId});
    }
    return undefined;
};

/**
 * The stats a conversation can answer for itself.
 *
 * Everything here is derived from rows that already exist — the checkpoint's step count and transcript
 * size, the tool events, the session's own timestamps — because the engine reports no token usage yet:
 * that is a later task and the one number this text cannot show.
 */
const statsText = (
    session: Record<string, unknown>,
    checkpoint: Record<string, unknown> | undefined,
    events: Array<Record<string, unknown>>,
    persona: IPersona,
): string => {
    const tools = new Map<string, number>();
    let steps = 0;
    for (const event of events) {
        if (event.kind === 'tool') {
            let name = 'unknown';
            try {
                const payload = JSON.parse(String(event.payloadJSON ?? '{}')) as {
                    toolName?: string;
                };
                name = payload.toolName ?? name;
            } catch {
                // A payload that is not JSON is still a call; it just has no name to group under.
            }
            tools.set(name, (tools.get(name) ?? 0) + 1);
        }
        if (event.kind === 'step') steps += 1;
    }
    const historyBytes = String(checkpoint?.historyJSON ?? '').length;
    const created = Date.parse(String(session.createdAt ?? ''));
    const windowMinutes = Number(persona.continuationMinutes) || 1440;
    const left = Number.isFinite(created)
        ? Math.max(0, Math.round(windowMinutes - (Date.now() - created) / 60_000))
        : 0;
    const lines = [
        `Persona: ${persona.title ?? persona.personaKey}`,
        `Session: ${String(session.sessionId ?? '')}`,
        `Status: ${String(session.status ?? '')}`,
        `Steps: ${Number(checkpoint?.stepCount ?? 0)} (events: ${steps})`,
        `Turns: ${Number(session.turnCount ?? 0)}`,
        `History: ${historyBytes} characters`,
        `Tool calls: ${
            tools.size
                ? [...tools.entries()].map(([name, count]) => `${name} x${count}`).join(', ')
                : 'none'
        }`,
        `Compactions: ${Number(session.compactionCount ?? 0)}`,
        `Window left: ${left} minutes`,
    ];
    if (session.workspacePath) lines.push(`Workspace: ${String(session.workspacePath)}`);
    return lines.join('\n');
};

const HELP = [
    'Commands:',
    '/new — start a new conversation',
    '/persona — list the personas this channel may use',
    '/persona <key> — switch this channel to that persona',
    '/stats — turns, steps, tools and history of this conversation',
    '/steer <prompt> — redirect the turn that is running',
    '/stop — stop the turn that is running',
    '/help — this list',
].join('\n');

/** Ask one question through the port's question method and return the value that was picked. */
const ask = async (
    port: IAgentDispatchPort,
    settings: IAgentDispatchSettings,
    inbound: IChatInbound,
    $meta: IMeta,
    prompt: {
        promptId: string;
        text: string;
        options?: Array<{value: string; label: string; description?: string}>;
    },
): Promise<string | undefined> => {
    if (!port.dispatch) return undefined;
    const answered = await port.dispatch(
        {
            platform: inbound.platform,
            account: inbound.account,
            conversationId: inbound.conversationId,
            text: prompt.text,
            kind: 'choice',
            options: prompt.options,
            promptId: prompt.promptId,
            timeoutMs: settings.questionTimeoutMs,
        },
        {...$meta, method: settings.questionMethod, mtid: 'request'},
    );
    const value = valueOf(answered);
    return value ? String(value) : undefined;
};

/** Send a message to the conversation the inbound message came from. */
export const reply = async (
    port: IAgentDispatchPort,
    settings: IAgentDispatchSettings,
    inbound: IChatInbound,
    text: string,
    $meta: IMeta,
    sender?: {
        sessionId?: string;
        agentSessionEdit?: AgentSessionEdit;
        warn?: (entry: unknown) => void;
    },
): Promise<void> => {
    if (!port.dispatch) return;
    await port.dispatch(
        {
            platform: inbound.platform,
            account: inbound.account,
            conversationId: inbound.conversationId,
            text,
        },
        {...$meta, method: settings.replyMethod, mtid: 'request'},
    );
    if (sender?.sessionId && sender.agentSessionEdit) {
        await recordChannelSender(
            sender.agentSessionEdit,
            sender.sessionId,
            {
                platform: inbound.platform,
                ...(inbound.account !== undefined && {account: inbound.account}),
                conversationId: inbound.conversationId,
            },
            $meta,
            sender.warn,
            settings.questionFallback,
        );
    }
};

/**
 * The value inside whatever a dispatch replied with.
 *
 * A dispatch answers the response the callee produced, sometimes wrapped in the array the transport
 * carries, and a platform names the selection differently — `value` for a choice, `text` for a typed
 * reply, `answer.value` when it is nested.
 */
const valueOf = (value: unknown): unknown => {
    if (Array.isArray(value)) return valueOf(value[0]);
    if (!value || typeof value !== 'object') return undefined;
    const answer = value as {value?: unknown; text?: unknown; answer?: {value?: unknown}};
    return answer.value ?? answer.text ?? answer.answer?.value;
};

/** The injected handlers this file calls, named so the shapes stay readable. */
interface Port {
    find: (
        params: {personaKey?: string; enabled?: boolean; limit?: number},
        $meta: IMeta,
    ) => unknown;
    add: (params: Record<string, unknown>, $meta: IMeta) => unknown;
    edit: (params: Record<string, unknown>, $meta: IMeta) => unknown;
    findSession: (params: Record<string, unknown>, $meta: IMeta) => unknown;
    findEvent: (params: Record<string, unknown>, $meta: IMeta) => unknown;
    addCheckpoint: (params: Record<string, unknown>, $meta: IMeta) => unknown;
    lastCheckpoint: (params: Record<string, unknown>, $meta: IMeta) => unknown;
    prepare: (params: Record<string, unknown>, $meta: IMeta) => unknown;
}
