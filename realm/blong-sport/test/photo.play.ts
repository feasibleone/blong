/**
 * The athlete's photograph — chosen in the dialog, stored by the blob realm, shown by the page.
 *
 * The box itself is the control (`@@D-842`): a click opens the dialog, the file is uploaded through the
 * same prepare / PUT / commit the asset field makes (`@@D-840`), and the field holds the `blob://`
 * reference the store answered. What this proves beyond the upload is that the picture is a *picture*:
 * the form shows it, the record keeps it across a save and a reload, and the browse page's details panel
 * draws it at the top.
 *
 * The captures are taken by hand because a file input is the one step `fillFields` cannot take.
 */
import {fillFields} from '@feasibleone/blong-browser/playwright/model';
import {expect, test} from '@feasibleone/blong-browser/playwright/shared';

import type {Page} from '@playwright/test';
import {writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {snapshotName} from '../source/sportPlay.js';

/** Call a method from the page's own handler proxy. */
async function api<T = unknown>(
    page: Page,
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
            if (!handler) throw new Error('the page exposed no `__blongHandler`');
            return (handler[name as string] as (p: unknown, m: object) => Promise<unknown>)(
                args,
                {},
            );
        },
        [method, params] as [string, Record<string, unknown>],
    ) as Promise<T>;
}

test.use({blongPermissions: true});

/**
 * A 96×96 PNG of a person-like mark — a pale head and shoulders on a steel-blue field.
 *
 * Small, and drawn rather than photographed, so the captures are stable and a reviewer can see at a
 * glance that the box is showing the stored picture and not its placeholder.
 */
const PHOTO = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAABNklEQVR42u3bsYECMQxFQXVGRXRyDdLA' +
        'pZQALVywe5L1J/gNvElgbdfj+fOxvpUIAAAYAAAGAIABAGAAABgAAAYAgAEAYAAATNnr9/3nAWgKfxpE' +
        'bQ1/CkRtDz8dopLiT0SotPjTECox/iQEAAB64k9BqOT4ExAAJANMiN+NAAAAAACJAJPidyIAAAAAAAAA' +
        'ANIA/AwFAAAAgGwAn6MBAHAk6VAeAAAXswC4muhyLgDX0z3QAOCJkgEAYAAAGAAAfoYC2Pwv2LcgAD5H' +
        'O5L0StKhvHtBXsi4nBsdvhOixO9FAJACcFL8/0Qo8XsRSvxehBK/FwHAVoBN8e9EALARYGP8uxAAbAPY' +
        'HP8OBACbABLiX40AYAtAUvwrEQAAAADgdIDE+FchAAAAAMDJAMnxr0AAACAb4AsdO5eszYcJpwAAAABJ' +
        'RU5ErkJggg==',
    'base64',
);

const FIRST = 'ENT-PLAY-PHOTO';
const LAST = 'Athlete';
const NAME = `${FIRST} ${LAST}`;

test.describe('Sport athlete photograph', () => {
    test('chooses a photo in the dialog and keeps it', async ({portal}) => {
        test.setTimeout(180_000);
        const page = portal.page;
        await expect(page.locator('.blong-portal-menubar')).toBeVisible();
        await expect(page.locator('html[data-portal-config="merged"]')).toBeAttached();

        // A retry finds the row its earlier attempt left behind; a fixed name keeps every capture
        // comparable with the last run's.
        const found = await api<Array<{athleteId: string}>>(page, 'sport.athlete.find', {
            filterBy: {personName: NAME},
        });
        for (const row of found ?? []) {
            await api(page, 'sport.athlete.remove', {athleteId: row.athleteId, cascade: true});
        }

        const file = join(tmpdir(), 'sport-athlete-photo.png');
        writeFileSync(file, PHOTO);

        // ── Create, with the photograph ─────────────────────────────────────
        await portal.menuClick('sport.athlete.browse');
        await portal.waitForTableData();
        await page.getByTestId('action-component-sport-athlete-new').first().click();
        await portal.waitForFormLoad();

        await fillFields(page, {
            'athlete.firstName': FIRST,
            'athlete.lastName': LAST,
            'athlete.athleteStatus': {widget: 'select', value: 'Active'},
            'athlete.primarySportId': {widget: 'dropdown', value: 'Athletics'},
        });

        // The photograph lives on the first tab, and filling the sport may have left another one
        // open — the thumb index renders the active panel only.
        await page
            .locator('.blong-thumbindex .p-panelmenu-header-content, .p-panelmenu-header')
            .filter({hasText: 'Identification'})
            .first()
            .click();

        // The box is the control: a click opens the dialog.
        const box = page.getByTestId('athlete-photoUrl').first();
        await box.getByRole('button', {name: 'Change photograph'}).click();
        const dialog = page.locator('.p-dialog').filter({hasText: 'Photograph'});
        await expect(dialog).toBeVisible();
        await dialog.locator('input[type="file"]').setInputFiles(file);

        // The upload answers a `blob://` reference, which the box resolves to the serving route. The
        // dialog stays open once the picture arrives — choosing is not dismissing — so it shows the
        // photograph it stored before the reader closes it.
        const picture = box.locator('img');
        await expect(picture).toHaveAttribute('src', /^\/a\/party\//, {timeout: 60_000});
        await expect(dialog).toBeVisible();
        await expect(page).toHaveScreenshot(snapshotName('sport-athlete-photo-dialog.png'));
        await dialog
            .locator('.blong-blob-image-dialog__footer')
            .getByRole('button', {name: 'Close'})
            .click();
        await expect(dialog).toBeHidden();
        await expect(page).toHaveScreenshot(snapshotName('sport-athlete-photo-new.png'));

        await portal.save();

        // ── The record keeps it ─────────────────────────────────────────────
        const saved = await api<Array<{athleteId: string; photoUrl?: string | null}>>(
            page,
            'sport.athlete.find',
            {filterBy: {personName: NAME}},
        );
        expect(saved.length).toBe(1);
        expect(saved[0].photoUrl).toMatch(/^blob:\/\/party\//);

        // The served bytes are a real `GET`: the route is what a reader's browser asks for.
        const src = await picture.getAttribute('src');
        const served = await page.request.get(new URL(src!, page.url()).toString());
        expect(served.status()).toBe(200);

        // ── The browse page draws it ────────────────────────────────────────
        await portal.menuClick('sport.athlete.browse');
        await portal.waitForTableData();
        await page.getByTestId('browse-search').fill(FIRST);
        await page.waitForTimeout(600);
        await portal.waitForTableData();
        await page.locator('.p-datatable-tbody tr').filter({hasText: NAME}).first().click();
        // The details panel is the right-hand split panel; its first widget is the picture.
        await expect(page.locator('img.blong-blob-image').first()).toBeVisible();
        await page.waitForTimeout(300);
        await expect(page).toHaveScreenshot(snapshotName('sport-athlete-photo-browse.png'));
    });
});
