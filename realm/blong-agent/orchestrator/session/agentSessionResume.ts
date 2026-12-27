import {randomUUID} from 'node:crypto';

import {handler, type IMeta} from '@feasibleone/blong';

import type {IAgentSessionRunResult} from './agentSessionRun.ts';

import {updateChannelTitle} from '../../source/channelTitle.ts';
import {AGENT_WAIT_TAGS, type IAgentDispatchPort} from '../../source/settings.ts';

/**
 * `agent.session.resume` — continue a suspended session with the answer it was waiting for.
 *
 * The checkpoint is what is resumed, not the engine: a `step` session continues from the transcript with
 * the answer appended as the pending tool call's result, and a `native` session asks its engine to carry
 * on from the session id it stored (`@@D-709`). That is why a session may be resumed by a host that never
 * ran it, as long as it holds the workspace.
 *
 * A session that is not suspended has nothing to resume, and answering that with silence would let a
 * caller believe an answer was delivered when it was not.
 */
export interface IAgentSessionResumeParams {
    sessionId: string;
    workerId?: string;
    /** The answer, when this resume is the answer to a parked question. */
    answer?: {promptId: string; answerText: string; senderName?: string};
    /** The conversation a further question is asked in. */
    channel?: {platform?: string; account?: string; conversationId?: string};
}

/**
 * What a native engine is told when a parked question is answered (`@@D-976`).
 *
 * A native engine cannot be handed the result of a call it made in another process, so the answer —
 * and the question it belongs to, which the pending checkpoint kept — becomes the next user turn.
 */
export const nativePrompt = (
    checkpoint: Record<string, unknown> | undefined,
    answer: {answerText: string; senderName?: string} | undefined,
): string => {
    if (!answer) return 'Continue the ticket.';
    const question = checkpoint?.pendingQuestionText
        ? String(checkpoint.pendingQuestionText)
        : undefined;
    const who = answer.senderName ? `${answer.senderName} answered` : 'The person answered';
    return [
        question ? `${who} the question "${question}":` : `${who}:`,
        answer.answerText,
        'Continue the ticket with that answer.',
    ].join('\n');
};

export default handler(
    ({
        handler: {
            'db/agentSessionGet': agentSessionGet,
            'db/agentSessionEdit': agentSessionEdit,
            'db/agentCheckpointLastGet': agentCheckpointLastGet,
            'db/agentEventFind': agentEventFind,
            'db/agentEventAdd': agentEventAdd,
            agentSessionRun,
            ticketTicketGet,
            taskTicketEdit,
        },
        errors: {errorAgentSessionNotFound, errorAgentCheckpointMissing},
    }) => ({
        async agentSessionResume(
            params: IAgentSessionResumeParams,
            $meta: IMeta,
        ): Promise<IAgentSessionRunResult> {
            const found = (await agentSessionGet({sessionId: params.sessionId}, $meta)) as {
                session?: Record<string, unknown>;
            };
            const session = found.session;
            if (!session) throw errorAgentSessionNotFound({sessionId: params.sessionId});
            const last = (await agentCheckpointLastGet({sessionId: params.sessionId}, $meta)) as {
                checkpoint?: Record<string, unknown>;
            };
            if (!last.checkpoint) throw errorAgentCheckpointMissing({sessionId: params.sessionId});
            const events = (await agentEventFind(
                {sessionId: params.sessionId, limit: 500},
                $meta,
            )) as {
                events: Array<Record<string, unknown>>;
            };
            await agentEventAdd(
                {
                    eventId: randomUUID(),
                    sessionId: params.sessionId,
                    sequence: events.events.length + 1,
                    kind: 'resume',
                    payloadJSON: JSON.stringify({
                        promptId: params.answer?.promptId,
                        pendingPromptId: last.checkpoint.pendingPromptId,
                    }),
                },
                $meta,
            );
            const native = String(session.engineMode ?? 'step') === 'native';
            // The resume is the thing that lifts the suspension, so it says so before the run starts:
            // the run refuses a suspended session it was not given an answer for, and a confirmation
            // that carries no answer is still a resume — the transcript continues where it stopped.
            await agentSessionEdit(
                {
                    sessionId: params.sessionId,
                    // The resume is activity now, or the revive pass sees the old activity time
                    // during the first heartbeat window and starts a run beside this one (`@@F-999`).
                    patch: {status: 'running', lastActivityAt: new Date().toISOString()},
                },
                $meta,
            );
            // The wait is over, so the mark that said the ticket was waiting comes off (`@@D-1133`).
            // A chat session's `ticketId` is its channel key, not a ticket in the pool.
            const ticketId = session.ticketId ? String(session.ticketId) : undefined;
            if (ticketId && String(session.source ?? 'ticket') === 'ticket') {
                const read = (await ticketTicketGet({ticketId}, $meta)) as {
                    tag?: Array<Record<string, unknown>>;
                };
                // Either wait's mark comes off: the answer lifts whichever one it was tagged with.
                const tagNames = (read.tag ?? [])
                    .map(row => String(row.tagName ?? ''))
                    .filter(name => name !== '' && !AGENT_WAIT_TAGS.includes(name));
                if (tagNames.length !== (read.tag ?? []).length)
                    await taskTicketEdit(
                        {ticketId, tag: tagNames.map(tagName => ({tagName}))},
                        $meta,
                    );
                const port = this as unknown as IAgentDispatchPort;
                await updateChannelTitle(port, port.config, $meta, {
                    title: session.ticketTitle ? String(session.ticketTitle) : ticketId,
                    ticketState: 'inProgress',
                    sessionStatus: 'running',
                    channelKey: session.channelKey ? String(session.channelKey) : undefined,
                });
            }
            return agentSessionRun(
                {
                    sessionId: params.sessionId,
                    // The row was marked running above, so the run must not wait for itself.
                    claim: true,
                    workerId:
                        params.workerId ??
                        (session.workerId ? String(session.workerId) : undefined),
                    // A native engine is told the answer as its next prompt; a step session folds it in as
                    // the pending tool's result and continues the transcript it already has.
                    ...(native
                        ? {prompt: nativePrompt(last.checkpoint, params.answer)}
                        : {answer: params.answer}),
                    channel: params.channel,
                    // The person who answered is the one the turn gate would ask (`@@D-1134`).
                    skipTurnLimit: true,
                },
                $meta,
            );
        },
    }),
);
