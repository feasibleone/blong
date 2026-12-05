import {validation} from '@feasibleone/blong';

/**
 * `ticket.ticket.remove` — what a delete may send (`@@D-1098`).
 *
 * The browse page's Delete button calls this with the selected row's `ticketId`,
 * and a mirror delivery reaches the same handler internally. A route has to be
 * declared here for the gateway to know the method at all: an undeclared method
 * gets no route, so the page's encrypted call is refused as
 * `gateway.mleUndecoded` before any handler sees it (`@@F-903`).
 *
 * `removed: false` is the answer for an id that is already gone, so a delete that
 * two deliveries raced over is not an error.
 */
export default validation(
    async ({lib: {type}}) =>
        function ticketTicketRemove() {
            return {
                params: type.Object({
                    ticketId: type.String(),
                }),
                result: type.Object({
                    removed: type.Boolean(),
                }),
            };
        },
);
