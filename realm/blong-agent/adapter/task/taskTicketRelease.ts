import {handler, type IMeta} from '@feasibleone/blong';

/**
 * `task.ticket.release` — finish a ticket, or hand it back.
 *
 * A release from a worker that no longer holds the lease answers nothing rather than throwing: the
 * lease is what decides who may finish a ticket, and the orchestrator above reads an empty answer as
 * "not yours" (`@@D-707`). The pool's `summary` travels with it, because the session's last word is a
 * comment on the ticket's timeline (`@@D-1067`).
 */
export default handler(({handler: {ticketTicketRelease}}) => ({
    async taskTicketRelease(
        params: {
            ticketId: string;
            ticketStatus?: 'todo' | 'review' | 'done' | 'failed';
            workerId: string;
            summary?: string;
            githubLogin?: string;
        },
        $meta: IMeta,
    ): Promise<{ticket?: unknown}> {
        try {
            const released = (await ticketTicketRelease(
                {
                    ticketId: params.ticketId,
                    workerId: params.workerId,
                    ...(params.ticketStatus && {ticketStatus: params.ticketStatus}),
                    ...(params.summary !== undefined && {summary: params.summary}),
                    ...(params.githubLogin !== undefined && {githubLogin: params.githubLogin}),
                },
                $meta,
            )) as {ticket?: unknown} | undefined;
            return released?.ticket ? {ticket: released.ticket} : {};
        } catch (error) {
            // The two refusals a release can meet — the ticket is gone, or somebody else holds it —
            // are answers, not failures. A remote call hands a declared error back as a rendered row,
            // so the identifier is read from either shape. Anything else (no database, a broken schema)
            // still travels.
            const type = refusalOf(error);
            if (type === 'ticketNotClaimable' || type === 'ticketNotFound') return {};
            throw error;
        }
    },
}));

/** The declared identifier of a failure, whether it arrived thrown or rendered in a row. */
const refusalOf = (error: unknown): string => {
    const first = Array.isArray(error) ? error[0] : error;
    const failure = first as {type?: string; code?: string; message?: string} | undefined;
    return String(failure?.type ?? failure?.code ?? failure?.message ?? '');
};
