import browser from './index.browser.ts';

type Load = (...params: unknown[]) => Promise<{
    start: (params: Record<string, unknown>) => Promise<unknown>;
    test: (params?: unknown) => Promise<unknown>;
    stop: () => Promise<unknown>;
}>;

/**
 * index.ts — standalone runner for the browser-only `analytics` realm.
 *
 * There is no server half: the package exists to mount analytics in a browser. Running the folder
 * directly loads the browser suite through the runtime's loader.
 */
export default async function runAnalytics(load: Load): Promise<void> {
    if (typeof load !== 'function') return;
    const platform = await load(browser, 'blong-analytics', 'blong-analytics', [
        'microservice',
        'integration',
        'dev',
        'playwright',
    ]);
    await platform.start({});
    try {
        await platform.test(undefined);
    } finally {
        await platform.stop();
    }
}
