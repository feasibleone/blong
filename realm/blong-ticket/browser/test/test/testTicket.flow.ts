import {type IAssert, type IMeta, handler} from '@feasibleone/blong';

/**
 * Extract the HTTP status code from an error thrown by the handler proxy
 * (JSON-RPC codec or MLE errorReceive path).
 */
function getHttpStatus(err: unknown): number | undefined {
    const e = err as Record<string, unknown>;
    return (
        ((e.res as Record<string, unknown>)?.statusCode as number | undefined) ??
        (e.statusCode as number | undefined) ??
        ((e.params as Record<string, unknown>)?.code as number | undefined)
    );
}

/**
 * browser/test/test/testTicket.flow.ts — HTTP-level access control test.
 *
 * Runs against the live gateway (via the blong-test backend adapter) with
 * `gateway.authorize` enabled:
 *  - no token               → 401
 *  - `testViewer` (no `ticket` capability) → 403
 *  - `testAdmin` (Admin → ticketManage)    → 200 (add + find succeed)
 *
 * Registered as the `test.ticket.flow` group (browser-test.ts watch.test).
 */
export default handler(
    ({lib: {group}, handler: {loginTokenCreate, ticketTicketAdd, ticketTicketFind}}) => ({
        testTicketFlow: ({name = 'ticket flow browser'}: {name?: string} = {}) =>
            group(name)([
                // 1. No auth: protected `ticket` call without any token → 401.
                async function httpNoAuth(assert: IAssert, {$meta}: {$meta: IMeta}) {
                    try {
                        await ticketTicketFind(
                            {paging: {pageNumber: 1, pageSize: 10}},
                            {...$meta, expect: 'gateway.jwtMissingHeader'},
                        );
                        assert.fail('ticketTicketFind should have thrown without auth');
                    } catch (err: unknown) {
                        const status = getHttpStatus(err);
                        assert.equal(status, 401, 'ticket.ticket.find without auth returns 401');
                    }
                },

                // 2. Auth denied: testViewer has no `ticket` capability → 403.
                async function httpAuthDeny(assert: IAssert, {$meta}: {$meta: IMeta}) {
                    await loginTokenCreate(
                        {username: 'testViewer', password: 'testPassword'},
                        $meta,
                    );
                    try {
                        await ticketTicketAdd(
                            {
                                ticket: {
                                    ticketTitle: `ENT-DENIED-${Date.now()}`,
                                    ticketTypeId: 'task',
                                },
                            },
                            {...$meta, expect: 'gateway.notAllowed'},
                        );
                        assert.fail('ticketTicketAdd should have thrown for unauthorized user');
                    } catch (err: unknown) {
                        const status = getHttpStatus(err);
                        assert.equal(
                            status,
                            403,
                            'ticket.ticket.add without permission returns 403',
                        );
                    }
                },

                // 3. Auth allowed: testAdmin has ticketManage → add + find succeed.
                async function httpAuthPass(assert: IAssert, {$meta}: {$meta: IMeta}) {
                    await loginTokenCreate(
                        {username: 'testAdmin', password: 'testPassword'},
                        $meta,
                    );
                    const ticketName = `ENT-BROWSER-${Date.now()}`;
                    const result = await ticketTicketAdd<{
                        ticket: {ticketId: string; ticketTitle: string};
                    }>(
                        {
                            ticket: {
                                ticketTitle: ticketName,
                                ticketTypeId: 'task',
                            },
                            tag: [{tagName: 'sample'}],
                        },
                        $meta,
                    );
                    assert.ok(result.ticket.ticketId, 'authorized ticket add succeeds');

                    // Filter by the row this run created instead of paging the
                    // whole table: the table keeps growing between runs, so page
                    // 1 of an unfiltered find stops containing the new row once
                    // there are more rows than pageSize.
                    const resultFind = await ticketTicketFind<
                        Array<{ticketId: string; ticketTitle: string}>
                    >(
                        {
                            paging: {pageNumber: 1, pageSize: 10},
                            filterBy: {ticketTitle: ticketName},
                        },
                        $meta,
                    );
                    assert.ok(
                        resultFind.some(item => item.ticketId === result.ticket.ticketId),
                        'authorized ticket find succeeds',
                    );
                },
            ]),
    }),
);
