/**
 * The prompt a session starts with, chosen per kind of ticket (`@@D-1112`).
 *
 * A deployment writes one prompt per `ticketTypeId`, because the kinds are not interchangeable: a
 * plan is a document the model fetches and works through, so its prompt names the ticket and says
 * nothing about its text, while a small task _is_ its text. One prompt with `{ticketDescription}` in
 * it handed a twenty-five kilobyte plan to the model twice — once in the prompt, once when the plan
 * was read — so the choice of template is the thing this pins.
 */

import {test} from 'tap';

import {promptOf, workerAccountsOf} from './agentWorkerTick.ts';

const plan = {
    ticketId: '01M9DC4PWWNZW5K6D9N2XDYAR5',
    ticketTitle: 'Hooks for the agent session',
    ticketTypeId: 'plan',
    externalUrl: 'https://github.com/feasibleone/blong/issues/451',
    ticketDescription:
        '# Hooks for the agent session\n\n- [ ] survey the workspace\n- [ ] gate the first write\n',
};

test('the prompt written for the ticket’s own type is the one used', t => {
    const prompt = promptOf(
        {
            plan: 'Read plan {ticketId} at {ticketUrl} and work through it.',
            default: 'Do this: {ticketDescription}',
        },
        plan,
    );
    t.equal(
        prompt,
        'Read plan 01M9DC4PWWNZW5K6D9N2XDYAR5 at https://github.com/feasibleone/blong/issues/451 and work through it.',
        'the plan’s own prompt, with its placeholders filled',
    );
    t.notMatch(prompt, /survey the workspace/, 'and the plan’s text is not in it');
    t.end();
});

test('a type nobody wrote a prompt for falls back to the default', t => {
    t.equal(
        promptOf(
            {plan: 'Read the plan.', default: 'Do this: {ticketDescription}'},
            {
                ticketTypeId: 'task',
                ticketDescription: 'Rotate the token',
            },
        ),
        'Do this: Rotate the token',
        'the default, with the ticket’s text in it',
    );
    t.end();
});

test('a deployment that wrote no prompt for the type sends the ticket itself', t => {
    // Nothing is invented: a template that does not name this kind and has no default leaves the
    // description, which is what every deployment got before the map existed.
    t.equal(
        promptOf({plan: 'Read the plan.'}, {ticketTypeId: 'task', ticketTitle: 'Rotate the token'}),
        'Rotate the token',
        'the title stands in when there is no description',
    );
    t.equal(
        promptOf(undefined, {ticketTypeId: 'plan', ticketDescription: 'the plan text'}),
        'the plan text',
    );
    t.equal(
        promptOf({default: '   '}, {ticketTitle: 'Rotate the token'}),
        'Rotate the token',
        'and a blank template is no template',
    );
    t.end();
});

test('a prompt written as one string still serves every kind', t => {
    t.equal(
        promptOf('{ticketTitle} ({ticketId})', {
            ticketTypeId: 'plan',
            ticketTitle: 'Hooks',
            ticketId: '01M9',
        }),
        'Hooks (01M9)',
        'the older shape is read as the template for all of them',
    );
    t.end();
});

test('an automatic tick runs one worker per copilot account, not the Slack default', t => {
    const workers = workerAccountsOf(
        {},
        {engineAccount: 'slack-default'},
        [
            {account: 'qwen', kind: 'vercel'},
            {account: 'nuc', kind: 'copilot'},
            {account: 'minisforum', kind: 'copilot'},
        ],
    );
    t.same(
        workers,
        [
            {workerId: 'nuc', engineAccount: 'nuc'},
            {workerId: 'minisforum', engineAccount: 'minisforum'},
        ],
        'each copilot runtime is a worker whose alias names its host and account',
    );
    t.end();
});

test('an explicit tick keeps one worker under the identity it was given', t => {
    t.same(
        workerAccountsOf(
            {workerId: 'host-a', engineAccount: 'local'},
            {engineAccount: 'nuc'},
            [{account: 'nuc', kind: 'copilot'}],
        ),
        [{workerId: 'host-a', engineAccount: 'local'}],
        'a caller naming a worker gets that one pass',
    );
    t.end();
});

test('no copilot account leaves the automatic tick without a worker', t => {
    t.same(
        workerAccountsOf({}, {engineAccount: 'nuc'}, [{account: 'qwen', kind: 'vercel'}]),
        [],
        'a non-copilot account is not a worker',
    );
    t.same(
        workerAccountsOf({}, {engineAccount: 'nuc'}, []),
        [{workerId: 'nuc', engineAccount: 'nuc'}],
        'and an unreadable account list keeps the old default fallback',
    );
    t.end();
});
