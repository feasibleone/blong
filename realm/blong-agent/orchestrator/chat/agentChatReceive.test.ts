import {test} from 'tap';

import {sessionIsOpen, takesChannelName} from './agentChatReceive.ts';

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
