/* eslint-disable @typescript-eslint/no-explicit-any -- the aggregate rows are loose records. */
import {type IAssert, type IMeta, handler} from '@feasibleone/blong';

interface IParticipationRow {
    participationId: string;
    athleteId: string;
    editionId: string;
    sportId: string;
    participationFormat: string;
    participationStatus: string;
    teamName?: string | null;
}

interface IAggregate {
    athlete: {athleteId: string; personName?: string; [key: string]: unknown};
    participation: IParticipationRow[];
    campaign?: Array<Record<string, any>>;
    qualification?: Array<Record<string, any>>;
}

const rowsOf = (result: unknown): Array<Record<string, any>> => {
    if (Array.isArray(result)) return result as Array<Record<string, any>>;
    const items = (result as {items?: unknown} | undefined)?.items;
    return Array.isArray(items) ? (items as Array<Record<string, any>>) : [];
};

/**
 * `test.multi.crud` — the real athlete/participation persistence round trip: generated keys
 * and derived values, aggregate reads, added/edited/deleted envelope writes, host scoping and
 * validation refusals. Fixtures (sport/competition/edition/athletes/participations) are created
 * and removed by the run (`@@D-1341`).
 */
export default handler(
    ({
        lib: {group},
        handler: {
            loginTokenCreate,
            sportAthleteAdd,
            sportAthleteEdit,
            sportAthleteGet,
            sportAthleteRemove,
            sportCompetitionAdd,
            sportCompetitionRemove,
            sportCycleFind,
            sportEditionAdd,
            sportEditionRemove,
            sportParticipationRemove,
            sportSportFind,
        },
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

                async function fixtures(assert: IAssert, {$meta}: {$meta: IMeta}) {
                    const [sport] = rowsOf(
                        await sportSportFind(
                            {
                                paging: {pageNumber: 1, pageSize: 1},
                                filterBy: {sportName: 'Athletics'},
                            },
                            $meta,
                        ),
                    );
                    assert.ok(sport?.sportId, 'the Athletics seed sport is present');
                    const tag = `${Date.now()}`;
                    const competitionName = `Multi-crud Competition ${tag}`;
                    const competition = await sportCompetitionAdd<{
                        competition: {competitionId: string};
                    }>(
                        {
                            competition: {
                                competitionId: 'uuid',
                                competitionName,
                                competitionKind: 'olympicGames',
                                competitionStatus: 'active',
                                sportId: sport.sportId,
                            },
                        },
                        $meta,
                    );
                    const competitionId = competition.competition.competitionId;
                    const editionName = `Multi-crud Edition ${tag}`;
                    const edition = await sportEditionAdd<{edition: {editionId: string}}>(
                        {
                            edition: {
                                editionId: 'ulid',
                                competitionId,
                                editionName,
                                editionYear: 2036,
                                editionStatus: 'planned',
                            },
                        },
                        $meta,
                    );
                    return {
                        sportId: sport.sportId as string,
                        competitionId,
                        editionId: edition.edition.editionId,
                    };
                },

                async function addAggregate(
                    assert: IAssert,
                    {
                        $meta,
                        fixtures: fx,
                    }: { $meta: IMeta; fixtures: Promise<{sportId: string; editionId: string}> },
                ) {
                    const {sportId, editionId} = await fx;
                    const result = await sportAthleteAdd<IAggregate>(
                        {
                            athlete: {
                                firstName: 'Multi',
                                lastName: 'Crud',
                                athleteStatus: 'active',
                            },
                            participation: {
                                added: [
                                    {
                                        athleteId: 'forged-athlete-id',
                                        editionId,
                                        sportId,
                                        participationFormat: 'individual',
                                        participationStatus: 'planned',
                                        teamName: 'Multi-crud first',
                                    } as unknown as IParticipationRow,
                                ],
                            },
                        },
                        $meta,
                    );
                    assert.ok(result.athlete.athleteId, 'add generates the main key');
                    assert.equal(result.athlete.personName, 'Multi Crud', 'derived name returned');
                    assert.equal(result.participation.length, 1, 'related row returned');
                    const row = result.participation[0];
                    assert.ok(row.participationId, 'add generates the related key');
                    assert.equal(
                        row.athleteId,
                        result.athlete.athleteId,
                        'forged FK receives the host athlete id',
                    );
                    return result;
                },

                async function getAggregate(
                    assert: IAssert,
                    {
                        $meta,
                        addAggregate: added,
                    }: { $meta: IMeta; addAggregate: Promise<IAggregate> },
                ) {
                    const created = await added;
                    const got = await sportAthleteGet<IAggregate>(
                        {athleteId: created.athlete.athleteId},
                        $meta,
                    );
                    assert.equal(got.athlete.athleteId, created.athlete.athleteId, 'get main');
                    assert.equal(got.participation.length, 1, 'get returns the persisted related row');
                    assert.equal(
                        got.participation[0].participationId,
                        created.participation[0].participationId,
                        'the generated related key is persisted',
                    );
                    return {created, got};
                },

                async function editAggregate(
                    assert: IAssert,
                    {
                        $meta,
                        getAggregate: loaded,
                        fixtures: fx,
                    }: {
                        $meta: IMeta;
                        getAggregate: Promise<{created: IAggregate; got: IAggregate}>;
                        fixtures: Promise<{sportId: string; editionId: string}>;
                    },
                ) {
                    const {created, got} = await loaded;
                    const {sportId, editionId} = await fx;
                    const original = got.participation[0];
                    const athleteId = created.athlete.athleteId;

                    const edited = await sportAthleteEdit<IAggregate>(
                        {
                            athlete: {athleteId, athleteStatus: 'retired'},
                            participation: {
                                added: [
                                    {
                                        editionId,
                                        sportId,
                                        participationFormat: 'individual',
                                        participationStatus: 'planned',
                                        teamName: 'Multi-crud second',
                                    },
                                ],
                                edited: [
                                    {
                                        ...original,
                                        participationStatus: 'withdrawn',
                                        teamName: 'Multi-crud edited',
                                    },
                                ],
                            },
                        },
                        $meta,
                    );
                    assert.equal(edited.participation.length, 2, 'added related row stored');
                    const editedRow = edited.participation.find(
                        row => row.participationId === original.participationId,
                    );
                    assert.equal(editedRow?.participationStatus, 'withdrawn', 'edited row applied');
                    assert.equal(editedRow?.teamName, 'Multi-crud edited', 'edited field changed');
                    const addedRow = edited.participation.find(
                        row => row.teamName === 'Multi-crud second',
                    );
                    assert.ok(addedRow?.participationId, 'added row received a key');
                    assert.equal(addedRow?.athleteId, athleteId, 'added row carries the host id');

                    const afterDelete = await sportAthleteEdit<IAggregate>(
                        {
                            athlete: {athleteId},
                            participation: {deleted: [addedRow!.participationId]},
                        },
                        $meta,
                    );
                    assert.equal(afterDelete.participation.length, 1, 'deleted row removed');
                    assert.equal(
                        afterDelete.participation[0].participationId,
                        original.participationId,
                        'the remaining row is the edited one',
                    );

                    const afterGet = await sportAthleteGet<IAggregate>({athleteId}, $meta);
                    assert.equal(afterGet.participation.length, 1, 'fresh get sees the deletion');
                    assert.equal(
                        afterGet.participation[0].participationStatus,
                        'withdrawn',
                        'fresh get sees the edit',
                    );
                    return {edited, original, addedRow: addedRow!};
                },

                async function olympicDetails(
                    assert: IAssert,
                    {
                        $meta,
                        getAggregate: loaded,
                        fixtures: fx,
                    }: {
                        $meta: IMeta;
                        getAggregate: Promise<{created: IAggregate; got: IAggregate}>;
                        fixtures: Promise<{sportId: string; editionId: string}>;
                    },
                ) {
                    const {created} = await loaded;
                    const {sportId} = await fx;
                    const athleteId = created.athlete.athleteId;
                    const [cycle] = rowsOf(
                        await sportCycleFind(
                            {
                                paging: {pageNumber: 1, pageSize: 1},
                                filterBy: {cycleName: 'Paris 2024'},
                            },
                            $meta,
                        ),
                    );
                    assert.ok(cycle?.cycleId, 'the Paris 2024 seed cycle exists');
                    const added = await sportAthleteEdit<IAggregate>(
                        {
                            athlete: {athleteId},
                            campaign: {
                                added: [
                                    {
                                        cycleId: cycle.cycleId,
                                        olympicStatus: 'candidate',
                                        ratingOrganisationName: 'Tap rating body',
                                    },
                                ],
                            },
                            qualification: {
                                added: [
                                    {
                                        cycleId: cycle.cycleId,
                                        sportId,
                                        qualificationKind: 'quota',
                                        qualificationStatus: 'pending',
                                        basisNote: 'Tap qualification basis',
                                    },
                                ],
                            },
                        },
                        $meta,
                    );
                    assert.equal(added.campaign?.length, 1, 'campaign detail added');
                    assert.equal(added.qualification?.length, 1, 'qualification detail added');
                    const campaign = added.campaign![0];
                    const qualification = added.qualification![0];
                    assert.ok(campaign?.campaignId, 'campaign received a generated key');
                    assert.ok(qualification?.qualificationId, 'qualification received a generated key');
                    assert.equal(campaign.athleteId, athleteId, 'campaign carries the host id');
                    assert.equal(
                        qualification.athleteId,
                        athleteId,
                        'qualification carries the host id',
                    );
                    const edited = await sportAthleteEdit<IAggregate>(
                        {
                            athlete: {athleteId},
                            campaign: {
                                edited: [
                                    {
                                        campaignId: campaign.campaignId,
                                        olympicStatus: 'qualified',
                                        ratingOrganisationName: 'Tap rating edited',
                                    },
                                ],
                            },
                            qualification: {
                                edited: [
                                    {
                                        qualificationId: qualification.qualificationId,
                                        qualificationStatus: 'confirmed',
                                        basisNote: 'Tap basis edited',
                                    },
                                ],
                                deleted: [qualification.qualificationId],
                            },
                        },
                        $meta,
                    );
                    assert.equal(
                        edited.campaign?.find(row => row.campaignId === campaign.campaignId)
                            ?.olympicStatus,
                        'qualified',
                        'campaign detail edited through the procedure',
                    );
                    assert.equal(
                        edited.qualification?.some(
                            row => row.qualificationId === qualification.qualificationId,
                        ),
                        false,
                        'qualification detail deleted through the procedure',
                    );
                    const fresh = await sportAthleteGet<IAggregate>({athleteId}, $meta);
                    assert.equal(fresh.campaign?.length, 1, 'fresh get returns the campaign detail');
                    assert.equal(
                        fresh.campaign![0].ratingOrganisationName,
                        'Tap rating edited',
                        'fresh get sees the campaign edit',
                    );
                    assert.equal(fresh.qualification?.length, 0, 'fresh get sees the deletion');
                    assert.equal(
                        (fresh as unknown as Record<string, unknown>).campaigns,
                        undefined,
                        'the read-only campaigns projection is retired',
                    );
                    await sportAthleteEdit(
                        {
                            athlete: {athleteId},
                            campaign: {deleted: [campaign.campaignId]},
                        },
                        $meta,
                    );
                    return {cycleId: cycle.cycleId as string};
                },

                async function scope(
                    assert: IAssert,
                    {
                        $meta,
                        getAggregate: loaded,
                        fixtures: fx,
                    }: {
                        $meta: IMeta;
                        getAggregate: Promise<{created: IAggregate; got: IAggregate}>;
                        fixtures: Promise<{sportId: string; editionId: string}>;
                    },
                ) {
                    const {created, got} = await loaded;
                    const {sportId, editionId} = await fx;
                    const original = got.participation[0];
                    const second = await sportAthleteAdd<IAggregate>(
                        {
                            athlete: {
                                firstName: 'Other',
                                lastName: 'Athlete',
                                athleteStatus: 'active',
                            },
                            participation: {
                                added: [
                                    {
                                        editionId,
                                        sportId,
                                        participationFormat: 'individual',
                                        participationStatus: 'planned',
                                        teamName: 'Other athlete row',
                                    },
                                ],
                            },
                        },
                        $meta,
                    );
                    const otherAthleteId = second.athlete.athleteId;
                    try {
                        await assert.rejects(
                            async () => {
                                await sportAthleteEdit(
                                    {
                                        athlete: {
                                            athleteId: otherAthleteId,
                                            athleteStatus: 'active',
                                        },
                                        participation: {
                                            edited: [
                                                {
                                                    ...original,
                                                    athleteId: otherAthleteId,
                                                    participationStatus: 'cancelled',
                                                },
                                            ],
                                        },
                                    },
                                    $meta,
                                );
                            },
                            'editing another athlete row is rejected',
                        );
                        await sportAthleteEdit(
                            {
                                athlete: {athleteId: otherAthleteId},
                                participation: {deleted: [original.participationId]},
                            },
                            $meta,
                        );
                        const first = await sportAthleteGet<IAggregate>(
                            {athleteId: created.athlete.athleteId},
                            $meta,
                        );
                        assert.ok(
                            first.participation.some(
                                row => row.participationId === original.participationId,
                            ),
                            'deleting a key through the wrong athlete leaves the host row intact',
                        );
                    } finally {
                        try {
                            await sportAthleteRemove({athleteId: otherAthleteId}, $meta);
                        } catch {
                            // already removed
                        }
                    }
                    return {otherAthleteId};
                },

                async function rejectsMalformed(assert: IAssert, {$meta, addAggregate: added}: {$meta: IMeta; addAggregate: Promise<IAggregate>}) {
                    const created = await added;
                    const athleteId = created.athlete.athleteId;
                    await assert.rejects(
                        async () => {
                            await sportAthleteEdit(
                                {
                                    athlete: {athleteId},
                                    participation: {added: 'not-an-array'},
                                } as any,
                                $meta,
                            );
                        },
                        'a malformed change envelope is rejected',
                    );
                    await assert.rejects(
                        async () => {
                            await sportAthleteEdit(
                                {
                                    athlete: {athleteId},
                                    participation: {added: [], unknownKey: []},
                                } as any,
                                $meta,
                            );
                        },
                        'an unknown change envelope key is rejected',
                    );
                    await assert.rejects(
                        async () => {
                            await sportAthleteEdit(
                                {
                                    athlete: {athleteId},
                                    participation: {
                                        added: [
                                            {
                                                editionId: created.participation[0].editionId,
                                                participationFormat: 'individual',
                                                participationStatus: 'planned',
                                            },
                                        ],
                                    },
                                } as any,
                                $meta,
                            );
                        },
                        'an added row missing a required column is rejected',
                    );
                },

                async function cleanup(
                    assert: IAssert,
                    {
                        $meta,
                        fixtures: fx,
                        addAggregate: added,
                        scope: scoped,
                    }: {
                        $meta: IMeta;
                        fixtures: Promise<{competitionId: string; editionId: string}>;
                        addAggregate: Promise<IAggregate>;
                        scope: Promise<{otherAthleteId: string}>;
                    },
                ) {
                    const remove = async (fn: (params: any, meta: IMeta) => Promise<unknown>, params: object) => {
                        try {
                            await fn(params, $meta);
                        } catch {
                            // already removed by a cascade or an earlier step
                        }
                    };
                    try {
                        const created = await added;
                        for (const row of created.participation ?? []) {
                            await remove(sportParticipationRemove as never, {
                                participationId: row.participationId,
                            });
                        }
                        await remove(sportAthleteRemove as never, {
                            athleteId: created.athlete.athleteId,
                        });
                    } catch {
                        // fixture creation failed before the athlete existed
                    }
                    try {
                        const {otherAthleteId} = await scoped;
                        await remove(sportAthleteRemove as never, {athleteId: otherAthleteId});
                    } catch {
                        // scoping step failed before creating the second athlete
                    }
                    try {
                        const {editionId, competitionId} = await fx;
                        await remove(sportEditionRemove as never, {editionId});
                        await remove(sportCompetitionRemove as never, {competitionId});
                    } catch {
                        // fixture creation failed
                    }
                    assert.ok(true, 'fixtures cleaned up');
                },
            ]),
    }),
);
