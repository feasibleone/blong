import {type IAssert, type IMeta, handler} from '@feasibleone/blong';

/**
 * server/test/test/testBoard.ts — the reads a board makes, and the row it draws from (`@@T-886`).
 *
 * The board's arithmetic is a pure module with its own unit test; what this group proves is the
 * server half of the three reads: the workflow answers its states in `sortOrder` with the moves
 * between them, and a ticket page carries the tags a lane groups by, because a board that had to
 * read every card again would turn one query into a card's worth of them.
 *
 * The drawing itself — four columns, a lane per type, a card in its lane — is the Playwright spec's
 * to prove; what a tap group can hold is that the page it draws from is the page it needs.
 */
export default handler(
    ({
        lib: {group},
        handler: {loginTokenCreate, ticketWorkflowGet, ticketTicketAdd, ticketTicketFind},
    }) => ({
        testBoard: ({name = 'board reads'}: {name?: string} = {}) =>
            group(name)([
                async function login(assert: IAssert, {$meta}: {$meta: IMeta}) {
                    const result = await loginTokenCreate<{
                        access_token: string;
                        permissions: string[];
                    }>({username: 'testAdmin', password: 'testPassword'}, $meta);
                    assert.ok(
                        typeof result.access_token === 'string' && result.access_token.length > 0,
                        'login returns a token',
                    );
                    assert.ok(
                        result.permissions.includes('ticketWorkflowGet'),
                        'the administrator may read a workflow',
                    );
                },

                async function theWorkflowAnswersItsColumns(
                    assert: IAssert,
                    {$meta}: {$meta: IMeta},
                ) {
                    const {workflow} = await ticketWorkflowGet<{
                        workflow: {
                            workflowId: string;
                            initialStateId?: string;
                            states: Array<{stateId: string; sortOrder?: number}>;
                            transitions: Array<{fromStateId: string; toStateId: string}>;
                        };
                    }>({workflowId: 'plan'}, $meta);
                    assert.ok(workflow.states.length >= 4, 'the workflow has columns to draw');
                    const orders = workflow.states.map(state => state.sortOrder ?? 0);
                    assert.deepEqual(
                        orders,
                        [...orders].sort((left, right) => left - right),
                        'and hands them over in the order the workflow declared',
                    );
                    assert.ok(
                        workflow.transitions.some(
                            move => move.fromStateId === 'todo' && move.toStateId === 'inProgress',
                        ),
                        'the moves a drop is allowed by come with them',
                    );
                    assert.ok(workflow.initialStateId, 'and the state a ticket starts in is named');
                },

                async function aTicketPageCarriesItsTags(assert: IAssert, {$meta}: {$meta: IMeta}) {
                    const title = `ENT-BOARD-${Date.now()}`;
                    await ticketTicketAdd(
                        {
                            ticket: {ticketTitle: title, ticketTypeId: 'task'},
                            tag: [{tagName: 'board'}, {tagName: 'lane'}],
                        },
                        $meta,
                    );
                    const rows = await ticketTicketFind<
                        Array<{ticketTitle: string; tagName?: string[]}>
                    >(
                        {paging: {pageNumber: 1, pageSize: 20}, filterBy: {ticketTitle: title}},
                        $meta,
                    );
                    assert.equal(rows.length, 1, 'the page holds the ticket this run made');
                    assert.deepEqual(
                        [...(rows[0]?.tagName ?? [])].sort(),
                        ['board', 'lane'],
                        'and the tags a lane groups by ride with the row',
                    );
                },
            ]),
    }),
);
