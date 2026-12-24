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
    ticketTitle?: unknown;
    ticketDescription?: unknown;
    ticketTypeId?: unknown;
    mirrorId?: unknown;
    externalId?: unknown;
    createdAt?: unknown;
    updatedAt?: unknown;
    /** The chat channel a plan's questions and execution belong to. */
    platformName?: unknown;
    accountAlias?: unknown;
    conversationId?: unknown;
}

/** One plan ticket, normalised to the fields the backfill reads. */
export interface IPlanTicketRow {
    ticketId: string;
    ticketTitle: string;
    ticketDescription: string;
    stateId: string;
    ticketTypeId?: string;
    mirrorId?: string;
    externalId?: string;
    externalUrl?: string;
    createdAt?: string;
    updatedAt?: string;
}

/** One mirror definition row. */
export interface ITicketMirrorRow {
    mirrorId: string;
    mirrorKind: string;
    mirrorName?: string;
    mirrorScope?: string;
    mirrorEnabled?: boolean;
}

/** One event row of a ticket's history. */
export interface ITicketEventRow {
    eventId: string;
    eventKind: string;
    fromStateId?: string;
    toStateId?: string;
    eventText?: string;
    createdAt?: string;
}

const asText = (value: unknown): string =>
    typeof value === 'string' ? value : value === undefined || value === null ? '' : String(value);

const optionalText = (value: unknown): string | undefined => {
    const text = asText(value).trim();
    return text === '' ? undefined : text;
};

/** Normalise a `ticket.ticket.find` row. */
export function normalizeTicketRow(raw: unknown): IPlanTicketRow {
    const row = (raw ?? {}) as Record<string, unknown>;
    return {
        ticketId: asText(row['ticketId']),
        ticketTitle: asText(row['ticketTitle']),
        ticketDescription: asText(row['ticketDescription']),
        stateId: asText(row['stateId']),
        ...(optionalText(row['ticketTypeId']) ? {ticketTypeId: optionalText(row['ticketTypeId'])} : {}),
        ...(optionalText(row['mirrorId']) ? {mirrorId: optionalText(row['mirrorId'])} : {}),
        ...(optionalText(row['externalId']) ? {externalId: optionalText(row['externalId'])} : {}),
        ...(optionalText(row['externalUrl']) ? {externalUrl: optionalText(row['externalUrl'])} : {}),
        ...(optionalText(row['createdAt']) ? {createdAt: optionalText(row['createdAt'])} : {}),
        ...(optionalText(row['updatedAt']) ? {updatedAt: optionalText(row['updatedAt'])} : {}),
    };
}

/** Normalise a `ticket.mirror.find` row. */
export function normalizeMirrorRow(raw: unknown): ITicketMirrorRow {
    const row = (raw ?? {}) as Record<string, unknown>;
    return {
        mirrorId: asText(row['mirrorId']),
        mirrorKind: asText(row['mirrorKind']),
        ...(optionalText(row['mirrorName']) ? {mirrorName: optionalText(row['mirrorName'])} : {}),
        ...(optionalText(row['mirrorScope']) ? {mirrorScope: optionalText(row['mirrorScope'])} : {}),
        ...(row['mirrorEnabled'] !== undefined ? {mirrorEnabled: Boolean(row['mirrorEnabled'])} : {}),
    };
}

