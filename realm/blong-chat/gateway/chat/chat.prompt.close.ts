import {validation} from '@feasibleone/blong';

/**
 * `chat.prompt.close` — take a question back.
 *
 * The verb exists for a caller that asked and then moved on: the question outlives its asker by
 * days, so a session that has been resumed by something else withdraws it rather than letting a
 * person answer a card nobody reads (`@@D-1142`). `closed: false` answers a question that was
 * already answered or already timed out — the caller withdrew something that no longer exists, which
 * is not an error.
 *
 * Authenticated like the ask it undoes: closing a question is writing to the conversation that holds
 * it, so it answers to the same authority as posting one (`@@D-802`).
 */
export default validation(
    async ({lib: {type}}) =>
        function chatPromptClose() {
            return {
                params: type.Object({
                    promptId: type.String({maxLength: 64}),
                    notice: type.Optional(type.String({maxLength: 500})),
                }),
                result: type.Object({
                    closed: type.Boolean(),
                    messageId: type.Optional(type.String()),
                }),
            };
        },
);
