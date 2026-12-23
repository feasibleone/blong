import {createHmac} from 'node:crypto';

import type {IAssert, IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';

import {fake, fakeIssueUrl} from '../../../source/githubFake.ts';

/**
 * The hook GitHub calls, as a delivery sees it (`@@T-875`).
 *
 * The delivery goes over HTTP to the port the suite opened, signed the way GitHub signs it — HMAC
 * over the raw body — so what is proven is the path a real event takes: the signature is checked
 * before the payload, the ticket is resolved from the repository and issue number, and the pull the
 * hook feeds moves the ticket. The mirror's own echo is answered without a pull.
 */
export default handler(context => {
    const {group} = context.lib;
    const {
        ticketTicketAdd,
        ticketTicketGet,
        ticketTicketFind,
        ticketTicketEdit,
        ticketMirrorMerge,
    } = context.handler;
    const $meta = {} as IMeta;
    const secret = 'test-secret';
    const url = 'http://127.0.0.1:18096/ticket/github';

    const deliver = async (
        body: Record<string, unknown>,
        options: {event?: string; signature?: string} = {},
    ): Promise<{status: number; body: unknown}> => {
        const raw = JSON.stringify(body);
        const signature = `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`;
        const answer = await fetch(url, {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'x-github-event': options.event ?? 'issues',
                'x-hub-signature-256': options.signature ?? signature,
            },
            body: raw,
        });
        const text = await answer.text();
        let parsed: unknown = text;
        try {
            parsed = JSON.parse(text);
        } catch {
            // The acknowledgement is a plain word; that is the answer as sent.
        }
        return {status: answer.status, body: parsed};
    };

    return {
        testWebhook: ({name = 'github webhook'}: {name?: string} = {}) =>
            group(name)([
                async function aSignatureIsCheckedBeforeThePayload(assert: IAssert) {
                    const delivered = await deliver(
                        {repository: {full_name: 'feasibleone/blong'}, issue: {number: 1}},
                        {signature: 'sha256=0000'},
                    );
                    assert.equal(delivered.status, 401, 'a wrongly signed delivery is refused');
                },

                async function aSignedDeliveryPullsItsTicket(assert: IAssert) {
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
                                ticketTitle: `Hook ${Date.now()}`,
                                ticketTypeId: 'issue',
                                mirrorId: 'github',
                            },
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    const issue = fake.issues.find(
                        item => String(item.number) === String(created.ticket.externalId),
                    );
                    if (issue) {
                        issue.title = 'The title the delivery carried';
                        issue.updated_at = new Date().toISOString();
                    }
                    const delivered = await deliver({
                        action: 'edited',
                        repository: {full_name: 'feasibleone/blong'},
                        issue: {number: Number(created.ticket.externalId)},
                        sender: {login: 'a-person'},
                    });
                    assert.equal(delivered.status, 200, 'a signed delivery is accepted');
                    const found = (await ticketTicketGet(
                        {ticketId: String(created.ticket.ticketId)},
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    assert.equal(
                        found.ticket.ticketTitle,
                        'The title the delivery carried',
                        'and the pull it feeds moves the ticket',
                    );
                },

                async function theMirrorsOwnEchoChangesNothing(assert: IAssert) {
                    const created = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: `Hook echo ${Date.now()}`,
                                ticketTypeId: 'issue',
                                mirrorId: 'github',
                            },
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    // The push recorded the revision it wrote. A delivery that reports that same
                    // revision is this realm's own write coming back, whatever account it is
                    // attributed to — which is the point: the token's account is a person's account
                    // too, and their edits have to come back (`@@D-1086`).
                    const pushed = (await ticketTicketGet(
                        {ticketId: String(created.ticket.ticketId)},
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    assert.ok(
                        pushed.ticket.externalUpdatedAt,
                        'the push recorded the revision it wrote',
                    );
                    const issue = fake.issues.find(
                        item => String(item.number) === String(created.ticket.externalId),
                    );
                    if (issue) {
                        issue.title = 'Only the fake has this';
                        issue.updated_at = new Date().toISOString();
                    }
                    const delivered = await deliver({
                        action: 'edited',
                        repository: {full_name: 'feasibleone/blong'},
                        issue: {
                            number: Number(created.ticket.externalId),
                            // GitHub's ISO form, while the row keeps the database's.
                            updated_at: new Date(
                                String(pushed.ticket.externalUpdatedAt),
                            ).toISOString(),
                        },
                        sender: {login: 'kalinkrustev'},
                    });
                    assert.equal(
                        delivered.status,
                        200,
                        'the mirror’s own delivery is acknowledged',
                    );
                    const found = (await ticketTicketGet(
                        {ticketId: String(created.ticket.ticketId)},
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    assert.notEqual(
                        found.ticket.ticketTitle,
                        'Only the fake has this',
                        'and pulls nothing',
                    );
                },

                async function anEditFromThatSameAccountStillPulls(assert: IAssert) {
                    const created = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: `Hook hand ${Date.now()}`,
                                ticketTypeId: 'issue',
                                mirrorId: 'github',
                            },
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    const issue = fake.issues.find(
                        item => String(item.number) === String(created.ticket.externalId),
                    );
                    // A later revision: the same account, a different write, so it is not the echo.
                    const later = new Date(Date.now() + 60_000).toISOString();
                    if (issue) {
                        issue.title = 'Typed by hand on GitHub';
                        issue.updated_at = later;
                    }
                    const delivered = await deliver({
                        action: 'edited',
                        repository: {full_name: 'feasibleone/blong'},
                        issue: {number: Number(created.ticket.externalId), updated_at: later},
                        sender: {login: 'kalinkrustev'},
                    });
                    assert.equal(delivered.status, 200, 'a hand edit is acknowledged');
                    const found = (await ticketTicketGet(
                        {ticketId: String(created.ticket.ticketId)},
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    assert.equal(
                        found.ticket.ticketTitle,
                        'Typed by hand on GitHub',
                        'and comes back to the ticket from the same account that pushed it',
                    );
                },

                // A ticket opened on GitHub with the marker becomes a ticket here, even though no
                // ticket ever named it (`@@D-1102`).
                async function aTaggedIssueNoTicketHoldsIsImported(assert: IAssert) {
                    const number = fake.nextIssue++;
                    fake.issues.push({
                        number,
                        title: 'Opened on the mirror',
                        body: 'The body the delivery did not carry.',
                        state: 'open',
                        labels: [{name: 'blong:sync'}, {name: 'from-github'}],
                        assignees: [],
                        updated_at: new Date().toISOString(),
                        html_url: fakeIssueUrl(number),
                        comments: 0,
                    });
                    const delivered = await deliver({
                        action: 'opened',
                        repository: {full_name: 'feasibleone/blong'},
                        issue: {number, labels: [{name: 'blong:sync'}, {name: 'from-github'}]},
                        sender: {login: 'a-person'},
                    });
                    assert.equal(delivered.status, 200, 'the delivery is acknowledged');
                    const found = (await ticketTicketFind(
                        {filterBy: {mirrorId: 'github', externalId: String(number)}},
                        $meta,
                    )) as Array<Record<string, unknown>>;
                    assert.equal(found.length, 1, 'and the tagged issue became one ticket');
                    assert.equal(found[0].ticketTitle, 'Opened on the mirror');
                },

                async function anUntaggedIssueStaysUnimported(assert: IAssert) {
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
                    const delivered = await deliver({
                        action: 'opened',
                        repository: {full_name: 'feasibleone/blong'},
                        issue: {number, labels: [{name: 'unrelated'}]},
                        sender: {login: 'a-person'},
                    });
                    assert.equal(delivered.status, 200, 'the delivery is acknowledged');
                    const found = (await ticketTicketFind(
                        {filterBy: {mirrorId: 'github', externalId: String(number)}},
                        $meta,
                    )) as Array<Record<string, unknown>>;
                    assert.equal(found.length, 0, 'and nothing is created for it');
                },

                // An issue deleted on the mirror deletes its ticket (`@@D-1102`): one that stayed
                // would be re-imported by the next pull.
                async function aDeletedIssueDeletesItsTicket(assert: IAssert) {
                    const created = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: `Deleted ${Date.now()}`,
                                ticketTypeId: 'issue',
                                mirrorId: 'github',
                            },
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    const number = Number(created.ticket.externalId);
                    const delivered = await deliver({
                        action: 'deleted',
                        repository: {full_name: 'feasibleone/blong'},
                        issue: {number},
                        sender: {login: 'a-person'},
                    });
                    assert.equal(delivered.status, 200, 'the deletion is acknowledged');
                    const found = (await ticketTicketFind(
                        {filterBy: {mirrorId: 'github', externalId: String(number)}},
                        $meta,
                    )) as Array<Record<string, unknown>>;
                    assert.equal(found.length, 0, 'and the ticket is gone');
                },

                // An update push stores what GitHub answered, so the delivery it causes is
                // recognised as this realm's own write (`@@D-1100`).
                async function anUpdateEchoChangesNothing(assert: IAssert) {
                    const created = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: `Updated ${Date.now()}`,
                                ticketTypeId: 'issue',
                                mirrorId: 'github',
                            },
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    const ticketId = String(created.ticket.ticketId);
                    const number = Number(created.ticket.externalId);
                    await ticketTicketEdit(
                        {ticketId, patch: {ticketTitle: 'Renamed on this side'}},
                        $meta,
                    );
                    const pushed = (await ticketTicketGet({ticketId}, $meta)) as {
                        ticket: Record<string, unknown>;
                    };
                    assert.ok(
                        pushed.ticket.externalUpdatedAt,
                        'the update push stored the revision the mirror answered with',
                    );
                    const issue = fake.issues.find(item => item.number === number);
                    if (issue) {
                        // A different title, but the revision the push stored: this is the
                        // delivery the PATCH itself caused.
                        issue.title = 'Only the fake has this';
                        issue.updated_at = new Date(
                            String(pushed.ticket.externalUpdatedAt),
                        ).toISOString();
                    }
                    const delivered = await deliver({
                        action: 'edited',
                        repository: {full_name: 'feasibleone/blong'},
                        issue: {
                            number,
                            updated_at: new Date(
                                String(pushed.ticket.externalUpdatedAt),
                            ).toISOString(),
                        },
                        sender: {login: 'kalinkrustev'},
                    });
                    assert.equal(delivered.status, 200, 'the echo is acknowledged');
                    const found = (await ticketTicketGet({ticketId}, $meta)) as {
                        ticket: Record<string, unknown>;
                    };
                    assert.equal(
                        found.ticket.ticketTitle,
                        'Renamed on this side',
                        'and pulls nothing back over the change that caused it',
                    );
                },
            ]),
    };
});
