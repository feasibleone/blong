import {validation} from '@feasibleone/blong';

/**
 * `agent.session.link` — record the plan a session published (`@@D-1197`).
 *
 * The plan tooling calls it after `plan draft` and `plan init`, from the session's own channel context:
 * a chat session's row has no ticket of its own, so without this the transcript a person is reading has
 * no way back to the plan or the ticket it produced. All three fields are optional and each is written
 * only when it is given — a draft has a URL and no ticket, an issue-backed plan has an issue and no
 * ticket id.
 */
export default validation(
    async ({lib: {type}}) =>
        function agentSessionLink() {
            return {
                params: type.Object({
                    sessionId: type.String({format: 'uuid'}),
                    planSlug: type.Optional(type.String({maxLength: 64})),
                    planTicketId: type.Optional(type.String({maxLength: 64})),
                    planUrl: type.Optional(type.String({maxLength: 512})),
                }),
                result: type.Object({
                    linked: type.Boolean(),
                }),
            };
        },
);
