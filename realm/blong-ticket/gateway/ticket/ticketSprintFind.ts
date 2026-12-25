import {validation} from '@feasibleone/blong';

/**
 * `ticket.sprint.find` — the read a board and its selector make (`@@T-891`).
 *
 * `sprintStatus` narrows the list; without it the active sprint answers first and the rest follow
 * by `sprintSort`.
 */
export default validation(
    async ({lib: {type, tableOf, openRowOf, partialRowOf}, schema}) =>
        function ticketSprintFind() {
            const sprintTable = tableOf(schema, 'ticket', 'sprint');
            const filter = sprintTable
                ? partialRowOf(sprintTable)
                : type.Object({}, {additionalProperties: true});
            return {
                params: type.Object({
                    filter: type.Optional(filter),
                    limit: type.Optional(type.Number()),
                }),
                result: type.Object({
                    sprints: type.Array(openRowOf(schema, 'ticket', 'sprint')),
                }),
            };
        },
);
