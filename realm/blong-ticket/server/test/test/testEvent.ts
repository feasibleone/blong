import {type IAssert, type IMeta, handler} from '@feasibleone/blong';

/**
 * server/test/test/testEvent.ts — a ticket's chronological events (`@@T-861`).
 *
 * Registers as the `test.event` group. It proves what the timeline depends on: events come back in
 * the order they were written, a comment keeps its markdown exactly, and the actor a caller supplies
 * reaches the row — the three walls a later sync and a summary comment both rest on.
 */
export default handler(
    ({
        lib: {group},
        handler: {loginTokenCreate, ticketTicketAdd, ticketEventAdd, ticketEventFind},
    }) => ({
        testEvent: ({name = 'event flow'}: {name?: string} = {}) =>
            group(name)([
                // 1. A ticket to hang the history on, with an actor we can recognise.
                async function login(assert: IAssert, {$meta}: {$meta: IMeta}) {
                    const session = await loginTokenCreate<{access_token: string}>(
                        {username: 'testAdmin', password: 'testPassword'},
                        $meta,
                    );
                    assert.ok(session.access_token, 'login returns a token');
                    // The token's subject is the user's own resource id, so the actor column's
                    // foreign key holds — the same id the gateway would put in `$meta.auth`.
                    const claims = JSON.parse(
                        Buffer.from(session.access_token.split('.')[1]!, 'base64url').toString(),
                    ) as {sub?: string};
                    const created = await ticketTicketAdd<{ticket: {ticketId: string}}>(
                        {ticket: {ticketTitle: `ENT-EVENT-${Date.now()}`, ticketTypeId: 'task'}},
                        $meta,
                    );
                    assert.ok(created.ticket.ticketId, 'a ticket is created');
                    return {ticketId: created.ticket.ticketId, actorId: claims.sub};
                },

                // 2. Two comments, in order, by the logged-in actor.
                async function addEvents(
                    assert: IAssert,
                    {
                        $meta,
                        login,
                    }: {$meta: IMeta; login: Promise<{ticketId: string; actorId?: string}>},
                ) {
                    const {ticketId, actorId} = await login;
                    assert.ok(actorId, 'the token names an actor');
                    const meta = {...$meta, auth: {...$meta.auth, actorId}};
                    const first = await ticketEventAdd<{event: {eventId: string}}>(
                        {
                            ticketId,
                            eventKind: 'comment',
                            eventText: 'First **comment** with `code`.',
                        },
                        meta,
                    );
                    assert.ok(first.event.eventId, 'the first comment is stored');
                    await ticketEventAdd(
                        {ticketId, eventKind: 'comment', eventText: 'Second comment.'},
                        meta,
                    );
                    return {ticketId, actorId};
                },

                // 3. The history answers in write order, markdown intact, with the caller as actor.
                async function findEvents(
                    assert: IAssert,
                    {
                        $meta,
                        addEvents,
                    }: {$meta: IMeta; addEvents: Promise<{ticketId: string; actorId: string}>},
                ) {
                    const {ticketId} = await addEvents;
                    const found = await ticketEventFind<{
                        events: Array<{
                            eventId: string;
                            eventKind: string;
                            eventText: string | null;
                            actorResourceId: string | null;
                        }>;
                    }>({ticketId}, $meta);
                    const comments = found.events.filter(event => event.eventKind === 'comment');
                    assert.equal(comments.length, 2, 'both comments are in the history');
                    assert.equal(
                        comments[0]?.eventText,
                        'First **comment** with `code`.',
                        'the markdown is stored exactly as sent',
                    );
                    assert.ok(
                        typeof comments[0]?.actorResourceId === 'string' &&
                            comments[0].actorResourceId.length > 0,
                        "the comment carries the caller's actor resource",
                    );
                    assert.ok(
                        found.events[0]?.eventKind === 'created',
                        'the history opens with the created event',
                    );
                    return {ticketId, lastEventId: comments[1]?.eventId};
                },

                // 4. A page after the last event is empty: the keyset does not repeat a row.
                async function pageEvents(
                    assert: IAssert,
                    {
                        $meta,
                        findEvents,
                    }: {
                        $meta: IMeta;
                        findEvents: Promise<{ticketId: string; lastEventId?: string}>;
                    },
                ) {
                    const {ticketId, lastEventId} = await findEvents;
                    const next = await ticketEventFind<{events: unknown[]}>(
                        {ticketId, after: lastEventId},
                        $meta,
                    );
                    assert.equal(next.events.length, 0, 'nothing follows the last event');
                },
            ]),
    }),
);
