import {handler, type IMeta} from '@feasibleone/blong';

import {AGENT_WAIT_TAGS} from '../../source/settings.ts';

/**
 * `agent.question.supersede` — close the question a session was carrying, whatever comes next.
 *
 * A question is a turn held open, and the wait it holds is not the owner of the conversation: the
 * person may answer the card, type a message in the channel, or send a follow-up from the page, and
 * the first of those to arrive is the answer. Leaving the others live means a card that would take an
 * answer nobody reads, and a run parked behind a question that has already been superseded — the
 * state a deployed channel reached when a message during the ask window started a second run instead
 * of closing the first (`@@T-1095`).
 *
 * So this is the one verb every path uses before it continues a session: read the pending question
 * from the last checkpoint, take the card back with the caller's notice, and take the wait's mark
 * off the ticket. The caller decides what the words that arrived mean — the run folds them in as the
 * question's answer — this only says the question is closed.
 *
 * Nothing here fails the caller. A card that cannot be withdrawn, or a ticket that cannot be edited,
 * is a stale message rather than a reason to refuse the work (`@@D-1142`).
 */
export interface IAgentQuestionSupersedeParams {
    sessionId: string;
    /** What the channel says about the closed question, in the caller's words. */
    notice?: string;
}

export default handler(
    ({
        handler: {
            'db/agentCheckpointLastGet': agentCheckpointLastGet,
            'db/agentSessionGet': agentSessionGet,
            agentQuestionWithdraw,
            ticketTicketGet,
            taskTicketEdit,
        },
    }) => ({
        async agentQuestionSupersede(
            params: IAgentQuestionSupersedeParams,
            $meta: IMeta,
        ): Promise<{promptId?: string}> {
            const last = (await agentCheckpointLastGet({sessionId: params.sessionId}, $meta)) as {
                checkpoint?: Record<string, unknown>;
            };
            const promptId = last.checkpoint?.pendingPromptId
                ? String(last.checkpoint.pendingPromptId)
                : '';
            if (!promptId) return {};
            await Promise.resolve(
                agentQuestionWithdraw(
                    {
                        sessionId: params.sessionId,
                        promptId,
                        ...(params.notice && {notice: params.notice}),
                    },
                    $meta,
                ),
            ).catch(() => undefined);
            const found = (await agentSessionGet({sessionId: params.sessionId}, $meta)) as {
                session?: Record<string, unknown>;
            };
            const ticketId = found.session?.ticketId ? String(found.session.ticketId) : '';
            // A chat session carries its channel key in `ticketId`; only a ticket session's value is
            // a pool id, and only that one may be read or tagged here.
            if (ticketId && String(found.session?.source ?? 'ticket') === 'ticket') {
                // The wait is over, so the mark that said so comes off (`@@D-1133`).
                const read = (await ticketTicketGet({ticketId}, $meta)) as {
                    tag?: Array<Record<string, unknown>>;
                };
                const tagNames = (read.tag ?? [])
                    .map(row => String(row.tagName ?? ''))
                    .filter(name => name !== '' && !AGENT_WAIT_TAGS.includes(name));
                if (tagNames.length !== (read.tag ?? []).length)
                    await Promise.resolve(
                        taskTicketEdit(
                            {ticketId, tag: tagNames.map(tagName => ({tagName}))},
                            $meta,
                        ),
                    ).catch(() => undefined);
            }
            return {promptId};
        },
    }),
);
