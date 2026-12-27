import {randomUUID} from 'node:crypto';

import type {IAssert, IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';

import {fake} from '@feasibleone/blong-ticket/testPorts.ts';
import {channelTitleCalls, channelTitleStubReset} from '../../../source/channelTitleStub.ts';
import {promptOf} from '../../../orchestrator/worker/agentWorkerTick.ts';
import {seedTicket} from '../../../source/ticketSeed.ts';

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

/** A `ticket.ticket.get` answer, as the tag assertions read it. */
type ITicketRead = {ticket?: {stateId?: string}; tag?: Array<{tagName?: string}>};

/** The names on a ticket read, sorted, so a set is compared as a set. */
const tagNames = (read: ITicketRead): string[] =>
    (read.tag ?? []).map(row => String(row.tagName ?? '')).sort();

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
        agentSessionAdd,
        agentSessionEdit,
        agentSessionGet,
        agentTicketClaim,
        agentTicketRelease,
        agentSessionRun,
        agentWorkerTick,
        engineAccountList,
        taskNextPeek,
        ticketTicketAdd,
        ticketTicketClaim,
        ticketTicketGet,
        ticketEventFind,
        ticketMirrorMerge,
    } = context.handler;
    const $meta = {} as IMeta;
    return {
        testAgentTicket: ({name = 'agent ticket'}: {name?: string} = {}) =>
            group(name)([
                async function theEngineAccountsAreListed(assert: IAssert) {
                    const listed = (await engineAccountList({}, $meta)) as {
                        accounts?: Array<{account?: string; kind?: string}>;
                    };
                    assert.ok(
                        listed.accounts?.some(
                            entry => entry.account === 'local' && entry.kind === 'sim',
                        ),
                        'the engine lists the accounts a worker tick can see',
                    );
                },

                async function eachWorkerTakesADifferentTicket(assert: IAssert) {
                    const poolTag = `two-hosts-${randomUUID().slice(0, 8)}`;
                    const ticketA = await seedTicket(ticketTicketAdd, $meta, {
                        ticketTitle: 'Agent ticket for host-a',
                        tags: [poolTag, 'plan-host:host-a'],
                    });
                    const ticketB = await seedTicket(ticketTicketAdd, $meta, {
                        ticketTitle: 'Agent ticket for host-b',
                        tags: [poolTag, 'plan-host:host-b'],
                    });
                    const first = (await agentTicketClaim(
                        {workerId: 'host-a', engineAccount: 'local', ticket: {tagName: poolTag}},
                        $meta,
                    )) as IClaimResult;
                    const second = (await agentTicketClaim(
                        {workerId: 'host-b', engineAccount: 'local', ticket: {tagName: poolTag}},
                        $meta,
                    )) as IClaimResult;
                    assert.equal(
                        first.ticket?.ticketId,
                        ticketA,
                        'the first worker takes its own ticket',
                    );
                    assert.equal(second.ticket?.ticketId, ticketB, 'and the second worker its own');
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

                // The pool is the tag, and only the tag. A ticket of the right type, in the right
                // state, assigned to the bot, is still not this host's work until it carries the
                // pool's mark — a filter that read the type alone handed a worker every plan ticket
                // in the database (`@@D-1116`).
                async function aTicketWithoutThePoolTagIsNeverHandedOut(assert: IAssert) {
                    const ticketId = await seedTicket(ticketTicketAdd, $meta, {
                        ticketTitle: 'A ticket nobody put in this pool',
                        pool: false,
                    });
                    const claimed = (await agentTicketClaim(
                        {workerId: 'host-t', engineAccount: 'local'},
                        $meta,
                    )) as IClaimResult;
                    assert.notEqual(
                        claimed.ticket?.ticketId,
                        ticketId,
                        'a ticket without the pool tag is not the host’s to take',
                    );
                    const found = (await ticketTicketGet({ticketId}, $meta)) as {
                        ticket?: {stateId?: string; workerId?: string};
                    };
                    assert.equal(
                        found.ticket?.workerId ?? '',
                        '',
                        'and it is left exactly as it was found',
                    );
                },

                /**
                 * A worker takes its own host's ticket and never one another host was given
                 * (`@@D-1236`).
                 *
                 * A ticket with no `plan-host:` tag is unassigned and open to any idle worker; one
                 * carrying another host's tag is left alone. Two tickets are seeded for a unique
                 * pool, one for each host, and the claim must find only its own.
                 */
                async function aWorkerTakesOnlyItsOwnHostsTickets(assert: IAssert) {
                    // A host of this run's own: a ticket an earlier run left with an expired lease
                    // is a candidate too, so a fixed name would make this step take that one
                    // (`@@F-656`).
                    const host = `host-a-${randomUUID().slice(0, 8)}`;
                    const poolTag = `host-pool-${randomUUID().slice(0, 8)}`;
                    const mine = await seedTicket(ticketTicketAdd, $meta, {
                        ticketTitle: 'A ticket this host was given',
                        tags: [poolTag, `plan-host:${host}`],
                    });
                    const theirs = await seedTicket(ticketTicketAdd, $meta, {
                        ticketTitle: 'A ticket another host was given',
                        tags: [poolTag, `plan-host:${host}-other`],
                    });
                    const claimed = (await agentTicketClaim(
                        {workerId: host, engineAccount: 'local', ticket: {tagName: poolTag}},
                        $meta,
                    )) as IClaimResult;
                    assert.equal(
                        claimed.ticket?.ticketId,
                        mine,
                        'the worker takes the ticket its own host tag names',
                    );
                    const again = (await agentTicketClaim(
                        {workerId: host, engineAccount: 'local', ticket: {tagName: poolTag}},
                        $meta,
                    )) as IClaimResult;
                    assert.notEqual(
                        again.ticket?.ticketId,
                        theirs,
                        'and never the one another host was given',
                    );
                    const found = (await ticketTicketGet({ticketId: theirs}, $meta)) as {
                        ticket?: {workerId?: string};
                    };
                    assert.equal(
                        found.ticket?.workerId ?? '',
                        '',
                        'the other host’s ticket is still nobody’s',
                    );
                },

                /**
                 * A ticket with no `plan-host:` tag belongs to no host, so any idle worker may take
                 * it (`@@D-1236`).
                 */
                async function anUnassignedTicketIsOfferedToAnyIdleWorker(assert: IAssert) {
                    const host = `host-any-${randomUUID().slice(0, 8)}`;
                    const poolTag = `free-pool-${randomUUID().slice(0, 8)}`;
                    const ticketId = await seedTicket(ticketTicketAdd, $meta, {
                        ticketTitle: 'A ticket nobody assigned to a host',
                        tags: [poolTag],
                    });
                    const claimed = (await agentTicketClaim(
                        {
                            workerId: host,
                            engineAccount: 'local',
                            ticket: {tagName: poolTag},
                        },
                        $meta,
                    )) as IClaimResult;
                    assert.equal(
                        claimed.ticket?.ticketId,
                        ticketId,
                        'the idle worker takes the unassigned ticket',
                    );
                    const read = (await ticketTicketGet({ticketId}, $meta)) as {
                        ticket?: {stateId?: string; workerId?: string};
                    };
                    assert.equal(
                        String(read.ticket?.stateId ?? ''),
                        'inProgress',
                        'and the claim moves it to in progress',
                    );
                    assert.equal(
                        String(read.ticket?.workerId ?? ''),
                        host,
                        'with the worker that took it recorded',
                    );
                },

                /**
                 * Starting work clears the marks a paused or failed attempt left on the ticket.
                 *
                 * A ticket handed to review after a failure or an expired lease still carries the
                 * word a reader filters on; the claim that starts the next attempt must not leave
                 * that word behind, because it would describe a state the work is no longer in.
                 */
                async function aClaimClearsTheErrorAndExpiredLabels(assert: IAssert) {
                    const host = `host-clear-${randomUUID().slice(0, 8)}`;
                    const poolTag = `clear-pool-${randomUUID().slice(0, 8)}`;
                    const ticketId = await seedTicket(ticketTicketAdd, $meta, {
                        ticketTitle: 'A ticket that failed and expired before this attempt',
                        tags: [poolTag, `plan-host:${host}`, 'error', 'expired'],
                    });
                    const claimed = (await agentTicketClaim(
                        {
                            workerId: host,
                            engineAccount: 'local',
                            ticket: {tagName: poolTag},
                        },
                        $meta,
                    )) as IClaimResult;
                    assert.equal(claimed.ticket?.ticketId, ticketId, 'the worker takes the ticket');
                    const read = (await ticketTicketGet({ticketId}, $meta)) as ITicketRead;
                    assert.ok(
                        !tagNames(read).includes('error'),
                        'the failure mark is cleared when work starts',
                    );
                    assert.ok(
                        !tagNames(read).includes('expired'),
                        'and the expiry mark goes with it',
                    );
                },

                /**
                 * A lease that ran out is swept to review before the tick claims, so the next
                 * worker does not silently take over what the previous one may have left half done.
                 */
                async function anExpiredLeaseIsHandedToReviewByTheTick(assert: IAssert) {
                    const host = `host-expire-${randomUUID().slice(0, 8)}`;
                    const poolTag = `expire-pool-${randomUUID().slice(0, 8)}`;
                    const ticketId = await seedTicket(ticketTicketAdd, $meta, {
                        ticketTitle: 'A ticket whose worker died with the lease',
                        tags: [poolTag, `plan-host:${host}`],
                    });
                    await ticketTicketClaim({ticketId, workerId: host, leaseMs: -1_000}, $meta);
                    const tick = (await agentWorkerTick(
                        {
                            workerId: host,
                            engineAccount: 'local',
                            ticket: {tagName: poolTag},
                        },
                        $meta,
                    )) as {claimed?: boolean};
                    assert.equal(tick.claimed, false, 'the tick does not start the expired work');
                    const read = (await ticketTicketGet({ticketId}, $meta)) as ITicketRead & {
                        ticket?: {stateId?: string; workerId?: string};
                    };
                    assert.equal(
                        String(read.ticket?.stateId ?? ''),
                        'review',
                        'the ticket waits in review',
                    );
                    assert.ok(tagNames(read).includes('expired'), 'with the expired label');
                    assert.equal(
                        String(read.ticket?.workerId ?? ''),
                        '',
                        'and the dead worker no longer holds the lease',
                    );
                },

                /**
                 * A parked session whose ticket is no longer held cannot be renewed: the lease
                 * expired and the ticket was handed to review (`@@D-1269`). Retrying the renewal
                 * every tick logged the same refusal for ever while the row stayed suspended, so
                 * the tick stops the session and a person continues it with a prompt (`@@D-1491`).
                 */
                async function aParkedSessionWhoseLeaseIsGoneIsStopped(assert: IAssert) {
                    const host = `host-parked-${randomUUID().slice(0, 8)}`;
                    const ticketId = await seedTicket(ticketTicketAdd, $meta, {
                        ticketTitle: 'A ticket whose parked lease is gone',
                        pool: false,
                    });
                    const sessionId = randomUUID();
                    await agentSessionAdd(
                        {
                            sessionId,
                            ticketId,
                            ticketTitle: 'A parked session whose lease is gone',
                            status: 'suspended',
                            engineAdapter: 'engine',
                            engineAccount: 'local',
                            engineMode: 'step',
                            workerId: host,
                            workspacePath: '/var/lib/blong/workspaces',
                            workspaceKind: 'local',
                        },
                        $meta,
                    );
                    const tick = (await agentWorkerTick(
                        {
                            workerId: host,
                            engineAccount: 'local',
                            ticket: {tagName: `nothing-${randomUUID().slice(0, 8)}`},
                        },
                        $meta,
                    )) as {claimed?: boolean};
                    assert.equal(tick.claimed, false, 'the dead ticket is not claimed again');
                    const found = (await agentSessionGet({sessionId}, $meta)) as {
                        session?: Record<string, unknown>;
                    };
                    assert.equal(
                        String(found.session?.status ?? ''),
                        'stopped',
                        'the parked session whose lease is gone is stopped',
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
                                // Planned for work, so the claim this step proves has a ticket it
                                // may take (`@@D-1108`).
                                stateId: 'todo',
                                mirrorId: 'github',
                            },
                            tag: [{tagName: 'agent-test'}],
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    const ticketId = String(created.ticket.ticketId);
                    const issueNumber = Number(created.ticket.externalId);
                    assert.ok(issueNumber, 'the plan ticket has its issue when it is created');
                    // A worker id of this step's own: the groups run in parallel, and a shared host
                    // would let another group's session make this claim's run look busy.
                    const workerId = `host-plan-${randomUUID().slice(0, 8)}`;
                    const claimed = (await agentTicketClaim(
                        {ticketId, workerId, engineAccount: 'local'},
                        $meta,
                    )) as {session?: {sessionId?: string}};
                    const sessionId = String(claimed.session?.sessionId);
                    const run = (await agentSessionRun(
                        {sessionId, workerId, prompt: 'Work the plan.'},
                        $meta,
                    )) as {status?: string; summary?: string};
                    assert.equal(run.status, 'done', 'the sim account finishes the session');
                    const found = (await ticketTicketGet({ticketId}, $meta)) as {
                        ticket: Record<string, unknown>;
                    };
                    // A session hands its work to a person rather than closing it: review feedback,
                    // a pull request or a push is a decision the run does not take (`@@D-1141`).
                    assert.equal(
                        found.ticket.stateId,
                        'review',
                        'and the ticket is waiting for a person to look',
                    );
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
                    assert.equal(issue?.state, 'open', 'the issue stays open with the ticket');
                    assert.equal(
                        issue?.status?.name,
                        'In review',
                        'and its status says where the ticket went',
                    );
                    const posted = fake.comments.filter(item => item.issueNumber === issueNumber);
                    assert.equal(posted.length, 1, 'and one issue comment carries the summary');
                    assert.equal(
                        posted[0]?.body,
                        String(comments[0]?.eventText),
                        'the same text the ticket holds',
                    );
                },

                async function aWorkerAssigneeFollowsTheClaimAndRelease(assert: IAssert) {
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
                                ticketTitle: `Assign ${Date.now()}`,
                                ticketDescription: 'The issue whose assignee the worker owns.',
                                ticketTypeId: 'plan',
                                workflowId: 'plan',
                                stateId: 'todo',
                                mirrorId: 'github',
                            },
                            tag: [{tagName: 'agent-test'}],
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    const ticketId = String(created.ticket.ticketId);
                    const issueNumber = Number(created.ticket.externalId);
                    assert.ok(issueNumber, 'the ticket has its issue');
                    const workerId = `host-assign-${randomUUID().slice(0, 8)}`;
                    const claimed = (await agentTicketClaim(
                        {ticketId, workerId, engineAccount: 'channelProof'},
                        $meta,
                    )) as IClaimResult;
                    assert.ok(claimed.session?.sessionId, 'the worker claimed the ticket');
                    const holding = (await ticketTicketGet({ticketId}, $meta)) as {
                        assignee?: Array<Record<string, unknown>>;
                    };
                    assert.ok(
                        (holding.assignee ?? []).some(
                            row => String(row.externalAssigneeId ?? '') === 'blong-efate',
                        ),
                        'the worker login is the external assignee row',
                    );
                    const assignedIssue = fake.issues.find(item => item.number === issueNumber);
                    assert.deepEqual(
                        (assignedIssue?.assignees ?? []).map(item => item.login),
                        ['blong-efate'],
                        'and the claimed issue is assigned to the worker login on GitHub',
                    );
                    const released = (await agentTicketRelease(
                        {ticketId, workerId, ticketStatus: 'review'},
                        $meta,
                    )) as {released?: boolean};
                    assert.equal(released.released, true, 'the worker hands the ticket on');
                    const finished = (await ticketTicketGet({ticketId}, $meta)) as {
                        assignee?: Array<Record<string, unknown>>;
                    };
                    assert.ok(
                        !(finished.assignee ?? []).some(
                            row => String(row.externalAssigneeId ?? '') === 'blong-efate',
                        ),
                        'the finished worker no longer holds the local assignment',
                    );
                    const finishedIssue = fake.issues.find(item => item.number === issueNumber);
                    assert.deepEqual(
                        (finishedIssue?.assignees ?? []).map(item => item.login),
                        [],
                        'and the GitHub issue assignee is cleared',
                    );
                },

                async function aReleaseMovesTheTicketOnce(assert: IAssert) {
                    const ticketId = await seedTicket(ticketTicketAdd, $meta, {
                        ticketTitle: 'Agent ticket to review',
                    });
                    // The id, not the pool: a ticket an earlier run left free would otherwise be
                    // the one claimed, and the release below would close somebody else's row
                    // (`@@F-656`).
                    const claimed = (await agentTicketClaim(
                        {ticketId, workerId: 'host-a', engineAccount: 'local'},
                        $meta,
                    )) as IClaimResult;
                    assert.equal(claimed.ticket?.ticketId, ticketId, 'the ticket this step made');
                    const released = (await agentTicketRelease(
                        {ticketId, workerId: 'host-a', ticketStatus: 'review'},
                        $meta,
                    )) as {released?: boolean};
                    assert.equal(
                        released.released,
                        true,
                        'the worker that holds the ticket hands it to review',
                    );
                    const moved = (await ticketTicketGet({ticketId}, $meta)) as {
                        ticket?: {stateId?: string; workerId?: string};
                    };
                    assert.equal(
                        String(moved.ticket?.stateId ?? ''),
                        'review',
                        'the ticket is where the release put it',
                    );
                    assert.equal(
                        moved.ticket?.workerId ?? '',
                        '',
                        'and the lease is gone with the release',
                    );
                    const code = await refused(
                        agentTicketRelease(
                            {ticketId, workerId: 'host-b', ticketStatus: 'review'},
                            $meta,
                        ),
                    );
                    assert.match(
                        code,
                        /notClaimed|notClaimable|not claimed|not claimable/i,
                        'and a worker that does not hold it cannot close it again',
                    );
                },

                /**
                 * A busy host marks the ticket and starts nothing, and the claim that starts the work
                 * clears the mark (`@@D-1111` `@@D-1116`).
                 *
                 * The ticket is read from the pool with the tick's own filters first: the pass that
                 * refuses looks the same way, so the row it marks and the row this step asserts on
                 * are the same row by construction, not by whichever ticket an earlier run left
                 * behind (`@@F-656`). The claim that follows names that id rather than the pool: the
                 * mark itself moves the row's `updatedAt`, so a pool claim would take whichever
                 * ticket the queue now ranks first, not the one this step is about.
                 */
                async function aBusyHostQueuesTheTicketAndClearsItWhenItCanStart(assert: IAssert) {
                    // A pool of this run's own. The tick marks the oldest ticket its filter matches,
                    // and every earlier run of this suite left free tickets behind — so a step that
                    // asserted on whichever row it expected could be looking at another one
                    // (`@@F-656`). The tag is unique, so there is exactly one candidate.
                    const poolTag = `busy-${randomUUID().slice(0, 8)}`;
                    // A host of this step's own. The row below stands in for a host that is already
                    // at work, and it has no checkpoint: under the run's own host it would be the
                    // newest session another group's `latestSessionId` finds, and answering it fails
                    // for the want of something to resume (`@@F-931`).
                    const busyHost = 'host-busy';
                    await seedTicket(ticketTicketAdd, $meta, {
                        ticketTitle: 'Agent ticket a busy host leaves waiting',
                        tags: [poolTag, `plan-host:${busyHost}`],
                    });
                    const busySessionId = randomUUID();
                    await agentSessionAdd(
                        {
                            sessionId: busySessionId,
                            // A ticket id is required by the row; this session is about the host,
                            // not about a ticket, so it names one that only witnesses the turn.
                            ticketId: `T-${busySessionId.slice(0, 8)}`,
                            ticketTitle: 'A host already at work',
                            status: 'running',
                            engineAdapter: 'engine',
                            engineAccount: 'local',
                            engineMode: 'step',
                            workerId: busyHost,
                            // The persistence layer refuses a session with no workspace, and this
                            // row is never run: the path only has to be one.
                            workspacePath: '/var/lib/blong/workspaces',
                            workspaceKind: 'local',
                        },
                        $meta,
                    );
                    const ticketId = String(
                        (
                            (await taskNextPeek({tagName: poolTag}, $meta)) as {
                                ticket?: {ticketId?: string};
                            }
                        ).ticket?.ticketId ?? '',
                    );
                    try {
                        assert.ok(ticketId, 'the pool has a ticket this host would take');
                        const before = (await ticketTicketGet({ticketId}, $meta)) as ITicketRead;
                        const refusedTick = (await agentWorkerTick(
                            {
                                workerId: busyHost,
                                engineAccount: 'local',
                                ticket: {tagName: poolTag},
                            },
                            $meta,
                        )) as {claimed?: boolean; reason?: string};
                        assert.equal(
                            refusedTick.claimed,
                            false,
                            'a host that is already running a session starts nothing',
                        );
                        assert.match(
                            String(refusedTick.reason),
                            /already running/,
                            'and says the host is the reason',
                        );
                        const queued = (await ticketTicketGet({ticketId}, $meta)) as ITicketRead;
                        assert.ok(
                            tagNames(queued).includes('queued'),
                            'the ticket it would have taken is marked queued',
                        );
                        assert.equal(
                            queued.ticket?.stateId,
                            before.ticket?.stateId,
                            'and it stays where it was, free for the pass that can start it',
                        );
                    } finally {
                        // The row this step wrote must not hold the host for the steps that follow.
                        await agentSessionEdit(
                            {sessionId: busySessionId, patch: {status: 'done'}},
                            $meta,
                        );
                    }
                    const started = (await agentTicketClaim(
                        {ticketId, workerId: busyHost, engineAccount: 'local'},
                        $meta,
                    )) as IClaimResult;
                    assert.equal(
                        started.ticket?.ticketId,
                        ticketId,
                        'the claim the first pass makes takes the ticket it was waiting under',
                    );
                    const cleared = (await ticketTicketGet({ticketId}, $meta)) as ITicketRead;
                    assert.ok(
                        !tagNames(cleared).includes('queued'),
                        'and the mark it was waiting under is gone',
                    );
                },

                /**
                 * A peak window is a refusal too, and it is the account's calendar rather than the
                 * host's state (`@@D-1110`).
                 */
                async function aPeakWindowQueuesTheTicketAndStartsNothing(assert: IAssert) {
                    const poolTag = `peak-${randomUUID().slice(0, 8)}`;
                    const workerId = `host-peak-${randomUUID().slice(0, 8)}`;
                    await seedTicket(ticketTicketAdd, $meta, {
                        ticketTitle: 'Agent ticket a peak window leaves waiting',
                        tags: [poolTag, `plan-host:${workerId}`],
                    });
                    const peeked = (await taskNextPeek({tagName: poolTag}, $meta)) as {
                        ticket?: {ticketId?: string};
                    };
                    const ticketId = String(peeked.ticket?.ticketId ?? '');
                    assert.ok(ticketId, 'the pool has a ticket to wait on');
                    const before = (await ticketTicketGet({ticketId}, $meta)) as ITicketRead;
                    const tick = (await agentWorkerTick(
                        {workerId, engineAccount: 'peak', ticket: {tagName: poolTag}},
                        $meta,
                    )) as {claimed?: boolean; reason?: string};
                    assert.equal(
                        tick.claimed,
                        false,
                        'an account inside a peak window starts nothing',
                    );
                    assert.match(
                        String(tick.reason),
                        /peak window/,
                        'and says the window is the reason',
                    );
                    const queued = (await ticketTicketGet({ticketId}, $meta)) as ITicketRead;
                    assert.ok(tagNames(queued).includes('queued'), 'the ticket is marked queued');
                    assert.equal(
                        queued.ticket?.stateId,
                        before.ticket?.stateId,
                        'and it is not taken out of the pool',
                    );
                },

                /**
                 * The prompt a session starts with is the deployment's template, with the ticket's
                 * three facts filled in (`@@D-1112`).
                 */
                async function theStartPromptIsTheTemplateRendered(assert: IAssert) {
                    const ticket = {
                        ticketId: 'T-1',
                        ticketTitle: 'Fix the mirror',
                        externalUrl: 'https://example.com/issues/447',
                        ticketDescription: 'The body a deployment with no template gets.',
                    };
                    assert.equal(
                        promptOf('Take {ticketId}: {ticketTitle} — {ticketUrl}', ticket),
                        'Take T-1: Fix the mirror — https://example.com/issues/447',
                        'every placeholder is replaced',
                    );
                    assert.equal(
                        promptOf('   ', ticket),
                        ticket.ticketDescription,
                        'an empty template falls back to the ticket description',
                    );
                    assert.equal(
                        promptOf(undefined, {ticketId: 'T-1', ticketTitle: 'Only a title'}),
                        'Only a title',
                        'and a ticket with no description falls back to its title',
                    );
                    // The map is what keeps a plan's own text out of its prompt: a task carries the
                    // text, a plan points at the issue, and one prompt for both would have made every
                    // plan repeat itself (`T-956`).
                    const byType = {
                        task: 'The task itself: {ticketDescription}',
                        default: 'Read {ticketUrl}',
                    };
                    assert.equal(
                        promptOf(byType, {...ticket, ticketTypeId: 'task'}),
                        `The task itself: ${ticket.ticketDescription}`,
                        'a task is told its own text',
                    );
                    assert.equal(
                        promptOf(byType, {...ticket, ticketTypeId: 'plan'}),
                        'Read https://example.com/issues/447',
                        'a type nobody wrote one for gets the default',
                    );
                },

                async function aClaimAndFallbackUpdateTheChannelTitle(assert: IAssert) {
                    channelTitleStubReset();
                    const created = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: `Titled ${Date.now()}`,
                                ticketTypeId: 'plan',
                                workflowId: 'plan',
                                stateId: 'todo',
                                mirrorId: null,
                                platformName: 'slack',
                                accountAlias: 'demo',
                                conversationId: 'C-title-work',
                            },
                            tag: [{tagName: 'agent-test'}],
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    const ticketId = String(created.ticket.ticketId);
                    const title = String(created.ticket.ticketTitle ?? '');
                    const claimed = (await agentTicketClaim(
                        {ticketId, workerId: 'host-title', engineAccount: 'local'},
                        $meta,
                    )) as IClaimResult;
                    assert.ok(claimed.session?.sessionId, 'the ticket is claimed');
                    const work = channelTitleCalls.find(
                        call => call.conversationId === 'C-title-work',
                    );
                    assert.ok(work, 'the claim updates the ticket channel title');
                    assert.equal(work?.purpose, `⚙️ ${title}`, 'with the in-progress indicator');

                    // A ticket that names the question fallback must not stamp it as the work's title.
                    channelTitleStubReset();
                    const fallback = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: `Fallback ${Date.now()}`,
                                ticketTypeId: 'plan',
                                workflowId: 'plan',
                                stateId: 'todo',
                                mirrorId: null,
                                platformName: 'slack',
                                accountAlias: 'demo',
                                conversationId: 'C-blong-ask',
                            },
                            tag: [{tagName: 'agent-test'}],
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    const fallbackClaim = (await agentTicketClaim(
                        {
                            ticketId: String(fallback.ticket.ticketId),
                            workerId: 'host-title',
                            engineAccount: 'local',
                        },
                        $meta,
                    )) as IClaimResult;
                    assert.ok(fallbackClaim.session?.sessionId, 'the fallback ticket is claimed');
                    assert.equal(
                        channelTitleCalls.some(call => call.conversationId === 'C-blong-ask'),
                        false,
                        'but the fallback channel title is never updated',
                    );
                },
            ]),
    };
});
