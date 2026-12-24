import assert from 'node:assert/strict';
import {test} from 'node:test';

import {planTicket, ticketCall, ticketFailure} from './planTicket.ts';

/**
 * The call a plan's ticket is created with
 * (`@@doc:patterns/planning#where-a-plan-is-published`).
 *
 * The seam is injected, so what is asserted is the method and the payload — the part a realm's
 * contract is — and that a failure arrives as a sentence rather than as silence.
 */
test('a create is the add the realm spells', async t => {
    const calls: Array<{method: string; payload: unknown}> = [];
    const api = planTicket({
        rc: {server: {ticket: {url: 'http://ticket'}}, route: {ticket: 'ticket'}},
        call: async args => {
            calls.push({method: args[0]!, payload: JSON.parse(args[1]!)});
            return {
                ticket: {
                    ticketId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
                    externalUrl: 'https://github.com/feasibleone/blong/issues/9',
                    stateId: 'todo',
                },
            };
        },
    });
    const created = await api.ticketCreate({
        ticket: {ticketTitle: 'The plan', ticketTypeId: 'plan'},
        tag: [{tagName: 'plan'}],
    });
    assert.equal(calls[0]?.method, 'ticket.ticket.add', 'the method is the realm’s own');
    assert.deepEqual(
        calls[0]?.payload,
        {ticket: {ticketTitle: 'The plan', ticketTypeId: 'plan'}, tag: [{tagName: 'plan'}]},
        'and the payload is what the plan says',
    );
    assert.equal(created.ticketId, '01ARZ3NDEKTSV4RRFFQ69G5FAV', 'the id is kept');
    assert.equal(created.ticketUrl, 'https://github.com/feasibleone/blong/issues/9');
    assert.equal(created.stateId, 'todo');
    t.diagnostic('create mapped');
});

test('an edit sends the patch beside the id', async t => {
    const calls: Array<{method: string; payload: unknown}> = [];
    const api = planTicket({
        rc: {server: {ticket: {url: 'http://ticket'}}, route: {ticket: 'ticket'}},
        call: async args => {
            calls.push({method: args[0]!, payload: JSON.parse(args[1]!)});
            return {ticket: {ticketId: '01ARZ3NDEKTSV4RRFFQ69G5FAV', externalUrl: 'u'}};
        },
    });
    await api.ticketEdit({
        ticketId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
        patch: {ticketDescription: 'the new body'},
    });
    assert.equal(calls[0]?.method, 'ticket.ticket.edit');
    assert.deepEqual(calls[0]?.payload, {
        ticketId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
        patch: {ticketDescription: 'the new body'},
    });
    t.diagnostic('edit mapped');
});

test('a failed call is a sentence, not silence', async t => {
    const api = planTicket({
        rc: {server: {ticket: {url: 'http://ticket'}}, route: {ticket: 'ticket'}},
        call: async () => {
            throw Object.assign(new Error('ticketNotFound: the ticket is not there'), {
                type: 'ticketNotFound',
            });
        },
    });
    await assert.rejects(
        () => api.ticketGet({ticketId: '01ARZ3NDEKTSV4RRFFQ69G5FAV'}),
        (error: Error) => /ticketNotFound/.test(ticketFailure(error)),
        'the message a caller can act on survives',
    );
    t.diagnostic('failure surfaced');
});

test('the server a plan names overrides the route', async t => {
    const calls: string[][] = [];
    await ticketCall(
        'ticket.ticket.add',
        {ticket: {}},
        {
            server: 'staging',
            rc: {server: {ticket: {url: 'http://ticket'}}, route: {ticket: 'ticket'}},
            call: async args => {
                calls.push(args);
                return {};
            },
        },
    );
    assert.deepEqual(calls[0]?.slice(2), ['--server', 'staging'], 'the named server travels');
    t.diagnostic('override honoured');
});

/**
 * The claim's own writes (`@@T-917`).
 *
 * A claim is one edit that has to keep what it found: the ticket's tags, the mirror's assignees, and
 * the host's tag beside them. The read is what makes that possible, so both calls are asserted — the
 * `get` the claim makes and the `edit` it sends.
 */
