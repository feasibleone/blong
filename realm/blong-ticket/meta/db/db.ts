import {handler} from '@feasibleone/blong';

/**
 * meta/db/db.ts — `ticket` schema/seed configuration.
 *
 * Declares the eight tables in creation order: the four lookups first (`type`, `workflow`, `mirror`,
 * `sprint`), then `ticket`, then the rows that point at it (`tag`, `assignee`, `event`). The numbers
 * are above every framework table (`core.*` is order 1), because `ticket.ticket` carries foreign
 * keys into `core.resource` and the referenced table has to exist first (`@@T-858`).
 *
 * No `dbTest` flag: whether `meta/dbTest/*.yaml` is dispatched is the shared `srv.db` adapter's
 * decision, whose `dev` and `ci` activations turn it on and whose `upgrade` and `release`
 * activations leave it off. A realm that pins the flag here re-enables the test seeds in every
 * intent — `upgrade` included, where their handler groups are not loaded and the merge dies
 * mid-migration (F-613).
 *
 * No `mock` entries — the model uses the real DB tables via the auto-bound CRUD handlers, which is
 * what the tap and Playwright tests exercise.
 */
export default handler(() => ({
    config: {
        schema: {
            tables: {
                'ticket.type': 410,
                'ticket.workflow': 411,
                'ticket.mirror': 412,
                'ticket.sprint': 413,
                'ticket.ticket': 414,
                'ticket.tag': 415,
                'ticket.assignee': 416,
                'ticket.event': 417,
            },
        },
    },
}));
