import {type IAssert, type IMeta, handler} from '@feasibleone/blong';

/**
 * server/test/test/testTicket.ts — server-side `ticket.ticket` flow test.
 *
 * 1. Logs in as `testAdmin` through blong-access (`loginTokenCreate`), asserting
 *    the JWT permission map contains the `ticket` actions (RBAC seed wiring).
 * 2. Creates a `ticket` with tags (`ticket.ticket.add`) — asserts success.
 * 3. Lists `tickets` (`ticket.ticket.find`) — asserts the created one is
 *    returned.
 *
 * Registered as the `test.ticket` group (`integration.watch.test` in index.ts).
 */
export default handler(
    ({
        lib: {group},
        handler: {
            loginTokenCreate,
            ticketTicketAdd,
            ticketTicketFind,
            ticketSprintAdd,
            ticketTicketEdit,
        },
    }) => ({
        testTicket: ({name = 'ticket flow'}: {name?: string} = {}) =>
            group(name)([
                // 1. Authenticate via blong-access and verify the permission map.
                async function login(assert: IAssert, {$meta}: {$meta: IMeta}) {
                    const result = await loginTokenCreate<{
                        access_token: string;
                        permissions: string[];
                    }>({username: 'testAdmin', password: 'testPassword'}, $meta);
                    assert.ok(
                        typeof result.access_token === 'string' && result.access_token.length > 0,
                        'login returns a non-empty access token',
                    );
                    assert.ok(
                        result.permissions.includes('ticketTicketAdd'),
                        'testAdmin permission map includes ticketTicketAdd',
                    );
                    return result;
                },

                // 2. Create a `ticket` with its `tag` detail rows (sibling
                // arrays) — assert both persist.
                async function addTicket(assert: IAssert, {$meta}: {$meta: IMeta}) {
                    const ticketTitle = `ENT-TEST-${Date.now()}`;
                    const result = await ticketTicketAdd<{
                        ticket: {ticketId: string; stateId: string; ticketTitle: string};
                        tag: Array<{tagId: string; tagName: string}>;
                    }>(
                        {
                            ticket: {
                                ticketTitle,
                                ticketTypeId: 'task',
                            },
                            tag: [{tagName: 'plan'}, {tagName: 'sample'}],
                        },
                        $meta,
                    );
                    assert.ok(result.ticket.ticketId, 'ticket add succeeds');
                    assert.equal(
                        result.ticket.stateId,
                        'todo',
                        'the workflow row decides the initial state',
                    );
                    assert.equal(result.tag?.length, 2, 'two detail rows created');
                    return {...result.ticket, ticketTitle};
                },

                // 3. Find `tickets` — the added one must be in the result set.
                async function findTicket(
                    assert: IAssert,
                    {
                        $meta,
                        addTicket: created,
                    }: {
                        $meta: IMeta;
                        addTicket: Awaited<{ticketId: string; ticketTitle: string}>;
                    },
                ) {
                    const ticket = await created;
                    // Filter by the row this run created instead of paging the
                    // whole table: the table keeps growing between runs, so page
                    // 1 of an unfiltered find stops containing the new row once
                    // there are more rows than pageSize.
                    const result = await ticketTicketFind<
                        Array<{ticketId: string; ticketTitle: string}>
                    >(
                        {
                            paging: {pageNumber: 1, pageSize: 10},
                            filterBy: {ticketTitle: ticket.ticketTitle},
                        },
                        $meta,
                    );
                    assert.ok(
                        result.some(item => item.ticketId === ticket.ticketId),
                        'ticket find returns the added ticket',
                    );
                    return result;
                },

                // 4. The browse page opens on the backlog: the tickets no sprint holds, so a
                // ticket a sprint names is absent until the sprint is asked for (`@@T-884`).
                async function theBacklogIsTheDefaultList(
                    assert: IAssert,
                    {
                        $meta,
                        addTicket: created,
                    }: {$meta: IMeta; addTicket: Awaited<{ticketId: string}>},
                ) {
                    const ticket = await created;
                    const sprint = await ticketSprintAdd<{sprint: {sprintId: string}}>(
                        {
                            sprint: {
                                sprintName: `Sprint backlog ${Date.now()}`,
                                sprintStatus: 'planned',
                                sprintSort: 96,
                            },
                        },
                        $meta,
                    );
                    const sprintId = sprint.sprint.sprintId;
                    await ticketTicketEdit({ticketId: ticket.ticketId, patch: {sprintId}}, $meta);
                    const backlog = await ticketTicketFind<
                        Array<{ticketId: string; sprintId?: string | null}>
                    >({backlog: true, paging: {pageNumber: 1, pageSize: 100}}, $meta);
                    assert.ok(
                        backlog.every(row => !row.sprintId),
                        'the backlog holds no ticket a sprint names',
                    );
                    assert.ok(
                        !backlog.some(row => row.ticketId === ticket.ticketId),
                        'so the sprinted ticket is the one that is absent',
                    );
                    const sprinted = await ticketTicketFind<Array<{ticketId: string}>>(
                        {
                            paging: {pageNumber: 1, pageSize: 100},
                            filterBy: {sprintId},
                        },
                        $meta,
                    );
                    assert.ok(
                        sprinted.some(row => row.ticketId === ticket.ticketId),
                        'and the sprint filter is what lists it',
                    );
                },

                // 5. The search box narrows the list. The browse widget puts `search` on every read
                // it makes, so an adapter that drops it answers the unfiltered page however carefully
                // a caller typed — which is what a capture of the list showed: the box full and every
                // row still in the table (`@@F-908`).
                async function theSearchNarrowsTheList(assert: IAssert, {$meta}: {$meta: IMeta}) {
                    const marker = `ENT-SEARCH-${Math.random().toString(36).slice(2, 8)}`;
                    const found = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: `${marker} in the title`,
                                ticketTypeId: 'task',
                            },
                        },
                        $meta,
                    )) as {ticket: {ticketId: string}};
                    const described = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: 'A title the search does not name',
                                ticketDescription: `${marker} is only in the description`,
                                ticketTypeId: 'task',
                            },
                        },
                        $meta,
                    )) as {ticket: {ticketId: string}};
                    const elsewhere = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: `Somewhere ${marker.replace('SEARCH', 'OTHER')}`,
                                ticketTypeId: 'task',
                            },
                        },
                        $meta,
                    )) as {ticket: {ticketId: string}};
                    const rows = await ticketTicketFind<
                        Array<{ticketId: string; ticketTitle: string}>
                    >({search: marker, paging: {pageNumber: 1, pageSize: 50}}, $meta);
                    const ids = rows.map(row => row.ticketId);
                    assert.ok(
                        ids.includes(found.ticket.ticketId),
                        'the title the search names is listed',
                    );
                    assert.ok(
                        ids.includes(described.ticket.ticketId),
                        'and so is the one that carries it in the description',
                    );
                    assert.equal(
                        ids.includes(elsewhere.ticket.ticketId),
                        false,
                        'while a title the search does not name is left out',
                    );
                    const nothing = await ticketTicketFind<Array<{ticketId: string}>>(
                        {search: `nothing-${marker}`, paging: {pageNumber: 1, pageSize: 50}},
                        $meta,
                    );
                    assert.equal(nothing.length, 0, 'a search nothing carries answers no row');
                },
            ]),
    }),
);
