/**
 * The worker as the pool reads it (`@@D-1236`).
 *
 * A worker's identity is the engine account it runs. Its claim asks the pool for tickets eligible
 * for its host — unassigned, or carrying its own `plan-host:<that account>` tag — beside any pool
 * tag the deployment names. The rule is a pure function, so the test pins the answers a deployment
 * depends on.
 */

import {test} from 'tap';

import {PLAN_HOST_TAG_PREFIX, ticketFilterOf} from '../orchestrator/settings.ts';

test('a claim names its own host eligibility when the deployment names no tag', async t => {
    t.equal(PLAN_HOST_TAG_PREFIX, 'plan-host:', 'the prefix is the plan tooling’s own word');
    t.same(
        ticketFilterOf(undefined, 'nuc'),
        {
            ticketTypeId: undefined,
            tagNames: [],
            hostTag: 'plan-host:nuc',
            hostTagPrefix: 'plan-host:',
            assigneeKey: undefined,
        },
        'the worker takes unassigned tickets and the tickets its own host was given',
    );
    t.end();
});

test('a deployment that keeps a pool of its own requires the pool tag beside host eligibility', async t => {
    const configured = {ticketTypeId: 'plan', tagName: 'agent-test', assigneeKey: 'blong-bot'};
    t.same(
        ticketFilterOf(configured, 'nuc'),
        {
            ticketTypeId: 'plan',
            tagNames: ['agent-test'],
            hostTag: 'plan-host:nuc',
            hostTagPrefix: 'plan-host:',
            assigneeKey: 'blong-bot',
        },
        'the pool tag is required, and a ticket assigned to another host is never offered',
    );
    t.end();
});

test('the type and the assignee travel beside the host eligibility', async t => {
    t.same(
        ticketFilterOf({ticketTypeId: 'plan', assigneeKey: 'blong-efate'}, 'nuc'),
        {
            ticketTypeId: 'plan',
            tagNames: [],
            hostTag: 'plan-host:nuc',
            hostTagPrefix: 'plan-host:',
            assigneeKey: 'blong-efate',
        },
        'only the pool tag is absent and host eligibility is always stated',
    );
    t.end();
});
