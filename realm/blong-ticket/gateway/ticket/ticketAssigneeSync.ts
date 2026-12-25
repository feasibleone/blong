import {validation} from '@feasibleone/blong';

/**
 * `ticket.assignee.sync` — replace the mirror's assignee rows (`@@T-874`).
 *
 * The rows a mirror owns are replaced as a set; a local assignment (no `externalAssigneeId`) is
 * kept by the handler, so the caller sends only the mirror identities it knows about.
 */
export default validation(
    async ({lib: {type, openRowOf}, schema}) =>
        function ticketAssigneeSync() {
            const assignee = type.Array(
                type.Object({
                    externalAssigneeId: type.Optional(type.String()),
                    assigneeName: type.Optional(type.String()),
                }),
            );
            return {
                params: type.Object({
                    ticketId: type.String(),
                    assignee,
                }),
                result: type.Object({
                    assignee: type.Array(openRowOf(schema, 'ticket', 'assignee')),
                }),
            };
        },
);
