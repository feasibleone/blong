import {test} from 'tap';

import {slackChannelInfoRequest} from './slack/slackChannelInfoRequestSend.ts';

/**
 * The body Slack will read for a channel's name (`@@D-1253`).
 *
 * `conversations.info` answers `ok: false, error: 'invalid_arguments'` to a JSON body — measured
 * against the live API: the same request sent as `application/x-www-form-urlencoded` answers the
 * channel. The refusal reads like a bad channel id, so the body is the thing a test has to pin: a
 * later tidy-up that made this call look like its neighbours broke the name lookup once already.
 */
test('channel info posts a form, because Slack refuses its JSON body', async t => {
    const params = {account: 'blong-bot', conversationId: 'C0CS413NHM4'};
    const request = slackChannelInfoRequest('xoxb-test', params, new URL('https://slack.com/api/'));
    t.equal(request.path, 'conversations.info', 'the call is the one that names a conversation');
    t.equal(
        String(request.url),
        'https://slack.com/api/conversations.info',
        'at the address the account names',
    );
    t.same(request.form, {channel: params.conversationId}, 'the channel travels as a form field');
    t.equal((request as {json?: unknown}).json, undefined, 'and never as a JSON body');
    t.notMatch(
        JSON.stringify(request.headers ?? {}),
        /application\/json/,
        'with no content type that would say otherwise',
    );
    t.end();
});
