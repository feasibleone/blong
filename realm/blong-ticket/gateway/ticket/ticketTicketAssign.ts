import {validation} from '@feasibleone/blong';

/**
 * `ticket.ticket.assign` — put a GitHub login on the ticket as an assignee (`@@D-1356`).
 */
export default validation(
    async ({lib: {type, openRowOf}, schema}) =>
        function ticketTicketAssign() {
            return {
                params: type.Object({
                    ticketId: type.String(),
                    githubLogin: type.String(),
                }),
                result: type.Object({
                    assignee: type.Array(openRowOf(schema, 'ticket', 'assignee')),
                }),
            };
        },
);
