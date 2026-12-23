/**
 * Multi-crud phase 1 — the athlete page edits participation rows through the
 * related detail page and sends the table-keyed change envelope.
 */
import {expect, test} from '@feasibleone/blong-browser/playwright/shared';
import {fillFields} from '@feasibleone/blong-browser/playwright/model';
import {cleanupModel, createAndEditModel, quiet, snapshotName} from '../source/sportPlay.js';

test.use({blongPermissions: true});

const athleteName = 'ENT-PLAY-MC Athlete';
const competitionName = 'ENT-PLAY-MC Competition';
const editionName = 'ENT-PLAY-MC Edition';

async function captureActions(page: import('@playwright/test').Page): Promise<void> {
    await page.evaluate(() => {
        const w = window as unknown as {
            __blongEvents?: {
                on: (type: string, listener: (detail: unknown) => void) => () => void;
            };
            __captured?: Array<{method: string; params: Record<string, unknown>}>;
            __capturedResults?: Array<{method: string; result: Record<string, unknown>}>;
            __offActions?: Array<() => void>;
        };
        w.__captured = [];
        w.__capturedResults = [];
        w.__offActions = [];
        if (!w.__blongEvents) return;
        w.__offActions.push(
            w.__blongEvents.on('action:before', detail => {
                const event = detail as {method: string; params: Record<string, unknown>};
                if (event.method.startsWith('sport.athlete.')) {
                    w.__captured?.push({method: event.method, params: event.params});
                }
            }),
            w.__blongEvents.on('action:success', detail => {
                const event = detail as {method: string; result: Record<string, unknown>};
                if (event.method.startsWith('sport.athlete.')) {
                    w.__capturedResults?.push({method: event.method, result: event.result});
                }
            }),
        );
    });
}

async function captured(page: import('@playwright/test').Page): Promise<{
    actions: Array<{method: string; params: Record<string, unknown>}>;
    results: Array<{method: string; result: Record<string, unknown>}>;
}> {
    return page.evaluate(() => {
        const w = window as unknown as {
            __captured?: Array<{method: string; params: Record<string, unknown>}>;
            __capturedResults?: Array<{method: string; result: Record<string, unknown>}>;
            __offActions?: Array<() => void>;
        };
        for (const off of w.__offActions ?? []) off();
        return {actions: w.__captured ?? [], results: w.__capturedResults ?? []};
    });
}


/** One call to the server through the page's handler proxy. */
async function api<T = unknown>(
    page: import('@playwright/test').Page,
    method: string,
    params: Record<string, unknown> = {},
): Promise<T> {
    await page
        .waitForFunction(
            () => typeof (window as {__blongHandler?: unknown}).__blongHandler === 'object',
            undefined,
            {timeout: 15_000},
        )
        .catch(() => undefined);
    return page.evaluate(
        async ([name, args]) => {
            const handler = (window as {__blongHandler?: Record<string, unknown>}).__blongHandler;
            if (!handler) {
                throw new Error(
                    'the page exposed no `__blongHandler`: the integration intent (testHook) is off',
                );
            }
            return (handler[name] as (p: unknown, m: object) => Promise<unknown>)(args, {});
        },
        [method, params] as [string, Record<string, unknown>],
    ) as Promise<T>;
}

interface IStoredAggregate {
    athlete: Record<string, unknown> & {athleteId: string};
    participation: Array<Record<string, unknown>>;
    campaign?: Array<Record<string, unknown>>;
    qualification?: Array<Record<string, unknown>>;
}

/** Open an athlete's Results tab from the browse page. */
async function openAthleteResults(
    portal: import('@feasibleone/blong-browser/playwright').Portal,
    search: string,
): Promise<void> {
    const {page} = portal;
    await portal.menuClick('sport.athlete.browse');
    await portal.waitForTableData();
    await page.getByTestId('browse-search').fill(search);
    await page.waitForTimeout(600);
    await portal.waitForTableData();
    const rows = page.locator('.p-datatable-tbody tr:not(.p-datatable-emptymessage)');
    await rows.first().click();
    await page.getByTestId('action-component-sport-athlete-open').first().click();
    await portal.waitForFormLoad();
    await portal.waitForFormData();
    await page
        .locator('.p-panelmenu-header-content:visible, .p-panelmenu-header:visible')
        .filter({hasText: 'Results'})
        .first()
        .click();
    await page.waitForTimeout(300);
}