test('a claim reads the sets it must keep, then adds its own', async t => {
    const calls: Array<{method: string; payload: Record<string, unknown>}> = [];
    const api = planTicket({
        rc: {server: {ticket: {url: 'http://ticket'}}, route: {ticket: 'ticket'}},
        call: async args => {
            const method = args[0]!;
            const payload = JSON.parse(args[1]!) as Record<string, unknown>;
            calls.push({method, payload});
            if (method === 'ticket.ticket.get')
                return {
                    ticket: {ticketId: 'T1', ticketTitle: 'The plan', stateId: 'todo'},
                    tag: [{tagName: 'plan'}, {tagName: 'board'}],
                    assignee: [{externalAssigneeId: 'octocat'}],
                };
            return {ticket: {ticketId: 'T1', stateId: 'inProgress'}};
        },
    });
    const claimed = await api.ticketClaim({ticketId: 'T1', host: 'ms-02', login: 'blong-bot'});
    assert.equal(calls[0]?.method, 'ticket.ticket.get', 'the claim reads first');
    assert.equal(calls[1]?.method, 'ticket.ticket.edit', 'and writes the state and tags');
    assert.deepEqual(
        calls[1]?.payload,
        {
            ticketId: 'T1',
            patch: {stateId: 'inProgress'},
            tag: [{tagName: 'plan'}, {tagName: 'board'}, {tagName: 'plan-host:ms-02'}],
        },
        'the tags it found and the host, with assignees left to the assign verb',
    );
    assert.deepEqual(
        calls[2],
        {
            method: 'ticket.ticket.assign',
            payload: {ticketId: 'T1', githubLogin: 'blong-bot'},
        },
        'the login is assigned through the verb that owns external assignees',
    );
    assert.equal(claimed.stateId, 'inProgress', 'and the answer is the moved ticket');
    t.diagnostic('claim writes composed');
});

test('a claim on a ticket this host already holds does not repeat its tag', async t => {
    const calls: Array<{method: string; payload: Record<string, unknown>}> = [];
    const api = planTicket({
        rc: {server: {ticket: {url: 'http://ticket'}}, route: {ticket: 'ticket'}},
        call: async args => {
            calls.push({method: args[0]!, payload: JSON.parse(args[1]!)});
            if (args[0] === 'ticket.ticket.get')
                return {
                    ticket: {ticketId: 'T1'},
                    tag: [{tagName: 'plan-host:ms-02'}],
                    assignee: [],
                };
            return {ticket: {ticketId: 'T1', stateId: 'inProgress'}};
        },
    });
    await api.ticketClaim({ticketId: 'T1', host: 'ms-02'});
    const edit = calls[1]?.payload as {tag: Array<{tagName: string}>; assignee?: unknown};
    assert.deepEqual(edit.tag, [{tagName: 'plan-host:ms-02'}], 'one host tag, not two');
    assert.equal(edit.assignee, undefined, 'and nobody is assigned when no login is named');
    t.diagnostic('idempotent claim');
});

test('a claim replaces the host tag another host left, leaving one host tag', async t => {
    const calls: Array<{method: string; payload: Record<string, unknown>}> = [];
    const api = planTicket({
        rc: {server: {ticket: {url: 'http://ticket'}}, route: {ticket: 'ticket'}},
        call: async args => {
            calls.push({method: args[0]!, payload: JSON.parse(args[1]!)});
            if (args[0] === 'ticket.ticket.get')
                return {
                    ticket: {ticketId: 'T1'},
                    tag: [{tagName: 'plan'}, {tagName: 'plan-host:minisforum'}],
                    assignee: [],
                };
            return {ticket: {ticketId: 'T1', stateId: 'inProgress'}};
        },
    });
    await api.ticketClaim({ticketId: 'T1', host: 'nuc'});
    const edit = calls[1]?.payload as {tag: Array<{tagName: string}>};
    assert.deepEqual(
        edit.tag,
        [{tagName: 'plan'}, {tagName: 'plan-host:nuc'}],
        'the ticket carries one host tag and keeps the tags a person chose',
    );
    t.diagnostic('host tag replaced');
});

test('a claim clears the failed and expired labels from a previous attempt', async t => {
    const calls: Array<{method: string; payload: Record<string, unknown>}> = [];
    const api = planTicket({
        rc: {server: {ticket: {url: 'http://ticket'}}, route: {ticket: 'ticket'}},
        call: async args => {
            calls.push({method: args[0]!, payload: JSON.parse(args[1]!)});
            if (args[0] === 'ticket.ticket.get')
                return {
                    ticket: {ticketId: 'T1'},
                    tag: [
                        {tagName: 'plan'},
                        {tagName: 'error'},
                        {tagName: 'expired'},
                        {tagName: 'plan-host:old'},
                    ],
                    assignee: [],
                };
            return {ticket: {ticketId: 'T1', stateId: 'inProgress'}};
        },
    });
    await api.ticketClaim({ticketId: 'T1', host: 'nuc'});
    const edit = calls[1]?.payload as {tag: Array<{tagName: string}>};
    assert.deepEqual(
        edit.tag,
        [{tagName: 'plan'}, {tagName: 'plan-host:nuc'}],
        'the pause marks and the old host tag are replaced by this host',
    );
    t.diagnostic('failure marks cleared');
});

