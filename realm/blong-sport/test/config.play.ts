import {expect, test} from '@feasibleone/blong-browser/playwright/shared';
import type {Page} from '@playwright/test';

test.use({blongPermissions: true, blongLanguage: 'en'});

type ConfigDocument = Record<string, Record<string, unknown>>;
type ConfigPortal = {
    page: Page;
    menuClick: (method: string) => Promise<void>;
    waitForFormLoad: () => Promise<void>;
    call: <T = unknown>(method: string, params?: Record<string, unknown>) => Promise<T>;
};

const GOOGLE_TAG = 'https://www.googletagmanager.com/**';
const RESTORED_REALMS = ['ui', 'analytics', 'sport'] as const;

async function configPanel(portal: ConfigPortal) {
    await portal.menuClick('core.config.open');
    await portal.waitForFormLoad();
    return portal.page.locator('.blong-form-panelmenu');
}

/** The public browser document, read over plain JSON-RPC because the route is `auth: false`. */
async function servedBrowserConfig(page: Page): Promise<ConfigDocument> {
    return page.evaluate(async () => {
        const response = await fetch('/rpc/browser/config/get', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                jsonrpc: '2.0',
                id: 1,
                method: 'browser.config.get',
                params: {},
            }),
        });
        const body = (await response.json()) as {result?: ConfigDocument};
        return body.result ?? {};
    });
}

async function restore(portal: ConfigPortal, original: ConfigDocument) {
    const document: ConfigDocument = {};
    for (const realm of RESTORED_REALMS) {
        document[realm] = original[realm] ?? {};
    }
    await portal.call('core.config.edit', document);
}

/**
 * The analytics account round-trips through the Configuration page into the portal: a stored
 * `analytics.measurementId` overrides the rc/build-time document after a reload, a realm outside
 * the deployment's `publicRealms` never appears in `browser.config.get`, and clearing the field
 * removes the tag.
 */
test('configuration page edits the analytics account and the portal installs the tag', async ({
    portal,
}) => {
    const page = portal.page;
    const tagRequests: string[] = [];
    await page.route(GOOGLE_TAG, route => {
        tagRequests.push(route.request().url());
        return route.fulfill({status: 200, contentType: 'application/javascript', body: ''});
    });
    const original = await portal.call<ConfigDocument>('core.config.get', {});
    try {
        const panel = await configPanel(portal);
        const tab = (label: string) =>
            panel
                .locator('.p-panelmenu-header-content, .p-panelmenu-header')
                .filter({hasText: label})
                .first();

        await expect(tab('Portal')).toBeVisible();
        await expect(tab('Analytics')).toBeVisible();
        await tab('Analytics').click();

        const field = page.locator('input[name="analytics.measurementId"]');
        await expect(field).toBeVisible();
        await field.fill('G-PLAY123');
        await field.press('Tab');
        await expect(page.getByTestId('editor-save')).toBeEnabled();
        await portal.save();

        await portal.call('core.config.edit', {
            sport: {...((original.sport ?? {}) as Record<string, unknown>), nonPublicProbe: true},
        });

        await page.reload();
        await expect(page.locator('.blong-portal-menubar')).toBeVisible();
        await expect(page.locator('script[data-blong-analytics="G-PLAY123"]')).toHaveCount(1);
        await expect(page.locator('html[data-portal-config="merged"]')).toBeAttached();

        const served = await servedBrowserConfig(page);
        expect((served.analytics as Record<string, unknown> | undefined)?.measurementId).toBe(
            'G-PLAY123',
        );
        expect(served).not.toHaveProperty('core');
        expect(served).not.toHaveProperty('sport');
        expect(served).not.toHaveProperty('login');

        const panel2 = await configPanel(portal);
        const tab2 = (label: string) =>
            panel2
                .locator('.p-panelmenu-header-content, .p-panelmenu-header')
                .filter({hasText: label})
                .first();
        await tab2('Analytics').click();
        const field2 = page.locator('input[name="analytics.measurementId"]');
        await expect(field2).toHaveValue('G-PLAY123');
        await field2.fill('');
        await field2.press('Tab');
        await expect(page.getByTestId('editor-save')).toBeEnabled();
        await portal.save();

        await page.reload();
        await expect(page.locator('.blong-portal-menubar')).toBeVisible();
        await expect(page.locator('html[data-portal-config="merged"]')).toBeAttached();
        await expect(page.locator('script[data-blong-analytics]')).toHaveCount(0);
        const cleared = await portal.call<ConfigDocument>('core.config.get', {});
        const analytics = (cleared.analytics ?? {}) as Record<string, unknown>;
        expect(analytics.measurementId ?? null).toBeNull();
        expect(tagRequests.length).toBeGreaterThanOrEqual(1);
    } finally {
        await restore(portal, original);
    }
});

