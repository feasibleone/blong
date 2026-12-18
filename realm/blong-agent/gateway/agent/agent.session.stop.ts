import {validation} from '@feasibleone/blong';

/**
 * `agent.session.stop` — stop a session that is working or waiting on a person.
 *
 * The route answers when the live run has been asked to stop (and waited for, when it lets go
 * quickly); the row's own status and the feed carry the end.
 */
export default validation(
    async ({lib: {type}}) =>
        function agentSessionStop() {
            return {
                params: type.Object({
                    sessionId: type.String({format: 'uuid'}),
                    reason: type.Optional(type.String({maxLength: 200})),
                }),
                result: type.Object({}, {additionalProperties: true}),
            };
        },
);
