import {adapter} from '@feasibleone/blong';

/**
 * `adapter/task.ts` — the agent's task port, answered by the ticket realm.
 *
 * The loop claims, releases and edits through `task.next.claim`, `task.ticket.claim`,
 * `task.ticket.release` and `task.ticket.edit`; the handlers in `adapter/task/` delegate those names
 * to the `ticket` realm, which owns the rows, the lease and the workflow (`@@D-707` `@@D-1067`).
 *
 * The namespace is the adapter's own, not the realm's, which is why swapping the realm behind the
 * port changes the delegations alone rather than the vocabulary (`@@D-712`).
 */
export default adapter(() => ({
    extends: 'adapter.http',
    activation: {
        default: {
            // The port is not an HTTP service: the URL exists because every adapter has one, and
            // nothing reaches it while the handlers above answer.
            url: 'http://127.0.0.1:0',
            namespace: 'task',
            imports: [/\.task$/],
        },
    },
}));
