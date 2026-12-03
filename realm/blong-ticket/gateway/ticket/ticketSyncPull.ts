import {validation} from '@feasibleone/blong';

/**
 * `ticket.sync.pull` — one issue, or every mirrored ticket (`@@T-874`).
 *
 * The counts are the answer: how many tickets were read, how many fields the merge moved, and how
 * many conflicts were left as events for a person to read.
 */
export default validation(
    async ({lib: {type}}) =>
        function ticketSyncPull() {
            return {
                params: type.Object({ticketId: type.Optional(type.String())}),
                result: type.Object({
                    pulled: type.Number(),
                    merged: type.Number(),
                    conflicts: type.Number(),
                    // The comments the mirror held and this ticket did not: half of a real
                    // conversation arrives this way rather than through the issue's own fields.
                    comments: type.Optional(type.Number()),
                }),
            };
        },
);
