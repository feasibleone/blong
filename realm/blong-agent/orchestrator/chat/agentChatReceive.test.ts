import type {IMeta} from '@feasibleone/blong';
import {test} from 'tap';

import {channelKeyOf, recordChannelSender} from '../../source/channelSender.ts';
import {
    findOpenChatSession,
    openOrCreateSession,
    sessionIsOpen,
    takesChannelName,
} from './agentChatReceive.ts';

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

const inboundOf = (conversationId = 'C-workspace') =>
    ({
        kind: 'message',
        platform: 'slack',
        account: 'demo',
        conversationId,
        text: 'hello',
    }) as never;

test('a chat session takes a remote workspace from its engine account', async t => {
    const added: Array<Record<string, unknown>> = [];
    let checks = 0;
    let prepares = 0;
    const opened = await openOrCreateSession(
        {
            port: {} as never,
            settings: {engineAdapter: 'engine'},
            agentSessionAdd: async (params: Record<string, unknown>) => {
                added.push(params as Record<string, unknown>);
                return {session: params as Record<string, unknown>};
            },
            agentSessionEdit: async () => ({}),
            agentSessionFind: async () => ({sessions: []}),
            agentCheckpointAdd: async () => ({}),
            agentCheckpointLastGet: async () => ({}),
            workspaceRepoPrepare: async () => {
                prepares += 1;
                return {workspacePath: '/local/should-not-be-used'};
            },
            engineAccountCheck: async () => {
                checks += 1;
                return {mode: 'native', workspaceRoot: '/tmp/byok/repo/'};
            },
        } as never,
        inboundOf(),
        {personaKey: 'plan', workspaceMode: 'none'} as never,
        'slack:demo:C-workspace',
        undefined,
        {} as never,
        {engineAccount: 'byok'},
    );
    t.equal(opened.created, true, 'a new session is opened');
    t.equal(checks, 1, 'the engine account is checked once');
    t.equal(prepares, 0, 'a remote workspace is not prepared on this host');
    t.equal(added[0]?.['workspacePath'], '/tmp/byok/repo', 'the account root is the workspace');
    t.equal(added[0]?.['workspaceKind'], 'remote', 'and it is recorded as remote');
    t.equal(added[0]?.['engineMode'], 'native', 'the fetched mode becomes the session mode');
    t.end();
});

test('a local persona prepares its workspace under the new session id', async t => {
    const added: Array<Record<string, unknown>> = [];
    const preparedFor: Array<Record<string, unknown>> = [];
    let checks = 0;
    const opened = await openOrCreateSession(
        {
            port: {} as never,
            settings: {engineAdapter: 'engine'},
            agentSessionAdd: async (params: Record<string, unknown>) => {
                added.push(params as Record<string, unknown>);
                return {session: params as Record<string, unknown>};
            },
            agentSessionEdit: async () => ({}),
            agentSessionFind: async () => ({sessions: []}),
            agentCheckpointAdd: async () => ({}),
            agentCheckpointLastGet: async () => ({}),
            workspaceRepoPrepare: async (params: Record<string, unknown>) => {
                preparedFor.push(params);
                return {
                    workspacePath: `/workspaces/${String(params['ticketId'])}`,
                    baseCommit: 'abc123',
                };
            },
            engineAccountCheck: async () => {
                checks += 1;
                return {mode: 'step'};
            },
        } as never,
        inboundOf('C-local'),
        {personaKey: 'coder', workspaceMode: 'claim'} as never,
        'slack:demo:C-local',
        undefined,
        {} as never,
        {engineAccount: 'local'},
    );
    t.equal(opened.created, true);
    t.equal(checks, 1, 'the account is still checked once');
    t.equal(preparedFor.length, 1, 'the local workspace adapter is asked');
    t.equal(
        preparedFor[0]?.['ticketId'],
        added[0]?.['sessionId'],
        'the safe session id names the prepared directory',
    );
    t.equal(added[0]?.['workspaceKind'], 'local', 'recorded as local');
    t.equal(added[0]?.['baseCommit'], 'abc123', 'with its base commit');
    t.equal(added[0]?.['engineMode'], 'step', 'and the fetched mode');
    t.end();
});

test('the question fallback channel is never stamped as a session channel', async t => {
    const meta = {} as IMeta;
    const calls: unknown[] = [];
    const edit = async (params: unknown) => {
        calls.push(params);
    };
    const fallback = {platform: 'slack', account: 'demo', conversationId: 'C-ask'};
    await recordChannelSender(
        edit,
        'session-1',
        {platform: 'slack', account: 'demo', conversationId: 'C-ask'},
        meta,
        undefined,
        fallback,
    );
    t.equal(calls.length, 0, 'an address matching the fallback is skipped');
    await recordChannelSender(
        edit,
        'session-1',
        {platform: 'slack', account: 'other', conversationId: 'C-ask'},
        meta,
        undefined,
        fallback,
    );
    t.equal(calls.length, 1, 'a fallback naming an account only skips that account');
    await recordChannelSender(
        edit,
        'session-1',
        {platform: 'viber', account: 'demo', conversationId: 'C-ask'},
        meta,
        undefined,
        fallback,
    );
    t.equal(calls.length, 2, 'and only the fallback platform');
    t.end();
});

test('an inbound message in the fallback channel continues only an ad-hoc chat session', async t => {
    const meta = {} as IMeta;
    const now = Date.now();
    const sessions = [
        {
            sessionId: 'ticket-session',
            source: 'ticket',
            status: 'done',
            lastActivityAt: new Date(now - 30_000).toISOString(),
            channelSentAt: new Date(now - 5_000).toISOString(),
        },
        {
            sessionId: 'chat-session',
            source: 'chat',
            status: 'done',
            lastActivityAt: new Date(now - 60_000).toISOString(),
            channelSentAt: new Date(now - 60_000).toISOString(),
        },
    ];
    const ports = {
        settings: {
            continuationMinutes: 1440,
            questionFallback: {platform: 'slack', conversationId: 'C-ask'},
        },
        agentSessionFind: async () => ({sessions}),
    };
    const fallback = await findOpenChatSession(
        ports,
        channelKeyOf({platform: 'slack', conversationId: 'C-ask'}),
        {personaKey: 'planner'},
        meta,
    );
    t.equal(fallback?.sessionId, 'chat-session', 'the legacy ticket row cannot capture the fallback');

    const ticketOnly = await findOpenChatSession(
        {...ports, agentSessionFind: async () => ({sessions: [sessions[0]!]})},
        channelKeyOf({platform: 'slack', conversationId: 'C-ask'}),
        {personaKey: 'planner'},
        meta,
    );
    t.equal(ticketOnly, undefined, 'with only a ticket row the fallback opens a chat session');

    const workChannel = await findOpenChatSession(
        ports,
        channelKeyOf({platform: 'slack', account: 'demo', conversationId: 'C-work'}),
        {personaKey: 'planner'},
        meta,
    );
    t.equal(workChannel?.sessionId, 'ticket-session', 'a work channel still routes to its ticket');
    t.end();
});
