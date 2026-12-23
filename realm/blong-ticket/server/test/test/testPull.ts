import type {IAssert, IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';

import {fake, fakeCloseIssue, fakeIssueUrl, fakeSetStatus} from '../../../source/githubFake.ts';

/**
 * The mirror read back into the ticket (`@@T-874`).
 *
 * The merge is asserted from the ticket's own fields and its events: what the issue says lands where
 * the mirror is the author, and a field both sides moved keeps the remote value while the local one
 * survives in a `conflict` event.
 */
export default handler(context => {
    const {group} = context.lib;
    const {
        ticketTicketAdd,
        ticketTicketGet,
        ticketTicketFind,
        ticketTicketEdit,
        ticketEventFind,
        ticketMirrorMerge,
        ticketSyncPull,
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

    const mirroredTicket = async (
        title: string,
    ): Promise<{ticketId: string; issueNumber: number}> => {
        const created = (await ticketTicketAdd(
            {
                ticket: {
                    ticketTitle: title,
                    ticketDescription: 'The description the ticket starts with.',
                    ticketTypeId: 'issue',
                    mirrorId: 'github',
                },
                tag: [{tagName: 'plan'}],
            },
            $meta,
        )) as {ticket: Record<string, unknown>};
        return {
            ticketId: String(created.ticket.ticketId),
            issueNumber: Number(created.ticket.externalId),
        };
    };

    const editRemote = (
        issueNumber: number,
        patch: Partial<{title: string; body: string}>,
    ): void => {
        const issue = fake.issues.find(item => item.number === issueNumber);
        if (!issue) return;
        if (patch.title !== undefined) issue.title = patch.title;
        if (patch.body !== undefined) issue.body = patch.body;
        issue.updated_at = new Date().toISOString();
    };

    return {
        testPull: ({name = 'mirror pull'}: {name?: string} = {}) =>
            group(name)([
                async function aRemoteChangeFollowsIntoTheTicket(assert: IAssert) {
                    await setMirror(true);
                    const {ticketId, issueNumber} = await mirroredTicket(`Pulled ${Date.now()}`);
                    editRemote(issueNumber, {title: 'The title a person gave it'});
                    const pulled = (await ticketSyncPull({ticketId}, $meta)) as {
                        pulled?: number;
                        merged?: number;
                    };
                    assert.equal(pulled.pulled, 1, 'one ticket was read');
                    assert.ok((pulled.merged ?? 0) >= 1, 'and the merge moved a field');
                    const found = (await ticketTicketGet({ticketId}, $meta)) as {
                        ticket: Record<string, unknown>;
                    };
                    assert.equal(
                        found.ticket.ticketTitle,
                        'The title a person gave it',
                        'the ticket follows the issue it mirrors',
                    );
                },

                async function aFieldChangedOnBothSidesKeepsTheRemoteValue(assert: IAssert) {
                    await setMirror(true);
                    const {ticketId, issueNumber} = await mirroredTicket(`Conflict ${Date.now()}`);
                    // An edit pushes what it changed, so a divergence is what a push that could not
                    // run leaves behind: the mirror is turned off for the local edit and back on
                    // before the pull, which is the state a conflict is decided in.
                    await setMirror(false);
                    await ticketTicketEdit(
                        {ticketId, patch: {ticketTitle: 'The local title'}},
                        $meta,
                    );
                    await setMirror(true);
                    editRemote(issueNumber, {title: 'The remote title'});
                    const pulled = (await ticketSyncPull({ticketId}, $meta)) as {
                        conflicts?: number;
                    };
                    assert.equal(pulled.conflicts, 1, 'the double edit is one conflict');
                    const found = (await ticketTicketGet({ticketId}, $meta)) as {
                        ticket: Record<string, unknown>;
                    };
                    assert.equal(
                        found.ticket.ticketTitle,
                        'The remote title',
                        'the remote value lands on the ticket',
                    );
                    const {events} = (await ticketEventFind({ticketId, limit: 50}, $meta)) as {
                        events: Array<Record<string, unknown>>;
                    };
                    const conflicts = events.filter(event => event.eventKind === 'conflict');
                    assert.equal(conflicts.length, 1, 'and one conflict event is left');
                    assert.match(
                        String(conflicts[0]?.eventText),
                        /local title/i,
                        'holding the value this side had',
                    );
                },

                async function aClosedIssueCompletesTheTicket(assert: IAssert) {
                    await setMirror(true);
                    const {ticketId, issueNumber} = await mirroredTicket(`Closed ${Date.now()}`);
                    const issue = fake.issues.find(item => item.number === issueNumber);
                    if (issue) fakeCloseIssue(issue);
                    await ticketSyncPull({ticketId}, $meta);
                    const found = (await ticketTicketGet({ticketId}, $meta)) as {
                        ticket: Record<string, unknown>;
                    };
                    assert.equal(
                        found.ticket.stateId,
                        'done',
                        'a closed issue is a done ticket, even unclaimed',
                    );
                },

                // A comment is half of a real conversation and no field of the issue carries it, so
                // the pull reads the issue's comments too — and only the ones this realm did not
                // post, because a pushed comment already holds the mirror's identifier
                // (`@@D-1089`).
                async function aCommentWrittenOnTheMirrorArrivesOnce(assert: IAssert) {
                    await setMirror(true);
                    const {ticketId, issueNumber} = await mirroredTicket(`Commented ${Date.now()}`);
                    fake.comments.push({
                        id: fake.nextComment++,
                        issueNumber,
                        body: 'Typed on GitHub, which is the other half of the conversation.',
                        updated_at: new Date().toISOString(),
                        user: {login: 'a-person'},
                        html_url: `${fakeIssueUrl(issueNumber)}#issue-comment-1`,
                    });
                    const pulled = (await ticketSyncPull({ticketId}, $meta)) as {
                        comments?: number;
                    };
                    assert.equal(pulled.comments, 1, 'the pull brought one comment in');
                    const comments = async (): Promise<Array<Record<string, unknown>>> => {
                        const {events} = (await ticketEventFind({ticketId, limit: 200}, $meta)) as {
                            events: Array<Record<string, unknown>>;
                        };
                        return events.filter(event => event.eventKind === 'comment');
                    };
                    const first = await comments();
                    assert.equal(first.length, 1, 'and the ticket holds it as one comment event');
                    assert.equal(
                        first[0]?.externalActorName,
                        'a-person',
                        'with the author the mirror named',
                    );
                    assert.equal(
                        first[0]?.syncState,
                        'synced',
                        'already synced, so the next push does not post it back',
                    );
                    await ticketSyncPull({ticketId}, $meta);
                    assert.equal((await comments()).length, 1, 'and a second pull adds nothing');
                },

                // A person opens an issue on the mirror, tags it with the realm's marker and
                // expects a ticket here (`@@D-1102`). The full pull is the path that repairs a
                // delivery nobody received.
                async function aTaggedIssueIsImportedByTheFullPull(assert: IAssert) {
                    await setMirror(true);
                    const number = fake.nextIssue++;
                    fake.issues.push({
                        number,
                        title: 'Opened on GitHub, not here',
                        body: 'The body the issue carries.',
                        state: 'open',
                        labels: [{name: 'blong:sync'}, {name: 'from-github'}],
                        assignees: [{login: 'octocat'}],
                        updated_at: new Date().toISOString(),
                        html_url: fakeIssueUrl(number),
                        comments: 0,
                    });
                    await ticketSyncPull({}, $meta);
                    const found = (await ticketTicketFind(
                        {filterBy: {mirrorId: 'github', externalId: String(number)}},
                        $meta,
                    )) as Array<Record<string, unknown>>;
                    assert.equal(found.length, 1, 'the tagged issue became one ticket');
                    const ticketId = String(found[0].ticketId);
                    const {ticket, tag} = (await ticketTicketGet({ticketId}, $meta)) as {
                        ticket: Record<string, unknown>;
                        tag: Array<Record<string, unknown>>;
                    };
                    assert.equal(
                        ticket.ticketTitle,
                        'Opened on GitHub, not here',
                        'with the issue’s title',
                    );
                    assert.equal(ticket.externalId, String(number), 'and its identity');
                    assert.deepEqual(
                        tag.map(item => item.tagName),
                        ['from-github'],
                        'its labels are the tags, without the mirror marker',
                    );
                    // A second pull must not import it a second time.
                    await ticketSyncPull({}, $meta);
                    const again = (await ticketTicketFind(
                        {filterBy: {mirrorId: 'github', externalId: String(number)}},
                        $meta,
                    )) as Array<Record<string, unknown>>;
                    assert.equal(again.length, 1, 'and a second pull imports nothing');
                },

                async function anUntaggedIssueIsNotImported(assert: IAssert) {
                    await setMirror(true);
                    const number = fake.nextIssue++;
                    fake.issues.push({
                        number,
                        title: 'Somebody else’s issue',
                        body: '',
                        state: 'open',
                        labels: [{name: 'unrelated'}],
                        assignees: [],
                        updated_at: new Date().toISOString(),
                        html_url: fakeIssueUrl(number),
                        comments: 0,
                    });
                    await ticketSyncPull({}, $meta);
                    const found = (await ticketTicketFind(
                        {filterBy: {mirrorId: 'github', externalId: String(number)}},
                        $meta,
                    )) as Array<Record<string, unknown>>;
                    assert.equal(found.length, 0, 'an issue without the marker stays untouched');
                },

                // The mirror owns its assignees, not every assignee: a person added locally
                // survives the pull that brings the mirror’s own (`@@D-1102`).
                async function aLocalAssigneeSurvivesThePull(assert: IAssert) {
                    await setMirror(true);
                    const {ticketId, issueNumber} = await mirroredTicket(`Assigned ${Date.now()}`);
                    await ticketTicketEdit(
                        {
                            ticketId,
                            assignee: [{assigneeName: 'Local Holder', assigneeKind: 'user'}],
                        },
                        $meta,
                    );
                    const issue = fake.issues.find(item => item.number === issueNumber);
                    if (issue) {
                        issue.assignees = [{login: 'octocat'}];
                        issue.updated_at = new Date().toISOString();
                    }
                    await ticketSyncPull({ticketId}, $meta);
                    const {assignee} = (await ticketTicketGet({ticketId}, $meta)) as {
                        assignee: Array<Record<string, unknown>>;
                    };
                    assert.ok(
                        assignee.some(item => item.assigneeName === 'Local Holder'),
                        'the local assignment is still there',
                    );
                    const external = assignee.find(item => item.externalAssigneeId === 'octocat');
                    assert.ok(external, 'and the mirror’s is added');
                    assert.equal(
                        external?.assigneeName,
                        'octocat',
                        'a mirror login is the name until somebody gives it one',
                    );
                },

                // The issue's status is where the ticket is, and the label is what an older push
                // left behind — read only when the issue answers no status (`@@D-1109`).
                /**
                 * A pull that changed nothing is bookkeeping, not an edit: the ten-minute
                 * scheduled pull must not mark every mirrored ticket as freshly edited in the
                 * browse table's Updated column (`@@D-1492`).
                 */
                async function anUnchangedPullDoesNotMoveTheUpdatedColumn(assert: IAssert) {
                    await setMirror(true);
                    const {ticketId} = await mirroredTicket(`Quiet pull ${Date.now()}`);
                    const before = (await ticketTicketGet({ticketId}, $meta)) as {
                        ticket: Record<string, unknown>;
                    };
                    // The column keeps whole seconds; a pull inside the creation's second would
                    // move the value invisibly and the assertion would hold for the wrong reason.
                    await new Promise(resolve => setTimeout(resolve, 1_100));
                    const pulled = (await ticketSyncPull({ticketId}, $meta)) as {merged?: number};
                    assert.equal(pulled.merged, 0, 'the pull merged nothing');
                    const after = (await ticketTicketGet({ticketId}, $meta)) as {
                        ticket: Record<string, unknown>;
                    };
                    assert.equal(
                        String(after.ticket.updatedAt ?? ''),
                        String(before.ticket.updatedAt ?? ''),
                        'the Updated column stays where it was',
                    );
                    assert.notEqual(
                        String(after.ticket.syncedAt ?? ''),
                        String(before.ticket.syncedAt ?? ''),
                        'while the sync watermark moves',
                    );
                },

                async function aStatusOnTheMirrorMovesTheTicket(assert: IAssert) {
                    await setMirror(true);
                    const {ticketId, issueNumber} = await mirroredTicket(`Status ${Date.now()}`);
                    const stateOf = async (): Promise<string> =>
                        String(
                            (
                                (await ticketTicketGet({ticketId}, $meta)) as {
                                    ticket: Record<string, unknown>;
                                }
                            ).ticket.stateId ?? '',
                        );
                    assert.equal(await stateOf(), 'backlog', 'a new ticket opens at backlog');

                    const issue = fake.issues.find(item => item.number === issueNumber);
                    if (issue) fakeSetStatus(issue, 'In progress');
                    await ticketSyncPull({ticketId}, $meta);
                    assert.equal(await stateOf(), 'inProgress', 'the status is the state');

                    // A title-only change says nothing about where the ticket is.
                    editRemote(issueNumber, {title: 'The title moved, the state did not'});
                    await ticketSyncPull({ticketId}, $meta);
                    assert.equal(await stateOf(), 'inProgress', 'and a title does not reset it');

                    // An issue a repository without statuses wrote: the status object is absent and
                    // the state is the label the old push left.
                    if (issue) {
                        issue.status = null;
                        issue.labels = [...issue.labels, {name: 'status:review'}];
                        issue.updated_at = new Date().toISOString();
                    }
                    await ticketSyncPull({ticketId}, $meta);
                    assert.equal(await stateOf(), 'review', 'and the label is read as a fallback');
                },
            ]),
    };
});
