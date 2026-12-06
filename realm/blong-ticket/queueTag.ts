/**
 * `queueTag.ts` — the tag that says a ticket is waiting for its host (`@@D-1116`).
 *
 * A worker that may not start — because its host is already running a session, or because the
 * account's provider is inside the hours it charges more — marks the ticket it would have taken
 * rather than taking it. The mark is a tag because a tag is a label: the person who assigned the
 * ticket reads it on GitHub, the pull carries it back, and the plan host lane already draws tags.
 *
 * It is removed by the claim itself, so `queued` never survives the wait: a pass that starts the work
 * clears it in the same transaction that takes the lease.
 *
 * The agent realm names the same word in its own settings (`ticket.queuedTag`), because a realm does
 * not import another realm; the two are one vocabulary and the pattern doc says so.
 */
export const QUEUED_TAG = 'queued';
