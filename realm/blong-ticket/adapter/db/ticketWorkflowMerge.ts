import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

/**
 * `ticket.workflow.merge` — the workflow definitions, upserted by id (`@@T-859`).
 *
 * The definition is the `workflowJSON` column; the seed writes it as YAML and the knex adapter
 * serializes an object into the `*JSON` column, so the file reads like the document it stores.
 * Re-seeding a workflow bumps `workflowVersion` in the seed rather than rewriting rows in place.
 */
export interface ITicketWorkflowMergeParams {
    workflow?: Array<{
        workflowId: string;
        workflowName: string;
        workflowVersion: number;
        workflowJSON: unknown;
        createdAt: string;
        updatedAt: string;
    }>;
}

export default handler(() => ({
    async ticketWorkflowMerge(
        params: ITicketWorkflowMergeParams,
        _$meta: IMeta,
    ): Promise<{merged: number}> {
        const qb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');
        const rows = params?.workflow ?? [];
        if (rows.length > 0)
            await qb('ticket_workflow').insert(rows).onConflict('workflowId').merge();
        return {merged: rows.length};
    },
}));
