import {validation} from '@feasibleone/blong';

/**
 * `ticket.ticket.add` — what a caller may send (`@@T-860`).
 *
 * The generator of a ticket's id, its timestamps and its `syncState` is the realm, so none of them
 * is a param. The model's generated validation is replaced by this file for the same method: the
 * params below are the whole contract, and the model's generic `{ticket: {...}}` shape would shadow
 * the detail arrays.
 */
export default validation(
    async ({lib: {type, openRowOf, envelopeOf}, schema}) =>
        function ticketTicketAdd() {
            const ticket = type.Object({
                ticketTitle: type.String(),
                ticketDescription: type.Optional(type.String()),
                ticketTypeId: type.String(),
                workflowId: type.Optional(type.String()),
                stateId: type.Optional(type.String()),
                // The ticket's own turn budget, when it needs one of its own (`@@D-1134`).
                maxTurns: type.Optional(type.Number()),
                /** The chat channel the ticket's session asks in, when it has one. */
                platformName: type.Optional(type.String()),
                accountAlias: type.Optional(type.String()),
                conversationId: type.Optional(type.String()),
                sprintId: type.Optional(type.String()),
                // Null is deliberate: it keeps the ticket local and skips the deployment default,
                // which is what an unmirrored plan asks for there (`@@D-1367`).
                mirrorId: type.Optional(type.Union([type.String(), type.Null()])),
                externalAuthorId: type.Optional(type.String()),
                externalAuthorName: type.Optional(type.String()),
                externalJSON: type.Optional(type.String()),
                // The tags as one space-separated string, which is what the model's chips field
                // sends; the realm splits it into the same rows `tag` names (`@@T-892`).
                tagText: type.Optional(type.String()),
            });
            const tag = type.Array(type.Object({tagName: type.String()}));
            const assignee = type.Array(
                type.Object({
                    assigneeResourceId: type.Optional(type.String()),
                    externalAssigneeId: type.Optional(type.String()),
                    externalAssigneeName: type.Optional(type.String()),
                    assigneeName: type.Optional(type.String()),
                    assigneeKind: type.Optional(type.String()),
                }),
            );
            return {
                params: type.Object({
                    ticket,
                    tag: type.Optional(tag),
                    assignee: type.Optional(assignee),
                }),
                result: envelopeOf('ticket', openRowOf(schema, 'ticket', 'ticket'), [
                    {object: 'tag', row: openRowOf(schema, 'ticket', 'tag'), required: true},
                    {
                        object: 'assignee',
                        row: openRowOf(schema, 'ticket', 'assignee'),
                        required: true,
                    },
                ]),
            };
        },
);
