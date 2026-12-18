/* eslint-disable @typescript-eslint/no-explicit-any -- the aggregate rows are loose records. */
import {type IAssert, type IMeta, handler} from '@feasibleone/blong';

/**
 * `test.multi.crud` — phase-1 in-memory athlete/participation round trip: generated
 * keys and derived values, aggregate reads, and added/edited/deleted envelope writes.
 */
export default handler(
    ({
        lib: {group},
        handler: {loginTokenCreate, testAthleteAdd, testAthleteGet, testAthleteEdit},
    }) => ({
        testMultiCrud: ({name = 'sport multi-crud contract'}: {name?: string} = {}) =>
            group(name)([
                async function login(assert: IAssert, {$meta}: {$meta: IMeta}) {
                    const result = await loginTokenCreate<{access_token: string}>(
                        {username: 'testAdmin', password: 'testPassword'},
                        $meta,
                    );
                    assert.ok(result.access_token, 'login succeeds');
                    return result;
                },

                async function addAggregate(assert: IAssert, {$meta}: {$meta: IMeta}) {
                    const result = await testAthleteAdd<{
                        athlete: {athleteId: string; personName: string};
                        participation: Array<{
                            participationId: string;
                            athleteId: string;
                            editionId: string;
                        }>;
                    }>(
                        {
                            athlete: {
                                firstName: 'Multi',
                                lastName: 'Crud',
                                athleteStatus: 'active',
                            },
                            participation: {
                                added: [
                                    {
                                        editionId: 'edition-1',
                                        sportId: 'sport-1',
                                        participationFormat: 'individual',
                                        participationStatus: 'planned',
                                    },
                                ],
                                edited: [],
                                deleted: [],
                            },
                        },
                        $meta,
                    );
                    assert.ok(result.athlete.athleteId, 'add generates the main key');
                    assert.equal(result.athlete.personName, 'Multi Crud', 'derived name returned');
                    assert.equal(result.participation.length, 1, 'related row returned');
                    assert.ok(
                        result.participation[0].participationId,
                        'add generates the related key',
                    );
                    assert.equal(
                        result.participation[0].athleteId,
                        result.athlete.athleteId,
                        'related row carries the host key',
                    );
                    return result;
                },

                async function getAggregate(
                    assert: IAssert,
                    {$meta, addAggregate: added}: {$meta: IMeta; addAggregate: any},
                ) {
                    const created = await added;
                    const got = await testAthleteGet<{
                        athlete: {athleteId: string};
                        participation: Array<{participationId: string}>;
                    }>({athleteId: created.athlete.athleteId}, $meta);
                    assert.equal(got.athlete.athleteId, created.athlete.athleteId, 'get main');
                    assert.equal(got.participation.length, 1, 'get returns related rows');
                    return {created, got};
                },

                async function editAggregate(
                    assert: IAssert,
                    {$meta, getAggregate: loaded}: {$meta: IMeta; getAggregate: any},
                ) {
                    const {created, got} = await loaded;
                    const firstId = got.participation[0].participationId;
                    const result = await testAthleteEdit<{
                        athlete: {athleteId: string};
                        participation: Array<{participationId: string; participationStatus?: string; editionId?: string}>;
                    }>(
                        {
                            athlete: {
                                athleteId: created.athlete.athleteId,
                                athleteStatus: 'retired',
                            },
                            participation: {
                                added: [{editionId: 'edition-2'}],
                                edited: [{participationId: firstId, participationStatus: 'withdrawn'}],
                                deleted: [],
                            },
                        },
                        $meta,
                    );
                    assert.equal(result.participation.length, 2, 'added related row stored');
                    const edited = result.participation.find(r => r.participationId === firstId);
                    assert.equal(edited?.participationStatus, 'withdrawn', 'edited row applied');
                    const addedRow = result.participation.find(r => r.editionId === 'edition-2');
                    assert.ok(addedRow?.participationId, 'added row received a key');

                    const afterDelete = await testAthleteEdit<{participation: Array<{participationId: string}>}>(
                        {
                            athlete: {athleteId: created.athlete.athleteId},
                            participation: {deleted: [addedRow!.participationId!]},
                        },
                        $meta,
                    );
                    assert.equal(afterDelete.participation.length, 1, 'deleted row removed');
                    return result;
                },

                async function rejectsMalformed(
                    assert: IAssert,
                    {$meta}: {$meta: IMeta},
                ) {
                    await assert.rejects(
                        async () => {
                            await testAthleteEdit(
                                {
                                    athlete: {athleteId: 'missing'},
                                    participation: {added: 'not-an-array'},
                                } as any,
                                $meta,
                            );
                        },
                        'malformed change envelope is rejected',
                    );
                },
            ]),
    }),
);
