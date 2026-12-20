import {lukaot} from '@feasibleone/blong';

/**
 * What `ticket` reports while it works.
 *
 * A log signal carries the level the policy resolved to and the message a reader sees. The sync
 * orchestrator reports a mirror it could not reach with this one, because a ticket that is stored
 * and not mirrored is a warning rather than a failure.
 */
export default lukaot(({declare}) => declare({
    log: {
        ticketSyncPending: {
            level: 'warn',
            message: 'Ticket {ticketId} is not synced to {mirrorId}: {reason}',
        },
    },
}));
