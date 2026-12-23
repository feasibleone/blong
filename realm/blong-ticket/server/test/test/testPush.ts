import type {IAssert, IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';

import {fake, fakeIssueUrl} from '../../../source/githubFake.ts';
/**
 * The mirror, as a push sees it (`@@T-872`).
 *
 * The driver is the real one; `githubFake.ts` is the service behind it. The mirror row is a seed that
 * says "disabled", so a test turns it on with the row a deployment would write, and turns it off
 * again when it is done. A failure is asserted from the ticket's own columns, because that is where
 * a person reading it looks.
 */
export default handler(context => {
    const {group} = context.lib;
    const {
        ticketTicketAdd,
        ticketTicketGet,
        ticketMirrorMerge,
        ticketEventAdd,
        ticketSyncPush,
        ticketTicketClaim,
        ticketTicketEdit,
        ticketTicketRelease,
        ticketTicketRemove,
    } = context.handler;
    const $meta = {} as IMeta;

    const setMirror = async (mirrorEnabled: boolean): Promise<void> => {
        await ticketMirrorMerge(
            {
                mirror: [
                    {
                        mirrorId: 'github',
                        mirrorKind: 'github',
                        mirrorName: 'GitHub',
                        mirrorScope: 'feasibleone/blong',
                        // A test starts from "no tag configured", so the default applies unless it
                        // names one.
                        mirrorConfigJSON: null,
                        mirrorEnabled,
                        createdAt: '2026-12-03 00:00:00',
                        updatedAt: '2026-12-03 00:00:00',
                    },
                ],
            },
            $meta,
        );
    };

    /** The row with a tag config, which is how a deployment names its own marker. */
    const setMirrorTag = async (syncTag: string): Promise<void> => {
        await ticketMirrorMerge(
            {
                mirror: [
                    {
                        mirrorId: 'github',
                        mirrorKind: 'github',
                        mirrorName: 'GitHub',
                        mirrorScope: 'feasibleone/blong',
                        mirrorConfigJSON: JSON.stringify({syncTag}),
                        mirrorEnabled: true,
                        createdAt: '2026-12-03 00:00:00',
                        updatedAt: '2026-12-03 00:00:00',
                    },
                ],
            },
            $meta,
        );
    };

    return {
        testPush: ({name = 'mirror push'}: {name?: string} = {}) =>
            group(name)([
                async function aMirroredTicketHasItsIssueWhenAddReturns(assert: IAssert) {
                    await setMirror(true);
                    const created = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: `Mirrored ${Date.now()}`,
                                ticketDescription: 'Pushed when it was created.',
                                ticketTypeId: 'issue',
                                // Planned, so the state label and a claim both have something
                                // to say: a new ticket opens at `backlog`.
                                stateId: 'todo',
                                mirrorId: 'github',
                            },
                            tag: [{tagName: 'plan'}],
                            assignee: [{externalAssigneeId: 'blong-bot'}],
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    assert.ok(created.ticket.externalId, 'the add answers the external id');
                    assert.equal(
                        created.ticket.externalUrl,
                        fakeIssueUrl(Number(created.ticket.externalId)),
                        'and the address it stores names the fake, not the real host',
                    );
                    assert.equal(
                        created.ticket.syncState,
                        'synced',
                        'and the ticket says the mirror holds it',
                    );
                    const issue = fake.issues.find(
                        item => String(item.number) === String(created.ticket.externalId),
                    );
                    assert.ok(issue, 'the fake holds the issue the ticket names');
                    assert.equal(
                        issue?.body,
                        'Pushed when it was created.',
                        'the description is the issue body',
                    );
                    assert.deepEqual(
                        issue?.labels.map(label => label.name),
                        ['plan', 'blong:sync'],
                        'the tags are the labels and the issue is marked',
                    );
                    assert.equal(
                        issue?.status?.name,
                        'Todo',
                        'and the state is the issue status, not a label',
                    );
                    assert.deepEqual(
                        issue?.assignees.map(assignee => assignee.login),
                        ['blong-bot'],
                        'and the assignee is the login',
                    );
                    const stored = (await ticketTicketGet(
                        {ticketId: String(created.ticket.ticketId)},
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    assert.equal(
                        stored.ticket.externalState,
                        'open',
                        'the external state is stored beside the identity',
                    );
                    assert.ok(
                        stored.ticket.syncBaselineJSON,
                        'so is the baseline a pull merges against',
                    );
                },

                async function aRefusedMirrorLeavesTheTicketStored(assert: IAssert) {
                    await setMirror(true);
                    fake.unauthorized = true;
                    let created: {ticket: Record<string, unknown>} | undefined;
                    try {
                        created = (await ticketTicketAdd(
                            {
                                ticket: {
                                    ticketTitle: `Unreachable ${Date.now()}`,
                                    ticketTypeId: 'issue',
                                    stateId: 'todo',
                                    mirrorId: 'github',
                                },
                            },
                            $meta,
                        )) as {ticket: Record<string, unknown>};
                    } finally {
                        fake.unauthorized = false;
                    }
                    assert.ok(created?.ticket.ticketId, 'the ticket is stored anyway');
                    const stored = (await ticketTicketGet(
                        {ticketId: String(created?.ticket.ticketId)},
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    assert.equal(
                        stored.ticket.syncState,
                        'failed',
                        'and says the mirror did not take it',
                    );
                    assert.match(
                        String(stored.ticket.syncError),
                        /unauthorized/i,
                        'with the reason the driver declared',
                    );
                    assert.equal(Number(stored.ticket.syncAttempts), 1, 'and one attempt counted');
                },

                async function aCommentIsPostedOnceAndADoneClosesTheIssue(assert: IAssert) {
                    await setMirror(true);
                    const created = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: `Comment ${Date.now()}`,
                                ticketDescription: 'The ticket a comment is pushed for.',
                                ticketTypeId: 'issue',
                                // Planned, because this step claims it before closing it.
                                stateId: 'todo',
                                mirrorId: 'github',
                            },
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    const ticketId = String(created.ticket.ticketId);
                    const issueNumber = Number(created.ticket.externalId);
                    await ticketEventAdd(
                        {
                            ticketId,
                            eventKind: 'comment',
                            eventText: 'The summary the session ends with.',
                        },
                        $meta,
                    );
                    const first = (await ticketSyncPush({ticketId}, $meta)) as {pushed?: boolean};
                    assert.equal(first.pushed, true, 'the push posts the comment');
                    const comments = fake.comments.filter(item => item.issueNumber === issueNumber);
                    assert.equal(comments.length, 1, 'the issue holds exactly one comment');
                    assert.equal(
                        comments[0]?.body,
                        'The summary the session ends with.',
                        'and it is the text the event holds',
                    );
                    await ticketSyncPush({ticketId}, $meta);
                    assert.equal(
                        fake.comments.filter(item => item.issueNumber === issueNumber).length,
                        1,
                        'a second push posts nothing',
                    );

                    await ticketTicketClaim({ticketId, workerId: 'push-worker'}, $meta);
                    await ticketTicketRelease(
                        {ticketId, workerId: 'push-worker', ticketStatus: 'done'},
                        $meta,
                    );
                    await ticketSyncPush({ticketId}, $meta);
                    const issue = fake.issues.find(item => item.number === issueNumber);
                    assert.equal(issue?.state, 'closed', 'a done ticket closes its issue');
                    assert.equal(
                        issue?.status?.name,
                        'Done',
                        'and the status follows the workflow',
                    );
                },

                // A ticket a person finished and then put back into the pipeline must reopen its
                // issue: the push writes the state, and the state is what the issue looks like. This
                // is the shape a restored plan has — closed as done, then moved back to backlog — and
                // a push that only ever closed issues would leave it unworkable (`@@F-936`).
                async function aReopenedTicketReopensItsIssue(assert: IAssert) {
                    await setMirror(true);
                    const created = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: `Reopened ${Date.now()}`,
                                ticketTypeId: 'issue',
                                stateId: 'todo',
                                mirrorId: 'github',
                            },
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    const ticketId = String(created.ticket.ticketId);
                    const issueNumber = Number(created.ticket.externalId);
                    await ticketTicketClaim({ticketId, workerId: 'push-worker'}, $meta);
                    await ticketTicketRelease(
                        {ticketId, workerId: 'push-worker', ticketStatus: 'done'},
                        $meta,
                    );
                    await ticketSyncPush({ticketId}, $meta);
                    const closed = fake.issues.find(item => item.number === issueNumber);
                    assert.equal(closed?.state, 'closed', 'the finished ticket closed its issue');

                    // Back to the board: the row reopens a closed ticket into `todo`, and an issue
                    // that stayed closed would be read as finished work by everybody looking at it.
                    await ticketTicketEdit({ticketId, patch: {stateId: 'todo'}}, $meta);
                    await ticketSyncPush({ticketId}, $meta);
                    const reopened = fake.issues.find(item => item.number === issueNumber);
                    assert.equal(reopened?.state, 'open', 'putting it back reopens the issue');
                    assert.equal(
                        reopened?.status?.name,
                        'Todo',
                        'and the status follows the state it went back to',
                    );
                },

                async function aTicketWithNoMirrorIsNeverPushed(assert: IAssert) {
                    const created = (await ticketTicketAdd(
                        {ticket: {ticketTitle: `Local ${Date.now()}`, ticketTypeId: 'task'}},
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    assert.equal(
                        created.ticket.syncState,
                        'local',
                        'a ticket with no mirror stays local',
                    );
                    assert.equal(created.ticket.externalId, null, 'and has no external identity');
                },

                // A ticket deleted here leaves the mirror too: an issue that stayed would carry
                // the sync tag and be imported again by the next pull (`@@D-1102`).
                async function aDeletedTicketDeletesItsIssue(assert: IAssert) {
                    await setMirror(true);
                    const created = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: `Gone ${Date.now()}`,
                                ticketTypeId: 'issue',
                                mirrorId: 'github',
                            },
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    const ticketId = String(created.ticket.ticketId);
                    const issueNumber = Number(created.ticket.externalId);
                    assert.ok(
                        fake.issues.some(item => item.number === issueNumber),
                        'the issue exists before the removal',
                    );
                    const removed = (await ticketTicketRemove({ticketId}, $meta)) as {
                        removed?: boolean;
                    };
                    assert.equal(removed.removed, true, 'the ticket is removed');
                    assert.equal(
                        fake.issues.some(item => item.number === issueNumber),
                        false,
                        'and so is its issue on the mirror',
                    );
                    const again = (await ticketTicketRemove({ticketId}, $meta)) as {
                        removed?: boolean;
                    };
                    assert.equal(again.removed, false, 'a second removal is not a failure');
                },

                // The marker is per mirror: a deployment that shares a repository with another
                // workflow names its own, and the issue carries that instead of the default
                // (`@@D-1102`).
                async function aMirrorConfigNamesItsOwnSyncTag(assert: IAssert) {
                    await setMirrorTag('acme:tracked');
                    const created = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: `Tagged ${Date.now()}`,
                                ticketTypeId: 'issue',
                                mirrorId: 'github',
                            },
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    const issue = fake.issues.find(
                        item => String(item.number) === String(created.ticket.externalId),
                    );
                    assert.ok(
                        issue?.labels.some(label => label.name === 'acme:tracked'),
                        'the configured tag is the label the issue carries',
                    );
                    assert.ok(
                        !issue?.labels.some(label => label.name === 'blong:sync'),
                        'and the default is not',
                    );
                },

                // A label is the ticket's tag, spaces and all: `autorelease: pending` is one
                // GitHub label, and the pull must bring it back as one tag (`@@D-1102`).
                async function aTagWithASpaceIsOneLabel(assert: IAssert) {
                    await setMirror(true);
                    const created = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: `Spaced ${Date.now()}`,
                                ticketTypeId: 'issue',
                                mirrorId: 'github',
                                tagText: 'autorelease: pending\nboard lane',
                            },
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    const issue = fake.issues.find(
                        item => String(item.number) === String(created.ticket.externalId),
                    );
                    const labels = (issue?.labels ?? []).map(label => label.name);
                    assert.ok(
                        labels.includes('autorelease: pending'),
                        'the tag with a space is one label, not two',
                    );
                    assert.ok(labels.includes('board lane'), 'and so is the other one');
                },

                /**
                 * A push owns the labels it wrote and nothing else.
                 *
                 * The plan tool marks a claimed plan with `plan-claimed` beside the host tag, and a
                 * deploy showed why that label kept disappearing: every push replaced the issue's
                 * whole label list with the ticket's tags, so a label no tag backed was deleted by
                 * the next sync and the plan read as unclaimed in every list.
                 */
                async function aPushKeepsALabelItDidNotWrite(assert: IAssert) {
                    await setMirror(true);
                    const created = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: `Claimed ${Date.now()}`,
                                ticketTypeId: 'issue',
                                stateId: 'todo',
                                mirrorId: 'github',
                            },
                            tag: [{tagName: 'plan'}],
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    const ticketId = String(created.ticket.ticketId);
                    const issueNumber = Number(created.ticket.externalId);
                    const issue = fake.issues.find(item => item.number === issueNumber);
                    // Written by the plan tool, not by this mirror.
                    issue?.labels.push({name: 'plan-claimed'});

                    // A tag this mirror does own does change, which is what sends a label list at
                    // all: the union is only exercised by a push that has labels to send.
                    await ticketTicketEdit(
                        {ticketId, patch: {stateId: 'inProgress', tagText: 'plan\nboard'}},
                        $meta,
                    );
                    await ticketSyncPush({ticketId}, $meta);

                    const pushed = fake.issues.find(item => item.number === issueNumber);
                    const labels = (pushed?.labels ?? []).map(label => label.name);
                    assert.ok(labels.includes('plan-claimed'), 'the claim label survives the push');
                    assert.ok(labels.includes('plan'), 'beside the tags the ticket does own');
                    assert.ok(labels.includes('board'), 'including the one that just arrived');
                    assert.ok(labels.includes('blong:sync'), 'and the marker');
                },
            ]),
    };
});
