/**
 * `queueTag.ts` — the marks a ticket carries while it waits, and the ones work clears (`@@D-1116`).
 *
 * A worker that may not start — because its host is already running a session, or because the
 * account's provider is inside the hours it charges more — marks the ticket it would have taken
 * rather than taking it. The mark is a tag because a tag is a label: the person who assigned the
 * ticket reads it on GitHub, the pull carries it back, and the plan host lane already draws tags.
 *
 * `error` and `expired` are the two marks a failed or abandoned run leaves behind while the ticket
 * sits in review. Starting work clears all three, so a mark never outlives the run that was waiting
 * or failed; the label describes the last pause, not the ticket.
 *
 * The agent realm names the same queued word in its own settings (`ticket.queuedTag`), because a
 * realm does not import another realm; the two are one vocabulary and the pattern doc says so
 * (`@@D-1269`).
 */
export const QUEUED_TAG = 'queued';
export const ERROR_TAG = 'error';
export const EXPIRED_TAG = 'expired';
export const CLAIM_CLEARED_TAGS = [QUEUED_TAG, ERROR_TAG, EXPIRED_TAG];
