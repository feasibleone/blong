import type {IAssert, IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';

import {fake} from '../githubFake.ts';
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
        ticketTicketRelease,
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
                        mirrorEnabled,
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
                                mirrorId: 'github',
                            },
                            tag: [{tagName: 'plan'}],
                            assignee: [{externalAssigneeId: 'blong-bot'}],
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    assert.ok(created.ticket.externalId, 'the add answers the external id');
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
                        ['plan', 'status:todo'],
                        'the tags are the labels, and the state is the status label',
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
                    assert.ok(
                        issue?.labels.some(label => label.name === 'status:done'),
                        'and the state label follows the workflow',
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
            ]),
    };
});
