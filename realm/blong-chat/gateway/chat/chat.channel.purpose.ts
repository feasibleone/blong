import {validation} from '@feasibleone/blong';

/**
 * `chat.channel.purpose` — set a channel's readable title, which carries the work's state
 * indicator (`@@D-1545`).
 *
 * Authenticated like every other write into a conversation: the purpose is the title a person reads
 * in Slack, so changing it is as much a write as posting into the channel (`@@D-802`). The result
 * echoes the purpose the platform was given.
 */
export default validation(
    async ({lib: {type}}) =>
        function chatChannelPurpose() {
            return {
                params: type.Object({
                    platform: type.Union([type.Literal('slack'), type.Literal('viber')]),
                    account: type.Optional(type.String()),
                    conversationId: type.String({maxLength: 64}),
                    purpose: type.String({maxLength: 250}),
                }),
                result: type.Object(
                    {
                        conversationId: type.String(),
                        purpose: type.String(),
                    },
                    {additionalProperties: true},
                ),
            };
        },
);
