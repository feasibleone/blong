import {randomUUID} from 'node:crypto';
import {hostname} from 'node:os';

import {handler, type IMeta} from '@feasibleone/blong';

import {AGENT_WAIT_TAGS, type IAgentDispatchPort} from '../settings.ts';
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
            'db/agentCheckpointLastGet': agentCheckpointLastGet,
            'db/agentEventAdd': agentEventAdd,
            'db/agentEventFind': agentEventFind,
            agentSessionRun,
            agentQuestionWithdraw,
            ticketTicketGet,
            taskTicketEdit,
        },
        errors: {errorAgentSessionNotFound, errorAgentSessionRunning, errorAgentSessionSuspended},
    }) => ({
        async agentSessionPrompt(
            params: IAgentSessionPromptParams,
            $meta: IMeta,
        ): Promise<{accepted: boolean; sessionId: string}> {
            const port = this as unknown as IAgentDispatchPort;
            const found = (await agentSessionGet({sessionId: params.sessionId}, $meta)) as {
                session?: Record<string, unknown>;
            };
            const session = found.session;
            if (!session) throw errorAgentSessionNotFound({sessionId: params.sessionId});
            const status = String(session.status ?? '');
            if (BUSY.has(status)) throw errorAgentSessionRunning({sessionId: params.sessionId});
            /**
             * A parked session is continued by the next prompt (`@@T-956`).
             *
             * A question that could not be delivered — no conversation to ask in — is written into
             * the transcript and the session ends there, waiting. The prompt that follows is both the
             * continuation and the answer, and the pending checkpoint says which question it answers;
             * without a pending question there is nothing to continue and the refusal stands.
             */
            let answer: {promptId: string; answerText: string; senderName?: string} | undefined;
            if (status === 'suspended') {
                const last = (await agentCheckpointLastGet(
                    {sessionId: params.sessionId},
                    $meta,
                )) as {checkpoint?: Record<string, unknown>};
                const promptId = last.checkpoint?.pendingPromptId
                    ? String(last.checkpoint.pendingPromptId)
                    : '';
                if (!promptId) throw errorAgentSessionSuspended({sessionId: params.sessionId});
                answer = {promptId, answerText: params.prompt, senderName: 'prompt'};
                /**
                 * The question is stale now: the prompt is what the session is answering, and the
                 * card it left in the channel would still take an answer nobody would read
                 * (`@@D-1142`). Best effort — a card that cannot be closed is not a reason to
                 * refuse the prompt.
                 */
                await Promise.resolve(
                    agentQuestionWithdraw(
                        {
                            sessionId: params.sessionId,
                            promptId,
                            notice: '_Answered from the session page, so this question is closed._',
                        },
                        $meta,
                    ),
                ).catch(() => undefined);
                // The wait is over, so the mark that said so comes off (`@@D-1133`).
                const ticketId = session.ticketId ? String(session.ticketId) : undefined;
                if (ticketId) {
                    const read = (await ticketTicketGet({ticketId}, $meta)) as {
                        tag?: Array<Record<string, unknown>>;
                    };
                    const tagNames = (read.tag ?? [])
                        .map(row => String(row.tagName ?? ''))
                        .filter(name => name !== '' && !AGENT_WAIT_TAGS.includes(name));
                    if (tagNames.length !== (read.tag ?? []).length)
                        await taskTicketEdit(
                            {ticketId, tag: tagNames.map(tagName => ({tagName}))},
                            $meta,
                        );
                }
            }
            const workerId = session.workerId ? String(session.workerId) : thisHost();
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
                    ...(answer && {answer}),
                },
                $meta,
                port,
            );
            return {accepted: true, sessionId: params.sessionId};
        },
    }),
);
