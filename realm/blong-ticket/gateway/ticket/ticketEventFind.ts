import {validation} from '@feasibleone/blong';

/**
 * `ticket.event.find` — a ticket's history, in pages (`@@T-861`).
 *
 * `after` is the last event id a reader has, so the next page is the rows that follow it rather than
 * an offset that shifts when a comment arrives.
 */
export default validation(
    async ({lib: {type, openRowOf}, schema}) =>
        function ticketEventFind() {
            return {
                params: type.Object({
                    ticketId: type.String(),
                    after: type.Optional(type.String()),
                    limit: type.Optional(type.Number()),
                }),
                result: type.Object({
                    events: type.Array(openRowOf(schema, 'ticket', 'event')),
                }),
            };
        },
);
