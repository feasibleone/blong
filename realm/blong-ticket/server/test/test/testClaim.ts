import {type IAssert, type IMeta, handler} from '@feasibleone/blong';

/**
 * server/test/test/testClaim.ts — the lease that keeps two workers apart (`@@T-864` `@@T-865`).
 *
 * Registers as the `test.claim` group. The pool's promise is that two workers polling at once take
 * one ticket between them, that a dead worker's lease is reclaimed by the next poll, and that only
 * the holder can finish the work — the three facts the agent loop rests on.
 *
 * Each step creates the ticket it needs, with a tag unique to the call: the chain hands a step its
 * dependencies' *results*, so calling a previous step again is not how a second ticket is made.
 */
export default handler(
    ({
        lib: {group},
        handler: {
            ticketTicketAdd,
            ticketTicketGet,
            ticketNextClaim,
            ticketTicketClaim,
            ticketTicketRenew,
            ticketTicketRelease,
            ticketTicketEdit,
            ticketEventFind,
        },
    }) => {
        /** A ticket whose tag only this call can match. */
        const newTicket = async (prefix: string, $meta: IMeta) => {
            const tagName = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            const created = await ticketTicketAdd<{ticket: {ticketId: string}}>(
                {
                    // Planned for work: the pool hands a worker the tickets that are `todo`, and
                    // a new ticket opens at `backlog` the way GitHub opens an issue.
                    ticket: {ticketTitle: `ENT-${tagName}`, ticketTypeId: 'task', stateId: 'todo'},
                    tag: [{tagName}],
                },
                $meta,
            );
            return {ticketId: created.ticket.ticketId, tagName};
        };

        return {
            testClaim: ({name = 'claim flow'}: {name?: string} = {}) =>
                group(name)([
                    // 1. Two workers poll at once and one of them gets the ticket.
                    async function concurrent(assert: IAssert, {$meta}: {$meta: IMeta}) {
                        const {ticketId, tagName} = await newTicket('race', $meta);
                        const [first, second] = await Promise.all([
                            ticketNextClaim<{ticket?: {ticketId: string}}>(
                                {workerId: 'worker-one', tagName, leaseMs: 5_000},
                                $meta,
                            ),
                            ticketNextClaim<{ticket?: {ticketId: string}}>(
                                {workerId: 'worker-two', tagName, leaseMs: 5_000},
                                $meta,
                            ),
                        ]);
                        const taken = [first.ticket, second.ticket].filter(
                            (ticket): ticket is {ticketId: string} => Boolean(ticket),
                        );
                        assert.equal(taken.length, 1, 'exactly one worker takes the ticket');
                        assert.equal(
                            taken[0]?.ticketId,
                            ticketId,
                            'and it is the ticket that was free',
                        );
                        return {ticketId};
                    },

                    // 2. A lease that has run out is handed to review, not reclaimed by the next
                    // poll: the worker that held it may have stopped part way through.
                    async function expired(assert: IAssert, {$meta}: {$meta: IMeta}) {
                        const {ticketId, tagName} = await newTicket('exp', $meta);
                        const first = await ticketTicketClaim<{
                            ticket: {stateId: string; workerId?: string};
                        }>({ticketId, workerId: 'worker-old', leaseMs: -1_000}, $meta);
                        // The lease is what a claim takes; the state says what GitHub says, and a
                        // claim never changes it (`@@D-1107`).
                        assert.equal(
                            first.ticket.stateId,
                            'todo',
                            'the first claim holds the state',
                        );
                        assert.equal(
                            String(first.ticket.workerId ?? ''),
                            'worker-old',
                            'and the lease names the worker that took it',
                        );
                        const reclaimed = await ticketNextClaim<{ticket?: {ticketId: string}}>(
                            {workerId: 'worker-new', tagName, leaseMs: 5_000},
                            $meta,
                        );
                        assert.equal(
                            reclaimed.ticket,
                            undefined,
                            'an expired lease is not reclaimed by the next poll',
                        );
                        const moved = (await ticketTicketGet({ticketId}, $meta)) as {
                            ticket?: {stateId?: string; workerId?: string};
                            tag?: Array<{tagName?: string}>;
                        };
                        assert.equal(
                            String(moved.ticket?.stateId ?? ''),
                            'review',
                            'the ticket waits for a person to review what stopped',
                        );
                        assert.equal(
                            String(moved.ticket?.workerId ?? ''),
                            '',
                            'and the dead worker no longer holds it',
                        );
                        assert.ok(
                            (moved.tag ?? []).some(row => row.tagName === 'expired'),
                            'with the label that names the reason it is there',
                        );

                        const named = await newTicket('exp-named', $meta);
                        await ticketTicketClaim(
                            {ticketId: named.ticketId, workerId: 'worker-old', leaseMs: -1_000},
                            $meta,
                        );
                        let refused = false;
                        try {
                            await ticketTicketClaim(
                                {ticketId: named.ticketId, workerId: 'worker-new'},
                                $meta,
                            );
                        } catch {
                            refused = true;
                        }
                        assert.ok(
                            refused,
                            'a named claim does not silently take over an expired lease',
                        );
                        const namedMoved = (await ticketTicketGet(
                            {ticketId: named.ticketId},
                            $meta,
                        )) as {
                            ticket?: {stateId?: string; workerId?: string};
                            tag?: Array<{tagName?: string}>;
                        };
                        assert.equal(
                            String(namedMoved.ticket?.stateId ?? ''),
                            'review',
                            'the named claim leaves the ticket in review too',
                        );
                        assert.ok(
                            (namedMoved.tag ?? []).some(row => row.tagName === 'expired'),
                            'and marks it expired',
                        );
                        return {ticketId};
                    },

                    // 3. A release from a worker that does not hold the lease is refused.
                    async function wrongWorker(assert: IAssert, {$meta}: {$meta: IMeta}) {
                        const {ticketId} = await newTicket('wrong', $meta);
                        await ticketTicketClaim(
                            {ticketId, workerId: 'worker-one', leaseMs: 60_000},
                            $meta,
                        );
                        let refused = false;
                        try {
                            await ticketTicketRelease(
                                {ticketId, workerId: 'worker-elsewhere'},
                                $meta,
                            );
                        } catch {
                            refused = true;
                        }
                        assert.ok(refused, 'a release from another worker is refused');
                        return {ticketId};
                    },

                    // 4. The holder closes it with a summary, which becomes one comment.
                    async function release(
                        assert: IAssert,
                        {
                            $meta,
                            wrongWorker,
                        }: {$meta: IMeta; wrongWorker: Promise<{ticketId: string}>},
                    ) {
                        const {ticketId} = await wrongWorker;
                        const released = await ticketTicketRelease<{ticket: {stateId: string}}>(
                            {
                                ticketId,
                                workerId: 'worker-one',
                                ticketStatus: 'done',
                                summary: 'The summary the session ends with.',
                            },
                            $meta,
                        );
                        assert.equal(
                            released.ticket.stateId,
                            'done',
                            'the release closes the ticket',
                        );
                        const found = await ticketEventFind<{
                            events: Array<{eventKind: string; eventText: string | null}>;
                        }>({ticketId}, $meta);
                        const comments = found.events.filter(
                            event => event.eventKind === 'comment',
                        );
                        assert.equal(comments.length, 1, 'the summary is one comment');
                        assert.equal(
                            comments[0]?.eventText,
                            'The summary the session ends with.',
                            'and it is stored as written',
                        );
                    },

                    // 5. A ticket handed back to the pool is claimable again.
                    async function handBack(assert: IAssert, {$meta}: {$meta: IMeta}) {
                        const {ticketId, tagName} = await newTicket('hand', $meta);
                        await ticketTicketClaim(
                            {ticketId, workerId: 'worker-one', leaseMs: 5_000},
                            $meta,
                        );
                        const handed = await ticketTicketRelease<{ticket: {stateId: string}}>(
                            {ticketId, workerId: 'worker-one', ticketStatus: 'todo'},
                            $meta,
                        );
                        assert.equal(
                            handed.ticket.stateId,
                            'todo',
                            'the ticket is back in the pool',
                        );
                        const again = await ticketNextClaim<{ticket?: {ticketId: string}}>(
                            {workerId: 'worker-two', tagName, leaseMs: 5_000},
                            $meta,
                        );
                        assert.equal(
                            again.ticket?.ticketId,
                            ticketId,
                            'and it can be claimed again',
                        );
                    },

                    // 6. The marks a waiting or failed run left are cleared by the claim that starts
                    // work (`@@D-1116`).
                    async function aClaimClearsTheQueueMark(
                        assert: IAssert,
                        {$meta}: {$meta: IMeta},
                    ) {
                        const tagName = `queue-${Date.now()}`;
                        const created = (await ticketTicketAdd<{ticket: {ticketId: string}}>(
                            {
                                ticket: {
                                    ticketTitle: `ENT-${tagName}`,
                                    ticketTypeId: 'task',
                                    stateId: 'todo',
                                },
                                tag: [
                                    {tagName},
                                    {tagName: 'queued'},
                                    {tagName: 'error'},
                                    {tagName: 'expired'},
                                ],
                            },
                            $meta,
                        )) as {ticket: {ticketId: string}};
                        const before = (await ticketTicketGet(
                            {ticketId: created.ticket.ticketId},
                            $meta,
                        )) as {
                            tag?: Array<{tagName?: string}>;
                        };
                        assert.deepEqual(
                            (before.tag ?? []).map(row => String(row.tagName ?? '')).sort(),
                            [tagName, 'queued', 'error', 'expired'].sort(),
                            'the wait and failure marks are on the ticket',
                        );
                        await ticketTicketClaim(
                            {ticketId: created.ticket.ticketId, workerId: 'worker-one'},
                            $meta,
                        );
                        const after = (await ticketTicketGet(
                            {ticketId: created.ticket.ticketId},
                            $meta,
                        )) as {
                            tag?: Array<{tagName?: string}>;
                        };
                        assert.deepEqual(
                            (after.tag ?? []).map(row => String(row.tagName ?? '')),
                            [tagName],
                            'and the claim takes them off, leaving the tags a person chose',
                        );
                    },

                    // 7. A lease is renewable by the host that holds it, and by nobody else: a run
                    // outlives the claim's one minute, and the ticket must stay its own (`@@D-1107`).
                    async function aLeaseIsRenewedOnlyByItsHolder(
                        assert: IAssert,
                        {$meta}: {$meta: IMeta},
                    ) {
                        const {ticketId} = await newTicket('renew', $meta);
                        const claimed = (await ticketTicketClaim(
                            {ticketId, workerId: 'worker-one', leaseMs: 60_000},
                            $meta,
                        )) as {ticket: Record<string, unknown>};
                        const firstLease = new Date(
                            String(claimed.ticket.leaseExpiresAt ?? ''),
                        ).getTime();
                        const renewed = (await ticketTicketRenew(
                            {ticketId, workerId: 'worker-one', leaseMs: 600_000},
                            $meta,
                        )) as {ticket: Record<string, unknown>};
                        assert.ok(
                            new Date(String(renewed.ticket.leaseExpiresAt ?? '')).getTime() >
                                firstLease,
                            'the holder extends the lease',
                        );
                        assert.equal(
                            renewed.ticket.stateId,
                            'todo',
                            'and no state moves because of it',
                        );
                        let refused = '';
                        try {
                            await ticketTicketRenew(
                                {ticketId, workerId: 'worker-two', leaseMs: 600_000},
                                $meta,
                            );
                        } catch {
                            refused = 'refused';
                        }
                        assert.equal(refused, 'refused', 'and nobody else can extend it');
                    },

                    // 8. A worker starts work only on a ticket in `todo`. A ticket a person moved
                    // to review, or one already in progress, is not returned by an expired lease;
                    // moving it back to todo makes it eligible again (`@@F-936`).
                    async function aFinishedTicketIsNeverReturnedByItsExpiredLease(
                        assert: IAssert,
                        {$meta}: {$meta: IMeta},
                    ) {
                        const {ticketId, tagName} = await newTicket('finished', $meta);
                        await ticketTicketClaim(
                            {ticketId, workerId: 'worker-gone', leaseMs: -1_000},
                            $meta,
                        );
                        // The state a person leaves a finished ticket in, with the dead worker's
                        // lease still on it. A claim writes no state, so the ticket is still `todo`
                        // and the row's own path is walked to reach `review`.
                        await ticketTicketEdit({ticketId, patch: {stateId: 'inProgress'}}, $meta);
                        await ticketTicketEdit({ticketId, patch: {stateId: 'review'}}, $meta);
                        const afterReview = await ticketNextClaim<{ticket?: {ticketId: string}}>(
                            {workerId: 'worker-new', tagName, leaseMs: 5_000},
                            $meta,
                        );
                        assert.equal(
                            afterReview.ticket,
                            undefined,
                            'an expired lease does not return a ticket somebody finished',
                        );
                        await ticketTicketEdit({ticketId, patch: {stateId: 'inProgress'}}, $meta);
                        const afterProgress = await ticketNextClaim<{ticket?: {ticketId: string}}>(
                            {workerId: 'worker-new', tagName, leaseMs: 5_000},
                            $meta,
                        );
                        assert.equal(
                            afterProgress.ticket,
                            undefined,
                            'a ticket already in progress is not offered to another worker',
                        );
                        await ticketTicketEdit({ticketId, patch: {stateId: 'todo'}}, $meta);
                        const afterTodo = await ticketNextClaim<{ticket?: {ticketId: string}}>(
                            {workerId: 'worker-new', tagName, leaseMs: 5_000},
                            $meta,
                        );
                        assert.equal(
                            afterTodo.ticket?.ticketId,
                            ticketId,
                            'while a ticket moved back to todo is offered again',
                        );
                    },

                    // 9. A live lease keeps a `todo` ticket out of the pool. The claim writes no
                    // state, so without this a second worker's poll would find the ticket again and
                    // the conditional update could not tell it had been taken (`@@T-864`).
                    async function aLiveLeaseKeepsATodoTicketOutOfThePool(
                        assert: IAssert,
                        {$meta}: {$meta: IMeta},
                    ) {
                        const {tagName} = await newTicket('leased', $meta);
                        const first = (await ticketNextClaim(
                            {workerId: 'worker-one', tagName, leaseMs: 60_000},
                            $meta,
                        )) as {ticket?: {ticketId?: string}};
                        assert.ok(first.ticket, 'the only ticket in the pool is taken');
                        const second = (await ticketNextClaim(
                            {workerId: 'worker-two', tagName, leaseMs: 60_000},
                            $meta,
                        )) as {ticket?: {ticketId?: string}};
                        assert.equal(
                            second.ticket,
                            undefined,
                            'a live lease keeps it out of the pool for the next worker',
                        );
                    },

                    // 10. Host eligibility: an unassigned ticket is offered to any idle worker, a
                    // ticket carrying this host's tag is offered too, and one carrying another
                    // host's tag is left alone (`@@D-1236`).
                    async function aHostAssignedTicketIsOfferedOnlyToItsHost(
                        assert: IAssert,
                        {$meta}: {$meta: IMeta},
                    ) {
                        const poolTag = `host-pool-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                        const hostTag = 'plan-host:worker-one';
                        const otherHostTag = 'plan-host:worker-two';
                        const create = async (title: string, tags: string[]) =>
                            (
                                await ticketTicketAdd<{ticket: {ticketId: string}}>(
                                    {
                                        ticket: {
                                            ticketTitle: `ENT-${poolTag} ${title}`,
                                            ticketTypeId: 'task',
                                            stateId: 'todo',
                                        },
                                        tag: tags.map(tagName => ({tagName})),
                                    },
                                    $meta,
                                )
                            ).ticket.ticketId;
                        const unassigned = await create('unassigned', [poolTag]);
                        const claimedUnassigned = (await ticketNextClaim<{
                            ticket?: {ticketId: string};
                        }>(
                            {
                                workerId: 'worker-one',
                                tagNames: [poolTag],
                                hostTag,
                                hostTagPrefix: 'plan-host:',
                                leaseMs: 5_000,
                            },
                            $meta,
                        )) as {ticket?: {ticketId: string}};
                        assert.equal(
                            claimedUnassigned.ticket?.ticketId,
                            unassigned,
                            'a ticket with no host tag is offered to an idle worker',
                        );

                        const theirs = await create('assigned elsewhere', [poolTag, otherHostTag]);
                        const refused = (await ticketNextClaim<{ticket?: {ticketId: string}}>(
                            {
                                workerId: 'worker-one',
                                tagNames: [poolTag],
                                hostTag,
                                hostTagPrefix: 'plan-host:',
                                leaseMs: 5_000,
                            },
                            $meta,
                        )) as {ticket?: {ticketId: string}};
                        assert.equal(
                            refused.ticket,
                            undefined,
                            'a ticket assigned to another host is not offered',
                        );

                        const mine = await create('assigned to me', [poolTag, hostTag]);
                        const claimedMine = (await ticketNextClaim<{
                            ticket?: {ticketId: string};
                        }>(
                            {
                                workerId: 'worker-one',
                                tagNames: [poolTag],
                                hostTag,
                                hostTagPrefix: 'plan-host:',
                                leaseMs: 5_000,
                            },
                            $meta,
                        )) as {ticket?: {ticketId: string}};
                        assert.equal(
                            claimedMine.ticket?.ticketId,
                            mine,
                            'a ticket assigned to this host is offered to it',
                        );
                        assert.notEqual(
                            claimedMine.ticket?.ticketId,
                            theirs,
                            'and another host’s ticket stays its own',
                        );
                    },
                ]),
        };
    },
);
