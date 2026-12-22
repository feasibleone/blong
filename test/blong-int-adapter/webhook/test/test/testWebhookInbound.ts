import {handler, type IAssert} from '@feasibleone/blong';

import {webhookHookState} from '../../hookState.ts';

type StepMeta = {$meta: Record<string, unknown>};

const replyUrl = 'http://127.0.0.1:30097/hook/task?source=test';
const post = (
    url: string,
    body: unknown,
    headers: Record<string, string> = {},
    raw?: string,
): Promise<Response> =>
    fetch(url, {
        method: 'POST',
        headers: {'content-type': 'application/json', ...headers},
        body: raw ?? JSON.stringify(body),
    });

export default handler(
    ({lib: {group}}) => ({
        testWebhookInbound: ({name = 'webhook inbound'}: {name?: string} = {}) =>
            group(name)([
                async function identityReplyAndDuplicate(assert: IAssert, {}: StepMeta) {
                    webhookHookState.identity.length = 0;
                    webhookHookState.message.length = 0;
                    webhookHookState.destination.length = 0;
                    const raw = JSON.stringify({type: 'event', text: 'hello webhook'});
                    const first = await post(
                        replyUrl,
                        undefined,
                        {
                            'x-signature': 'valid-signature',
                            'x-request-id': 'req-1',
                            'x-custom': 'abc',
                        },
                        raw,
                    );
                    assert.equal(first.status, 202, 'server hook shapes the reply');
                    assert.equal(first.headers.get('x-webhook-server'), 'shaped');
                    const firstBody = (await first.json()) as {
                        ok?: boolean;
                        result?: {received?: boolean};
                    };
                    assert.equal(firstBody.ok, true);
                    assert.equal(
                        Array.isArray(firstBody.result) &&
                            (firstBody.result[0] as {received?: boolean})?.received,
                        true,
                        'reply mode exposes the destination result',
                    );
                    const identity = webhookHookState.identity[0] as Record<string, unknown>;
                    assert.equal(identity.raw, raw, 'raw body bytes are preserved');
                    assert.deepEqual(identity.params, {action: 'task'});
                    assert.deepEqual(identity.query, {source: 'test'});
                    assert.equal(
                        (identity.headers as Record<string, string>)['x-custom'],
                        'abc',
                        'headers travel to the hooks',
                    );
                    assert.equal(webhookHookState.destination.length, 1);
                    const duplicate = await post(replyUrl, {type: 'event', text: 'duplicate'}, {
                        'x-signature': 'valid-signature',
                        'x-request-id': 'req-1',
                    });
                    assert.equal(duplicate.status, 201, 'duplicate gets the configured ack');
                    assert.deepEqual(await duplicate.json(), {received: 'reply'});
                    assert.equal(
                        webhookHookState.destination.length,
                        1,
                        'duplicate request id is not dispatched again',
                    );
                    return {identity};
                },

                async function challengeConfiguredAckAndErrors(
                    assert: IAssert,
                    {identityReplyAndDuplicate}: StepMeta & {
                        identityReplyAndDuplicate: Promise<unknown>;
                    },
                ) {
                    await identityReplyAndDuplicate;
                    const challenge = await post(
                        replyUrl,
                        {type: 'url_verification', challenge: 'challenge-123'},
                        {'x-signature': 'valid-signature', 'x-request-id': 'req-challenge'},
                    );
                    assert.equal(challenge.status, 200);
                    assert.deepEqual(await challenge.json(), {challenge: 'challenge-123'});
                    assert.equal(
                        webhookHookState.destination.length,
                        1,
                        'challenge is acknowledged without dispatch',
                    );
                    const configured = await post(
                        replyUrl,
                        {type: 'event', text: 'configured ack'},
                        {
                            'x-signature': 'valid-signature',
                            'x-request-id': 'req-configured',
                            'x-ack-mode': 'configured',
                        },
                    );
                    assert.equal(configured.status, 200);
                    assert.equal(configured.headers.get('x-webhook-ack'), 'yes');
                    assert.deepEqual(await configured.json(), {ack: 'configured'});
                    assert.equal(webhookHookState.destination.length, 2);

                    const badSignature = await post(
                        replyUrl,
                        {type: 'event'},
                        {'x-signature': 'wrong', 'x-request-id': 'req-bad'},
                    );
                    assert.equal(badSignature.status, 401);
                    const badBody = (await badSignature.json()) as {
                        error?: {type?: string};
                    };
                    assert.equal(badBody.error?.type, 'test.webhook.signature');

                    const badJson = await fetch(replyUrl, {
                        method: 'POST',
                        headers: {
                            'content-type': 'application/json',
                            'x-signature': 'valid-signature',
                        },
                        body: '{not json',
                    });
                    assert.equal(badJson.status, 400);
                    const tooLarge = await fetch(replyUrl, {
                        method: 'POST',
                        headers: {
                            'content-type': 'application/json',
                            'x-signature': 'valid-signature',
                        },
                        body: JSON.stringify({type: 'event', text: 'x'.repeat(1000)}),
                    });
                    assert.equal(tooLarge.status, 413, 'body limit refuses oversized payload');
                    return {challenge: true};
                },

                async function serverModeDetachedFailure(
                    assert: IAssert,
                    {$meta, challengeConfiguredAckAndErrors}: StepMeta & {
                        challengeConfiguredAckAndErrors: Promise<unknown>;
                    },
                ) {
                    await challengeConfiguredAckAndErrors;
                    const before = webhookHookState.destination.length;
                    const failed = await post(
                        'http://127.0.0.1:30098/server',
                        {type: 'event', fail: true},
                        {'x-signature': 'valid-signature', 'x-request-id': 'req-server-fail'},
                    );
                    assert.equal(failed.status, 200, 'server mode acknowledges before dispatch');
                    assert.deepEqual(await failed.json(), {accepted: true});
                    await new Promise(resolve => setTimeout(resolve, 100));
                    assert.equal(
                        webhookHookState.destination.length,
                        before + 1,
                        'destination ran detached',
                    );
                    const normal = await post(
                        'http://127.0.0.1:30098/server',
                        {type: 'event', text: 'detached ok'},
                        {'x-signature': 'valid-signature', 'x-request-id': 'req-server-ok'},
                    );
                    assert.equal(normal.status, 200);
                    await new Promise(resolve => setTimeout(resolve, 50));
                    assert.equal(webhookHookState.destination.length, before + 2);

                    const replyFail = await post(
                        replyUrl,
                        {type: 'event', fail: true},
                        {'x-signature': 'valid-signature', 'x-request-id': 'req-reply-fail'},
                    );
                    assert.equal(replyFail.status, 500, 'reply mode reports destination failure');
                    return {$meta};
                },
            ]),

    }),
);
