import {handlerGroup} from '@feasibleone/blong';

import type {ExpireLeasesLib} from './expireLease.ts';

/**
 * The `ticket.db` group's handler factory.
 *
 * `adapter/db/` is a well-known folder: the shared `srv.db` adapter imports it in every intent, so
 * these handlers answer at start — which is what a production seed needs and what a `dbTest` seed
 * must never do. The file is skipped by the loader because it exports the factory its siblings
 * import rather than a handler.
 *
 * The libraries the group injects are typed here, so a handler that destructures one gets its
 * signature rather than `any`: `sqlDateTime` from `./sqlDateTime.ts`.
 */
export interface TicketDbLib {
    /** An ISO date as the `YYYY-MM-DD HH:mm:ss` MySQL stores. */
    sqlDateTime: (value: string | undefined | null) => string | null;
    /** The caller's actor id as the BINARY(16) `core.resource.resourceId` stores. */
    actorBuf: (actorId: unknown) => Buffer | null;
    /** A ticket id in any API form as the BINARY(16) its column stores. */
    idBuf: (id: unknown) => Buffer;
    /** A binary column's value as the base64 string a caller receives. */
    idStr: (value: unknown) => string | null;
    /** Whether the workflow row allows a move from one state to another. */
    workflowAllows: (
        trx: import('@feasibleone/blong/types').Knex.Transaction,
        workflowId: string,
        fromStateId: string,
        toStateId: string,
    ) => Promise<boolean>;
    /** The state a workflow starts in. */
    workflowInitialState: (
        trx: import('@feasibleone/blong/types').Knex.Transaction,
        workflowId: string,
    ) => Promise<string>;
    /** Move every expired lease to review, tag it `expired`, and clear its holder. */
    expireExpiredLeases: ExpireLeasesLib['expireExpiredLeases'];
}

export const handler = handlerGroup<TicketDbLib>();
