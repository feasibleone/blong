import {validation} from '@feasibleone/blong';

/**
 * `agent.session.start` — open a session from a person's own prompt (`@@D-1054`).
 *
 * The New page calls it, and the ticket-initiated flow will too, with the issue in `ticketId` and
 * `ticketTitle`. The prompt is required: a session with nothing to work on is a row that would sit
 * in `running` forever, so the schema refuses it at the edge.
 */
export default validation(
    async ({lib: {type}}) =>
        function agentSessionStart() {
            return {
                params: type.Object({
                    prompt: type.String({minLength: 1, maxLength: 8000}),
                    ticketId: type.Optional(type.String({maxLength: 64})),
                    ticketTitle: type.Optional(type.String({maxLength: 255})),
                    personaId: type.Optional(type.String({format: 'uuid'})),
                    engineAdapter: type.Optional(type.String({maxLength: 64})),
                    engineAccount: type.Optional(type.String({maxLength: 64})),
                    engineMode: type.Optional(
                        type.Union([type.Literal('step'), type.Literal('native')]),
                    ),
                }),
                result: type.Object({}, {additionalProperties: true}),
            };
        },
);
