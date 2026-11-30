import {expect, test} from '@feasibleone/blong-browser/playwright/shared';

test.use({blongPermissions: true});

test('inspect person card', async ({portal}) => {
    const page = portal.page;
    await expect(page.locator('.blong-portal-menubar')).toBeVisible();
    await expect(page.locator('html[data-portal-config="merged"]')).toBeAttached();
    await portal.menuClick('sport.athlete.browse');
    await portal.waitForTableData();
    await page.getByTestId('action-component-sport-athlete-new').first().click();
    await portal.waitForFormLoad();
    const card = await page.locator('#card-person').boundingBox();
    const inputs = await page.locator('#card-person input').count();
    await page.screenshot({path: '.playwright/full-new.png'});
    console.log('CARD', JSON.stringify({card, inputs}));
});
