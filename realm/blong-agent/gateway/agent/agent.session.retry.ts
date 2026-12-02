import {validation} from '@feasibleone/blong';

/**
 * `agent.session.retry` — try a failed session's last turn again (`@@T-854`).
 *
 * Only a failed session may be retried; anything else is refused by the orchestrator with a 409. The
 * prompt is not passed: the one the run was last asked with is in the session's own trace, and asking
 * the caller to repeat it is how a retry becomes a second, different prompt.
 */
export default validation(
    async ({lib: {type}}) =>
        function agentSessionRetry() {
            return {
                params: type.Object({
                    sessionId: type.String({format: 'uuid'}),
                    workerId: type.Optional(type.String({maxLength: 128})),
                }),
                result: type.Object({}, {additionalProperties: true}),
            };
        },
);
