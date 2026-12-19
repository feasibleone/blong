/**
 * The link that opens a conversation, and the workspace it names (`@@D-1252`).
 *
 * `slack.com/app_redirect?channel=<id>` is Slack's deep link, but not a statement of *which*
 * workspace: a person signed in to several had the channel looked up in whichever one their client
 * used last. Measured against Slack, the workspace host carries that answer and the `team` parameter
 * takes the team id, not the workspace's name — so the name the account row holds is what the host
 * is built from.
 */

import t from 'tap';

import {chatChannelUrl} from '@feasibleone/blong/chat';

t.test('a conversation link names the workspace by the id Slack answered', async t => {
    // `team=` takes the team id and nothing else: the workspace's own name is a 404, and the name an
    // account row carries is this repository's record key, not the workspace's (`@@D-1252`).
    t.equal(
        chatChannelUrl({
            platform: 'slack',
            conversationId: 'C0CS413NHM4',
            team: 'T0CDBAR67EZ',
        }),
        'https://slack.com/app_redirect?channel=C0CS413NHM4&team=T0CDBAR67EZ',
        'the team id is what the deep link accepts',
    );
    t.equal(
        chatChannelUrl({
            conversationId: 'C0CS413NHM4',
            workspaceUrl: 'https://feasibleone.slack.com/',
        }),
        'https://feasibleone.slack.com/app_redirect?channel=C0CS413NHM4',
        'and the workspace host is the fallback when only the address is known',
    );
    t.equal(
        chatChannelUrl({
            conversationId: 'C0CS413NHM4',
            team: 'T0CDBAR67EZ',
            workspaceUrl: 'https://feasibleone.slack.com/',
        }),
        'https://slack.com/app_redirect?channel=C0CS413NHM4&team=T0CDBAR67EZ',
        'the id wins over the address',
    );
});

t.test('without an identity the link is the one Slack still understands', async t => {
    t.equal(
        chatChannelUrl({platform: 'slack', conversationId: 'C0CS413NHM4'}),
        'https://slack.com/app_redirect?channel=C0CS413NHM4',
        'a run that could not ask Slack writes the unscoped link',
    );
    t.equal(
        chatChannelUrl({conversationId: 'C1', team: '  ', workspaceUrl: ' '}),
        'https://slack.com/app_redirect?channel=C1',
        'a blank identity is no identity',
    );
});

t.test('a link is only built for a conversation Slack has an id for', async t => {
    t.equal(chatChannelUrl({platform: 'slack'}), undefined, 'no id, no link');
    t.equal(chatChannelUrl({platform: 'slack', conversationId: '  '}), undefined, 'blank is no id');
    t.equal(
        chatChannelUrl({platform: 'viber', conversationId: 'C1', team: 'T0CDBAR67EZ'}),
        undefined,
        'another platform has its own deep link',
    );
    t.equal(
        chatChannelUrl({platform: 'slack', conversationId: 'C1', workspaceUrl: 'feasibleone'}),
        'https://feasibleone.slack.com/app_redirect?channel=C1',
        'an address with no scheme is read as the workspace',
    );
});

t.test('a workspace address with a long slash run stays linear', async t => {
    t.equal(
        chatChannelUrl({
            platform: 'slack',
            conversationId: 'C1',
            workspaceUrl: `https://feasibleone.slack.com${'/'.repeat(3000)}`,
        }),
        'https://feasibleone.slack.com/app_redirect?channel=C1',
        'the workspace is taken from the host before the slash run',
    );
});
