import {randomUUID} from 'node:crypto';
import {hostname} from 'node:os';

import {handler, type IMeta} from '@feasibleone/blong';

import {agentSettings, sessionIsStale, type IAgentDispatchPort} from '../../source/settings.ts';
import {sessionRunDetached, type ISessionRunPorts} from './sessionRunDetached.ts';

/**
 * `agent.session.prompt` — a follow-up from the Open page's composer (`@@D-1054`).
 *
 * It is `agent.session.run` with the waiting taken out: the run is detached, so the answer is the
 * row being marked running rather than a connection held for the minutes a real task takes. The
 * states a prompt cannot enter are the ones where the session belongs to something else — a turn
 * already running, or a question waiting for a person's answer.
 */
export interface IAgentSessionPromptParams {
    sessionId: string;
    prompt: string;
}

/** A status where another turn already owns the session. */
const BUSY = new Set(['claimed', 'running', 'awaiting']);

const thisHost = (): string => process.env.HOSTNAME ?? hostname();

export default handler(
    ({
        handler: {
            'db/agentSessionGet': agentSessionGet,
            'db/agentSessionEdit': agentSessionEdit,
            'db/agentEventAdd': agentEventAdd,
            'db/agentEventFind': agentEventFind,
            agentSessionRun,
            agentQuestionSupersede,
            taskTicketClaim,
            taskTicketEdit,
            ticketTicketGet,
        },
        errors: {errorAgentSessionNotFound, errorAgentSessionRunning, errorAgentSessionSuspended},
    }) => ({
        async agentSessionPrompt(
            params: IAgentSessionPromptParams,
            $meta: IMeta,
        ): Promise<{accepted: boolean; sessionId: string}> {
            const port = this as unknown as IAgentDispatchPort;
            const settings = agentSettings(port.config);
            const found = (await agentSessionGet({sessionId: params.sessionId}, $meta)) as {
                session?: Record<string, unknown>;
            };
            const session = found.session;
            if (!session) throw errorAgentSessionNotFound({sessionId: params.sessionId});
            const status = String(session.status ?? '');
            // A row in flight is only a refusal while it is fresh: a process that died leaves
            // `running` behind, and a prompt is exactly how a person revives it. The heartbeat keeps
            // a live run's row fresh, so a stale one is not work happening now.
            if (BUSY.has(status) && !sessionIsStale(session, settings.busyTtlMs))
                throw errorAgentSessionRunning({sessionId: params.sessionId});
            /**
             * A parked session is continued by the next prompt (`@@T-956`).
             *
             * A question that could not be delivered — no conversation to ask in — is written into
             * the transcript and the session ends there, waiting. The prompt that follows is both the
             * continuation and the answer, and the pending checkpoint says which question it answers;
             * without a pending question there is nothing to continue and the refusal stands.
             */
            let answer: {promptId: string; answerText: string; senderName?: string} | undefined;
            if (status === 'suspended' || BUSY.has(status)) {
                // The question is stale now: the prompt is what the session is answering, and the
                // card it left in the channel would still take an answer nobody would read
                // (`@@D-1142`). The verb is the same one a channel message uses (`@@T-1095`), so a
                // question closes the same way whichever arrives first.
                const superseded = (await agentQuestionSupersede(
                    {
                        sessionId: params.sessionId,
                        notice: '_Answered from the session page, so this question is closed._',
                    },
                    $meta,
                )) as {promptId?: string};
                if (status === 'suspended' && !superseded?.promptId)
                    throw errorAgentSessionSuspended({sessionId: params.sessionId});
                if (superseded?.promptId)
                    answer = {
                        promptId: superseded.promptId,
                        answerText: params.prompt,
                        senderName: 'prompt',
                    };
            }
            const workerId = session.workerId
                ? String(session.workerId)
                : String(session.engineAccount ?? '') || thisHost();
            /**
             * The ticket this prompt works says so before the run starts (`@@D-1236`).
             *
             * A ticket handed back for review holds no lease, and a person starting more work on it
             * is work in progress: without the lease the pool may hand the ticket to a worker while
             * this run is still going, and a claim that sees the previous session `running` — not
             * abandoned — opens a second session beside it. The move is skipped when the ticket is
             * already there, because a workflow lists one move per pair of states.
             */
            const ticketId = session.ticketId ? String(session.ticketId) : '';
            if (ticketId !== '' && String(session.source ?? 'ticket') === 'ticket') {
                const read = (await Promise.resolve(ticketTicketGet({ticketId}, $meta)).catch(
                    () => undefined,
                )) as {ticket?: {stateId?: unknown}} | undefined;
                await Promise.resolve(
                    taskTicketClaim({ticketId, workerId, leaseMs: settings.leaseMs}, $meta),
                ).catch((error: unknown) => {
                    port.log?.warn?.({
                        agentSessionPrompt: params.sessionId,
                        ticketId,
                        message: 'the ticket could not be leased for the prompt',
                        error: error instanceof Error ? error.message : String(error),
                    });
                });
                if (String(read?.ticket?.stateId ?? '') !== 'inProgress')
                    await Promise.resolve(
                        taskTicketEdit({ticketId, patch: {stateId: 'inProgress'}}, $meta),
                    ).catch((error: unknown) => {
                        // A workflow that lists no such move is the deployment's row, not a reason
                        // to refuse work a person asked for.
                        port.log?.warn?.({
                            agentSessionPrompt: params.sessionId,
                            ticketId,
                            message: 'the ticket could not be moved to in progress',
                            error: error instanceof Error ? error.message : String(error),
                        });
                    });
            }
            await agentSessionEdit(
                {
                    sessionId: params.sessionId,
                    patch: {status: 'running', lastActivityAt: new Date().toISOString()},
                },
                $meta,
            );
            sessionRunDetached(
                {
                    run: agentSessionRun as unknown as ISessionRunPorts['run'],
                    edit: agentSessionEdit as unknown as ISessionRunPorts['edit'],
                    record: async (recordParams, recordMeta) => {
                        const known = (await agentEventFind(
                            {sessionId: recordParams.sessionId, limit: 500},
                            recordMeta,
                        )) as {events?: unknown[]};
                        await agentEventAdd(
                            {
                                eventId: randomUUID(),
                                sessionId: recordParams.sessionId,
                                sequence: (known.events?.length ?? 0) + 1,
                                kind: recordParams.kind,
                                payloadJSON:
                                    recordParams.payload === undefined
                                        ? undefined
                                        : JSON.stringify(recordParams.payload).slice(0, 8000),
                            },
                            recordMeta,
                        );
                    },
                },
                {
                    sessionId: params.sessionId,
                    workerId,
                    prompt: params.prompt,
                    // The row was marked running just above, so the run must not wait for itself.
                    claim: true,
                    ...(answer && {answer}),
                },
                $meta,
                port,
            );
            return {accepted: true, sessionId: params.sessionId};
        },
    }),
);
