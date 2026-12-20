import {lukaot} from '@feasibleone/blong';

/**
 * `ticket` domain errors — the vocabulary every handler throws through.
 *
 * The declared key is the name a handler calls (`errors.ticketNotFound`), and the framework derives
 * the `errorTicketNotFound` spelling from it, so there is no second spelling to keep in step. A
 * value a message interpolates is supplied by the call, so a call that omits one is refused at
 * compile time rather than printed with a hole in it.
 *
 * The status code is part of the contract: a missing ticket is a 404, a ticket another worker holds
 * is a conflict rather than an absence, a move the workflow row does not allow is a 409, and a
 * mirror that refused the write is a 502 — the ticket is stored either way, and its `syncState`
 * says so.
 */
export default lukaot(({declare}) => declare({
    error: {
        ticketNotFound: {
            message: 'Ticket {ticketId} does not exist',
            statusCode: 404,
        },
        ticketNotClaimable: {
            message: 'Ticket {ticketId} cannot be claimed by {workerId}: {reason}',
            statusCode: 409,
        },
        ticketTransitionInvalid: {
            message: 'Ticket {ticketId} cannot move from {fromStateId} to {toStateId}',
            statusCode: 409,
        },
        ticketSprintNotFound: {
            message: 'Sprint {sprintId} does not exist',
            statusCode: 404,
        },
        ticketSyncFailed: {
            message: 'Ticket {ticketId} was not synced to {mirrorId}: {reason}',
            statusCode: 502,
        },
    },
}));
