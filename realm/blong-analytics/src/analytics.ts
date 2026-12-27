/**
 * analytics.ts — the pure rules of the analytics realm.
 *
 * Whether a configuration enables analytics, the GA4 tag URL and the `gtag` bootstrap arguments,
 * and how a portal tab becomes a page view. Nothing here touches the DOM; the mount installs the
 * tag and subscribes to the store.
 */

export interface IAnalyticsDocument {
    analytics?: {measurementId?: unknown} & Record<string, unknown>;
    [key: string]: unknown;
}

export interface IAnalyticsTab {
    id: string;
    title: string;
    actionName: string;
}

export interface IAnalyticsPageView {
    page_title: string;
    page_location: string;
}

const GA_LOADER_ORIGIN = 'https://www.googletagmanager.com';

/** The GA4 measurement id pattern — the form rule and the runtime guard share it (`@@D-1569`). */
export const MEASUREMENT_ID_PATTERN = /^G-[A-Z0-9]+$/;

/** The GA4 measurement id a document enables, or `undefined` when absent or malformed. */
export function measurementIdOf(config: IAnalyticsDocument | null | undefined): string | undefined {
    const raw = config?.analytics?.measurementId;
    if (typeof raw !== 'string') return undefined;
    const id = raw.trim();
    return MEASUREMENT_ID_PATTERN.test(id) ? id : undefined;
}

/** The loader URL for one measurement account. */
export function gtagLoaderUrl(measurementId: string): string {
    return `${GA_LOADER_ORIGIN}/gtag/js?id=${encodeURIComponent(measurementId)}`;
}

/** The `gtag` argument list that installs the tag with automatic page views off (`@@D-1219`). */
export function gtagBootstrapArgs(measurementId: string, now: Date = new Date()): unknown[][] {
    return [
        ['js', now],
        ['config', measurementId, {send_page_view: false}],
    ];
}

/** The document URL with the tab's method appended as its path. */
export function pageLocationOf(documentUrl: string, method: string): string {
    const path = method.replace(/^\/+/, '');
    try {
        const url = new URL(documentUrl);
        url.pathname = `${url.pathname.replace(/\/+$/, '')}/${path}`;
        url.search = '';
        url.hash = '';
        return url.toString();
    } catch {
        const base = documentUrl.replace(/[?#].*$/, '').replace(/\/+$/, '');
        return `${base}/${path}`;
    }
}

/**
 * The `page_view` for a tab activation, or `undefined` when the same tab is still active.
 *
 * Tracking the previous active id (including `null` when no tab is open) is what makes the first
 * activation a view, a re-render of the same tab not one, and closing then reopening a page a new
 * view (`@@D-1219`).
 */
export function pageViewOf(
    tab: IAnalyticsTab | undefined,
    previousActiveId: string | null | undefined,
    documentUrl: string,
): IAnalyticsPageView | undefined {
    if (!tab || tab.id === previousActiveId) return undefined;
    return {
        page_title: tab.title,
        page_location: pageLocationOf(documentUrl, tab.actionName),
    };
}

/** The slice of the app store the analytics mount subscribes to. */
export interface IAnalyticsStore {
    getState(): {
        portal: {activeTabId: string | null; tabs: IAnalyticsTab[]};
    };
    subscribe(listener: () => void): () => void;
}

/**
 * Report a view on each tab activation until the returned stop function is called.
 *
 * Kept as a pure store controller so the tab-transition rule can be proved without a browser
 * (`@@T-1085`). `documentUrl` is read at send time, as the app's location is.
 */
export function startAnalyticsSession(
    store: IAnalyticsStore,
    sendPageView: (view: IAnalyticsPageView) => void,
    documentUrl: () => string,
): () => void {
    let previousActiveId: string | null | undefined = undefined;
    const report = () => {
        const state = store.getState();
        const activeId = state.portal.activeTabId;
        const active = activeId ? state.portal.tabs.find(tab => tab.id === activeId) : undefined;
        if (!active) {
            previousActiveId = activeId ?? null;
            return;
        }
        const view = pageViewOf(
            {id: active.id, title: active.title, actionName: active.actionName},
            previousActiveId,
            documentUrl(),
        );
        previousActiveId = active.id;
        if (view) sendPageView(view);
    };
    const unsubscribe = store.subscribe(report);
    report();
    return unsubscribe;
}
