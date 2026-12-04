import type {IAssert, IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';

import {fake} from '../githubFake.ts';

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
                    if (issue) {
                        issue.state = 'closed';
                        issue.updated_at = new Date().toISOString();
                    }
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
                        html_url:
                            `https://github.com/feasibleone/blong/issues/${issueNumber}` +
                            '#issue-comment-1',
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
            ]),
    };
});