test('a release moves the state and touches nothing else', async t => {
    const calls: Array<{method: string; payload: Record<string, unknown>}> = [];
    const api = planTicket({
        rc: {server: {ticket: {url: 'http://ticket'}}, route: {ticket: 'ticket'}},
        call: async args => {
            calls.push({method: args[0]!, payload: JSON.parse(args[1]!)});
            return {ticket: {ticketId: 'T1', stateId: 'review'}};
        },
    });
    const released = await api.ticketState({ticketId: 'T1', stateId: 'review'});
    assert.deepEqual(
        calls[0],
        {method: 'ticket.ticket.edit', payload: {ticketId: 'T1', patch: {stateId: 'review'}}},
        'a release is the state alone, so the tags stay as they are',
    );
    assert.equal(released.stateId, 'review');
    t.diagnostic('release mapped');
});

test('a ticket release takes the host tag off with the state', async t => {
    const calls: Array<{method: string; payload: Record<string, unknown>}> = [];
    const api = planTicket({
        rc: {server: {ticket: {url: 'http://ticket'}}, route: {ticket: 'ticket'}},
        call: async args => {
            calls.push({method: args[0]!, payload: JSON.parse(args[1]!)});
            if (args[0] === 'ticket.ticket.get')
                return {
                    ticket: {ticketId: 'T1'},
                    tag: [{tagName: 'plan'}, {tagName: 'plan-host:nuc'}, {tagName: 'plan-claimed'}],
                    assignee: [
                        {externalAssigneeId: 'nuc-bot'},
                        {externalAssigneeId: 'someone-else'},
                    ],
                };
            return {ticket: {ticketId: 'T1', stateId: 'review'}};
        },
    });
    await api.ticketRelease({ticketId: 'T1', stateId: 'review', login: 'nuc-bot'});
    // `ticketState` alone left `plan-host:nuc` on the ticket, and the mirror put the label back on
    // the issue after every push — a released plan that still named a host.
    assert.deepEqual(
        calls[1]?.payload,
        {
            ticketId: 'T1',
            patch: {stateId: 'review'},
            tag: [{tagName: 'plan'}],
        },
        'the claim tags come off, a person tag stays',
    );
    assert.deepEqual(
        calls[2],
        {
            method: 'ticket.assignee.sync',
            payload: {
                ticketId: 'T1',
                assignee: [{externalAssigneeId: 'someone-else', assigneeName: 'someone-else'}],
            },
        },
        'the account assignee is cleared while another assignment stays',
    );
    t.diagnostic('release drops the claim');
});

test('ticket find, mirror find and event find page and normalise their rows', async t => {
    const calls: Array<{method: string; payload: Record<string, unknown>}> = [];
    const api = planTicket({
        rc: {server: {ticket: {url: 'http://ticket'}}, route: {ticket: 'ticket'}},
        call: async args => {
            const method = args[0]!;
            const payload = JSON.parse(args[1]!) as Record<string, unknown>;
            calls.push({method, payload});
            if (method === 'ticket.ticket.find') {
                const page = (payload['paging'] as {pageNumber?: number})?.pageNumber ?? 1;
                return page === 1
                    ? [
                          {
                              ticketId: 'T1',
                              ticketTitle: 'First',
                              ticketDescription: 'Body',
                              stateId: 'inProgress',
                              ticketTypeId: 'plan',
                              mirrorId: 'github',
                              externalId: 77,
                          },
                          {
                              ticketId: 'T2',
                              ticketTitle: 'Second',
                              ticketDescription: null,
                              stateId: 'done',
                              mirrorId: null,
                          },
                      ]
                    : [];
            }
            if (method === 'ticket.mirror.find') {
                return {mirrors: [{mirrorId: 'github', mirrorKind: 'github', mirrorScope: 'o/r'}]};
            }
            if (method === 'ticket.event.find') {
                const after = payload['after'];
                return after
                    ? {events: []}
                    : {
                          events: [
                              {
                                  eventId: 'E1',
                                  eventKind: 'transition',
                                  fromStateId: 'inProgress',
                                  toStateId: 'done',
                                  createdAt: '2026-01-02T00:00:00Z',
                              },
                          ],
                      };
            }
            return {};
        },
    });
    const found = await api.ticketFind({ticketTypeId: 'plan', pageSize: 2});
    assert.equal(calls[0]?.method, 'ticket.ticket.find');
    assert.deepEqual(calls[0]?.payload, {
        filterBy: {ticketTypeId: 'plan'},
        paging: {pageNumber: 1, pageSize: 2},
    });
    assert.equal(found.tickets.length, 2);
    assert.equal(found.tickets[0]?.externalId, '77', 'external id is normalised to a string');
    assert.equal(found.tickets[1]?.ticketDescription, '', 'a null description becomes empty');

    const mirrors = await api.ticketMirrorFind();
    assert.deepEqual(mirrors.mirrors[0], {
        mirrorId: 'github',
        mirrorKind: 'github',
        mirrorScope: 'o/r',
    });

    const events = await api.ticketEventFind({ticketId: 'T1'});
    assert.equal(events.events[0]?.toStateId, 'done');
    assert.equal(events.events[0]?.eventKind, 'transition');
    t.diagnostic('ticket reads normalised');
});
