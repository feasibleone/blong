/**
 * The channel a resumed run still belongs to (`@@D-1159` `@@D-1160` `@@D-1375`).
 *
 * A follow-up prompt, retry or revive reaches `agent.session.run` without a channel; the session
 * row's stored conversation is what restores the instructions and the native channel context
 * server (`@@D-1579`). The lookup beside it is best-effort: the stored address stands when the chat
 * realm cannot answer.
 */

import type {IMeta} from '@feasibleone/blong';
import {test} from 'tap';

import {
    addressOfChannelKey,
    resolveSessionChannel,
    storedChannelAddress,
} from '../source/channelSender.ts';

const meta = {} as IMeta;

test('a stored channel key is parsed back into its address', async t => {
    t.same(
        addressOfChannelKey('slack:blong-bot:C-plan'),
        {platform: 'slack', account: 'blong-bot', conversationId: 'C-plan'},
        'platform, account and conversation come back out of the key',
    );
    t.same(
        addressOfChannelKey('slack::C-plan'),
        {platform: 'slack', conversationId: 'C-plan'},
        'an empty account is omitted rather than kept as an empty string',
    );
    t.equal(addressOfChannelKey('not-a-key'), undefined, 'a malformed key names no address');
    t.equal(addressOfChannelKey(undefined), undefined, 'and no key names none either');
    t.end();
});

test('a session resolves its stored channel, falling back to a chat row ticketId', async t => {
    t.same(
        storedChannelAddress({
            source: 'ticket',
            channelKey: 'slack:blong-bot:C-plan',
            ticketId: 'T-1',
        }),
        {platform: 'slack', account: 'blong-bot', conversationId: 'C-plan'},
        'the channel key is the address a session last spoke in',
    );
    t.same(
        storedChannelAddress({
            source: 'chat',
            channelKey: null,
            ticketId: 'slack:demo:C-chat',
        }),
        {platform: 'slack', account: 'demo', conversationId: 'C-chat'},
        'a chat session without a key keeps the channel its ticketId column carries',
    );
    t.equal(
        storedChannelAddress({source: 'ticket', channelKey: null, ticketId: 'T-1'}),
        undefined,
        'a ticket session ticket id is not a conversation',
    );
    t.end();
});

test('a follow-up run reads the name and workflow binding back from the chat realm', async t => {
    const calls: Array<{params: unknown; meta: unknown}> = [];
    const channel = await resolveSessionChannel(
        {
            dispatch: async (params, callMeta) => {
                calls.push({params, meta: callMeta});
                return {
                    channel: {
                        conversationTitle: 'plan-rush-upgrade',
                        bindingKind: 'workflow',
                        bindingKey: 'plan',
                    },
                };
            },
        },
        {source: 'chat', channelKey: 'slack:blong-bot:C-plan', ticketId: 'slack:blong-bot:C-plan'},
        undefined,
        meta,
    );
    t.same(
        channel,
        {
            platform: 'slack',
            account: 'blong-bot',
            conversationId: 'C-plan',
            channelName: 'plan-rush-upgrade',
            bindingKind: 'workflow',
            bindingKey: 'plan',
        },
        'the stored address is enriched with the channel row',
    );
    t.same(
        calls[0]?.params,
        {platform: 'slack', account: 'blong-bot', conversationId: 'C-plan'},
        'by asking chat.channel.find for that conversation',
    );
    t.equal(
        (calls[0]?.meta as {method?: string} | undefined)?.method,
        'chat.channel.find',
        'under the chat realm method',
    );
    t.end();
});

test('the stored address stands when the chat realm cannot answer', async t => {
    const channel = await resolveSessionChannel(
        {
            dispatch: async () => {
                throw new Error('no chat realm in this deployment');
            },
        },
        {source: 'ticket', channelKey: 'slack:demo:C-plan', ticketId: 'T-1'},
        undefined,
        meta,
    );
    t.same(
        channel,
        {platform: 'slack', account: 'demo', conversationId: 'C-plan'},
        'a failed lookup keeps the conversation the row stored',
    );
    t.end();
});

test('a caller-provided channel wins over the stored one', async t => {
    let called = false;
    const channel = await resolveSessionChannel(
        {
            dispatch: async () => {
                called = true;
                return {};
            },
        },
        {source: 'chat', channelKey: 'slack:demo:C-stored', ticketId: 'slack:demo:C-stored'},
        {
            platform: 'slack',
            account: 'demo',
            conversationId: 'C-explicit',
            channelName: 'plan-explicit',
        },
        meta,
    );
    t.same(
        channel,
        {
            platform: 'slack',
            account: 'demo',
            conversationId: 'C-explicit',
            channelName: 'plan-explicit',
        },
        'the channel the caller named is kept as given',
    );
    t.equal(called, false, 'and the stored row is not looked up for it');
    t.end();
});
