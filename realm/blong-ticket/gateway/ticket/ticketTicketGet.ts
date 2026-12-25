import {validation} from '@feasibleone/blong';

/**
 * `ticket.ticket.get` — one ticket and its details (`@@T-860`).
 *
 * The Open page is the caller: it already has the id from the list, and the answer carries the tags
 * and assignees so the page needs one call rather than three.
 */
export default validation(
    async ({lib: {type, openRowOf, envelopeOf}, schema}) =>
        function ticketTicketGet() {
            return {
                params: type.Object({ticketId: type.String()}),
                result: envelopeOf('ticket', openRowOf(schema, 'ticket', 'ticket'), [
                    {object: 'tag', row: openRowOf(schema, 'ticket', 'tag'), required: true},
                    {
                        object: 'assignee',
                        row: openRowOf(schema, 'ticket', 'assignee'),
                        required: true,
                    },
                ]),
            };
        },
);
