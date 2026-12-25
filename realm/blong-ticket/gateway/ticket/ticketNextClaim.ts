import {validation} from '@feasibleone/blong';

/**
 * `ticket.next.claim` — the filter a worker polls with (`@@T-864`).
 *
 * `workerId` and the lease are the caller's; the filter narrows what it may take. An empty answer is
 * a normal one — nothing is free — so `ticket` is optional in the result.
 */
export default validation(
    async ({lib: {type, openRowOf}, schema}) =>
        function ticketNextClaim() {
            return {
                params: type.Object({
                    workerId: type.String(),
                    leaseMs: type.Optional(type.Number()),
                    ticketTypeId: type.Optional(type.String()),
                    tagName: type.Optional(type.String()),
                    tagNames: type.Optional(type.Array(type.String())),
                    hostTag: type.Optional(type.String()),
                    hostTagPrefix: type.Optional(type.String()),
                    assigneeKey: type.Optional(type.String()),
                }),
                result: type.Object({
                    ticket: type.Optional(openRowOf(schema, 'ticket', 'ticket')),
                }),
            };
        },
);