/** Put the athlete's participation rows back to the two planned fixtures this spec starts from. */
async function resetParticipationFixtures(page: import('@playwright/test').Page): Promise<void> {
    const [athlete] = await api<Array<{athleteId: string}>>(page, 'sport.athlete.find', {
        filterBy: {personName: athleteName},
    });
    if (!athlete) return;
    const [edition] = await api<Array<{editionId: string}>>(page, 'sport.edition.find', {
        filterBy: {editionName},
    });
    const [sport] = await api<Array<{sportId: string}>>(page, 'sport.sport.find', {
        filterBy: {sportName: 'Athletics'},
    });
    const stored = await api<IStoredAggregate>(page, 'sport.athlete.get', {
        athleteId: athlete.athleteId,
    });
    await api(page, 'sport.athlete.edit', {
        athlete: stored.athlete,
        participation: {
            added: ['ENT-PLAY-MC one', 'ENT-PLAY-MC two'].map(teamName => ({
                editionId: edition.editionId,
                sportId: sport.sportId,
                participationFormat: 'individual',
                participationStatus: 'planned',
                teamName,
            })),
            deleted: stored.participation.map(row => row.participationId),
        },
    });
}

/** Remove any athlete an earlier attempt created under the create test's name. */
async function purgeCreatedAthletes(page: import('@playwright/test').Page): Promise<void> {
    const rows = await api<Array<{athleteId: string}>>(page, 'sport.athlete.find', {
        filterBy: {personName: 'ENT-PLAY-MC Created'},
    });
    for (const row of rows) {
        await api(page, 'sport.athlete.remove', {athleteId: row.athleteId, cascade: true});
    }
}

/** Open one athlete editor tab by its panelmenu label. */
async function openAthleteTab(
    portal: import('@feasibleone/blong-browser/playwright').Portal,
    search: string,
    label: string,
): Promise<void> {
    await portal.tabsCloseAll();
    await openAthleteResults(portal, search);
    const {page} = portal;
    await page
        .locator('.p-panelmenu-header-content:visible, .p-panelmenu-header:visible')
        .filter({hasText: label})
        .first()
        .click();
    await page.waitForTimeout(300);
}

/** Clear the athlete's campaign and qualification rows through the procedure-backed handler. */
async function resetOlympicFixtures(
    page: import('@playwright/test').Page,
    search: string,
): Promise<{athleteId: string; cycleName: string; sportName: string}> {
    const [athlete] = await api<Array<{athleteId: string}>>(page, 'sport.athlete.find', {
        filterBy: {personName: search},
    });
    if (!athlete) throw new Error(`athlete ${search} is missing`);
    const stored = await api<IStoredAggregate>(page, 'sport.athlete.get', {
        athleteId: athlete.athleteId,
    });
    await api(page, 'sport.athlete.edit', {
        athlete: stored.athlete,
        campaign: {
            deleted: (stored.campaign ?? []).map(row => row.campaignId),
        },
        qualification: {
            deleted: (stored.qualification ?? []).map(row => row.qualificationId),
        },
    });
    return {
        athleteId: athlete.athleteId,
        cycleName: 'Paris 2024',
        sportName: 'Athletics',
    };
}

