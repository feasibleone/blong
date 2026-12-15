import type {IAssert, IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';

/**
 * The conversions the mirror is built from (`@@T-871`).
 *
 * A ticket becomes an issue payload and an issue becomes the fields a pull compares; this group
 * proves the round trip and the two ends the merge relies on — the labels are the tags, the
 * assignees are the external logins, and the state is read as GitHub spells it.
 */
export default handler(context => {
    const {group} = context.lib;
    const {githubIssueSend, githubIssueReceive} = context.handler;
    const $meta = {} as IMeta;
    return {
        testMirror: ({name = 'mirror conversion'}: {name?: string} = {}) =>
            group(name)([
                async function aTicketBecomesAnIssuePayload(assert: IAssert) {
                    const payload = (await githubIssueSend(
                        {
                            ticket: {
                                ticketTitle: 'Mirrored ticket',
                                ticketDescription: 'The body the ticket carries.',
                            },
                            tag: [{tagName: 'plan'}, {tagName: 'urgent'}],
                            assignee: [
                                {externalAssigneeId: 'blong-bot'},
                                {assigneeName: 'A local person'},
                                {externalAssigneeId: null, assigneeName: null},
                            ],
                            mirror: {mirrorScope: 'feasibleone/blong'},
                        },
                        $meta,
                    )) as {
                        owner?: string;
                        repo?: string;
                        title?: string;
                        body?: string;
                        labels?: string[];
                        assignees?: string[];
                    };
                    assert.equal(payload.owner, 'feasibleone', 'the scope names the owner');
                    assert.equal(payload.repo, 'blong', 'and the repository');
                    assert.equal(payload.title, 'Mirrored ticket', 'the title is the issue title');
                    assert.equal(
                        payload.body,
                        'The body the ticket carries.',
                        'the description is the issue body',
                    );
                    assert.deepEqual(payload.labels, ['plan', 'urgent'], 'the tags are the labels');
                    assert.deepEqual(
                        payload.assignees,
                        ['blong-bot'],
                        'only the external login is an assignee; a local or blank row is dropped',
                    );
                },

                async function anIssueBecomesTheMergedFields(assert: IAssert) {
                    const fields = (await githubIssueReceive(
                        {
                            issue: {
                                number: 41,
                                title: 'Mirrored ticket',
                                body: 'The body the ticket carries.',
                                state: 'open',
                                updated_at: '2026-12-03T10:00:00Z',
                                labels: ['plan', {name: 'urgent'}],
                                assignees: [{login: 'blong-bot'}],
                            },
                        },
                        $meta,
                    )) as {
                        issueNumber?: number;
                        ticketTitle?: string;
                        ticketDescription?: string;
                        externalState?: string;
                        externalUpdatedAt?: string;
                        labels?: string[];
                        assignees?: string[];
                    };
                    assert.equal(fields.issueNumber, 41, 'the issue number is what a pull names');
                    assert.equal(fields.ticketTitle, 'Mirrored ticket', 'the title is read back');
                    assert.equal(
                        fields.externalState,
                        'open',
                        'the GitHub state is kept as written',
                    );
                    assert.deepEqual(
                        fields.labels,
                        ['plan', 'urgent'],
                        'a label object is its name',
                    );
                    assert.deepEqual(fields.assignees, ['blong-bot'], 'and an assignee its login');
                    assert.equal(
                        fields.externalUpdatedAt,
                        '2026-12-03T10:00:00Z',
                        'the update time travels, because a pull filters on it',
                    );
                },
            ]),
    };
});
