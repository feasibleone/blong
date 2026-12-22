import {createHmac} from 'node:crypto';

import {handler, type IAssert} from '@feasibleone/blong';

import {viberReceiverState} from '../../../webhook/fakeReceiver.ts';
import {viberState} from '../../viberState.ts';

type StepMeta = {$meta: Record<string, unknown>};

const failureOf = async (run: unknown): Promise<Record<string, unknown>> => {
    try {
        const result = await run;
        const value = Array.isArray(result) ? result[0] : result;
        if (value && typeof value === 'object') return value as Record<string, unknown>;
        return {};
    } catch (error) {
        const caught = Array.isArray(error) ? error[0] : error;
        return (caught ?? {}) as Record<string, unknown>;
    }
};

const sign = (raw: string, token = 'viber-token'): string =>
    createHmac('sha256', token).update(raw).digest('hex');

const postViber = (
    path: string,
    payload: Record<string, unknown>,
    options: {signature?: string} = {},
): Promise<Response> => {
    const raw = JSON.stringify(payload);
    return fetch(`http://127.0.0.1:30095${path}`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            'x-viber-content-signature': options.signature ?? sign(raw),
        },
        body: raw,
    });
};

const waitFor = async (predicate: () => boolean, timeoutMs = 2_000): Promise<boolean> => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (predicate()) return true;
        await new Promise(resolve => setTimeout(resolve, 20));
    }
    return predicate();
};

