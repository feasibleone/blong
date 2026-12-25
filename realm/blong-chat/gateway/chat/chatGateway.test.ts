import t from 'tap';

import {
    checkSchema,
    validationLib,
    type TSchema,
} from '@feasibleone/blong-gogo/validationKit.ts';
import chatOutMessageSend from './chat.out.messageSend.ts';
import chatPromptFind from './chat.prompt.find.ts';

async function load(definition: unknown) {
    const fn = await (
        definition as (ctx: {lib: typeof validationLib}) => Promise<
            () => {params: TSchema; result: TSchema}
        >
    )({lib: validationLib});
    return fn();
}

const check = checkSchema;

const prompt = {
    promptId: 'p1',
    kind: 'choice',
    text: 'Which one?',
    detail: 'Reasoning',
    options: [{value: 'a', label: 'A'}, {value: 'b', label: 'B', description: 'Bee'}],
    presentation: 'inlineForm',
};

t.test('chat.out.messageSend validates the chat contract', async t => {
    const {params, result} = await load(chatOutMessageSend);
    t.ok(
        check(params, {
            platform: 'slack',
            conversationId: 'C1',
            text: 'Hello',
            attachments: [
                {
                    url: 'https://example.test/a.png',
                    contentType: 'image/png',
                    filename: 'a.png',
                    details: {lat: 1.5, lon: 2.5, extra: true},
                },
            ],
            prompt,
        }),
        'valid prompt/attachment payload passes',
    );
    t.notOk(check(params, {platform: 'teams', conversationId: 'C1'}), 'unknown platform refused');
    t.notOk(check(params, {platform: 'slack', conversationId: 'C1', prompt: {promptId: 'p'}}), 'incomplete prompt refused');
    t.notOk(check(params, {platform: 'slack', conversationId: 'C1', attachments: 'x'}), 'bad attachments refused');
    t.ok(check(result, {messageId: 'm1', extra: true}), 'platform reply stays open');
    t.end();
});

t.test('chat.prompt.find types parked prompts', async t => {
    const {params, result} = await load(chatPromptFind);
    t.ok(check(params, {}), 'empty params pass');
    t.ok(
        check(result, {
            prompts: [{platform: 'viber', conversationId: 'c1', prompt}],
        }),
        'parked prompt passes',
    );
    t.notOk(
        check(result, {prompts: [{platform: 'slack', conversationId: 'c1', prompt: {text: 7}}]}),
        'bad prompt refused',
    );
    t.notOk(
        check(result, {prompts: [{conversationId: 'c1', prompt}]}),
        'missing platform refused',
    );
    t.end();
});
