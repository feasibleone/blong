/**
 * The title a Slack purpose carries: the work's state as an indicator in front of its name
 * (`@@D-1545`).
 */

import t from 'tap';

import {chatChannelTitle} from '@feasibleone/blong/chat';

t.test('every ticket and session state maps to its indicator', async t => {
    const ticketStates: Array<[string, string]> = [
        ['draft', '📝'],
        ['backlog', '🗂️'],
        ['todo', '⏳'],
        ['inProgress', '⚙️'],
        ['review', '👀'],
        ['done', '✅'],
        ['failed', '❌'],
        ['stopped', '⏹️'],
    ];
    for (const [state, indicator] of ticketStates) {
        t.equal(
            chatChannelTitle({title: 'Plan workflow', ticketState: state}),
            `${indicator} Plan workflow`,
            `${state} carries ${indicator}`,
        );
    }
    const sessionStates: Array<[string, string]> = [
        ['running', '⚙️'],
        ['awaiting', '⏸️'],
        ['suspended', '⏸️'],
        ['failed', '❌'],
        ['stopped', '⏹️'],
        ['done', '✅'],
    ];
    for (const [status, indicator] of sessionStates) {
        t.equal(
            chatChannelTitle({title: 'Plan workflow', sessionStatus: status}),
            `${indicator} Plan workflow`,
            `${status} carries ${indicator}`,
        );
    }
    t.end();
});

t.test('an active or failed session state wins over the ticket state', async t => {
    t.equal(
        chatChannelTitle({title: 'Plan workflow', ticketState: 'review', sessionStatus: 'running'}),
        '⚙️ Plan workflow',
        'a running session shows as in progress over a reviewed ticket',
    );
    t.equal(
        chatChannelTitle({title: 'Plan workflow', ticketState: 'inProgress', sessionStatus: 'awaiting'}),
        '⏸️ Plan workflow',
        'a wait for an answer wins over the ticket',
    );
    t.equal(
        chatChannelTitle({title: 'Plan workflow', ticketState: 'inProgress', sessionStatus: 'failed'}),
        '❌ Plan workflow',
        'a failed session wins over the ticket',
    );
    t.equal(
        chatChannelTitle({title: 'Plan workflow', ticketState: 'review', sessionStatus: 'done'}),
        '👀 Plan workflow',
        'a finished session does not hide the ticket waiting for review',
    );
    t.end();
});

t.test('an unknown state leaves the title unchanged, and long titles are truncated', async t => {
    t.equal(
        chatChannelTitle({title: 'Plan workflow', ticketState: 'mystery'}),
        'Plan workflow',
        'an unknown ticket state is no indicator',
    );
    t.equal(
        chatChannelTitle({title: 'Plan workflow', sessionStatus: 'mystery'}),
        'Plan workflow',
        'an unknown session state is no indicator',
    );
    const long = chatChannelTitle({title: 'x'.repeat(300), ticketState: 'draft'});
    t.equal(long.length, 250, 'the result fits the 250 character purpose limit');
    t.match(long, /^📝 xxx/, 'and keeps the indicator in front');
    t.end();
});
