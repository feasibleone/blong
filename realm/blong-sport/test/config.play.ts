import {expect, test} from '@feasibleone/blong-browser/playwright/shared';

test.use({blongPermissions: true, blongLanguage: 'en'});

type ConfigDocument = Record<string, Record<string, unknown>>;

/**
 * The configuration editor — a tab per loaded realm, and an edit saved through `core.config.edit`
 * and read back after a reload. The original value is restored before the test ends so the store
 * is left in the state the run found it in.
 */
test('configuration page shows a tab per realm and persists an edit', async ({portal}) => {
    const page = portal.page;
    const before = await portal.call<ConfigDocument>('core.config.get', {});
    const current = (before.sport?.competition as Record<string, unknown> | undefined)
        ?.defaultRoundCount;
    const originalValue = typeof current === 'number' ? String(current) : '3';
    if (typeof current !== 'number') {
        await portal.call('core.config.edit', {
            ...before,
            sport: {
                ...(before.sport ?? {}),
                competition: {
                    ...((before.sport?.competition as Record<string, unknown> | undefined) ?? {}),
                    defaultRoundCount: 3,
                },
            },
        });
    }

    await portal.menuClick('core.config.open');
    await portal.waitForFormLoad();

    const panel = page.locator('.blong-form-panelmenu');
    const tab = (label: string) =>
        panel.locator('.p-panelmenu-header-content, .p-panelmenu-header').filter({hasText: label}).first();

    await expect(tab('Core')).toBeVisible();
    await expect(tab('Sport')).toBeVisible();
    await tab('Sport').click();

    const field = page.locator('input[name="sport.competition.defaultRoundCount"]');
    await expect(field).toBeVisible();
    await expect(field).toHaveValue(originalValue);
    const targetValue = originalValue === '7' ? '8' : '7';
    await field.fill(targetValue);
    await field.press('Tab');
    await expect(page.getByTestId('editor-save')).toBeEnabled();
    await portal.save();

    await page.reload();
    await expect(page.locator('.blong-portal-menubar')).toBeVisible();
    await expect(page.locator('html[data-portal-config="merged"]')).toBeAttached();
    await portal.menuClick('core.config.open');
    await portal.waitForFormLoad();
    await tab('Sport').click();
    await expect(field).toHaveValue(targetValue);

    await field.fill(originalValue);
    await field.press('Tab');
    await expect(page.getByTestId('editor-save')).toBeEnabled();
    await portal.save();
    const restored = await portal.call<ConfigDocument>('core.config.get', {});
    expect(
        (restored.sport?.competition as Record<string, unknown> | undefined)?.defaultRoundCount,
    ).toBe(Number(originalValue));
});
