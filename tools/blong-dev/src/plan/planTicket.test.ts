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
