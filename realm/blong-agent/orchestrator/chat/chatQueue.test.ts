import {test} from 'tap';

import {chatQueueTurnJSON, chatQueueTurnOf} from './chatQueue.ts';

test('a queued chat turn round-trips through externalJSON', t => {
    const turn = {
        personaKey: 'planner',
        personaId: 'persona-1',
        sessionId: 'session-1',
        senderName: 'Ada',
        channel: {
            platform: 'slack',
            account: 'demo',
            conversationId: 'C1',
            channelName: 'plan-the-work',
            bindingKind: 'workflow',
            bindingKey: 'plan',
            bindingParams: '{"persona":"planner"}',
        },
    };
    t.same(chatQueueTurnOf(chatQueueTurnJSON(turn)), turn);
    t.end();
});

test('a malformed or incomplete queue payload is refused', t => {
    t.equal(chatQueueTurnOf('not json'), undefined);
    t.equal(chatQueueTurnOf(JSON.stringify({chat: {}})), undefined);
    t.equal(
        chatQueueTurnOf(
            JSON.stringify({chat: {channel: {platform: 'slack'}}}),
        ),
        undefined,
        'a channel needs its conversation id',
    );
    t.end();
});
