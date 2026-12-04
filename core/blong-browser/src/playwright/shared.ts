/**
 * A Playwright test whose portal is signed in **once per worker**.
 *
 * The largest cost of a spec is the boot: a fresh browser context fetches the app, draws
 * the login screen, signs in and waits for the composed portal before the first click —
 * ten seconds on a CI runner. A spec with thirty short tests pays it thirty times; for the
 * hundred tests of a full suite it is most of the run (`@@D-748`).
 *
 * So this test object opens one browser context per worker and signs in the first time a
 * test asks for a portal. Every test after it drives the same signed-in page, with all tabs
 * closed when the previous test ended: the portal is a shell over an empty canvas, so "no
 * tabs" is the state a fresh boot leaves it in.
 *
 * What that trades away, and what a spec must therefore not do:
 *
 * - **Isolation.** A test that changes something which is not a tab — the language, the
 *   permission flag, a feedback mode, a translation loader — changes it for the tests after
 *   it. A file using this object sets those once with `test.use`, before the session boots.
 * - **A clean retry.** A test that fails mid-form leaves that form in the tab it opened; the
 *   fixture closes tabs in `finally`, so the retry starts from the empty portal, but nothing
 *   here can undo a half-written record on the server.
 * - **Translation harvesting.** `blongTranslationSeed` collects what one page rendered, so a
 *   shared page would report one test's screens as another's. A file that harvests keeps the
 *   per-test `portal` from `@feasibleone/blong-browser/playwright`.
 *
 * The first attempt at this failed exactly where one page outlives one test: a record
 * created in this session was missing from the next form's pickers, because the option lists
 * were cached for the life of the page. That was a real defect in the app rather than a
 * property of sharing — a user met it too, as "reload to see the record you just made" — and
 * it is fixed where a page reads its lists (`openTab` clears them).
 *
 * **The options are part of the session's identity.** A worker runs several files one after
 * another, and each file's `test.use` may ask for a different language or permission flag —
 * of which a standing page only ever has one. The session therefore records what it was
 * booted with and re-boots its context when a test asks for something else: one page serving
 * an English file and then a Bulgarian one would capture English pictures against Bulgarian
 * baselines, which is a wrong picture rather than a slow one.
 *
 * **Translation harvesting works here too.** It used to be the one reason to keep the
 * per-test `portal`: the collector accumulates for the life of a page, so a shared page
 * reported one test's screens as another's. `__blongI18n.start()` clears what it recorded,
 * so a test now resets the collector when it begins and reports what it rendered when it
 * ends — per-test attribution on a page that boots once.
 *
 * Opting in is one import line — `import {expect, test} from
 * '@feasibleone/blong-browser/playwright/shared'` — and the rest of a spec is unchanged.
 *
 * The option signature and the per-test harvest are `@@D-1094`.
 */
import type {Browser, BrowserContext, Page} from '@playwright/test';
import {BLONG_ELEMENT_TIMEOUT, Portal, openPortal, test as perTest} from '../playwright.js';
import {writePendingReport} from './translate.js';

/** The page a worker keeps for the whole of its life. */
export interface ISharedSession {
    /** The one page every test in this worker drives. */
    page: Page;
    /** Its context, so the worker closes exactly what it opened. */
    context: BrowserContext;
    /**
     * The options the standing page was booted with, as a signature.
     *
     * `undefined` in the moment between a re-boot starting and its sign-in finishing. A
     * test whose signature differs gets a new context — see {@link IPortalSessionOptions}.
     */
    bootedWith: string | undefined;
    /** The browser the worker's contexts come from, so a re-boot needs no other fixture. */
    browser: Browser;
}

/** What a signed-in page depends on, and what a re-boot has to agree with. */
interface IPortalSessionOptions {
    username: string;
    password: string;
    permissions: boolean;
    language: string | undefined;
    harvest: boolean;
}

/**
 * The options as one string, so "is this the same session?" is one comparison rather than a
 * field-by-field one that a later option would be forgotten in.
 */
function sessionSignature(options: IPortalSessionOptions): string {
    return JSON.stringify(options);
}

