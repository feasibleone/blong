import {randomUUID} from 'node:crypto';

import {handler, type IMeta} from '@feasibleone/blong';
import type {IChatChannel, IChatInbound} from '@feasibleone/blong/types';

import {sessionSettle} from '../session/sessionSettle.ts';
import {agentSettings, type IAgentDispatchPort} from '../../source/settings.ts';
import {agentHistory} from '../../source/tools.ts';
import {CHAT_HOST_TAG_PREFIX, chatHostTag} from '../worker/workerPool.ts';
import {
    ANSWERED_BELOW,
    channelKeyOf,
    openOrCreateSession,
    personaTools,
    reply,
    type IPersona,
} from './agentChatReceive.ts';
import {chatQueueTurnOf} from './chatQueue.ts';

/**
 * `agent.chat.queued.run` — claim and answer one chat turn waiting on the ticket
 * queue (`@@D-1343`).
 *
 * The worker tick calls this once per eligible worker before it asks the
 * ticket pool for ordinary work. Claiming uses the pool's conditional update,
 * with `hostTagPrefix: chat-host:` so a ticket pinned to another worker is not
 * eligible and an unpinned one is; the claimed ticket's lease is renewed while
 * the run is in flight, and its release marks it `done` or `failed`. The turn
 * itself follows the same path as a direct Slack message: the same session, the
 * same checkpoint append, the same run and the same reply.
 */
export interface IAgentChatQueuedRunParams {
    workerId?: string;
    engineAccount?: string;
    leaseMs?: number;
}

export interface IAgentChatQueuedRunResult {
    claimed: boolean;
    ticketId?: string;
    sessionId?: string;
    status?: string;
    steps?: number;
    reason?: string;
    error?: string;
}

