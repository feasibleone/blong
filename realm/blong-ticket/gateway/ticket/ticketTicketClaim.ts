import {validation} from '@feasibleone/blong';

/**
 * `ticket.ticket.claim` — take one named ticket (`@@T-864`).
 *
 * The lease duration is optional; the adapter's default applies when the caller names none.
 */
export default validation(
    async ({lib: {type}}) =>
        function ticketTicketClaim() {
            return {
                params: type.Object({
                    ticketId: type.String(),
                    workerId: type.String(),
                    leaseMs: type.Optional(type.Number()),
                }),
                result: type.Object({ticket: type.Unknown()}),
            };
        },
);
