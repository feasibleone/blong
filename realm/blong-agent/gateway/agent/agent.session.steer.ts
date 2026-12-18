import {validation} from '@feasibleone/blong';

/**
 * `agent.session.steer` — send a prompt into a session that is already working.
 *
 * `immediate` redirects the current turn; `enqueue` waits for the next one. The route answers as
 * soon as the run's live control takes the prompt.
 */
export default validation(
    async ({lib: {type}}) =>
        function agentSessionSteer() {
            return {
                params: type.Object({
                    sessionId: type.String({format: 'uuid'}),
                    prompt: type.String({minLength: 1, maxLength: 8000}),
                    mode: type.Optional(
                        type.Union([type.Literal('immediate'), type.Literal('enqueue')]),
                    ),
                }),
                result: type.Object({}, {additionalProperties: true}),
            };
        },
);
