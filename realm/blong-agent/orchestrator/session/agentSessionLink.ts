import {handler, type IMeta} from '@feasibleone/blong';

/**
 * `agent.session.link` — the plan a session published, recorded where its transcript can read it.
 *
 * A chat session's `ticketId` is the conversation it answers in, so the work it creates has nowhere to
 * sit on the row: a person reading the transcript saw no way back to the plan they had just approved,
 * while a ticket session's status bar has always shown its ticket (`@@D-1054`). The plan tooling is the
 * only caller that knows the two halves at once — the plan it published and the session it ran in —
 * so it writes the link here after publishing, and the bar renders it (`@@D-1197`).
 *
 * Nothing is invented: a payload with no plan says nothing, and a session the realm does not hold is
 * answered rather than thrown, because the publish it follows has already happened.
 */
export interface IAgentSessionLinkParams {
    sessionId: string;
    /** The plan's folder name, which is what a reader recognises it by. */
    planSlug?: string;
    /** The ticket the plan became, when the ticket realm tracks it. */
    planTicketId?: string;
    /** Where the plan is read: the issue, or the ticket's own page. */
    planUrl?: string;
}

export default handler(
    ({
        handler: {'db/agentSessionGet': agentSessionGet, 'db/agentSessionEdit': agentSessionEdit},
    }) => ({
        async agentSessionLink(
            params: IAgentSessionLinkParams,
            $meta: IMeta,
        ): Promise<{linked: boolean}> {
            const slug = String(params.planSlug ?? '').trim();
            const ticketId = String(params.planTicketId ?? '').trim();
            const url = String(params.planUrl ?? '').trim();
            if (slug === '' && ticketId === '' && url === '') return {linked: false};
            const found = (await agentSessionGet({sessionId: params.sessionId}, $meta)) as {
                session?: Record<string, unknown>;
            };
            if (!found.session) return {linked: false};
            const edited = (await agentSessionEdit(
                {
                    sessionId: params.sessionId,
                    patch: {
                        ...(slug !== '' && {planSlug: slug}),
                        ...(ticketId !== '' && {planTicketId: ticketId}),
                        ...(url !== '' && {planUrl: url}),
                    },
                },
                $meta,
            )) as {updated?: boolean};
            return {linked: Boolean(edited?.updated)};
        },
    }),
);