export default handler(
    ({
        handler: {
            taskNextClaim,
            taskTicketEdit,
            taskTicketRelease,
            taskTicketRenew,
            'db/agentPersonaFind': agentPersonaFind,
            'db/agentSessionGet': agentSessionGet,
            'db/agentSessionAdd': agentSessionAdd,
            'db/agentSessionEdit': agentSessionEdit,
            'db/agentSessionFind': agentSessionFind,
            'db/agentCheckpointAdd': agentCheckpointAdd,
            'db/agentCheckpointLastGet': agentCheckpointLastGet,
            agentSessionRun,
            agentQuestionSupersede,
            agentTicketActivate,
            workspaceRepoPrepare,
            engineAccountCheck,
        },
    }) => ({
        async agentChatQueuedRun(
            params: IAgentChatQueuedRunParams,
            $meta: IMeta,
        ): Promise<IAgentChatQueuedRunResult> {
            const port = this as unknown as IAgentDispatchPort;
            const settings = agentSettings(port.config);
            const workerId = String(params?.workerId ?? params?.engineAccount ?? '').trim();
            if (!workerId) return {claimed: false, reason: 'no worker account is configured'};
            const engineAccount = String(params?.engineAccount ?? workerId).trim() || workerId;
            const leaseMs = params.leaseMs ?? settings.leaseMs;
            const claimed = (await taskNextClaim(
                {
                    workerId,
                    leaseMs,
                    ticketTypeId: 'chat',
                    hostTag: chatHostTag(engineAccount),
                    hostTagPrefix: CHAT_HOST_TAG_PREFIX,
                },
                $meta,
            )) as {ticket?: Record<string, unknown>};
            const ticket = claimed?.ticket;
            if (!ticket?.ticketId) return {claimed: false};
            const ticketId = String(ticket.ticketId);
            const settle = async (
                ticketStatus: 'done' | 'failed',
                summary?: string,
            ): Promise<void> => {
                try {
                    await taskTicketRelease(
                        {
                            ticketId,
                            workerId,
                            ticketStatus,
                            ...(summary !== undefined && {summary}),
                        },
                        $meta,
                    );
                } catch {
                    // The run is over; a lease that could not be released is the
                    // pool's stale-lease sweep to finish, not the turn's failure.
                }
            };
            const prompt = String(ticket.ticketDescription ?? '').trim();
            const turn = chatQueueTurnOf(ticket.externalJSON);
            if (!turn) {
                await settle('failed', 'The queued chat turn carries no channel.');
                return {claimed: true, ticketId, status: 'failed', error: 'no queued channel'};
            }
            if (!prompt) {
                await settle('failed', 'The queued chat turn is empty.');
                return {claimed: true, ticketId, status: 'failed', error: 'empty queued prompt'};
            }
            // Move the claimed ticket into the workflow's working state so its release is a
            // normal transition, and its board row says who is answering it.
            try {
                await taskTicketEdit({ticketId, patch: {stateId: 'inProgress', workerId}}, $meta);
            } catch {
                // A workflow that refuses the move still allows the release to close it; the
                // turn matters more than the board's intermediate state.
            }
            const inbound: IChatInbound = {
                kind: 'message',
                platform: turn.channel.platform as IChatInbound['platform'],
                conversationId: turn.channel.conversationId,
                ...(turn.channel.account && {account: turn.channel.account}),
                text: prompt,
                ...(turn.senderName && {sender: {name: turn.senderName}}),
            };
            const channelKey = channelKeyOf(inbound);
            const channel: IChatChannel = {
                channelId: '',
                platform: inbound.platform,
                ...(inbound.account && {account: inbound.account}),
                conversationId: inbound.conversationId,
                ...(turn.channel.channelName && {
                    conversationTitle: turn.channel.channelName,
                }),
                ...(turn.channel.bindingKind && {bindingKind: turn.channel.bindingKind}),
                ...(turn.channel.bindingKey && {bindingKey: turn.channel.bindingKey}),
                ...(turn.channel.bindingParams && {
                    bindingParams: turn.channel.bindingParams,
                }),
            };
            let persona: IPersona | undefined;
            if (turn.personaKey) {
                const found = (await agentPersonaFind(
                    {personaKey: turn.personaKey, limit: 1},
                    $meta,
                )) as {personas?: IPersona[]};
                persona = found?.personas?.[0];
            }
            if (!persona && turn.personaId) {
                const found = (await agentPersonaFind({enabled: true, limit: 500}, $meta)) as {
                    personas?: IPersona[];
                };
                persona = (found?.personas ?? []).find(
                    candidate => String(candidate.personaId ?? '') === turn.personaId,
                );
            }
            if (!persona?.personaKey) {
                await settle('failed', `The queued chat turn names an unknown persona.`);
                return {claimed: true, ticketId, status: 'failed', error: 'unknown persona'};
            }
            let sessionId = '';
            let created = false;
            let existingSession: Record<string, unknown> | undefined;
            if (turn.sessionId) {
                const found = (await agentSessionGet({sessionId: turn.sessionId}, $meta)) as {
                    session?: Record<string, unknown>;
                };
                if (found?.session?.sessionId) {
                    sessionId = String(found.session.sessionId);
                    existingSession = found.session;
                }
            }
            if (!sessionId) {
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
                    {engineAccount, workerId},
                );
                sessionId = opened.sessionId;
                created = opened.created;
            }
            const beforeTurn = (await agentCheckpointLastGet({sessionId}, $meta)) as {
                checkpoint?: Record<string, unknown>;
            };
            const pendingQuestion = beforeTurn.checkpoint?.pendingPromptId
                ? String(beforeTurn.checkpoint.pendingPromptId)
                : '';
            const superseded = pendingQuestion
                ? ((await agentQuestionSupersede({sessionId, notice: ANSWERED_BELOW}, $meta)) as {
                      promptId?: string;
                  })
                : undefined;
            if (!created) {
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
                // Another live run still owns the session; do not start a second one beside it
                // (`@@F-999`).
                if (!settled) {
                    const error = 'the session was still busy with another run';
                    await settle('failed', error);
                    return {claimed: true, ticketId, sessionId, status: 'failed', error};
                }
            }
            if (
                existingSession &&
                String(existingSession.source ?? '') === 'ticket' &&
                existingSession.ticketId
            ) {
                await Promise.resolve(
                    agentTicketActivate(
                        {
                            ticketId: String(existingSession.ticketId),
                            sessionId,
                            workerId,
                            leaseMs,
                        },
                        $meta,
                    ),
                ).catch((error: unknown) => {
                    port.log?.warn?.({
                        agentChatQueuedRun: String(existingSession?.ticketId ?? ''),
                        sessionId,
                        message: 'the ticket could not be activated for the queued turn',
                        error: error instanceof Error ? error.message : String(error),
                    });
                });
            }
            const last = (await agentCheckpointLastGet({sessionId}, $meta)) as {
                checkpoint?: Record<string, unknown>;
            };
            if (last.checkpoint) {
                const history = agentHistory(last.checkpoint.historyJSON);
                history.push({role: 'user', text: prompt});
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
            const beat =
                settings.heartbeatMs > 0
                    ? setInterval(() => {
                          void Promise.resolve(
                              taskTicketRenew({ticketId, workerId, leaseMs}, $meta),
                          ).catch(() => undefined);
                      }, settings.heartbeatMs)
                    : undefined;
            beat?.unref?.();
            try {
                const ran = (await agentSessionRun(
                    {
                        sessionId,
                        workerId,
                        prompt,
                        claim: true,
                        promptRecorded: true,
                        ...(superseded?.promptId && {
                            answer: {
                                promptId: superseded.promptId,
                                answerText: prompt,
                                ...(turn.senderName && {senderName: turn.senderName}),
                            },
                        }),
                        ...(persona.instructions &&
                            channel.bindingKind !== 'workflow' && {
                                instructions: persona.instructions,
                            }),
                        ...(persona.tools !== undefined && {
                            tools: personaTools(persona.tools),
                        }),
                        channel: {
                            platform: inbound.platform,
                            account: inbound.account,
                            conversationId: inbound.conversationId,
                            ...(turn.channel.channelName && {
                                channelName: turn.channel.channelName,
                            }),
                            ...(turn.channel.bindingKind && {
                                bindingKind: turn.channel.bindingKind,
                            }),
                            ...(turn.channel.bindingKey && {bindingKey: turn.channel.bindingKey}),
                        },
                    },
                    $meta,
                )) as {status?: string; summary?: string; steps?: number};
                await agentSessionEdit(
                    {sessionId, patch: {lastActivityAt: new Date().toISOString()}},
                    $meta,
                );
                if (ran.summary) {
                    try {
                        await reply(port, settings, inbound, ran.summary, $meta, {
                            sessionId,
                            agentSessionEdit,
                            warn: entry => port.log?.warn?.(entry),
                        });
                    } catch (error) {
                        port.log?.warn?.({
                            agentChatQueuedRun: 'the queued reply could not be sent',
                            ticketId,
                            error: error instanceof Error ? error.message : String(error),
                        });
                    }
                }
                await settle(ran.status === 'failed' ? 'failed' : 'done', ran.summary);
                return {
                    claimed: true,
                    ticketId,
                    sessionId,
                    ...(ran.status && {status: ran.status}),
                    ...(ran.steps !== undefined && {steps: ran.steps}),
                };
            } catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                await settle('failed', message);
                return {
                    claimed: true,
                    ticketId,
                    sessionId,
                    status: 'failed',
                    error: message,
                };
            } finally {
                if (beat) clearInterval(beat);
            }
        },
    }),
);
