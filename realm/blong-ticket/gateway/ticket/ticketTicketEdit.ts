import {validation} from '@feasibleone/blong';

/**
 * `ticket.ticket.edit` — what a caller may send (`@@T-860`).
 *
 * Two shapes are accepted, because two callers exist. `{ticketId, patch}` is what an agent, the
 * board and a test send: say what changes. `{ticket, tag}` is what a generated Open page saves —
 * the form hands back the master-detail value it loaded, so its master record *is* the patch.
 *
 * The params object must not declare `additionalProperties`: a schema that does loses the route's
 * auth when the gateway registers it, and an unauthenticated route does not decode MLE — every save
 * from the page then fails with `gateway.mleUndecoded` instead of reaching this file (`@@F-903`).
 * Extra properties are allowed all the same, because TypeBox only forbids them when asked to.
 *
 * `assignee` is the Open page's assignee table. The mirror's rows carry an `externalAssigneeId`
 * and are left as they are; a row with a name and no external identity is a local assignment the
 * save replaces (`@@D-1102`). The form sends the array back, so refusing it would refuse every save.
 */
export default validation(
    async ({lib: {type, tableOf, openRowOf, partialRowOf, envelopeOf}, schema}) =>
        function ticketTicketEdit() {
            const assigneeTable = tableOf(schema, 'ticket', 'assignee');
            const assignee = type.Array(
                assigneeTable
                    ? partialRowOf(assigneeTable)
                    : type.Object({}, {additionalProperties: true}),
            );
            // A nullable column is nullable here too: the board's backlog drop writes `sprintId`
            // back to null, and a schema of plain strings would refuse the one gesture the board
            // exists for (`@@T-886`).
            const nullable = () => type.Union([type.String(), type.Null()]);
            const patch = type.Object({
                ticketTitle: type.Optional(type.String()),
                ticketDescription: type.Optional(nullable()),
                ticketTypeId: type.Optional(type.String()),
                stateId: type.Optional(type.String()),
                // The ticket's own turn budget; null takes the deployment's (`@@D-1134`).
                maxTurns: type.Optional(type.Union([type.Number(), type.Null()])),
                /** The chat channel the ticket's session asks in, when it has one. */
                platformName: type.Optional(nullable()),
                accountAlias: type.Optional(nullable()),
                conversationId: type.Optional(nullable()),
                sprintId: type.Optional(nullable()),
                mirrorId: type.Optional(nullable()),
                // The chips field's view of the tags; replacing the text replaces the rows.
                tagText: type.Optional(nullable()),
            });
            const record = type.Object({
                ticketId: type.String(),
                ticketTitle: type.Optional(type.String()),
                ticketDescription: type.Optional(nullable()),
                ticketTypeId: type.Optional(type.String()),
                stateId: type.Optional(type.String()),
                // The ticket's own turn budget; null takes the deployment's (`@@D-1134`).
                maxTurns: type.Optional(type.Union([type.Number(), type.Null()])),
                /** The chat channel the ticket's session asks in, when it has one. */
                platformName: type.Optional(nullable()),
                accountAlias: type.Optional(nullable()),
                conversationId: type.Optional(nullable()),
                sprintId: type.Optional(nullable()),
                mirrorId: type.Optional(nullable()),
                tagText: type.Optional(nullable()),
            });
            return {
                params: type.Object({
                    ticket: type.Optional(record),
                    ticketId: type.Optional(type.String()),
                    patch: type.Optional(patch),
                    tag: type.Optional(type.Array(type.Object({tagName: type.String()}))),
                    assignee: type.Optional(assignee),
                }),
                result: envelopeOf('ticket', openRowOf(schema, 'ticket', 'ticket'), [
                    {object: 'tag', row: openRowOf(schema, 'ticket', 'tag'), required: true},
                    // The save's answer replaces the form's value, so the assignee table it loaded
                    // comes back too (`@@T-892`).
                    {
                        object: 'assignee',
                        row: openRowOf(schema, 'ticket', 'assignee'),
                        required: true,
                    },
                ]),
            };
        },
);
