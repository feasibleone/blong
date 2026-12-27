/**
 * `viewer.log` — the portal page, over the records this process wrote.
 *
 * Two things a tap suite cannot show: that the realm's browser layer reaches the
 * portal's menu at all, and that the page a person opens is the standalone
 * viewer rendered against the gateway rather than its own transport (`@@D-946`).
 *
 * The record the page has to show is written by the dev server itself: a served
 * process writes what it emits to `log.destination`, which `index.ts` points at
 * its own listener, so the page has something to read without the test seeding
 * anything. That is why the assertion is on the viewer's own chrome appearing
 * with rows rather than on a row this spec wrote.
 */
import {expect, test} from '@feasibleone/blong-browser/playwright';

test.use({
    blongPermissions: true,
    blongExpectedBrowserErrors: [
        'Failed to load resource: the server responded with a status of 400',
        '[blong] viewerEntryFind failed',
        '[blong] error dialog gateway.validationFailed',
    ],
});

test('the logs page opens from the menu', async ({portal}) => {
    await portal.menuClick('viewer.log');
    await expect(portal.page.getByPlaceholder('Search logs... (Enter to apply)')).toBeVisible();
});

test('the page shows the records the process wrote', async ({portal}) => {
    await portal.menuClick('viewer.log');
    const grid = portal.page.getByRole('grid');
    await expect(grid).toBeVisible();
    // The header row is the first one, so a served process that wrote nothing
    // would leave the count at one — which is what makes this a test of the
    // records rather than of the table.
    await expect
        .poll(async () => grid.getByRole('row').count(), {timeout: 15_000})
        .toBeGreaterThan(1);
});

test('a record delivered over watch renders without another find', async ({portal}) => {
    await portal.menuClick('viewer.log');
    const root = portal.page.locator('[data-stream]');
    const grid = portal.page.getByRole('grid');
    await expect(root).toHaveAttribute('data-stream', 'open', {timeout: 15_000});
    await expect(grid).toBeVisible();
    // Wait for the opening find to settle before recording its counter: a record
    // written during page startup would otherwise be counted in the initial find.
    await expect.poll(async () => grid.getByRole('row').count(), {timeout: 15_000}).toBeGreaterThan(1);
    await expect.poll(async () => Number(await root.getAttribute('data-finds'))).toBe(1);
    const rowsBefore = await grid.getByRole('row').count();
    const wakesBefore = Number(await root.getAttribute('data-wakes'));
    const findsBefore = Number(await root.getAttribute('data-finds'));

    // Make the served process log a real record: this authorized gateway call
    // fails validation, and the gateway error is written to log.destination.
    await portal.page.evaluate(async () => {
        const handler = (
            window as unknown as {
                __blongHandler?: Record<string, (params: object, meta: object) => Promise<unknown>>;
            }
        ).__blongHandler;
        if (!handler) throw new Error('the page exposed no __blongHandler');
        await handler.viewerEntryFind?.({limit: 'not-a-number'}, {}).catch(() => undefined);
    });

    await expect
        .poll(async () => grid.getByRole('row').count(), {timeout: 15_000})
        .toBeGreaterThan(rowsBefore);
    await expect
        .poll(async () => Number(await root.getAttribute('data-wakes')), {timeout: 15_000})
        .toBeGreaterThan(wakesBefore);
    expect(Number(await root.getAttribute('data-finds'))).toBe(findsBefore);
});

/**
 * The page is subscribed, not polling (`@@D-949`).
 *
 * This is the only test that can tell a subscription from a timer: the tap suite
 * proves the handler and the writer, and the two specs above pass either way. What
 * it exercises is the whole path a browser actually takes — the realm's namespace
 * port, the dispatch to `backend`, the JSON-RPC codec asking for the binary
 * envelope, the HTTP adapter handing back an unread body, the MLE codec agreeing a
 * key from the salt and opening each sealed frame — and it fails at the first link
 * that cannot carry an iterable.
 *
 * Two things make it deterministic rather than lucky. The stream opens on its own
 * because the gateway writes a keepalive frame before it waits for anything
 * (`@@D-955`) — without it the headers rode on the first record, which a served
 * process writes only when something happens, so the page showed a closed
 * subscription it actually had. And what is asserted is that the subscription is
 * *still* there after the interval the viewer falls back on: a poll would have ended
 * it and reopened it every five seconds, and the closed interval between two
 * subscribes is what this catches.
 *
 * That a *record* wakes the page is proven by the spec above: the page's own
 * authorized gateway call makes the served process log a record, and the row appears
 * while `data-finds` stays at one. This spec only proves the stream stays open past
 * the polling interval.
 */
test('the page stays subscribed over a stream', async ({portal}) => {
    await portal.menuClick('viewer.log');
    const page = portal.page.locator('[data-stream]');
    await expect(page).toHaveAttribute('data-stream', 'open', {timeout: 15_000});
    // The viewer polls this often when the stream is not there, so an open subscription
    // has to outlive two of those without ever closing. Sampled rather than slept
    // through: a timer that ended and reopened the subscription leaves a closed
    // interval, and a single late look would step over it.
    const deadline = Date.now() + 6000;
    let samples = 0;
    while (Date.now() < deadline) {
        await expect(page).toHaveAttribute('data-stream', 'open');
        samples += 1;
        await new Promise(resolve => setTimeout(resolve, 250));
    }
    expect(samples).toBeGreaterThan(20);
    await expect(page).not.toHaveAttribute('data-stream-end', /.+/);
});

/**
 * The page draws with the fonts it carries (`@@T-753`).
 *
 * The grid's stylesheet ships the vendor's `@font-face` rules, which point at a CDN. Nothing in the
 * page mentions a font: the requests follow from the faces merely being declared, and a deployment
 * serving `font-src 'self' data:` refuses them while a page served without that policy never tries
 * one — which is why the listener below was green while the deployed viewer logged six violations
 * (`@@D-1033`). So the assertion is on the stylesheet the page carries, and the listener stays as
 * the deployment-shaped half of the same contract.
 */
test('the page asks no third party for a font', async ({portal}) => {
    const asked: string[] = [];
    const note = (url: string): void => {
        if (/cdn\.svar\.dev|fonts\.(googleapis|gstatic)\.com/.test(url)) asked.push(url);
    };
    portal.page.on('request', request => note(request.url()));
    portal.page.on('requestfailed', request => note(request.url()));
    await portal.menuClick('viewer.log');
    // Text is what resolves a family, so the grid being drawn is when a face would have been fetched.
    await expect(portal.page.getByRole('grid')).toBeVisible();
    await new Promise(resolve => setTimeout(resolve, 1000));
    expect(asked).toEqual([]);

    // The defect itself, independent of the policy the page happens to be served with: no face rule
    // anywhere on the page may name a third-party source. A `local()` restatement of the same face
    // does not excuse it — a repeated `@font-face` is added beside the vendor's, not substituted for
    // it, so the remote source survives in `document.fonts` (`@@F-864`).
    const faces = await portal.page.evaluate(() => {
        const remote: string[] = [];
        for (const sheet of Array.from(document.styleSheets)) {
            let rules: CSSRuleList;
            try {
                rules = sheet.cssRules;
            } catch {
                // A cross-origin sheet cannot be read, and the policy is what governs it.
                continue;
            }
            for (const rule of Array.from(rules)) {
                if (rule instanceof CSSFontFaceRule && /cdn\.svar\.dev/.test(rule.cssText)) {
                    remote.push(rule.cssText);
                }
            }
        }
        return remote;
    });
    expect(faces).toEqual([]);
});
