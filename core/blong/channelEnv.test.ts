/**
 * The channel as the environment a command reads (`@@D-1159` `@@D-1236`).
 *
 * A plan claimed from inside a session has to name the host that will take its ticket, and that host
 * is the worker the session belongs to — the engine account, not the pod whose name the next rollout
 * changes. The value reaches a step engine's command as `BLONG_HOST`, and it has to survive the two
 * shapes that have no conversation: a ticket session may name no channel and still needs its host.
 */

import t from 'tap';

import {agentChannelEnv} from '@feasibleone/blong/types';

t.test('a channel exports its own names and the worker beside them', async t => {
    t.same(
        agentChannelEnv({
            platform: 'slack',
            account: 'blong-bot',
            conversationId: 'C-plan',
            channelName: 'plan-demo',
            githubLogin: 'blong-efate',
            sessionId: 's-1',
            host: 'nuc',
        }),
        {
            BLONG_CHANNEL_PLATFORM: 'slack',
            BLONG_CHANNEL_ACCOUNT: 'blong-bot',
            BLONG_CHANNEL_ID: 'C-plan',
            BLONG_CHANNEL_NAME: 'plan-demo',
            BLONG_GITHUB_LOGIN: 'blong-efate',
            BLONG_SESSION_ID: 's-1',
            BLONG_HOST: 'nuc',
        },
        'the host is one more name a command reads',
    );
});

t.test('a host without a conversation is still an answer', async t => {
    t.same(
        agentChannelEnv({host: 'nuc'}),
        {BLONG_HOST: 'nuc'},
        'a ticket session that names no channel still says which worker it belongs to',
    );
});

t.test('an empty channel exports nothing, and an empty host is no host', async t => {
    t.equal(agentChannelEnv(undefined), undefined, 'no channel, no names');
    t.equal(agentChannelEnv({}), undefined, 'and no fields, no environment');
    t.same(
        agentChannelEnv({conversationId: 'C-1', host: '  '}),
        {BLONG_CHANNEL_ID: 'C-1'},
        'a blank host is left out rather than exported empty',
    );
});