/** Normalise a `ticket.event.find` row. */
export function normalizeEventRow(raw: unknown): ITicketEventRow {
    const row = (raw ?? {}) as Record<string, unknown>;
    return {
        eventId: asText(row['eventId']),
        eventKind: asText(row['eventKind']),
        ...(optionalText(row['fromStateId']) ? {fromStateId: optionalText(row['fromStateId'])} : {}),
        ...(optionalText(row['toStateId']) ? {toStateId: optionalText(row['toStateId'])} : {}),
        ...(optionalText(row['eventText']) ? {eventText: optionalText(row['eventText'])} : {}),
        ...(optionalText(row['createdAt']) ? {createdAt: optionalText(row['createdAt'])} : {}),
    };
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

        /**
         * The ticket a plan is built from, with the two sets a claim has to keep.
         *
         * `get` answers the ticket, its tags and its assignees, and both arrays are replaced as a
         * whole by an edit — so a claim that sent only what it adds would drop the tags a person
         * put on the ticket and the mirror rows it carries.
         */
        ticketRead: async (payload: {
            ticketId: string;
        }): Promise<{
            ticket: ITicketRow;
            tags: string[];
            assignees: Array<Record<string, unknown>>;
        }> => {
            const answer = (await ticketCall('ticket.ticket.get', payload, options)) as {
                ticket?: ITicketRow;
                tag?: Array<{tagName?: unknown}>;
                assignee?: Array<Record<string, unknown>>;
            };
            return {
                ticket: answer?.ticket ?? {},
                tags: (answer?.tag ?? []).map(row => String(row.tagName ?? '')).filter(Boolean),
                assignees: answer?.assignee ?? [],
            };
        },

        /**
         * `ticket.ticket.edit` — what a claim writes: the host's tag, the state, the assignee.
         *
         * The state is the only place the work shows as started, and it is what the mirror carries
         * to the issue's status (`@@D-1113`). The tag is added to the ones the ticket already has,
         * and the mirror's external assignees are kept beside the login the account acts as, because
         * the edit replaces both arrays (`@@D-1101`).
         */
        ticketClaim: async (payload: {
            ticketId: string;
            host: string;
            stateId?: string;
            login?: string;
        }): Promise<IPlanTicket> => {
            const current = (await ticketCall('ticket.ticket.get', payload, options)) as {
                ticket?: ITicketRow;
                tag?: Array<{tagName?: unknown}>;
                assignee?: Array<Record<string, unknown>>;
            };
            const tags = (current?.tag ?? []).map(row => String(row.tagName ?? '')).filter(Boolean);
            const hostTag = `plan-host:${payload.host}`;
            // A ticket belongs to one host: the claim replaces any host tag it found rather than
            // adding a second one beside it, leaving the tags a person put there alone. The two
            // marks a failed or expired run left in review are cleared because work is starting.
            const kept = tags.filter(
                tag => !tag.startsWith('plan-host:') && tag !== 'error' && tag !== 'expired',
            );
            const wanted = [...kept, hostTag];
            const row = await ticket('ticket.ticket.edit', {
                ticketId: payload.ticketId,
                patch: {stateId: payload.stateId ?? 'inProgress'},
                tag: wanted.map(tagName => ({tagName})),
            });
            // The assignee table is the mirror's field: a `ticket.ticket.edit` only replaces local
            // rows, so the account login is put on through the assign verb, which keeps the
            // assignees it found (`@@D-1368`).
            if (payload.login)
                await ticketCall(
                    'ticket.ticket.assign',
                    {ticketId: payload.ticketId, githubLogin: payload.login},
                    options,
                );
            return {
                ticketId: String(row.ticketId ?? payload.ticketId),
                ticketUrl: String(row.externalUrl ?? ''),
                ...(row.stateId !== undefined && {stateId: String(row.stateId)}),
            };
        },

        /** `ticket.ticket.edit` — the state alone, which is what a release hands over. */
        ticketState: async (payload: {ticketId: string; stateId: string}): Promise<IPlanTicket> => {
            const row = await ticket('ticket.ticket.edit', {
                ticketId: payload.ticketId,
                patch: {stateId: payload.stateId},
            });
            return {
                ticketId: String(row.ticketId ?? payload.ticketId),
                ticketUrl: String(row.externalUrl ?? ''),
                ...(row.stateId !== undefined && {stateId: String(row.stateId)}),
            };
        },

        /**
         * `ticket.ticket.edit` — a release: the state, without the tags that say a host holds it.
         *
         * The claim is a tag, so the release is where it comes off; handing over the state alone left
         * `plan-host:<host>` on a ticket nobody holds, and the mirror put the label back on the issue
         * on the next push. The tags a person put on the ticket are kept, and only the
         * account the claim assigned is unassigned.
         */
        ticketRelease: async (payload: {
            ticketId: string;
            stateId: string;
            login?: string;
        }): Promise<IPlanTicket> => {
            const current = (await ticketCall('ticket.ticket.get', payload, options)) as {
                tag?: Array<{tagName?: unknown}>;
                assignee?: Array<Record<string, unknown>>;
            };
            const tags = (current?.tag ?? []).map(row => String(row.tagName ?? ''));
            const kept = tags.filter(
                tag => tag !== 'plan-claimed' && !tag.startsWith('plan-host:'),
            );
            const row = await ticket('ticket.ticket.edit', {
                ticketId: payload.ticketId,
                patch: {stateId: payload.stateId},
                tag: kept.map(tagName => ({tagName})),
            });
            // The account assignee is an external row, which only the assignee sync replaces; the
            // rows a person added are local and kept by that handler (`@@D-1368`).
            if (payload.login) {
                const remaining = (current?.assignee ?? [])
                    .map(item => String(item.externalAssigneeId ?? '').trim())
                    .filter(login => login !== '' && login !== payload.login)
                    .map(login => ({externalAssigneeId: login, assigneeName: login}));
                await ticketCall(
                    'ticket.assignee.sync',
                    {ticketId: payload.ticketId, assignee: remaining},
                    options,
                );
            }
            return {
                ticketId: String(row.ticketId ?? payload.ticketId),
                ticketUrl: String(row.externalUrl ?? ''),
                ...(row.stateId !== undefined && {stateId: String(row.stateId)}),
            };
        },

        /** `ticket.ticket.find` — every plan ticket, paged through. */
        ticketFind: async (options2: {
            ticketTypeId?: string;
            pageSize?: number;
        } = {}): Promise<{tickets: IPlanTicketRow[]}> => {
            const pageSize = options2.pageSize ?? 100;
            const tickets: IPlanTicketRow[] = [];
            for (let pageNumber = 1; pageNumber <= 1000; pageNumber += 1) {
                const answer = await ticketCall(
                    'ticket.ticket.find',
                    {
                        filterBy: options2.ticketTypeId
                            ? {ticketTypeId: options2.ticketTypeId}
                            : {},
                        paging: {pageNumber, pageSize},
                    },
                    options,
                );
                const rows = Array.isArray(answer)
                    ? answer
                    : ((answer as {tickets?: unknown[]; items?: unknown[]} | undefined)?.tickets ??
                      (answer as {items?: unknown[]} | undefined)?.items ??
                      []);
                for (const row of rows) tickets.push(normalizeTicketRow(row));
                if (rows.length < pageSize) break;
            }
            return {tickets};
        },

        /** `ticket.mirror.find` — the mirror systems a deployment configured. */
        ticketMirrorFind: async (): Promise<{mirrors: ITicketMirrorRow[]}> => {
            const answer = await ticketCall(
                'ticket.mirror.find',
                {filter: {}, limit: 200},
                options,
            );
            const rows = Array.isArray(answer)
                ? answer
                : ((answer as {mirrors?: unknown[]} | undefined)?.mirrors ?? []);
            return {mirrors: rows.map(normalizeMirrorRow)};
        },

        /** `ticket.event.find` — a ticket's history, paged by `after`. */
        ticketEventFind: async (payload: {
            ticketId: string;
            limit?: number;
        }): Promise<{events: ITicketEventRow[]}> => {
            const limit = payload.limit ?? 100;
            const events: ITicketEventRow[] = [];
            let after: string | undefined;
            for (let page = 0; page < 1000; page += 1) {
                const answer = await ticketCall(
                    'ticket.event.find',
                    {
                        ticketId: payload.ticketId,
                        limit,
                        ...(after ? {after} : {}),
                    },
                    options,
                );
                const rows = Array.isArray(answer)
                    ? answer
                    : ((answer as {events?: unknown[]} | undefined)?.events ?? []);
                for (const row of rows) events.push(normalizeEventRow(row));
                if (rows.length < limit) break;
                const last = normalizeEventRow(rows[rows.length - 1]);
                if (!last.eventId || last.eventId === after) break;
                after = last.eventId;
            }
            return {events};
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
