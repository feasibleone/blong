import {library} from '@feasibleone/blong';
import type {Knex} from '@feasibleone/blong/types';

/**
 * `adapter/db/workflowTransition.ts` — the workflow row as a question a handler can ask (`@@T-863`).
 *
 * The definition lives in `ticket.workflow.workflowJSON`, so whether `from → to` is allowed is read
 * from data rather than decided in code. A handler that moves a ticket asks this first and refuses
 * with the realm's typed 409 rather than writing a state the row does not allow — the reading a
 * person does on the seeded row is the same one the realm does.
 */
export interface IWorkflowDefinition {
    initialStateId?: string;
    states?: Array<{stateId: string; stateName: string; sortOrder: number; stateKind: string}>;
    transitions?: Array<{fromStateId: string; toStateId: string}>;
}

async function definitionOf(
    trx: Knex.Transaction,
    workflowId: string,
): Promise<IWorkflowDefinition> {
    const row = (await trx('ticket_workflow').where({workflowId}).first()) as
        | {workflowJSON?: IWorkflowDefinition | string}
        | undefined;
    if (!row) throw new Error(`Workflow ${workflowId} is not seeded`);
    return typeof row.workflowJSON === 'string'
        ? (JSON.parse(row.workflowJSON) as IWorkflowDefinition)
        : (row.workflowJSON ?? {});
}

export default library(() => ({
    /** Whether the row allows the move; a move to the same state is not a transition. */
    workflowAllows: async (
        trx: Knex.Transaction,
        workflowId: string,
        fromStateId: string,
        toStateId: string,
    ): Promise<boolean> => {
        if (fromStateId === toStateId) return true;
        const definition = await definitionOf(trx, workflowId);
        return (definition.transitions ?? []).some(
            transition =>
                transition.fromStateId === fromStateId && transition.toStateId === toStateId,
        );
    },
    /** The state a workflow starts in, for a caller that creates a ticket with none. */
    workflowInitialState: async (trx: Knex.Transaction, workflowId: string): Promise<string> => {
        const stateId = (await definitionOf(trx, workflowId)).initialStateId;
        if (!stateId) throw new Error(`Workflow ${workflowId} names no initial state`);
        return stateId;
    },
}));
