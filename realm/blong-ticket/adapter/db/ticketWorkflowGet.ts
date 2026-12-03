import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.workflow.get` — one workflow, its states and the moves between them (`@@T-886`).
 *
 * The board draws its columns from this row rather than from a list in the page: the definition is
 * data (`workflowJSON`), so a deployment that edits its workflow gets a board with different
 * columns without a release (`@@D-1069`).
 *
 * The column is a `*JSON` one, which the knex adapter already parses on the way out — the handler
 * keeps both shapes working, because a driver that hands back the raw text is not a reason for the
 * page to fail (`@@F-898`).
 */
export interface ITicketWorkflowGetParams {
    workflowId: string;
}

/** The definition inside `workflowJSON`, as the realm writes it. */
export interface ITicketWorkflowDefinition {
    initialStateId?: string;
    states?: Array<{stateId: string; stateName?: string; sortOrder?: number; stateKind?: string}>;
    transitions?: Array<{fromStateId: string; toStateId: string}>;
}

export default handler(() => ({
    async ticketWorkflowGet(
        params: ITicketWorkflowGetParams,
        _$meta: IMeta,
    ): Promise<{
        workflow: {
            workflowId: string;
            workflowName: string;
            workflowVersion: number;
            initialStateId?: string;
            states: NonNullable<ITicketWorkflowDefinition['states']>;
            transitions: NonNullable<ITicketWorkflowDefinition['transitions']>;
        };
    }> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const row = (await qb('ticket_workflow')
            .select('workflowId', 'workflowName', 'workflowVersion', 'workflowJSON')
            .where('workflowId', params?.workflowId)
            .first()) as Record<string, unknown> | undefined;
        if (!row) throw new Error(`No workflow ${String(params?.workflowId)}`);
        const raw = row.workflowJSON;
        const definition = (
            typeof raw === 'string' ? JSON.parse(raw) : (raw ?? {})
        ) as ITicketWorkflowDefinition;
        return {
            workflow: {
                workflowId: String(row.workflowId),
                workflowName: String(row.workflowName),
                workflowVersion: Number(row.workflowVersion),
                ...(definition.initialStateId ? {initialStateId: definition.initialStateId} : {}),
                states: [...(definition.states ?? [])].sort(
                    (left, right) => (left.sortOrder ?? 0) - (right.sortOrder ?? 0),
                ),
                transitions: definition.transitions ?? [],
            },
        };
    },
}));
