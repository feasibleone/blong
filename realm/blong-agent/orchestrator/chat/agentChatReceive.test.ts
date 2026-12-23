import type {IMeta} from '@feasibleone/blong';
import {test} from 'tap';

import {channelKeyOf, recordChannelSender} from '../../source/channelSender.ts';
import {findOpenChatSession, sessionIsOpen, takesChannelName} from './agentChatReceive.ts';

/**
 * The two rules a conversation's continuity rests on (`@@D-1175`), tested apart from the run they
 * guard: the statuses a message continues, and the title a channel replaces.
 *
 * Both are the difference between a person carrying on and a person watching the work start over —
 * a failed session kept, and a session that takes the name the channel was given.
 */
test('a failed session is one a message continues', t => {
    t.equal(sessionIsOpen('failed'), true, 'the transcript is what the next turn needs');
    t.equal(sessionIsOpen('done'), true, 'a spent turn is the same conversation');
    t.equal(sessionIsOpen('running'), true);
    t.equal(sessionIsOpen('awaiting'), true);
    t.equal(sessionIsOpen('stopped'), true, 'a stopped turn is continued by the next message');
    t.equal(sessionIsOpen('closed'), false, '/new ends the conversation');
    t.equal(sessionIsOpen(undefined), false);
    t.end();
});

test('a session named after the id takes the channel name', t => {
    t.equal(takesChannelName('#C0CRRJNUEA2', 'C0CRRJNUEA2'), true, 'the id is the fallback');
    t.equal(takesChannelName('', 'C0CRRJNUEA2'), true, 'an empty title is no name at all');
    t.equal(takesChannelName('  ', 'C0CRRJNUEA2'), true);
    t.equal(takesChannelName('plan-the-work', 'C0CRRJNUEA2'), false, 'a chosen name stays');
    t.equal(takesChannelName('#other', 'C0CRRJNUEA2'), false, 'another conversation is not it');
    t.end();
});

test('inbound continues the open session that last sent to the channel', async t => {
    const meta = {} as IMeta;
    const now = Date.now();
    const calls: Array<Record<string, unknown>> = [];
    const found = await findOpenChatSession(
        {
            settings: {continuationMinutes: 1440},
            agentSessionFind: async (params: Record<string, unknown>) => {
                calls.push(params);
                return {
                    sessions: [
                        {
                            sessionId: 'planning',
                            source: 'chat',
                            status: 'done',
                            lastActivityAt: new Date(now - 60_000).toISOString(),
                            channelSentAt: null,
                        },
                        {
                            sessionId: 'execution',
                            source: 'ticket',
                            status: 'done',
                            lastActivityAt: new Date(now - 300_000).toISOString(),
                            channelSentAt: new Date(now - 10_000).toISOString(),
                        },
                    ],
                };
            },
        },
        'slack:demo:C1',
        {personaKey: 'planner'},
        meta,
    );
    t.equal(found?.sessionId, 'execution', 'the session newest on outbound send wins');
    t.equal(calls[0]?.channelKey, 'slack:demo:C1', 'candidates are filtered by channel');
    t.equal(calls[0]?.source, undefined, 'non-chat sessions are candidates too');
    t.same(calls[0]?.orderBy, [{field: 'channelSentAt', dir: 'DESC'}], 'ordered by outbound send');
    t.end();
});

test('legacy sessions fall back to last activity and createdAt', async t => {
    const meta = {} as IMeta;
    const now = Date.now();
    const found = await findOpenChatSession(
        {
            settings: {continuationMinutes: 1440},
            agentSessionFind: async () => ({
                sessions: [
                    {
                        sessionId: 'older-activity',
                        status: 'done',
                        lastActivityAt: new Date(now - 30_000).toISOString(),
                        createdAt: new Date(now - 300_000).toISOString(),
                    },
                    {
                        sessionId: 'newer-created',
                        status: 'done',
                        lastActivityAt: null,
                        createdAt: new Date(now - 10_000).toISOString(),
                    },
                ],
            }),
        },
        'slack:demo:C2',
        {personaKey: 'planner'},
        meta,
    );
    t.equal(found?.sessionId, 'newer-created', 'rows without channelSentAt use the fallback');
    t.end();
});

test('a closed last sender is not selected', async t => {
    const meta = {} as IMeta;
    const now = Date.now();
    const sessions = [
        {
            sessionId: 'closed-sender',
            status: 'closed',
            channelSentAt: new Date(now - 5_000).toISOString(),
            lastActivityAt: new Date(now - 5_000).toISOString(),
        },
        {
            sessionId: 'open-earlier',
            status: 'done',
            channelSentAt: new Date(now - 60_000).toISOString(),
            lastActivityAt: new Date(now - 60_000).toISOString(),
        },
    ];
    const ports = {
        settings: {continuationMinutes: 1440},
        agentSessionFind: async () => ({sessions}),
    };
    const found = await findOpenChatSession(ports, 'slack:demo:C3', {personaKey: 'p'}, meta);
    t.equal(found?.sessionId, 'open-earlier', 'a closed session is never revived');

    const onlyClosed = await findOpenChatSession(
        {...ports, agentSessionFind: async () => ({sessions: [sessions[0]!]})},
        'slack:demo:C3',
        {personaKey: 'p'},
        meta,
    );
    t.equal(onlyClosed, undefined, 'with no open candidate the next message opens a session');
    t.end();
});

test('an outbound send stamps the channel sender', async t => {
    const meta = {} as IMeta;
    const calls: Array<{
        params: {sessionId: string; patch: {channelKey?: string | null; channelSentAt?: string | null}};
        meta: IMeta;
    }> = [];
    await recordChannelSender(
        async (params, editMeta) => {
            calls.push({params, meta: editMeta});
        },
        'session-1',
        {platform: 'slack', account: 'demo', conversationId: 'C4'},
        meta,
    );
    t.equal(calls.length, 1, 'the session row is edited once');
    t.equal(
        calls[0]?.params.patch.channelKey,
        channelKeyOf({platform: 'slack', account: 'demo', conversationId: 'C4'}),
        'the channel key is the same one inbound uses',
    );
    t.ok(
        Number.isFinite(Date.parse(String(calls[0]?.params.patch.channelSentAt ?? ''))),
        'and the outbound timestamp is recorded',
    );

    const warnings: unknown[] = [];
    await recordChannelSender(
        async () => {
            throw new Error('db down');
        },
        'session-1',
        {platform: 'slack', account: 'demo', conversationId: 'C4'},
        meta,
        entry => warnings.push(entry),
    );
    t.equal(warnings.length, 1, 'a failed stamp warns instead of failing the reply');

    let untouched = 0;
    await recordChannelSender(
        async () => {
            untouched += 1;
        },
        undefined,
        {platform: 'slack', account: 'demo', conversationId: 'C4'},
        meta,
    );
    t.equal(untouched, 0, 'no session means nothing to stamp');
    t.end();
});
