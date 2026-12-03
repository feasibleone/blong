import {validation} from '@feasibleone/blong';

/**
 * `ticket.workflow.get` — the states a board draws as columns (`@@T-886`).
 *
 * The answer carries the whole definition: `states` in `sortOrder`, the moves the realm will accept
 * between them, and the state a ticket starts in. A board needs all three — the columns to draw,
 * the moves to allow a drop, and the initial state to say what a new card would be.
 */
export default validation(
    async ({lib: {type}}) =>
        function ticketWorkflowGet() {
            return {
                params: type.Object({workflowId: type.String()}),
                result: type.Object({
                    workflow: type.Object({
                        workflowId: type.String(),
                        workflowName: type.String(),
                        workflowVersion: type.Number(),
                        initialStateId: type.Optional(type.String()),
                        states: type.Array(type.Unknown()),
                        transitions: type.Array(type.Unknown()),
                    }),
                }),
            };
        },
);
