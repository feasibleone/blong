import {orchestrator} from '@feasibleone/blong';

/**
 * `orchestrator/ticketDispatch.ts` — the realm's own namespace, so the orchestrator layer answers it.
 *
 * A realm that contributes only persistence takes blong-server's subject group
 * (`orchestrator/subject/`) and every `ticket.*` call lands in the `db` adapter. That is enough while
 * a method is a table's — and wrong the moment one method coordinates two adapters: the mirror's push
 * reads a ticket through `db/` and posts it through the github adapter, which is the orchestrator's
 * work and may not live in `adapter/db/` (`@@F-916`).
 *
 * So this is the agent realm's shape (`agentDispatch`): the namespace's port holds the groups below,
 * and everything it does not implement is forwarded to the `db` adapter, which is where the table
 * methods come from. The groups are named one by one rather than matched by a pattern — a wildcard
 * belongs to a shared orchestrator, which has to pick up whatever a realm contributes, while this
 * port serves exactly two and should not acquire a third by accident.
 */
export default orchestrator(() => ({
    extends: 'orchestrator.dispatch',
    activation: {
        default: {
            namespace: 'ticket',
            imports: ['ticket.ticket', 'ticket.sync'],
            destination: 'db',
        },
    },
}));
