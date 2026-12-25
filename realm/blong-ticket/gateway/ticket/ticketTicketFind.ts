import {type TSchema, validation} from '@feasibleone/blong';

/**
 * `ticket.ticket.find` — the page contract the browse list and a board send (`@@T-860`).
 *
 * The model is not public, so this file is what puts the read on the gateway. `filterBy` is
 * equality on the columns the pages offer; an unknown key is simply not applied by the handler.
 */
export default validation(
    async ({lib: {type, tableOf, openRowOf, listParamsOf}, schema}) =>
        function ticketTicketFind() {
            const ticketTable = tableOf(schema, 'ticket', 'ticket');
            const listing = listParamsOf(ticketTable);
            const properties = listing.properties as Record<string, TSchema>;
            // The backlog: the tickets no sprint holds, which is what the browse page opens
            // on (`@@T-884`).
            properties.backlog = type.Optional(type.Boolean());
            if (ticketTable) {
                const filterBy = properties.filterBy as {properties?: Record<string, TSchema>};
                filterBy.properties = {
                    ...(filterBy.properties ?? {}),
                    assigneeKey: type.Optional(type.String()),
                };
            }
            return {
                params: listing,
                result: type.Array(openRowOf(schema, 'ticket', 'ticket')),
            };
        },
);
