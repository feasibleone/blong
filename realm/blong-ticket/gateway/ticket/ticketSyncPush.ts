import {validation} from '@feasibleone/blong';

/**
 * `ticket.sync.push` — the ticket whose mirror is brought up to date (`@@T-872`).
 *
 * The outcome is an answer rather than an error: `pushed` says whether the mirror moved, and
 * `reason` names why it did not.
 */
export default validation(
    async ({lib: {type, openRowOf}, schema}) =>
        function ticketSyncPush() {
            return {
                params: type.Object({ticketId: type.String()}),
                result: type.Object({
                    ticket: type.Optional(openRowOf(schema, 'ticket', 'ticket')),
                    pushed: type.Boolean(),
                    reason: type.Optional(type.String()),
                }),
            };
        },
);
