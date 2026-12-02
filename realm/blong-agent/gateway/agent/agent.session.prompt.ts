import {validation} from '@feasibleone/blong';

/**
 * `agent.session.prompt` — send a follow-up to a session without holding the request (`@@D-1054`).
 *
 * The prompt is required and bounded; the route answers as soon as the session is marked running,
 * and the turn itself arrives on `agent.session.watch`.
 */
export default validation(
    async ({lib: {type}}) =>
        function agentSessionPrompt() {
            return {
                params: type.Object({
                    sessionId: type.String({format: 'uuid'}),
                    prompt: type.String({minLength: 1, maxLength: 8000}),
                }),
                result: type.Object({}, {additionalProperties: true}),
            };
        },
);
