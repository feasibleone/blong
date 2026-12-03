import {validation} from '@feasibleone/blong';

/**
 * `ticket.ticket.get` — one ticket and its details (`@@T-860`).
 *
 * The Open page is the caller: it already has the id from the list, and the answer carries the tags
 * and assignees so the page needs one call rather than three.
 */
export default validation(
    async ({lib: {type}}) =>
        function ticketTicketGet() {
            return {
                params: type.Object({ticketId: type.String()}),
                result: type.Object({
                    ticket: type.Unknown(),
                    tag: type.Array(type.Unknown()),
                    assignee: type.Array(type.Unknown()),
                }),
            };
        },
);
