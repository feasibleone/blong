import {handler} from '@feasibleone/blong';

/**
 * meta/db/db.ts — `ticket` schema/seed configuration.
 *
 * Declares the eight tables in dependency order: the four lookups first (`type`, `workflow`,
 * `mirror`, `sprint`), then `ticket`, then the rows that point at it (`tag`, `assignee`, `event`).
 * The numbers are local to this realm and follow the bands (`@@D-1181`): the lookups have no
 * foreign key (350), `ticket` has five (370), and the rows that point at `ticket` take 371 — above
 * the target, because the dependency overrides the band (`@@D-1182`).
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
                'ticket.type': 350,
                'ticket.workflow': 350,
                'ticket.mirror': 350,
                'ticket.sprint': 350,
                'ticket.ticket': 370,
                'ticket.tag': 371,
                'ticket.assignee': 371,
                'ticket.event': 371,
            },
        },
    },
}));
