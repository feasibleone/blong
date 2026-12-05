import {validation} from '@feasibleone/blong';

/**
 * `ticket.ticket.find` — the page contract the browse list and a board send (`@@T-860`).
 *
 * The model is not public, so this file is what puts the read on the gateway. `filterBy` is
 * equality on the columns the pages offer; an unknown key is simply not applied by the handler.
 */
export default validation(
    async ({lib: {type}}) =>
        function ticketTicketFind() {
            return {
                params: type.Object({
                    // The backlog: the tickets no sprint holds, which is what the browse page opens
                    // on (`@@T-884`).
                    backlog: type.Optional(type.Boolean()),
                    // The browse page's search box, a substring of title or description.
                    search: type.Optional(type.String()),
                    // The column a reader clicked, as the table sends it: one term per sort key.
                    orderBy: type.Optional(
                        type.Array(
                            type.Object({
                                field: type.Optional(type.String()),
                                dir: type.Optional(type.String()),
                            }),
                        ),
                    ),
                    paging: type.Optional(
                        type.Object({
                            pageNumber: type.Optional(type.Number()),
                            pageSize: type.Optional(type.Number()),
                        }),
                    ),
                    filterBy: type.Optional(
                        type.Object({
                            ticketTitle: type.Optional(type.String()),
                            ticketTypeId: type.Optional(type.String()),
                            stateId: type.Optional(type.String()),
                            sprintId: type.Optional(type.String()),
                            mirrorId: type.Optional(type.String()),
                            externalId: type.Optional(type.String()),
                        }),
                    ),
                }),
                result: type.Array(type.Unknown()),
            };
        },
);
