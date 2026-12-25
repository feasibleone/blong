import {validation} from '@feasibleone/blong';

/**
 * `ticket.sprint.add` — the params a caller may send (`@@T-891`).
 *
 * A gateway serves a method only when its layer validates it, and a lookup has no model to generate
 * that validation, so the file is what puts the method on the public surface. Dates are ISO strings;
 * the handler converts them for MySQL.
 */
export default validation(
    async ({lib: {type, openRowOf}, schema}) =>
        function ticketSprintAdd() {
            const sprint = type.Object({
                sprintName: type.String(),
                sprintStatus: type.String(),
                sprintStartAt: type.Optional(type.String()),
                sprintEndAt: type.Optional(type.String()),
                sprintSort: type.Optional(type.Number()),
            });
            return {
                params: type.Object({sprint}),
                result: type.Object({sprint: openRowOf(schema, 'ticket', 'sprint')}),
            };
        },
);
