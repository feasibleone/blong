import {test, expect} from '@feasibleone/blong-browser/playwright';
import type {Page} from '@playwright/test';

const GOOGLE_TAG = 'https://www.googletagmanager.com/**';

interface IJsonRpcRequest {
    id?: number;
    method?: string;
}

/**
 * Stub the browser's gateway calls so the browser-only realm boots without a server.
 *
 * The MLE handshake answers `{}` so the codec stays in plain JSON-RPC; `browser.config.get` answers
 * the document the spec wants; every other call answers `null`.
 */
async function stubBackend(
    page: Page,
    config: Record<string, unknown>,
): Promise<{served: Promise<void>}> {
    let servedResolve!: () => void;
    const served = new Promise<void>(resolve => {
        servedResolve = resolve;
    });
    await page.route('**/rpc/**', async route => {
        const request = route.request();
        if (request.url().endsWith('/rpc/login/.well-known/mle')) {
            return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: '{}',
            });
        }
        const body = (request.postDataJSON() ?? {}) as IJsonRpcRequest;
        const result = body.method === 'browser.config.get' ? config : null;
        if (body.method === 'browser.config.get') servedResolve();
        return route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({jsonrpc: '2.0', id: body.id, result}),
        });
    });
    return {served};
}

test('analytics is inert without an account and the empty portal has no tag script', async ({
    page,
}) => {
    const tagRequests: string[] = [];
    await page.route(GOOGLE_TAG, route => {
        tagRequests.push(route.request().url());
        return route.fulfill({status: 200, contentType: 'application/javascript', body: ''});
    });
    const {served} = await stubBackend(page, {});
    await page.goto('/');
    await served;
    await page.waitForFunction(() =>
        Boolean((window as unknown as {__blongStore?: unknown}).__blongStore),
    );
    await expect(page.locator('script[src*="googletagmanager"]')).toHaveCount(0);
    await expect(page.locator('input[name="username"]')).toBeVisible();
    expect(tagRequests).toEqual([]);
    expect(
        await page.evaluate(() => (window as unknown as {dataLayer?: unknown}).dataLayer),
    ).toBeUndefined();

    // Log in through the store so the shell paints its empty portal (no tab open).
    await page.evaluate(() => {
        (window as unknown as {__blongStore: {getState: () => {setToken: (t: string) => void}}})
            .__blongStore.getState().setToken('test');
    });
    await page.locator('.blong-portal').waitFor({state: 'visible'});
    await expect(page.locator('html')).toHaveAttribute('data-portal-config', 'merged');
    await expect(page).toHaveScreenshot('analytics-empty-portal.png');
});

test('an account requests the loader once and reports one view per tab activation', async ({
    page,
}) => {
    const tagRequests: string[] = [];
    await page.route(GOOGLE_TAG, route => {
        tagRequests.push(route.request().url());
        return route.fulfill({status: 200, contentType: 'application/javascript', body: ''});
    });
    const {served} = await stubBackend(page, {
        analytics: {measurementId: 'G-TEST123'},
    });
    await page.goto('/');
    await served;
    await expect.poll(() => tagRequests.length).toBe(1);
    expect(tagRequests[0]).toContain(
        'https://www.googletagmanager.com/gtag/js?id=G-TEST123',
    );
    await expect(page.locator('script[src*="googletagmanager"]')).toHaveCount(1);

    const dataLayer = async () =>
        page.evaluate(() =>
            ((window as unknown as {dataLayer?: unknown[][]}).dataLayer ?? []).map(args =>
                args.map(arg => (arg instanceof Date ? 'date' : arg)),
            ),
        );
    await expect
        .poll(dataLayer)
        .toContainEqual(['config', 'G-TEST123', {send_page_view: false}]);

    const openTab = (id: string, title: string, method: string, params: object = {}) =>
        page.evaluate(
            ({id, title, method, params}) => {
                const store = (
                    window as unknown as {
                        __blongStore: {
                            getState: () => {
                                openTab: (tab: {
                                    id: string;
                                    actionName: string;
                                    params: object;
                                    title: string;
                                }) => void;
                            };
                        };
                    }
                ).__blongStore;
                store.getState().openTab({id, actionName: method, params, title});
            },
            {id, title, method, params},
        );

    const pageViews = async () =>
        (await dataLayer()).filter(args => args[0] === 'event' && args[1] === 'page_view');

    await openTab('sport.athlete.browse?{}', 'Athletes', 'sport.athlete.browse');
    await expect.poll(async () => (await pageViews()).length).toBe(1);
    expect((await pageViews())[0]?.[2]).toMatchObject({page_title: 'Athletes'});
    expect((await pageViews())[0]?.[2]).toMatchObject({
        page_location: expect.stringContaining('/sport.athlete.browse'),
    });

    // Opening the same tab again does not report another view.
    await openTab('sport.athlete.browse?{}', 'Athletes', 'sport.athlete.browse');
    await page.waitForTimeout(100);
    expect((await pageViews()).length).toBe(1);

    await openTab(
        'sport.athlete.browse?{"a":1}',
        'Athletes 2',
        'sport.athlete.browse',
        {a: 1},
    );
    await expect.poll(async () => (await pageViews()).length).toBe(2);
    expect((await pageViews())[1]?.[2]).toMatchObject({page_title: 'Athletes 2'});
    expect(tagRequests.length).toBe(1);
});
