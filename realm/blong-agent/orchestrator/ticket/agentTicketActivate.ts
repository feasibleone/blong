import {handler, type IMeta} from '@feasibleone/blong';

import {PLAN_HOST_TAG_PREFIX, type IAgentDispatchPort} from '../../source/settings.ts';

/**
 * `agent.ticket.activate` — make a continued ticket active work again (`@@D-1547`).
 *
 * A finished or released ticket sits in `review` with no lease and no host tag. A follow-up on a
 * ticket-backed session — a channel message, a page prompt or a queued turn — is active work again,
 * so the lease is taken, the host tag is added while keeping every tag already there, the state moves
 * to `inProgress` when it was queued or waiting, and the account's GitHub login is assigned. Each
 * step is best-effort: a refusal is warned about and the continuation still runs.
 */
export interface IAgentTicketActivateParams {
    ticketId: string;
    /** The session the continuation belongs to, for the login lookup and the warnings. */
    sessionId?: string;
    /** The worker doing the work; the plan-host tag names it. */
    workerId: string;
    /** The account's GitHub login, when the caller already resolved it. */
    githubLogin?: string;
    leaseMs?: number;
}

export interface IAgentTicketActivateResult {
    activated: boolean;
    ticket?: Record<string, unknown>;
    stateId?: string;
}

const ACTIVATING_STATES = new Set(['todo', 'backlog', 'review']);

export default handler(
    ({
        handler: {
            'db/agentSessionGet': agentSessionGet,
            engineAccountCheck,
            taskTicketClaim,
            taskTicketRenew,
            taskTicketEdit,
            taskTicketAssign,
            ticketTicketGet,
        },
        errors: {errorAgentWorkerUnnamed},
    }) => ({
        async agentTicketActivate(
            params: IAgentTicketActivateParams,
            $meta: IMeta,
        ): Promise<IAgentTicketActivateResult> {
            const port = this as unknown as IAgentDispatchPort;
            const workerId = String(params.workerId ?? '').trim();
            if (workerId === '') throw errorAgentWorkerUnnamed({});
            const ticketId = String(params.ticketId ?? '').trim();
            if (ticketId === '') return {activated: false};
            let read: {
                ticket?: Record<string, unknown>;
                tag?: Array<Record<string, unknown>>;
            } = {};
            try {
                read = (await ticketTicketGet({ticketId}, $meta)) as {
                    ticket?: Record<string, unknown>;
                    tag?: Array<Record<string, unknown>>;
                };
            } catch (error) {
                port.log?.warn?.({
                    agentTicketActivate: ticketId,
                    message: 'the ticket could not be read to activate it',
                    error: error instanceof Error ? error.message : String(error),
                });
                return {activated: false};
            }
            // Take the lease this continuation needs, renewing when this same worker already holds
            // it: a ticket still leased by the host is active work already, and renewing keeps the
            // turn from losing it mid-run.
            try {
                await Promise.resolve(
                    taskTicketClaim(
                        {
                            ticketId,
                            workerId,
                            ...(params.leaseMs !== undefined && {leaseMs: params.leaseMs}),
                        },
                        $meta,
                    ),
                );
            } catch (claimError) {
                try {
                    await Promise.resolve(
                        taskTicketRenew(
                            {
                                ticketId,
                                workerId,
                                ...(params.leaseMs !== undefined && {leaseMs: params.leaseMs}),
                            },
                            $meta,
                        ),
                    );
                } catch (renewError) {
                    port.log?.warn?.({
                        agentTicketActivate: ticketId,
                        sessionId: params.sessionId,
                        message: 'the ticket could not be leased for the continuation',
                        error: renewError instanceof Error ? renewError.message : String(renewError),
                        claimError:
                            claimError instanceof Error ? claimError.message : String(claimError),
                    });
                }
            }
            const tags = (read.tag ?? [])
                .map(row => String(row.tagName ?? ''))
                .filter(name => name !== '');
            const hostTag = `${PLAN_HOST_TAG_PREFIX}${workerId}`;
            const wantTags = tags.includes(hostTag) ? tags : [...tags, hostTag];
            const stateId = String(read.ticket?.stateId ?? '');
            const move = ACTIVATING_STATES.has(stateId);
            if (move || wantTags.length !== tags.length) {
                try {
                    await Promise.resolve(
                        taskTicketEdit(
                            {
                                ticketId,
                                ...(move && {patch: {stateId: 'inProgress'}}),
                                ...(wantTags.length !== tags.length && {
                                    tag: wantTags.map(tagName => ({tagName})),
                                }),
                            },
                            $meta,
                        ),
                    );
                } catch (error) {
                    port.log?.warn?.({
                        agentTicketActivate: ticketId,
                        sessionId: params.sessionId,
                        message: 'the ticket tags or state could not be updated',
                        error: error instanceof Error ? error.message : String(error),
                    });
                }
            }
            // The account's GitHub login is what makes the work visible as assigned on the mirror.
            let githubLogin = String(params.githubLogin ?? '').trim();
            if (!githubLogin && params.sessionId) {
                try {
                    const found = (await agentSessionGet(
                        {sessionId: params.sessionId},
                        $meta,
                    )) as {session?: Record<string, unknown>};
                    const account = String(found.session?.engineAccount ?? '').trim();
                    if (account) {
                        const checked = (await engineAccountCheck({account}, $meta)) as {
                            githubLogin?: unknown;
                        };
                        githubLogin = String(checked?.githubLogin ?? '').trim();
                    }
                } catch {
                    // An account that cannot answer leaves the assignment for another path.
                }
            }
            if (githubLogin) {
                await Promise.resolve(
                    taskTicketAssign({ticketId, githubLogin}, $meta),
                ).catch((error: unknown) => {
                    port.log?.warn?.({
                        agentTicketActivate: ticketId,
                        sessionId: params.sessionId,
                        message: 'the ticket could not be assigned to the account login',
                        error: error instanceof Error ? error.message : String(error),
                    });
                });
            }
            return {
                activated: true,
                ...(read.ticket && {ticket: read.ticket}),
                ...(stateId && {stateId}),
            };
        },
    }),
);
