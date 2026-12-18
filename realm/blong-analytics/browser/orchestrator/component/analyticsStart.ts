import {handler} from '@feasibleone/blong';
import {useEffect} from 'react';
import {useAppStore, useBrowserConfig} from '@feasibleone/blong-browser';
import {
    gtagBootstrapArgs,
    gtagLoaderUrl,
    measurementIdOf,
    startAnalyticsSession,
    type IAnalyticsDocument,
    type IAnalyticsStore,
} from '../../../src/analytics.ts';

interface IAnalyticsWindow extends Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
}

const SCRIPT_ATTR = 'data-blong-analytics';

function ensureGtag(win: IAnalyticsWindow): void {
    win.dataLayer ||= [];
    if (typeof win.gtag !== 'function') {
        const dataLayer = win.dataLayer;
        win.gtag = (...args: unknown[]) => {
            dataLayer.push(args);
        };
    }
}

function installTag(id: string): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const win = window as IAnalyticsWindow;
    ensureGtag(win);
    if (document.querySelector(`script[${SCRIPT_ATTR}="${id}"]`)) return;
    const script = document.createElement('script');
    script.async = true;
    script.src = gtagLoaderUrl(id);
    script.setAttribute(SCRIPT_ATTR, id);
    document.head.appendChild(script);
    for (const args of gtagBootstrapArgs(id)) win.gtag?.(...args);
}

/** The portal mount: installs the tag once an account is configured and reports one view per tab. */
export function AnalyticsMount() {
    const config = useBrowserConfig() as unknown as IAnalyticsDocument;
    const measurementId = measurementIdOf(config);

    useEffect(() => {
        if (!measurementId || typeof window === 'undefined') return;
        installTag(measurementId);
        return startAnalyticsSession(
            useAppStore as unknown as IAnalyticsStore,
            view => (window as IAnalyticsWindow).gtag?.('event', 'page_view', view),
            () => window.location.href,
        );
    }, [measurementId]);

    return null;
}

export default handler(() => ({
    async 'analytics.start'() {
        return AnalyticsMount;
    },
}));