test.describe('Athlete multi-crud', () => {
    cleanupModel(test, expect, {
        ...quiet,
        subject: 'sport',
        object: 'participation',
        search: 'ENT-PLAY-MC',
        removeMethod: 'sport.participation.remove',
    });
    cleanupModel(test, expect, {
        ...quiet,
        subject: 'sport',
        object: 'edition',
        search: editionName,
        removeMethod: 'sport.edition.remove',
    });
    cleanupModel(test, expect, {
        ...quiet,
        subject: 'sport',
        object: 'competition',
        search: competitionName,
        removeMethod: 'sport.competition.remove',
    });
    cleanupModel(test, expect, {
        ...quiet,
        subject: 'sport',
        object: 'athlete',
        search: 'ENT-PLAY-MC',
        removeMethod: 'sport.athlete.remove',
    });

    createAndEditModel(test, expect, {
        ...quiet,
        subject: 'sport',
        object: 'competition',
        fields: {
            'competition.competitionName': competitionName,
            'competition.competitionKind': {widget: 'select', value: 'Olympic Games'},
            'competition.competitionStatus': {widget: 'select', value: 'Active'},
            'competition.sportId': {widget: 'dropdown', value: 'Athletics'},
        },
        search: competitionName,
    });
    createAndEditModel(test, expect, {
        ...quiet,
        subject: 'sport',
        object: 'edition',
        fields: {
            'edition.competitionId': {widget: 'dropdown', value: competitionName},
            'edition.editionName': editionName,
            'edition.editionYear': {widget: 'number', value: 2036},
            'edition.editionStatus': {widget: 'select', value: 'Planned'},
        },
        search: editionName,
    });
    createAndEditModel(test, expect, {
        ...quiet,
        subject: 'sport',
        object: 'athlete',
        fields: {
            'athlete.firstName': 'ENT-PLAY-MC',
            'athlete.lastName': 'Athlete',
            'athlete.athleteStatus': {widget: 'select', value: 'Active'},
        },
        search: athleteName,
    });
    for (const [index, teamName] of ['ENT-PLAY-MC one', 'ENT-PLAY-MC two'].entries()) {
        test.describe(`participation row ${index + 1}`, () => {
            createAndEditModel(test, expect, {
                ...quiet,
                subject: 'sport',
                object: 'participation',
                baselinePrefix: `sport-participation-mc-${index + 1}`,
                fields: {
                    'participation.editionId': {widget: 'dropdown', value: editionName},
                    'participation.athleteId': {widget: 'dropdown', value: athleteName},
                    'participation.sportId': {widget: 'dropdown', value: 'Athletics'},
                    'participation.participationFormat': {widget: 'select', value: 'Individual'},
                    'participation.participationStatus': {widget: 'select', value: 'Planned'},
                    'participation.teamName': teamName,
                },
                search: teamName,
            });
        });
    }

    test('renders the related Results detail and sends added/edited/deleted', async ({portal}) => {
        const {page} = portal;
        await resetParticipationFixtures(page);
        await captureActions(page);
        await portal.menuClick('sport.athlete.browse');
        await portal.waitForTableData();

        const rows = page.locator('.p-datatable-tbody tr:not(.p-datatable-emptymessage)');
        await page.getByTestId('browse-search').fill(athleteName);
        await page.waitForTimeout(600);
        await portal.waitForTableData();
        await rows.first().click();
        await page.getByTestId('action-component-sport-athlete-open').first().click();
        await portal.waitForFormLoad();
        await portal.waitForFormData();

        await page
            .locator('.p-panelmenu-header-content, .p-panelmenu-header')
            .filter({hasText: 'Results'})
            .first()
            .click();
        await page.waitForTimeout(300);
        await expect(page.locator('.p-datatable-tbody tr:visible').first()).toBeVisible();
        await expect(page).toHaveScreenshot(snapshotName('sport-multi-crud-results-detail.png'));

        // Delete the second loaded row.
        const visibleRows = page.locator('.p-datatable-tbody tr:visible');
        await visibleRows.nth(1).locator('.p-selection-column .p-checkbox').click();
        await page.getByTestId('participation-deleteButton').click();

        // Edit the first loaded row through the related model's card editor.
        await visibleRows.nth(0).locator('.p-selection-column .p-checkbox').click();
        await page.getByTestId('participation-editButton').click();
        const dialog = page.getByTestId('participation-rowDialog');
        await dialog.waitFor({state: 'visible'});
        await fillFields(page, {
            'participation.participationStatus': {widget: 'select', value: 'Withdrawn'},
        });
        await page.getByTestId('participation-rowDialogSave').click();
        await dialog.waitFor({state: 'hidden'});

        // Add a fresh row through the same related editor.
        await page.getByTestId('participation-addButton').click();
        await dialog.waitFor({state: 'visible'});
        await fillFields(page, {
            'participation.editionId': {widget: 'dropdown', value: editionName},
            'participation.sportId': {widget: 'dropdown', value: 'Athletics'},
            'participation.participationFormat': {widget: 'select', value: 'Individual'},
            'participation.participationStatus': {widget: 'select', value: 'Planned'},
            'participation.teamName': 'ENT-PLAY-MC three',
        });
        await page.getByTestId('participation-rowDialogSave').click();
        await dialog.waitFor({state: 'hidden'});

        await portal.save();
        const events = await captured(page);
        const editAction = events.actions.find(action => action.method === 'sport.athlete.edit');
        expect(editAction).toBeTruthy();
        const params = editAction!.params;
        const participation = params.participation as {
            added?: Array<Record<string, unknown>>;
            edited?: Array<Record<string, unknown>>;
            deleted?: unknown[];
        };
        expect(Array.isArray(participation.added)).toBe(true);
        expect(participation.added?.some(row => row.teamName === 'ENT-PLAY-MC three')).toBe(true);
        expect(participation.edited?.some(row => row.participationStatus === 'withdrawn')).toBe(
            true,
        );
        expect(participation.deleted?.length).toBe(1);
        expect(params.athlete).toEqual(expect.objectContaining({athleteStatus: 'active'}));
        const editResult = events.results.find(result => result.method === 'sport.athlete.edit');
        expect(Array.isArray((editResult?.result as {participation?: unknown})?.participation)).toBe(
            true,
        );

        const answer = editResult!.result as IStoredAggregate;
        const athleteId = answer.athlete.athleteId;
        expect(athleteId).toBeTruthy();
        const fresh = await api<IStoredAggregate>(page, 'sport.athlete.get', {athleteId});
        const addedRow = fresh.participation.find(row => row.teamName === 'ENT-PLAY-MC three');
        expect(addedRow).toBeTruthy();
        expect(addedRow!.participationId).toBeTruthy();
        expect(addedRow!.athleteId).toBe(athleteId);
        const editedKey = participation.edited?.[0]?.participationId;
        expect(
            fresh.participation.find(row => row.participationId === editedKey)?.participationStatus,
        ).toBe('withdrawn');
        const deletedKey = participation.deleted?.[0];
        expect(
            fresh.participation.some(row => row.participationId === deletedKey),
        ).toBe(false);
        expect(fresh.participation.length).toBe(2);

        await expect(page).toHaveScreenshot(snapshotName('sport-multi-crud-after-edit.png'));
    });

    test('create sends added rows and transitions to edit with server keys', async ({portal}) => {
        const {page} = portal;
        await purgeCreatedAthletes(page);
        await captureActions(page);
        await portal.menuClick('sport.athlete.browse');
        await portal.waitForTableData();
        await page.getByTestId('action-component-sport-athlete-new').first().click();
        await portal.waitForFormLoad();
        await fillFields(page, {
            'athlete.firstName': 'ENT-PLAY-MC',
            'athlete.lastName': 'Created',
            'athlete.athleteStatus': {widget: 'select', value: 'Active'},
        });

        await page
            .locator('.p-panelmenu-header-content, .p-panelmenu-header')
            .filter({hasText: 'Results'})
            .first()
            .click();
        await page.waitForTimeout(300);
        await page.getByTestId('participation-addButton').click();
        const dialog = page.getByTestId('participation-rowDialog');
        await dialog.waitFor({state: 'visible'});
        await fillFields(page, {
            'participation.editionId': {widget: 'dropdown', value: editionName},
            'participation.sportId': {widget: 'dropdown', value: 'Athletics'},
            'participation.participationFormat': {widget: 'select', value: 'Individual'},
            'participation.participationStatus': {widget: 'select', value: 'Planned'},
            'participation.teamName': 'ENT-PLAY-MC created',
        });
        await page.getByTestId('participation-rowDialogSave').click();
        await dialog.waitFor({state: 'hidden'});

        await portal.save();
        const events = await captured(page);
        const addAction = events.actions.find(action => action.method === 'sport.athlete.add');
        expect(addAction).toBeTruthy();
        const params = addAction!.params;
        const participation = params.participation as {
            added?: Array<Record<string, unknown>>;
        };
        expect(participation.added?.some(row => row.teamName === 'ENT-PLAY-MC created')).toBe(
            true,
        );
        const addResult = events.results.find(result => result.method === 'sport.athlete.add');
        const answer = addResult?.result as Record<string, unknown>;
        const athlete = answer.athlete as Record<string, unknown>;
        expect(athlete.athleteId).toBeTruthy();
        expect(athlete.personName).toContain('ENT-PLAY-MC');
        expect(Array.isArray(answer.participation)).toBe(true);
        const createdAthleteId = athlete.athleteId as string;
        const createdRow = (answer.participation as Array<Record<string, unknown>>).find(
            row => row.teamName === 'ENT-PLAY-MC created',
        );
        expect(createdRow).toBeTruthy();
        expect(createdRow!.participationId).toBeTruthy();
        expect(createdRow!.athleteId).toBe(createdAthleteId);
        const fresh = await api<IStoredAggregate>(page, 'sport.athlete.get', {
            athleteId: createdAthleteId,
        });
        expect(fresh.participation.some(row => row.teamName === 'ENT-PLAY-MC created')).toBe(
            true,
        );
        expect(
            fresh.participation.some(
                row => row.participationId === createdRow!.participationId,
            ),
        ).toBe(true);

        // After create the editor is in edit mode; the server-returned key/name is shown.
        await page
            .locator('.p-panelmenu-header-content, .p-panelmenu-header')
            .filter({hasText: 'Identification'})
            .first()
            .click();
        await page.waitForTimeout(300);
        await expect(page).toHaveScreenshot(snapshotName('sport-multi-crud-post-create.png'));

        // A fresh page load of the saved athlete shows the persisted participation row.
        await openAthleteResults(portal, 'ENT-PLAY-MC Created');
        const persistedRows = page.locator('.p-datatable-tbody tr:visible');
        await expect(persistedRows).toHaveCount(1);
        await expect(persistedRows.first()).toContainText('ENT-PLAY-MC Edition');
    });

    test('renders and persists campaign and qualification details through the generated UI', async ({
        portal,
    }) => {
        const {page} = portal;
        const {athleteId} = await resetOlympicFixtures(page, athleteName);
        await captureActions(page);

        await openAthleteTab(portal, athleteName, 'Olympic Status');
        await expect(page.getByTestId('campaign-addButton')).toBeVisible();
        await page.getByTestId('campaign-addButton').click();
        let dialog = page.getByTestId('campaign-rowDialog');
        await dialog.waitFor({state: 'visible'});
        await fillFields(page, {
            'campaign.cycleId': {widget: 'dropdown', value: 'Paris 2024'},
            'campaign.olympicStatus': {widget: 'select', value: 'Candidate'},
            'campaign.ratingOrganisationName': 'ENT-PLAY-MC rating body',
        });
        await page.getByTestId('campaign-rowDialogSave').click();
        await dialog.waitFor({state: 'hidden'});

        await page
            .locator('.p-panelmenu-header-content:visible, .p-panelmenu-header:visible')
            .filter({hasText: 'Qualification'})
            .first()
            .click();
        await page.waitForTimeout(300);
        await expect(page.getByTestId('qualification-addButton')).toBeVisible();
        await page.getByTestId('qualification-addButton').click();
        dialog = page.getByTestId('qualification-rowDialog');
        await dialog.waitFor({state: 'visible'});
        await fillFields(page, {
            'qualification.cycleId': {widget: 'dropdown', value: 'Paris 2024'},
            'qualification.sportId': {widget: 'dropdown', value: 'Athletics'},
            'qualification.qualificationKind': {widget: 'select', value: 'Quota'},
            'qualification.qualificationStatus': {widget: 'select', value: 'Pending'},
            'qualification.basisNote': 'ENT-PLAY-MC qualification basis',
        });
        await page.getByTestId('qualification-rowDialogSave').click();
        await dialog.waitFor({state: 'hidden'});

        await portal.save();
        const addEvents = await captured(page);
        const addAction = addEvents.actions.find(action => action.method === 'sport.athlete.edit');
        expect(addAction).toBeTruthy();
        const addCampaign = addAction!.params.campaign as {added?: Array<Record<string, unknown>>};
        const addQualification = addAction!.params.qualification as {
            added?: Array<Record<string, unknown>>;
        };
        expect(addCampaign.added?.length).toBe(1);
        expect(addQualification.added?.length).toBe(1);
        const created = await api<IStoredAggregate>(page, 'sport.athlete.get', {athleteId});
        expect(created.campaign?.length).toBe(1);
        expect(created.qualification?.length).toBe(1);
        expect(created.campaign?.[0].campaignId).toBeTruthy();
        expect(created.qualification?.[0].qualificationId).toBeTruthy();

        await captureActions(page);
        await openAthleteTab(portal, athleteName, 'Olympic Status');
        const campaignRows = page.locator('.p-datatable-tbody tr:visible');
        await expect(campaignRows.first()).toContainText('Paris 2024');
        await campaignRows.first().locator('.p-selection-column .p-checkbox').click();
        await page.getByTestId('campaign-editButton').click();
        dialog = page.getByTestId('campaign-rowDialog');
        await dialog.waitFor({state: 'visible'});
        await fillFields(page, {
            'campaign.olympicStatus': {widget: 'select', value: 'Qualified'},
            'campaign.ratingOrganisationName': 'ENT-PLAY-MC rating edited',
        });
        await page.getByTestId('campaign-rowDialogSave').click();
        await dialog.waitFor({state: 'hidden'});

        await page
            .locator('.p-panelmenu-header-content:visible, .p-panelmenu-header:visible')
            .filter({hasText: 'Qualification'})
            .first()
            .click();
        await page.waitForTimeout(300);
        const qualificationRows = page.locator('.p-datatable-tbody tr:visible');
        await expect(qualificationRows.first()).toContainText('Quota');
        await qualificationRows.first().locator('.p-selection-column .p-checkbox').click();
        await page.getByTestId('qualification-deleteButton').click();

        await portal.save();
        const editEvents = await captured(page);
        const editAction = editEvents.actions.find(action => action.method === 'sport.athlete.edit');
        expect(editAction).toBeTruthy();
        const editCampaign = editAction!.params.campaign as {
            added?: unknown[];
            edited?: Array<Record<string, unknown>>;
            deleted?: unknown[];
        };
        const editQualification = editAction!.params.qualification as {
            added?: unknown[];
            edited?: Array<Record<string, unknown>>;
            deleted?: unknown[];
        };
        expect(editCampaign.edited?.some(row => row.olympicStatus === 'qualified')).toBe(true);
        expect(editQualification.deleted?.length).toBe(1);

        const afterEdit = await api<IStoredAggregate>(page, 'sport.athlete.get', {athleteId});
        expect(afterEdit.campaign?.length).toBe(1);
        expect(afterEdit.campaign?.[0].olympicStatus).toBe('qualified');
        expect(afterEdit.campaign?.[0].ratingOrganisationName).toBe('ENT-PLAY-MC rating edited');
        expect(afterEdit.qualification?.length).toBe(0);

        // A fresh page load shows the persisted campaign row and the deleted qualification row is gone.
        await openAthleteTab(portal, athleteName, 'Olympic Status');
        await expect(page.locator('.p-datatable-tbody tr:visible').first()).toContainText(
            'Qualified',
        );
        await page
            .locator('.p-panelmenu-header-content:visible, .p-panelmenu-header:visible')
            .filter({hasText: 'Qualification'})
            .first()
            .click();
        await page.waitForTimeout(300);
        await expect(
            page.locator('.p-datatable-tbody tr:not(.p-datatable-emptymessage):visible'),
        ).toHaveCount(0);
    });
})
