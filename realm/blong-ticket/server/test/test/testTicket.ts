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
            ticketTicketGet,
            ticketTicketRemove,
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
                        'backlog',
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

                // The browse table sends the column the reader clicked (`@@F-908`).
                async function anOrderedReadFollowsTheColumn(
                    assert: IAssert,
                    {$meta}: {$meta: IMeta},
                ) {
                    const marker = `ENT-SORT-${Math.random().toString(36).slice(2, 8)}`;
                    for (const suffix of ['A', 'B']) {
                        await ticketTicketAdd(
                            {
                                ticket: {
                                    ticketTitle: `${marker} ${suffix}`,
                                    ticketTypeId: 'task',
                                },
                            },
                            $meta,
                        );
                    }
                    const descending = (await ticketTicketFind(
                        {
                            search: marker,
                            orderBy: [{field: 'ticketTitle', dir: 'DESC'}],
                            paging: {pageNumber: 1, pageSize: 10},
                        },
                        $meta,
                    )) as Array<{ticketTitle: string}>;
                    assert.deepEqual(
                        descending.map(row => row.ticketTitle),
                        [`${marker} B`, `${marker} A`],
                        'the header order is the order the rows come back in',
                    );
                    const ascending = (await ticketTicketFind(
                        {
                            search: marker,
                            orderBy: [{field: 'ticketTitle', dir: 'ASC'}],
                            paging: {pageNumber: 1, pageSize: 10},
                        },
                        $meta,
                    )) as Array<{ticketTitle: string}>;
                    assert.deepEqual(
                        ascending.map(row => row.ticketTitle),
                        [`${marker} A`, `${marker} B`],
                        'and the other direction reverses it',
                    );
                },

                // A tag is a GitHub label, and a label may hold a space (`@@D-1102`).
                async function aTagWithASpaceRoundTrips(assert: IAssert, {$meta}: {$meta: IMeta}) {
                    const created = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: `ENT-TAGS-${Date.now()}`,
                                ticketTypeId: 'task',
                                tagText: 'autorelease: pending\nboard lane',
                            },
                        },
                        $meta,
                    )) as {ticket: {ticketId: string}};
                    const got = (await ticketTicketGet(
                        {ticketId: created.ticket.ticketId},
                        $meta,
                    )) as {ticket: {tagText: string}; tag: Array<{tagName: string}>};
                    assert.deepEqual(
                        got.tag.map(item => item.tagName).sort(),
                        ['autorelease: pending', 'board lane'],
                        'the newline separates the tags and the space stays inside one',
                    );
                    assert.equal(
                        got.ticket.tagText,
                        'autorelease: pending\nboard lane',
                        'and the chips field reads them back the way it wrote them',
                    );
                },

                // The saved value replaces the form's own, so it must carry the tags and the
                // assignees the form loaded (`@@T-892`).
                async function aSaveAnswersWithItsTagsAndAssignees(
                    assert: IAssert,
                    {$meta}: {$meta: IMeta},
                ) {
                    const created = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: `ENT-SAVE-${Date.now()}`,
                                ticketTypeId: 'task',
                                tagText: 'board lane',
                            },
                        },
                        $meta,
                    )) as {ticket: {ticketId: string}};
                    const changed = (await ticketTicketEdit(
                        {
                            ticketId: created.ticket.ticketId,
                            ticket: {
                                ticketId: created.ticket.ticketId,
                                ticketTitle: 'ENT-SAVE renamed',
                                tagText: ['board lane', 'autorelease: pending'].join('\n'),
                            },
                            assignee: [{assigneeName: 'Local Holder', assigneeKind: 'user'}],
                        },
                        $meta,
                    )) as {
                        ticket: {tagText?: string};
                        tag: Array<{tagName: string}>;
                        assignee: Array<{assigneeName?: string}>;
                    };
                    assert.equal(
                        changed.ticket.tagText,
                        'autorelease: pending\nboard lane',
                        'the answer carries the chips text, so the page keeps showing the tags',
                    );
                    assert.equal(changed.tag.length, 2, 'and the tag rows');
                    assert.ok(
                        changed.assignee.some(item => item.assigneeName === 'Local Holder'),
                        'and the local assignee the form added',
                    );
                },

                // A ticket may carry the chat channel its session asks in (`@@D-1136`), set when
                // the plan tooling publishes it and readable by the worker that claims it.
                async function aTicketCarriesTheChannelItsSessionAsksIn(
                    assert: IAssert,
                    {$meta}: {$meta: IMeta},
                ) {
                    const created = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: `ENT-CHANNEL-${Date.now()}`,
                                ticketTypeId: 'task',
                                platformName: 'slack',
                                accountAlias: 'blong-bot',
                                conversationId: 'C-plan-1',
                            },
                        },
                        $meta,
                    )) as {
                        ticket: {
                            ticketId: string;
                            platformName?: string;
                            accountAlias?: string;
                            conversationId?: string;
                        };
                    };
                    const ticketId = created.ticket.ticketId;
                    assert.equal(created.ticket.platformName, 'slack', 'the platform is stored');
                    assert.equal(created.ticket.accountAlias, 'blong-bot', 'and the account');
                    assert.equal(created.ticket.conversationId, 'C-plan-1', 'and the conversation');
                    await ticketTicketEdit({ticketId, patch: {conversationId: 'C-plan-2'}}, $meta);
                    const found = (await ticketTicketGet({ticketId}, $meta)) as {
                        ticket: {
                            platformName?: string;
                            accountAlias?: string;
                            conversationId?: string;
                        };
                    };
                    assert.equal(
                        found.ticket.conversationId,
                        'C-plan-2',
                        'an edit moves the ticket to the channel it names',
                    );
                    assert.equal(
                        found.ticket.platformName,
                        'slack',
                        'and leaves the other channel fields alone',
                    );
                },

                // The browse page deletes the selected row (`@@D-1098`).
                async function aTicketCanBeRemoved(assert: IAssert, {$meta}: {$meta: IMeta}) {
                    const ticketTitle = `ENT-REMOVE-${Date.now()}`;
                    const created = (await ticketTicketAdd(
                        {ticket: {ticketTitle, ticketTypeId: 'task'}},
                        $meta,
                    )) as {ticket: {ticketId: string}};
                    const ticketId = created.ticket.ticketId;
                    const removed = (await ticketTicketRemove({ticketId}, $meta)) as {
                        removed?: boolean;
                    };
                    assert.equal(removed.removed, true, 'the ticket is removed');
                    const found = (await ticketTicketFind(
                        {filterBy: {ticketTitle}, paging: {pageNumber: 1, pageSize: 10}},
                        $meta,
                    )) as Array<{ticketId: string}>;
                    assert.equal(found.length, 0, 'and the list no longer holds it');
                    let missing = false;
                    try {
                        await ticketTicketGet({ticketId}, $meta);
                    } catch {
                        missing = true;
                    }
                    assert.ok(missing, 'a read of it is the realm’s not-found');
                    const again = (await ticketTicketRemove({ticketId}, $meta)) as {
                        removed?: boolean;
                    };
                    assert.equal(again.removed, false, 'and a second removal is not a failure');
                },
            ]),
    }),
);
