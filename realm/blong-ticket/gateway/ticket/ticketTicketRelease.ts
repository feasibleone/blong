import {validation} from '@feasibleone/blong';

/**
 * `ticket.ticket.release` — finish or hand back a claimed ticket (`@@T-865`).
 *
 * `summary` is the session's last word and becomes a comment event; `ticketStatus` names the state
 * the release moves to and defaults to `done`.
 */
export default validation(
    async ({lib: {type, openRowOf}, schema}) =>
        function ticketTicketRelease() {
            return {
                params: type.Object({
                    ticketId: type.String(),
                    workerId: type.String(),
                    ticketStatus: type.Optional(
                        type.Union([
                            type.Literal('todo'),
                            type.Literal('done'),
                            type.Literal('failed'),
                        ]),
                    ),
                    summary: type.Optional(type.String()),
                    githubLogin: type.Optional(type.String()),
                }),
                result: type.Object({ticket: openRowOf(schema, 'ticket', 'ticket')}),
            };
        },
);
