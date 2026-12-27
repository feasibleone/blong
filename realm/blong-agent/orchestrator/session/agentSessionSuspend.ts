import {randomUUID} from 'node:crypto';

import {handler, type IMeta} from '@feasibleone/blong';

import {updateChannelTitle} from '../../source/channelTitle.ts';
import {AGENT_ASK_TAG, AGENT_WAIT_TAGS, type IAgentDispatchPort} from '../../source/settings.ts';

/**
 * `agent.session.suspend` — the session stops waiting and says why.
 *
 * Suspension is a state, not a failure: the workspace is on disk, the transcript is in the checkpoint and
 * the question's prompt id is recorded beside it, so an answer that arrives in an hour — or on another
 * host — still has somewhere to go (`@@D-709`). The engine is closed by the caller's `finally`, because
 * what a suspension must not leave behind is a live session it cannot feed.
 */
export interface IAgentSessionSuspendParams {
    sessionId: string;
    /** The question that was left unanswered, when that is the reason. */
    promptId?: string;
    reason?: 'question' | 'shutdown' | 'timeout';
    /**
     * The mark the wait leaves on the ticket: `ask` when a question went out, `prompt` when it could
     * not be delivered and the session waits to be prompted instead (`@@T-956`).
     */
    tag?: string;
}

export default handler(
    ({
        handler: {
            'db/agentSessionGet': agentSessionGet,
            'db/agentSessionEdit': agentSessionEdit,
            'db/agentEventFind': agentEventFind,
            'db/agentEventAdd': agentEventAdd,
            ticketTicketGet,
            taskTicketEdit,
        },
        errors: {errorAgentSessionNotFound},
    }) => ({
        async agentSessionSuspend(
            params: IAgentSessionSuspendParams,
            $meta: IMeta,
        ): Promise<{sessionId: string; status: string; promptId?: string}> {
            const found = (await agentSessionGet({sessionId: params.sessionId}, $meta)) as {
                session?: Record<string, unknown>;
            };
            if (!found.session) throw errorAgentSessionNotFound({sessionId: params.sessionId});
            await agentSessionEdit(
                {sessionId: params.sessionId, patch: {status: 'suspended'}},
                $meta,
            );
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
                    kind: 'suspend',
                    payloadJSON: JSON.stringify({
                        reason: params.reason ?? 'question',
                        promptId: params.promptId,
                    }),
                },
                $meta,
            );
            // A ticket whose session is waiting for a person is tagged, so the pool shows why it sits
            // still instead of looking like work nobody has picked up (`@@D-1133`). A chat session's
            // `ticketId` is its channel key and is not a ticket at all.
            const ticketId = found.session.ticketId ? String(found.session.ticketId) : undefined;
            if (ticketId && String(found.session.source ?? 'ticket') === 'ticket') {
                const read = (await ticketTicketGet({ticketId}, $meta)) as {
                    tag?: Array<Record<string, unknown>>;
                };
                const tagNames = (read.tag ?? [])
                    .map(row => String(row.tagName ?? ''))
                    .filter(Boolean);
                // One wait replaces the other: a session cannot be both asked and waiting to be
                // prompted, and a leftover word from an earlier suspension would say it was.
                const tag = params.tag ?? AGENT_ASK_TAG;
                const kept = tagNames.filter(name => !AGENT_WAIT_TAGS.includes(name));
                if (!kept.includes(tag) && !tagNames.includes(tag))
                    await taskTicketEdit(
                        {ticketId, tag: [...kept, tag].map(tagName => ({tagName}))},
                        $meta,
                    );
                const port = this as unknown as IAgentDispatchPort;
                await updateChannelTitle(port, port.config, $meta, {
                    title: found.session.ticketTitle
                        ? String(found.session.ticketTitle)
                        : ticketId,
                    ticketState: 'inProgress',
                    sessionStatus: 'suspended',
                    channelKey: found.session.channelKey
                        ? String(found.session.channelKey)
                        : undefined,
                });
            }
            return {sessionId: params.sessionId, status: 'suspended', promptId: params.promptId};
        },
    }),
);
