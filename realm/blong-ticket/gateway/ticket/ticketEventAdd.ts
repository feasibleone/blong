import {validation} from '@feasibleone/blong';

/**
 * `ticket.event.add` — one row of a ticket's history (`@@T-861`).
 *
 * `eventText` is markdown and is stored exactly as sent; `assetJSON` names a `blong-blob` asset or
 * an external URL. A comment written by a person and one written by an agent are the same call.
 */
export default validation(
    async ({lib: {type, openRowOf}, schema}) =>
        function ticketEventAdd() {
            return {
                params: type.Object({
                    ticketId: type.String(),
                    eventKind: type.String(),
                    eventText: type.Optional(type.String()),
                    assetJSON: type.Optional(type.String()),
                }),
                result: type.Object({event: openRowOf(schema, 'ticket', 'event')}),
            };
        },
);