/**
 * The portal identity and theme round-trip through the Configuration page: a stored
 * `ui.portal.portal.title` and theme change the rendered shell after a reload, clearing them
 * falls back to the build-time values, and the original store is restored.
 */
test('configuration page edits the portal title and theme and the shell applies them', async ({
    portal,
}) => {
    const page = portal.page;
    const original = await portal.call<ConfigDocument>('core.config.get', {});
    const originalUi = (original.ui ?? {}) as Record<string, unknown>;
    const originalPortal = ((originalUi.portal ?? {}) as Record<string, unknown>).portal as
        | Record<string, unknown>
        | undefined;
    const targetTheme = originalPortal?.theme === 'glass' ? 'wood' : 'glass';
    const themeLabel = targetTheme === 'glass' ? 'Glass' : 'Wood';
    const themeClass = `blong-app-${targetTheme}`;
    const targetTitle = 'Stored Olympic Portal';
    const fallbackTitle = 'National Olympic Information Platform';

    try {
        const panel = await configPanel(portal);
        const tab = (label: string) =>
            panel
                .locator('.p-panelmenu-header-content, .p-panelmenu-header')
                .filter({hasText: label})
                .first();
        await expect(tab('Portal')).toBeVisible();
        await expect(tab('Analytics')).toBeVisible();
        await tab('Portal').click();

        const titleField = page.locator('input[name="ui.portal.portal.title"]');
        await expect(titleField).toBeVisible();
        await titleField.fill(targetTitle);
        await titleField.press('Tab');

        await page.locator('[data-testid="ui-portal-portal-theme"]').click();
        await page.locator('.p-dropdown-panel .p-dropdown-item', {hasText: themeLabel}).click();
        await expect(page.getByTestId('editor-save')).toBeEnabled();
        await portal.save();

        await page.reload();
        await expect(page.locator('.blong-portal-menubar')).toBeVisible();
        await expect(page.locator('html[data-portal-config="merged"]')).toBeAttached();
        await expect(page.locator('.blong-portal-welcome__title')).toHaveText(targetTitle);
        await expect(page.locator('.blong-app')).toHaveClass(new RegExp(themeClass));

        const served = await servedBrowserConfig(page);
        const uiPortal = ((served.ui as Record<string, unknown> | undefined)?.portal as
            | Record<string, unknown>
            | undefined)?.portal as Record<string, unknown> | undefined;
        expect(uiPortal?.title).toBe(targetTitle);
        expect(uiPortal?.theme).toBe(targetTheme);

        const panel2 = await configPanel(portal);
        const tab2 = (label: string) =>
            panel2
                .locator('.p-panelmenu-header-content, .p-panelmenu-header')
                .filter({hasText: label})
                .first();
        await tab2('Portal').click();
        const titleField2 = page.locator('input[name="ui.portal.portal.title"]');
        await expect(titleField2).toHaveValue(targetTitle);
        await titleField2.fill('');
        await titleField2.press('Tab');
        await page
            .locator('[data-testid="ui-portal-portal-theme"]')
            .locator('.p-dropdown-clear-icon')
            .click();
        await expect(page.getByTestId('editor-save')).toBeEnabled();
        await portal.save();

        await page.reload();
        await expect(page.locator('.blong-portal-menubar')).toBeVisible();
        await expect(page.locator('html[data-portal-config="merged"]')).toBeAttached();
        await expect(page.locator('.blong-portal-welcome__title')).toHaveText(fallbackTitle);
        await expect(page.locator('.blong-app')).not.toHaveClass(new RegExp(themeClass));
        const cleared = await portal.call<ConfigDocument>('core.config.get', {});
        const clearedPortal = ((cleared.ui ?? {}) as Record<string, unknown>).portal as
            | Record<string, unknown>
            | undefined;
        const clearedInner = clearedPortal?.portal as Record<string, unknown> | undefined;
        expect(clearedInner?.title ?? null).toBeNull();
        expect(clearedInner?.theme ?? null).toBeNull();
    } finally {
        await restore(portal, original);
    }
});
