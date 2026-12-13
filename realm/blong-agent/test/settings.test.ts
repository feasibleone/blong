/**
 * The worker as the pool reads it (`@@D-1236`).
 *
 * A worker's identity is the engine account it runs, and its claim asks the pool for the tickets that
 * carry `plan-host:<that account>`. The rule is a pure function, so the test pins the two answers a
 * deployment depends on: the default tag is the worker's own host, and a tag the deployment names
 * wins over it.
 */

import {test} from 'tap';

import {PLAN_HOST_TAG_PREFIX, ticketFilterOf} from '../orchestrator/settings.ts';

test('a claim asks for its own host when the deployment names no tag', async t => {
    t.equal(PLAN_HOST_TAG_PREFIX, 'plan-host:', 'the prefix is the plan tooling’s own word');
    t.same(
        ticketFilterOf(undefined, 'nuc'),
        {ticketTypeId: undefined, tagName: 'plan-host:nuc', assigneeKey: undefined},
        'the worker takes the tickets its own host was given',
    );
    t.end();
});

test('a deployment that keeps a pool of its own wins over the host tag', async t => {
    const configured = {ticketTypeId: 'plan', tagName: 'agent-test', assigneeKey: 'blong-bot'};
    t.same(
        ticketFilterOf(configured, 'nuc'),
        configured,
        'the configured filters are sent as they are',
    );
    t.end();
});

test('the type and the assignee travel beside the host tag', async t => {
    t.same(
        ticketFilterOf({ticketTypeId: 'plan', assigneeKey: 'blong-efate'}, 'nuc'),
        {ticketTypeId: 'plan', tagName: 'plan-host:nuc', assigneeKey: 'blong-efate'},
        'only the tag is defaulted',
    );
    t.end();
});
