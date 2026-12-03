import {type IAssert, type IMeta, handler} from '@feasibleone/blong';

/**
 * server/test/test/testSprint.ts — the sprint a board is drawn from (`@@T-891`).
 *
 * Registers as the `test.sprint` group. It proves the three things the board depends on: a sprint
 * can be created, its status moves, and the active one answers first — the order is what lets the
 * board open on the sprint being worked without the page sorting anything itself.
 */
export default handler(
    ({
        lib: {group},
        handler: {loginTokenCreate, ticketSprintAdd, ticketSprintEdit, ticketSprintFind},
    }) => ({
        testSprint: ({name = 'sprint flow'}: {name?: string} = {}) =>
            group(name)([
                // 1. Authenticate as the administrator the seeds create.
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
                        result.permissions.includes('ticketSprintAdd'),
                        'testAdmin permission map includes ticketSprintAdd',
                    );
                    return result;
                },

                // 2. Two planned sprints are created, so the ordering has something to separate.
                async function addSprint(assert: IAssert, {$meta}: {$meta: IMeta}) {
                    const added = await ticketSprintAdd<{
                        sprint: {sprintId: string; sprintStatus: string};
                    }>(
                        {
                            sprint: {
                                sprintName: 'Sprint test planned',
                                sprintStatus: 'planned',
                                sprintSort: 90,
                            },
                        },
                        $meta,
                    );
                    assert.ok(added.sprint.sprintId, 'the sprint is created with an id');
                    assert.equal(added.sprint.sprintStatus, 'planned', 'and starts planned');

                    const later = await ticketSprintAdd<{sprint: {sprintId: string}}>(
                        {
                            sprint: {
                                sprintName: 'Sprint test later',
                                sprintStatus: 'planned',
                                sprintSort: 95,
                            },
                        },
                        $meta,
                    );
                    assert.ok(later.sprint.sprintId, 'a second planned sprint is created');
                    return {...added.sprint, laterId: later.sprint.sprintId};
                },

                // 3. The second one is activated.
                async function editSprint(
                    assert: IAssert,
                    {
                        $meta,
                        addSprint,
                    }: {$meta: IMeta; addSprint: Promise<{sprintId: string; laterId: string}>},
                ) {
                    const {laterId} = await addSprint;
                    const edited = await ticketSprintEdit<{sprint: {sprintStatus: string}}>(
                        {sprintId: laterId, patch: {sprintStatus: 'active'}},
                        $meta,
                    );
                    assert.equal(edited.sprint.sprintStatus, 'active', 'the status is written');
                    return {sprintId: laterId};
                },

                // 4. The activated sprint answers ahead of the planned one, whatever else is active.
                async function findSprint(
                    assert: IAssert,
                    {
                        $meta,
                        addSprint,
                        editSprint,
                        login,
                    }: {
                        $meta: IMeta;
                        addSprint: Promise<{sprintId: string; laterId: string}>;
                        editSprint: Promise<{sprintId: string}>;
                        login: Promise<unknown>;
                    },
                ) {
                    await login;
                    const planned = await addSprint;
                    const active = await editSprint;
                    const found = await ticketSprintFind<{
                        sprints: Array<{sprintId: string; sprintStatus: string}>;
                    }>({limit: 500}, $meta);
                    const order = (id: string) =>
                        found.sprints.findIndex(row => row.sprintId === id);
                    assert.equal(
                        found.sprints[0]?.sprintStatus,
                        'active',
                        'an active sprint is the first answer',
                    );
                    assert.ok(
                        order(active.sprintId) >= 0 &&
                            order(active.sprintId) < order(planned.sprintId),
                        'the activated sprint answers ahead of the sprint left planned',
                    );
                },
            ]),
    }),
);
