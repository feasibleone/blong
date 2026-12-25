import {validation} from '@feasibleone/blong';

/**
 * `ticket.sprint.edit` — the patch a caller may send (`@@T-891`).
 *
 * Every field is optional: the patch says what changes, and the handler reads the row back so the
 * caller sees the whole of what it now holds.
 */
export default validation(
    async ({lib: {type, openRowOf}, schema}) =>
        function ticketSprintEdit() {
            const patch = type.Object({
                sprintName: type.Optional(type.String()),
                sprintStatus: type.Optional(type.String()),
                sprintStartAt: type.Optional(type.String()),
                sprintEndAt: type.Optional(type.String()),
                sprintSort: type.Optional(type.Number()),
            });
            return {
                params: type.Object({sprintId: type.String(), patch}),
                result: type.Object({sprint: openRowOf(schema, 'ticket', 'sprint')}),
            };
        },
);