/** A context of the worker's own, with the translation collector armed before the boot. */
async function openContext(session: ISharedSession, options: IPortalSessionOptions): Promise<void> {
    // The worker's first context is unused — nothing has navigated in it — so it is the one
    // the first sign-in takes. A re-boot needs a new one: a different session is a
    // different cookie jar, and the login of one file must not be the login of the next.
    if (session.bootedWith !== undefined) {
        await session.context.close();
        session.context = await session.browser.newContext();
        session.page = await session.context.newPage();
    }
    session.bootedWith = undefined;
    if (options.harvest) {
        // Before the first navigation, which is the only moment it can be added: the
        // collector reads this flag as the bundle loads.
        await session.page.addInitScript(() => {
            (window as unknown as {__blongI18nCollect?: boolean}).__blongI18nCollect = true;
        });
    }
}

export const test = perTest.extend<{portal: Portal}, {sharedSession: ISharedSession}>({
    sharedSession: [
        async ({browser}, use) => {
            const context = await browser.newContext();
            const page = await context.newPage();
            const session: ISharedSession = {page, context, bootedWith: undefined, browser};
            await use(session);
            // Whichever context the session ends with: a re-boot replaced the one above.
            await session.context.close();
        },
        {scope: 'worker'},
    ],

    portal: async (
        {
            sharedSession,
            blongUsername,
            blongPassword,
            blongPermissions,
            blongLanguage,
            blongTranslationSeed,
            blongExpectedBrowserErrors,
        },
        use,
    ) => {
        // The options are read here rather than in the worker fixture because they are
        // per-file options, and a file that sets them sets them before its first test.
        const wanted: IPortalSessionOptions = {
            username: blongUsername,
            password: blongPassword,
            permissions: blongPermissions,
            language: blongLanguage,
            harvest: blongTranslationSeed !== undefined,
        };
        const signature = sessionSignature(wanted);

        // A fresh boot, either because nothing is signed in yet or because this file asks
        // for a language or a permission flag the standing page was not booted with.
        if (sharedSession.bootedWith !== signature) {
            await openContext(sharedSession, wanted);
            // Recorded before the sign-in, so a boot that throws is not mistaken for an
            // unused page the next test may inherit.
            sharedSession.bootedWith = signature;
            await openPortal(sharedSession.page, {
                username: blongUsername,
                password: blongPassword,
                permissions: blongPermissions,
                language: blongLanguage,
            });
        } else if (wanted.harvest) {
            // What this test renders is its own: drop what the previous one recorded, so
            // the pending report names the keys this test asked for.
            await sharedSession.page
                .evaluate(() => {
                    (
                        window as unknown as {__blongI18n?: {start?: () => void}}
                    ).__blongI18n?.start?.();
                })
                .catch(() => undefined);
        }

        // A previous test may have thrown before its first await; the portal is expected to
        // be standing either way.
        await sharedSession.page
            .locator('.blong-portal-menubar')
            .waitFor({state: 'visible', timeout: BLONG_ELEMENT_TIMEOUT});

        const portal = new Portal(sharedSession.page, {expected: blongExpectedBrowserErrors});
        // A test that threw left its tabs behind; clearing here as well as at the end means
        // the next test starts from the empty portal either way, without a `try/finally`
        // around the fixture's `use()` (which the lint rules read as a React Hook).
        await portal.tabsCloseAll().catch(() => undefined);
        // eslint-disable-next-line @eslint-react/rules-of-hooks -- Playwright fixture `use()`, not a React Hook
        await use(portal);
        // Back to the empty portal whether the test passed or threw: the next test must
        // start where a boot would have left it.
        await portal.tabsCloseAll().catch(() => undefined);

        if (blongTranslationSeed) {
            const report = await sharedSession.page
                .evaluate(() => {
                    const api = (window as unknown as {__blongI18n?: {report?: () => unknown}})
                        .__blongI18n;
                    return api?.report?.() as
                        | {language?: string; missing?: string[]; missingResources?: string[]}
                        | undefined;
                })
                .catch(() => undefined);
            if (report) writePendingReport(blongTranslationSeed, report);
        }

        if (portal.fatalError !== undefined) throw portal.failure(portal.fatalError);
    },
});

export {expect} from '@playwright/test';
