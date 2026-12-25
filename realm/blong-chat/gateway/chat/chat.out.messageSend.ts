import {validation} from '@feasibleone/blong';

/**
 * `chat.out.messageSend` — the one way to speak into a chat from outside the process.
 *
 * Authenticated: it makes a bot post, which is a write into a conversation and is granted to the
 * managing capability rather than to a reader's (`@@D-802`). The route was left open in the first
 * pass, when the realm carried no users and the deployment's address was the only protection — a
 * host is not an authority, and the realm has one beside it now. The prompt is passed as `unknown`
 * rather than restated, because its shape belongs to `IChatPrompt` in `@feasibleone/blong` and a
 * second definition here would be the one that drifts.
 */
export default validation(
    async ({lib: {type}}) =>
        function chatOutMessageSend() {
            const attachment = type.Object(
                {
                    url: type.Optional(type.String()),
                    thumbnail: type.Optional(type.String()),
                    contentType: type.Optional(type.String()),
                    filename: type.Optional(type.String()),
                    title: type.Optional(type.String()),
                    details: type.Optional(
                        type.Object(
                            {
                                lat: type.Optional(type.Number()),
                                lon: type.Optional(type.Number()),
                                address: type.Optional(type.String()),
                            },
                            {additionalProperties: true},
                        ),
                    ),
                },
                {additionalProperties: true},
            );
            const option = type.Object({
                value: type.String(),
                label: type.String(),
                description: type.Optional(type.String()),
            });
            const prompt = type.Object({
                promptId: type.String(),
                kind: type.Union([
                    type.Literal('choice'),
                    type.Literal('multiChoice'),
                    type.Literal('text'),
                    type.Literal('confirm'),
                ]),
                text: type.String(),
                detail: type.Optional(type.String()),
                options: type.Optional(type.Array(option)),
                placeholder: type.Optional(type.String()),
                presentation: type.Optional(
                    type.Union([
                        type.Literal('inline'),
                        type.Literal('form'),
                        type.Literal('inlineForm'),
                    ]),
                ),
            });
            return {
                params: type.Object({
                    platform: type.Union([type.Literal('slack'), type.Literal('viber')]),
                    account: type.Optional(type.String()),
                    conversationId: type.String(),
                    text: type.Optional(type.String()),
                    attachments: type.Optional(type.Array(attachment)),
                    prompt: type.Optional(prompt),
                }),
                result: type.Object({}, {additionalProperties: true}),
            };
        },
);