export default handler(
    ({
        lib: {group},
        handler: {
            viberMessageSend,
            viberPromptSend,
            viberPromptSettle,
        },
    }) => ({
        testViberIn: ({name = 'viber inbound and outbound'}: {name?: string} = {}) =>
            group(name)([
                async function outboundRequests(assert: IAssert, {$meta}: StepMeta) {
                    const base = process.env.VIBER_FAKE_URL ?? 'http://127.0.0.1:30096/pa/';
                    const setWebhook = viberReceiverState.calls.find(call =>
                        call.path.endsWith('/set_webhook'),
                    );
                    assert.ok(setWebhook, 'ready registered the webhook');
                    assert.deepEqual(setWebhook?.body, {
                        auth_token: 'viber-token',
                        url: 'http://public.test/chat/viber/A1/T1',
                        event_types: ['message', 'conversation_started', 'delivered', 'seen', 'failed'],
                    });
                    viberReceiverState.calls.length = 0;
                    await viberMessageSend(
                        {
                            platform: 'viber',
                            account: 'demo',
                            conversationId: 'u1',
                            text: 'hello outbound',
                        },
                        $meta,
                    );
                    const textCall = viberReceiverState.calls[0];
                    assert.equal(textCall?.path, `${new URL(base).pathname}send_message`);
                    assert.equal(textCall?.method, 'POST');
                    assert.equal(textCall?.headers['x-viber-auth-token'], 'viber-token');
                    assert.deepEqual(textCall?.body, {
                        receiver: 'u1',
                        type: 'text',
                        text: 'hello outbound',
                    });
                    await viberMessageSend(
                        {
                            platform: 'viber',
                            account: 'demo',
                            conversationId: 'u1',
                            text: 'pic',
                            attachments: [
                                {
                                    url: 'https://img.test/a.png',
                                    contentType: 'image/png',
                                    thumbnail: 'https://img.test/thumb.png',
                                },
                            ],
                        },
                        $meta,
                    );
                    const pictureCall = viberReceiverState.calls[1];
                    assert.deepEqual(pictureCall?.body, {
                        receiver: 'u1',
                        type: 'picture',
                        text: 'pic',
                        media: 'https://img.test/a.png',
                        thumbnail: 'https://img.test/thumb.png',
                    });
                    await viberMessageSend(
                        {
                            platform: 'viber',
                            account: 'demo',
                            conversationId: 'u1',
                            attachments: [{details: {lat: 1.5, lon: 2.5}}],
                        },
                        $meta,
                    );
                    const locationCall = viberReceiverState.calls[2];
                    assert.deepEqual(locationCall?.body, {
                        receiver: 'u1',
                        type: 'location',
                        location: {lat: 1.5, lon: 2.5},
                    });
                    const missingAccount = await failureOf(
                        viberMessageSend(
                            {platform: 'viber', account: 'missing', conversationId: 'u1', text: 'x'},
                            $meta,
                        ),
                    );
                    assert.equal(missingAccount.type, 'viber.accountMissing');
                    const refused = await failureOf(
                        viberMessageSend(
                            {platform: 'viber', account: 'demo', conversationId: 'refuse', text: 'x'},
                            $meta,
                        ),
                    );
                    assert.equal(refused.type, 'viber.refused');
                    return {textCall, pictureCall, locationCall};
                },

                async function promptRequests(
                    assert: IAssert,
                    {$meta, outboundRequests}: StepMeta & {outboundRequests: Promise<unknown>},
                ) {
                    await outboundRequests;
                    const base = process.env.VIBER_FAKE_URL ?? 'http://127.0.0.1:30096/pa/';
                    const before = viberReceiverState.calls.length;
                    await viberPromptSend(
                        {
                            platform: 'viber',
                            account: 'demo',
                            conversationId: 'u1',
                            prompt: {
                                promptId: 'p1',
                                kind: 'choice',
                                text: 'Pick one',
                                options: [
                                    {label: 'Alpha', value: 'a'},
                                    {label: 'Beta', value: 'b'},
                                ],
                            },
                        },
                        $meta,
                    );
                    const choice = viberReceiverState.calls[before]?.body as {
                        keyboard?: {Buttons: Array<{ActionBody: string; Text: string}>};
                    };
                    assert.deepEqual(
                        choice?.keyboard?.Buttons.map(button => button.ActionBody),
                        ['chatPrompt:p1:a', 'chatPrompt:p1:b'],
                    );
                    await viberPromptSend(
                        {
                            platform: 'viber',
                            account: 'demo',
                            conversationId: 'u1',
                            prompt: {promptId: 'p2', kind: 'confirm', text: 'Sure?'},
                        },
                        $meta,
                    );
                    const confirm = viberReceiverState.calls[before + 1]?.body as {
                        keyboard?: {Buttons: Array<{Text: string}>};
                    };
                    assert.deepEqual(
                        confirm?.keyboard?.Buttons.map(button => button.Text),
                        ['Yes', 'No'],
                    );
                    await viberPromptSend(
                        {
                            platform: 'viber',
                            account: 'demo',
                            conversationId: 'u1',
                            prompt: {promptId: 'p3', kind: 'text', text: 'Name?'},
                        },
                        $meta,
                    );
                    const freeText = viberReceiverState.calls[before + 2]?.body as Record<string, unknown>;
                    assert.equal(freeText?.keyboard, undefined);
                    const unsupported = await failureOf(
                        viberPromptSend(
                            {
                                platform: 'viber',
                                account: 'demo',
                                conversationId: 'u1',
                                prompt: {
                                    promptId: 'p4',
                                    kind: 'multiChoice',
                                    text: 'Many?',
                                    options: [{label: 'A', value: 'a'}],
                                },
                            },
                            $meta,
                        ),
                    );
                    assert.equal(unsupported.type, 'viber.controlUnsupported');
                    const missingAccount = await failureOf(
                        viberPromptSend(
                            {
                                platform: 'viber',
                                account: 'missing',
                                conversationId: 'u1',
                                prompt: {promptId: 'p5', kind: 'text', text: 'x'},
                            },
                            $meta,
                        ),
                    );
                    assert.equal(missingAccount.type, 'viber.accountMissing');
                    const settleBefore = viberReceiverState.calls.length;
                    await viberPromptSettle(
                        {
                            platform: 'viber',
                            account: 'demo',
                            conversationId: 'u1',
                            messageId: '42',
                            prompt: {promptId: 'p1', kind: 'choice', text: 'Pick one'},
                            answer: {sender: {name: 'Alice'}},
                            answerText: 'Alpha',
                        } as never,
                        $meta,
                    );
                    const settled = viberReceiverState.calls[settleBefore];
                    assert.equal(settled?.path, `${new URL(base).pathname}edit_message`);
                    assert.equal((settled?.body as {message_token?: number})?.message_token, 42);
                    assert.match(
                        String((settled?.body as {text?: string})?.text),
                        /Pick one — Alice answered: Alpha/,
                    );
                    const unknownMessage = await failureOf(
                        viberPromptSettle(
                            {
                                platform: 'viber',
                                account: 'demo',
                                conversationId: 'u1',
                                prompt: {promptId: 'p1', kind: 'choice', text: 'Pick one'},
                                answer: {sender: {name: 'Alice'}},
                                answerText: 'Alpha',
                            } as never,
                            $meta,
                        ),
                    );
                    assert.equal(unknownMessage.type, 'viber.messageUnknown');
                    const missingSettleAccount = await failureOf(
                        viberPromptSettle(
                            {
                                platform: 'viber',
                                account: 'missing',
                                conversationId: 'u1',
                                messageId: '42',
                                prompt: {promptId: 'p1', kind: 'choice', text: 'Pick one'},
                                answer: {sender: {name: 'Alice'}},
                                answerText: 'Alpha',
                            } as never,
                            $meta,
                        ),
                    );
                    assert.equal(missingSettleAccount.type, 'viber.accountMissing');
                    return {choice, confirm, freeText, settled};
                },

                async function inboundMessages(
                    assert: IAssert,
                    {promptRequests}: StepMeta & {promptRequests: Promise<unknown>},
                ) {
                    await promptRequests;
                    viberState.received.length = 0;
                    const path = '/chat/viber/A1/T1';
                    const textResponse = await postViber(path, {
                        event: 'message',
                        message_token: 501,
                        timestamp: 1700000000,
                        sender: {id: 'u1', name: 'Alice'},
                        message: {type: 'text', text: 'hello viber'},
                    });
                    assert.equal(textResponse.status, 200);
                    assert.deepEqual(await textResponse.json(), {status: 0});
                    assert.ok(
                        await waitFor(() => viberState.received.length === 1),
                        'text message dispatched',
                    );
                    const text = viberState.received[0] as Record<string, unknown>;
                    assert.equal(text.platform, 'viber');
                    assert.equal(text.kind, 'message');
                    assert.equal(text.type, 'text');
                    assert.equal(text.text, 'hello viber');
                    assert.equal(text.conversationId, 'u1');
                    assert.equal(text.messageId, '501');
                    assert.equal(text.account, 'demo');
                    assert.equal(text.appId, 'A1');
                    assert.equal(text.clientId, 'T1');

                    const duplicate = await postViber(path, {
                        event: 'message',
                        message_token: 501,
                        sender: {id: 'u1', name: 'Alice'},
                        message: {type: 'text', text: 'duplicate'},
                    });
                    assert.equal(duplicate.status, 200);
                    await new Promise(resolve => setTimeout(resolve, 80));
                    assert.equal(viberState.received.length, 1, 'duplicate token ignored');

                    const started = await postViber(path, {
                        event: 'conversation_started',
                        message_token: 502,
                        timestamp: 1700000001,
                        sender: {id: 'u2', name: 'Bob'},
                        message: {type: 'text', text: 'start'},
                    });
                    assert.equal(started.status, 200);
                    assert.ok(
                        await waitFor(() => viberState.received.length === 2),
                        'conversation_started dispatched',
                    );
                    const startedEvent = viberState.received[1] as Record<string, unknown>;
                    assert.equal(startedEvent.kind, 'event');
                    assert.equal(startedEvent.type, 'text');
                    assert.equal(startedEvent.text, 'start');

                    await postViber(path, {
                        event: 'message',
                        message_token: 503,
                        sender: {id: 'u1', name: 'Alice'},
                        message: {type: 'picture', media: 'https://img.test/pic.png', file_name: 'pic.png'},
                    });
                    assert.ok(
                        await waitFor(() => viberState.received.length === 3),
                        'picture dispatched',
                    );
                    const picture = viberState.received[2] as {
                        type?: string;
                        attachments?: Array<{url?: string; filename?: string}>;
                    };
                    assert.equal(picture.type, 'image');
                    assert.equal(picture.attachments?.[0]?.url, 'https://img.test/pic.png');

                    await postViber(path, {
                        event: 'message',
                        message_token: 504,
                        sender: {id: 'u1', name: 'Alice'},
                        message: {type: 'location', location: {lat: 1.5, lon: 2.5}},
                    });
                    assert.ok(
                        await waitFor(() => viberState.received.length === 4),
                        'location dispatched',
                    );
                    const location = viberState.received[3] as {
                        type?: string;
                        attachments?: Array<{details?: {lat?: number; lon?: number}}>;
                    };
                    assert.equal(location.type, 'location');
                    assert.deepEqual(location.attachments?.[0]?.details, {lat: 1.5, lon: 2.5});

                    await postViber(path, {
                        event: 'delivered',
                        message_token: 505,
                        message: {type: 'text', text: 'ignored'},
                    });
                    await postViber(path, {
                        event: 'message',
                        message_token: 506,
                        silent: true,
                        message: {type: 'text', text: 'silent'},
                    });
                    await new Promise(resolve => setTimeout(resolve, 80));
                    assert.equal(
                        viberState.received.length,
                        4,
                        'delivery and silent events are acknowledged without dispatch',
                    );

                    await postViber(path, {
                        event: 'message',
                        message_token: 507,
                        sender: {id: 'u1', name: 'Alice'},
                        message: {type: 'text', text: 'chatPrompt:p1:yes'},
                    });
                    assert.ok(
                        await waitFor(() => viberState.received.length === 5),
                        'button answer dispatched',
                    );
                    const answer = viberState.received[4] as {
                        kind?: string;
                        answer?: {promptId?: string; value?: string};
                    };
                    assert.equal(answer.kind, 'answer');
                    assert.deepEqual(answer.answer, {promptId: 'p1', value: 'yes'});
                    return {text, answer};
                },

                async function inboundErrors(
                    assert: IAssert,
                    {inboundMessages}: StepMeta & {inboundMessages: Promise<unknown>},
                ) {
                    await inboundMessages;
                    const before = viberState.received.length;
                    const badSignature = await postViber(
                        '/chat/viber/A1/T1',
                        {
                            event: 'message',
                            message_token: 601,
                            sender: {id: 'u1'},
                            message: {type: 'text', text: 'bad'},
                        },
                        {signature: 'not-a-signature'},
                    );
                    assert.equal(badSignature.status, 401);
                    const signatureBody = (await badSignature.json()) as {
                        error?: {type?: string};
                    };
                    assert.equal(signatureBody.error?.type, 'viber.signatureInvalid');
                    const unknownAccount = await postViber('/chat/viber/NO/NONE', {
                        event: 'message',
                        message_token: 602,
                    });
                    assert.equal(unknownAccount.status, 404);
                    const accountBody = (await unknownAccount.json()) as {
                        error?: {type?: string};
                    };
                    assert.equal(accountBody.error?.type, 'viber.requestAccountMissing');
                    const badJson = await fetch('http://127.0.0.1:30095/chat/viber/A1/T1', {
                        method: 'POST',
                        headers: {
                            'content-type': 'application/json',
                            'x-viber-content-signature': 'whatever',
                        },
                        body: '{bad json',
                    });
                    assert.equal(badJson.status, 400);
                    await new Promise(resolve => setTimeout(resolve, 50));
                    assert.equal(viberState.received.length, before);
                    return {verified: true};
                },
            ]),

    }),
);
