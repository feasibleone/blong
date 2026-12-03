import {validation} from '@feasibleone/blong';

/**
 * `ticket.sprint.find` — the read a board and its selector make (`@@T-891`).
 *
 * `sprintStatus` narrows the list; without it the active sprint answers first and the rest follow
 * by `sprintSort`.
 */
export default validation(
    async ({lib: {type}}) =>
        function ticketSprintFind() {
            return {
                params: type.Object({
                    filter: type.Optional(
                        type.Object({sprintStatus: type.Optional(type.String())}),
                    ),
                    limit: type.Optional(type.Number()),
                }),
                result: type.Object({sprints: type.Array(type.Unknown())}),
            };
        },
);
