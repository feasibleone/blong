import {type IAssert, type IMeta, handler} from '@feasibleone/blong';

/**
 * server/test/test/testTransition.ts — the workflow row is the authority (`@@T-863`).
 *
 * Registers as the `test.transition` group. It proves the two halves of the rule: a move the row
 * does not list is refused with the realm's typed error, and the path the row does list
 * (`todo → claimed → inProgress`) is written.
 */
export default handler(({lib: {group}, handler: {ticketTicketAdd, ticketTicketEdit}}) => ({
    testTransition: ({name = 'transition flow'}: {name?: string} = {}) =>
        group(name)([
            // 1. A ticket in the workflow's initial state.
            async function create(assert: IAssert, {$meta}: {$meta: IMeta}) {
                const created = await ticketTicketAdd<{ticket: {ticketId: string}}>(
                    {ticket: {ticketTitle: `ENT-MOVE-${Date.now()}`, ticketTypeId: 'task'}},
                    $meta,
                );
                assert.ok(created.ticket.ticketId, 'a ticket is created');
                return created.ticket;
            },

            // 2. `todo → inProgress` is not in the row and is refused.
            async function refuseSkip(
                assert: IAssert,
                {$meta, create}: {$meta: IMeta; create: Promise<{ticketId: string}>},
            ) {
                const ticket = await create;
                try {
                    await ticketTicketEdit(
                        {ticketId: ticket.ticketId, patch: {stateId: 'inProgress'}},
                        $meta,
                    );
                    assert.fail('a move the workflow does not list should be refused');
                } catch (error) {
                    // The factory answers with the rendered error row — the code, the two
                    // states and the sentence the gateway would print.
                    const text = JSON.stringify(error);
                    assert.match(text, /ticketTransitionInvalid/, 'the refusal is typed');
                    assert.match(
                        text,
                        /cannot move from todo to inProgress/,
                        'and names both states',
                    );
                }
                return ticket;
            },

            // 3. `todo → claimed → inProgress` is in the row and is written.
            async function acceptPath(
                assert: IAssert,
                {$meta, refuseSkip}: {$meta: IMeta; refuseSkip: Promise<{ticketId: string}>},
            ) {
                const ticket = await refuseSkip;
                const claimed = await ticketTicketEdit<{ticket: {stateId: string}}>(
                    {ticketId: ticket.ticketId, patch: {stateId: 'claimed'}},
                    $meta,
                );
                assert.equal(claimed.ticket.stateId, 'claimed', 'the first move is written');
                const started = await ticketTicketEdit<{ticket: {stateId: string}}>(
                    {ticketId: ticket.ticketId, patch: {stateId: 'inProgress'}},
                    $meta,
                );
                assert.equal(
                    started.ticket.stateId,
                    'inProgress',
                    'and the second follows from it',
                );
            },
        ]),
}));
