import {validation} from '@feasibleone/blong';

/**
 * `agent.session.find` — the sessions a caller can list, with what they add up to (`T-792`).
 *
 * Two callers share the route (`@@D-1054`): the worker and the tests page by `updatedAt` with
 * `before`/`limit`, and the model's browse table sends `paging`, `orderBy`, `filterBy` and `search`,
 * which a paged answer complements with `pagination.recordsTotal`.
 */
export default validation(
    async ({lib: {type}}) =>
        function agentSessionFind() {
            return {
                params: type.Object({
                    ticketId: type.Optional(type.String({maxLength: 64})),
                    status: type.Optional(type.String({maxLength: 32})),
                    workerId: type.Optional(type.String({maxLength: 128})),
                    channelKey: type.Optional(type.String({maxLength: 255})),
                    source: type.Optional(type.String({maxLength: 16})),
                    personaId: type.Optional(type.String({maxLength: 64})),
                    /** The last `updatedAt` of the page the reader has (cursor mode). */
                    before: type.Optional(type.String({maxLength: 40})),
                    limit: type.Optional(type.Number()),
                    /** The browse table's page. */
                    paging: type.Optional(
                        type.Object({
                            pageSize: type.Optional(type.Number()),
                            pageNumber: type.Optional(type.Number()),
                            count: type.Optional(type.Boolean()),
                        }),
                    ),
                    orderBy: type.Optional(
                        type.Union([
                            type.String(),
                            type.Array(
                                type.Object({
                                    field: type.Optional(type.String({maxLength: 64})),
                                    dir: type.Optional(type.String({maxLength: 8})),
                                }),
                            ),
                        ]),
                    ),
                    search: type.Optional(type.String({maxLength: 255})),
                    filterBy: type.Optional(type.Object({}, {additionalProperties: true})),
                }),
                result: type.Object({
                    sessions: type.Array(type.Object({}, {additionalProperties: true})),
                    /** The cursor of the next page, when there is one (cursor mode). */
                    next: type.Optional(type.String()),
                    pagination: type.Optional(
                        type.Object({
                            recordsTotal: type.Number(),
                            pageNumber: type.Number(),
                            pageSize: type.Number(),
                        }),
                    ),
                }),
            };
        },
);
