import {randomUUID} from 'node:crypto';

import {handler, type IMeta} from '@feasibleone/blong';

import type {IAgentSessionRunResult} from './agentSessionRun.ts';

import {
    agentSettings,
    sessionIsActive,
    sessionIsStale,
    type IAgentDispatchPort,
} from '../../source/settings.ts';
import {lastPromptOf, recoverEngineSession, reviveAttemptsOf} from './sessionRecover.ts';

/**
 * `agent.session.revive` — continue a session a dead process left `running`.
 *
 * A row is a lease, not a fact: a cluster restart or a crashed process leaves `running` behind while
 * the engine's own conversation may still be on its runtime. This is the path that revives such a
 * session instead of leaving it stuck as "working": the engine session id is recovered (from the row,
 * or from the runtime's stored events when the crash lost it), the transcript is continued with a
 * recovery prompt, and the work goes on with its context rather than starting again.
 *
 * A session that keeps dying is not revived for ever: after a few attempts without a completed step
 * the row is left `failed`, with the reason in its trace, so a person can retry or open it.
 */
export interface IAgentSessionReviveParams {
    sessionId: string;
    /** The host that owns the session; the row's own worker when absent. */
    workerId?: string;
    /** An explicit continuation prompt; absent is the recovery instruction. */
    prompt?: string;
    /** Why the recovery is happening, kept in the event trace. */
    reason?: string;
    /** How many automatic revivals without a completed step before leaving it failed. */
    maxAttempts?: number;
}

export interface IAgentSessionReviveResult {
    sessionId: string;
    revived: boolean;
    status?: string;
    reason?: string;
    attempts?: number;
    promptId?: string;
}

/**
 * What the engine is asked to do when a run was interrupted.
 *
 * The same idea as the copilot engine's own lost-reasoning continuation: continue from the work
 * already in the conversation without repeating tools that may not be idempotent.
 */
export const REVIVE_PROMPT =
    'The previous run was interrupted before it finished. Continue the task from where you left off ' +
    'using the work already in this session; do not repeat steps that already completed. When the ' +
    'task is complete, report the result as you normally would.';

export default handler(
    ({
        handler: {
            'db/agentSessionGet': agentSessionGet,
            'db/agentSessionEdit': agentSessionEdit,
            'db/agentEventFind': agentEventFind,
            'db/agentEventAdd': agentEventAdd,
            'db/agentCheckpointLastGet': agentCheckpointLastGet,
            agentSessionRun,
            agentTicketRelease,
            engineAccountCheck,
            engineSessionFind,
        },
        errors: {errorAgentSessionNotFound, errorAgentSessionRunning},
    }) => ({
        async agentSessionRevive(
            params: IAgentSessionReviveParams,
            $meta: IMeta,
        ): Promise<IAgentSessionReviveResult> {
            const port = this as unknown as IAgentDispatchPort;
            const settings = agentSettings(port.config);
            const found = (await agentSessionGet({sessionId: params.sessionId}, $meta)) as {
                session?: Record<string, unknown>;
            };
            const session = found.session;
            if (!session) throw errorAgentSessionNotFound({sessionId: params.sessionId});
            const sessionId = params.sessionId;
            const status = String(session.status ?? '');
            if (!sessionIsActive(status))
                return {sessionId, revived: false, status, reason: 'not-active'};
            if (!sessionIsStale(session, settings.busyTtlMs))
                throw errorAgentSessionRunning({sessionId});

            const trace =
                (
                    (await agentEventFind({sessionId, limit: 1000}, $meta)) as {
                        events?: Array<Record<string, unknown>>;
                    }
                ).events ?? [];
            const attempts = reviveAttemptsOf(trace);
            const maxAttempts = Math.max(1, Number(params.maxAttempts) || 3);
            const workerId =
                params.workerId ||
                (session.workerId ? String(session.workerId) : '') ||
                settings.engineAccount ||
                undefined;
            if (attempts >= maxAttempts) {
                const failure =
                    `the session was revived ${attempts} times without completing a step; ` +
                    'it was left failed for a person to decide';
                await agentEventAdd(
                    {
                        eventId: randomUUID(),
                        sessionId,
                        sequence: trace.length + 1,
                        kind: 'failed',
                        payloadJSON: JSON.stringify({error: failure, reason: 'revive-limit'}),
                    },
                    $meta,
                );
                const ticketId = String(session.ticketId ?? '');
                if (ticketId && String(session.source ?? 'ticket') === 'ticket' && workerId) {
                    await Promise.resolve(
                        agentTicketRelease(
                            {
                                ticketId,
                                sessionId,
                                workerId,
                                ticketStatus: 'failed',
                                summary: failure,
                            },
                            $meta,
                        ),
                    ).catch(() => undefined);
                } else {
                    await agentSessionEdit(
                        {
                            sessionId,
                            patch: {
                                status: 'failed',
                                lastEventAt: new Date().toISOString(),
                            },
                        },
                        $meta,
                    );
                }
                return {
                    sessionId,
                    revived: false,
                    status: 'failed',
                    reason: 'revive-limit',
                    attempts,
                };
            }

            const account = String(session.engineAccount ?? settings.engineAccount ?? '');
            const workspacePath = String(session.workspacePath ?? '');
            const lastPrompt = lastPromptOf(trace);
            let engineSessionId = session.engineSessionId ? String(session.engineSessionId) : '';
            let recovered = false;
            if (!engineSessionId && account) {
                const foundId = await recoverEngineSession(
                    {
                        check: (request, meta) => engineAccountCheck(request, meta),
                        find: (request, meta) => engineSessionFind(request, meta),
                    },
                    {
                        account,
                        lastPrompt: lastPrompt ?? params.prompt,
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
                if (foundId) {
                    engineSessionId = foundId;
                    recovered = true;
                }
            }
            const last = (await agentCheckpointLastGet({sessionId}, $meta)) as {
                checkpoint?: Record<string, unknown>;
            };
            const explicit = params.prompt?.trim();
            const prompt =
                explicit ||
                (engineSessionId !== '' || last.checkpoint
                    ? REVIVE_PROMPT
                    : lastPrompt?.trim() ||
                      String(session.ticketTitle ?? '').trim() ||
                      'Continue the ticket.');
            await agentEventAdd(
                {
                    eventId: randomUUID(),
                    sessionId,
                    sequence: trace.length + 1,
                    kind: 'revive',
                    payloadJSON: JSON.stringify({
                        reason: params.reason ?? 'stale',
                        prompt: prompt.slice(0, 500),
                        ...(engineSessionId && {engineSessionId}),
                        ...(recovered && {recovered: true}),
                    }),
                },
                $meta,
            );
            await agentSessionEdit(
                {
                    sessionId,
                    patch: {
                        status: 'running',
                        lastActivityAt: new Date().toISOString(),
                        ...(engineSessionId && {engineSessionId}),
                    },
                },
                $meta,
            );
            try {
                const ran = (await agentSessionRun(
                    {
                        sessionId,
                        ...(workerId && {workerId}),
                        prompt,
                        // The row was marked running above, so the run must not wait for itself.
                        claim: true,
                    },
                    $meta,
                )) as IAgentSessionRunResult;
                return {
                    sessionId,
                    revived: true,
                    status: ran.status,
                    attempts: attempts + 1,
                    ...(ran.promptId && {promptId: ran.promptId}),
                };
            } catch (error) {
                return {
                    sessionId,
                    revived: true,
                    status: 'failed',
                    reason: String((error as Error)?.message ?? error),
                    attempts: attempts + 1,
                };
            }
        },
    }),
);
