import {hostname} from 'node:os';

import type {IAssert, IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';

import {fake} from '@feasibleone/blong-ticket/testPorts.ts';
import {seedTicket, seedTickets} from '../ticketSeed.ts';

/**
 * The pool, as a worker and a host experience it (`@@T-569` `@@D-1067`).
 *
 * The tickets are the ticket realm's rows now, so each step seeds what it needs and the claim decides
 * what it gets. A ticket naming a workspace of its own is the interesting one: it is refused and
 * handed back, because a worker that edited a directory nobody deploys would report a success the
 * pool could not undo.
 */
interface IClaimResult {
    ticket?: {ticketId?: string};
    session?: {sessionId?: string};
}

const refused = async (run: unknown): Promise<string> => {
    try {
        await run;
        return '';
    } catch (error) {
        // A declared error is thrown locally and arrives rendered in a row across a dispatch, so the
        // identifier is read from either shape (`@@F-894`).
        const first = Array.isArray(error) ? error[0] : error;
        const failure = first as {code?: string; message?: string; type?: string};
        return String(failure?.type ?? failure?.code ?? failure?.message ?? '');
    }
};

export default handler(context => {
    const {group} = context.lib;
    const {
        agentTicketClaim,
        agentTicketRelease,
        agentSessionRun,
        ticketTicketAdd,
        ticketTicketGet,
        ticketEventFind,
        ticketMirrorMerge,
    } = context.handler;
    const $meta = {} as IMeta;
    const thisHost = (): string => process.env.HOSTNAME ?? hostname();
    return {
        testAgentTicket: ({name = 'agent ticket'}: {name?: string} = {}) =>
            group(name)([
                async function eachWorkerTakesADifferentTicket(assert: IAssert) {
                    await seedTickets(ticketTicketAdd, $meta, 2);
                    const first = (await agentTicketClaim(
                        {workerId: 'host-a', engineAccount: 'local'},
                        $meta,
                    )) as IClaimResult;
                    const second = (await agentTicketClaim(
                        {workerId: 'host-b', engineAccount: 'local'},
                        $meta,
                    )) as IClaimResult;
                    assert.ok(first.ticket, 'the first worker takes a free ticket');
                    assert.ok(second.ticket, 'and the second worker another');
                    assert.notEqual(
                        first.ticket?.ticketId,
                        second.ticket?.ticketId,
                        'two workers polling at once never take the same ticket',
                    );
                    assert.ok(first.session?.sessionId, 'a session is opened beside the claim');
                },

                async function aNamedTicketIsClaimedOnce(assert: IAssert) {
                    const ticketId = await seedTicket(ticketTicketAdd, $meta, {
                        ticketTitle: 'Agent ticket someone asked for',
                        pool: false,
                    });
                    const claimed = (await agentTicketClaim(
                        {ticketId, workerId: 'host-n', engineAccount: 'local'},
                        $meta,
                    )) as IClaimResult;
                    assert.equal(
                        claimed.ticket?.ticketId,
                        ticketId,
                        'the ticket the caller named is the one taken',
                    );
                    const code = await refused(
                        agentTicketClaim(
                            {ticketId, workerId: 'host-o', engineAccount: 'local'},
                            $meta,
                        ),
                    );
                    assert.match(
                        code,
                        /notClaimable|not claimable/i,
                        'and a second claim is refused while the lease lives',
                    );
                },

                async function aForeignWorkspaceIsRefusedAndHandedBack(assert: IAssert) {
                    const ticketId = await seedTicket(ticketTicketAdd, $meta, {
                        ticketTitle: 'A ticket whose workspace belongs to another host',
                        externalJSON: JSON.stringify({workspaceSource: '/srv/elsewhere'}),
                        pool: false,
                    });
                    const code = await refused(
                        agentTicketClaim(
                            {ticketId, workerId: 'host-e', engineAccount: 'local'},
                            $meta,
                        ),
                    );
                    // Case-insensitive, because the same refusal arrives in two shapes: in-process the
                    // declared type names the error, and over a dispatch only the rendered message does
                    // (`Workspace … is not on this host`), which is the one that carries the capital
                    // (@@T-745).
                    assert.match(
                        code,
                        /workspace/i,
                        'a ticket whose workspace is not on this host is refused',
                    );
                    const found = (await ticketTicketGet({ticketId}, $meta)) as {
                        ticket?: {stateId?: string};
                    };
                    assert.equal(
                        found.ticket?.stateId,
                        'todo',
                        'and the ticket is free for the host that can run it',
                    );
                },

                async function aPlanTicketReachesTheIssueAsASummary(assert: IAssert) {
                    // The MVP: a plan ticket, claimed and run, ends with the session's last word on
                    // the ticket and on the issue the mirror keeps (`@@doc:patterns/ticket#mirroring-three-columns-of-truth` `@@doc:patterns/ticket#plan-tickets`).
                    await ticketMirrorMerge(
                        {
                            mirror: [
                                {
                                    mirrorId: 'github',
                                    mirrorKind: 'github',
                                    mirrorName: 'GitHub',
                                    mirrorScope: 'feasibleone/blong',
                                    mirrorEnabled: true,
                                    createdAt: '2026-12-03 00:00:00',
                                    updatedAt: '2026-12-03 00:00:00',
                                },
                            ],
                        },
                        $meta,
                    );
                    const created = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: `Plan ${Date.now()}`,
                                ticketDescription: 'The plan body the mirror holds.',
                                ticketTypeId: 'plan',
                                workflowId: 'plan',
                                mirrorId: 'github',
                            },
                            tag: [{tagName: 'agent-test'}],
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    const ticketId = String(created.ticket.ticketId);
                    const issueNumber = Number(created.ticket.externalId);
                    assert.ok(issueNumber, 'the plan ticket has its issue when it is created');
                    const claimed = (await agentTicketClaim(
                        {ticketId, workerId: thisHost(), engineAccount: 'local'},
                        $meta,
                    )) as {session?: {sessionId?: string}};
                    const sessionId = String(claimed.session?.sessionId);
                    const run = (await agentSessionRun(
                        {sessionId, workerId: thisHost(), prompt: 'Work the plan.'},
                        $meta,
                    )) as {status?: string; summary?: string};
                    assert.equal(run.status, 'done', 'the sim account finishes the session');
                    const found = (await ticketTicketGet({ticketId}, $meta)) as {
                        ticket: Record<string, unknown>;
                    };
                    assert.equal(found.ticket.stateId, 'done', 'and the ticket is done');
                    const {events} = (await ticketEventFind({ticketId, limit: 100}, $meta)) as {
                        events: Array<Record<string, unknown>>;
                    };
                    const comments = events.filter(event => event.eventKind === 'comment');
                    assert.equal(comments.length, 1, 'one comment holds the session summary');
                    assert.match(
                        String(comments[0]?.eventText),
                        /NOTES\.md/,
                        'and it is the run’s final message',
                    );
                    const issue = fake.issues.find(item => item.number === issueNumber);
                    assert.equal(issue?.state, 'closed', 'the issue is closed with the ticket');
                    const posted = fake.comments.filter(item => item.issueNumber === issueNumber);
                    assert.equal(posted.length, 1, 'and one issue comment carries the summary');
                    assert.equal(
                        posted[0]?.body,
                        String(comments[0]?.eventText),
                        'the same text the ticket holds',
                    );
                },

                async function aReleaseClosesTheTicketOnce(assert: IAssert) {
                    await seedTicket(ticketTicketAdd, $meta, {
                        ticketTitle: 'Agent ticket to close',
                    });
                    const claimed = (await agentTicketClaim(
                        {workerId: 'host-a', engineAccount: 'local'},
                        $meta,
                    )) as IClaimResult;
                    const ticketId = String(claimed.ticket?.ticketId);
                    const released = (await agentTicketRelease(
                        {ticketId, workerId: 'host-a', ticketStatus: 'done'},
                        $meta,
                    )) as {released?: boolean};
                    assert.equal(
                        released.released,
                        true,
                        'the worker that holds the ticket closes it',
                    );
                    const code = await refused(
                        agentTicketRelease(
                            {ticketId, workerId: 'host-b', ticketStatus: 'done'},
                            $meta,
                        ),
                    );
                    assert.match(
                        code,
                        /notClaimed|notClaimable|not claimed|not claimable/i,
                        'and a worker that does not hold it cannot close it again',
                    );
                },
            ]),
    };
});
