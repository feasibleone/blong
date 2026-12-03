import {loadCallRc, resolveServer, type ICallRc} from '../callRc.ts';
import {executeCall, messageOf} from '../commands/call.ts';

/**
 * `planTicket.ts` — the ticket API, through the command's own call seam
 * (`@@doc:patterns/planning#where-a-plan-is-published`).
 *
 * A plan published to `blong-ticket` reaches the realm the same way every other call does: through
 * `blong-dev call`'s client, its MLE session, and the `.blong_callrc` the repository already has. No
 * second HTTP client and no shelling out — a call that works from the command line works from here,
 * and a credential is read in one place.
 *
 * The server is the file's route for `ticket`, and a plan's `--server`/`--target` still overrides
 * it, so a repository talking to three processes names none of them by hand.
 */
export interface ITicketCallOptions {
    /** The `--server` alias a plan's flags name. */
    server?: string;
    /** The bare address a plan's flags name. */
    target?: string;
    /** The rc a call resolves its server from; read from disk when absent. */
    rc?: ICallRc;
    /** The seam itself, injected by a test. */
    call?: (args: string[]) => Promise<unknown>;
}

/**
 * The call a test drives (`@@doc:patterns/planning#where-a-plan-is-published`).
 *
 * The module reaches the realm through `blong-dev call`, which owns a session, a server and a
 * credential — none of which a unit test should need. The override replaces the seam, not the
 * mapping, so a test asserts the method and the payload a plan's rules produce.
 */
let callOverride: ((args: string[]) => Promise<unknown>) | undefined;

export const setTicketCall = (call?: (args: string[]) => Promise<unknown>): void => {
    callOverride = call;
};

/** What a plan stores about the ticket it published. */
export interface IPlanTicket {
    ticketId: string;
    ticketUrl: string;
    stateId?: string;
}

interface ITicketRow {
    ticketId?: unknown;
    externalUrl?: unknown;
    stateId?: unknown;
}

/** One call, with the server the repository's route names. */
export const ticketCall = async (
    method: string,
    payload: object,
    options: ITicketCallOptions = {},
): Promise<unknown> => {
    const injected = options.call ?? callOverride;
    const call = injected ?? executeCall;
    const rc = options.rc ?? loadCallRc()?.config ?? {};
    const args = [method, JSON.stringify(payload)];
    if (options.server || options.target) {
        if (options.server) args.push('--server', options.server);
        if (options.target) args.push('--target', options.target);
    } else if (!injected) {
        // Resolved here rather than left to the command's fallback: a plan published to a realm the
        // file does not route is refused with the reason, instead of reaching whatever server the
        // file's default names.
        const resolved = resolveServer(rc, {method});
        if (resolved.alias) args.push('--server', resolved.alias);
        else if (resolved.entry?.url) args.push('--target', resolved.entry.url);
    }
    return call(args);
};

const rowOf = (answer: unknown): ITicketRow => {
    const record = answer as {ticket?: ITicketRow} | undefined;
    return record?.ticket ?? {};
};

/** The four operations a plan needs, as the ticket realm spells them. */
export const planTicket = (options: ITicketCallOptions = {}) => {
    const ticket = async (method: string, payload: object): Promise<ITicketRow> => {
        const answer = await ticketCall(method, payload, options);
        return rowOf(answer);
    };

    return {
        /** `ticket.ticket.add` — the plan becomes a ticket, whose mirror makes the issue. */
        ticketCreate: async (payload: {
            ticket: Record<string, unknown>;
            tag?: Array<{tagName: string}>;
        }): Promise<IPlanTicket> => {
            const row = await ticket('ticket.ticket.add', payload);
            return {
                ticketId: String(row.ticketId ?? ''),
                ticketUrl: String(row.externalUrl ?? ''),
                ...(row.stateId !== undefined && {stateId: String(row.stateId)}),
            };
        },

        /** `ticket.ticket.edit` — a later edit of the plan, carried by the mirror to the issue. */
        ticketEdit: async (payload: {
            ticketId: string;
            patch: Record<string, unknown>;
        }): Promise<IPlanTicket> => {
            const row = await ticket('ticket.ticket.edit', payload);
            return {
                ticketId: String(row.ticketId ?? payload.ticketId),
                ticketUrl: String(row.externalUrl ?? ''),
                ...(row.stateId !== undefined && {stateId: String(row.stateId)}),
            };
        },

        /** `ticket.ticket.get` — the ticket a plan names, when `check` wants to be sure it exists. */
        ticketGet: async (payload: {ticketId: string}): Promise<IPlanTicket> => {
            const row = await ticket('ticket.ticket.get', payload);
            return {
                ticketId: String(row.ticketId ?? payload.ticketId),
                ticketUrl: String(row.externalUrl ?? ''),
                ...(row.stateId !== undefined && {stateId: String(row.stateId)}),
            };
        },

        /** `ticket.event.add` — a comment on the plan's timeline. */
        ticketCommentAdd: async (payload: {
            ticketId: string;
            eventText: string;
        }): Promise<unknown> =>
            ticketCall(
                'ticket.event.add',
                {
                    ticketId: payload.ticketId,
                    eventKind: 'comment',
                    eventText: payload.eventText,
                },
                options,
            ),
    };
};

/** A call's failure as the one line a plan's output can carry. */
export const ticketFailure = (error: unknown): string => messageOf(error);

export type IPlanTicketApi = ReturnType<typeof planTicket>;
