import {handler} from '@feasibleone/blong';
import type {JSX} from 'react/jsx-runtime';
import {
    browserConfigDocument,
    mergeBrowserConfig,
    type IBrowserConfig,
} from '../../src/browserConfig.ts';
import type {IBlongPortalConfig} from '../../src/context/BlongContext.js';

/**
 * Read the served configuration over plain JSON-RPC.
 *
 * `browser.config.get` is public (`auth: false`) and therefore never MLE: the browser's MLE codec
 * encrypts every call it can, and an encrypted body on a public route is refused with
 * `gateway.mleUndecoded` (400). The same plain `fetch` the login screen uses for
 * `access.google.get` keeps this first read working before a session and without a console error.
 */
async function fetchBrowserConfig(): Promise<IBrowserConfig | undefined> {
    try {
        const language = globalThis.document?.documentElement?.dataset['language'];
        const response = await fetch('/rpc/browser/config/get', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(language ? {'x-blong-language': language} : {}),
            },
            body: JSON.stringify({
                jsonrpc: '2.0',
                id: 1,
                method: 'browser.config.get',
                params: {},
            }),
        });
        if (!response.ok) return undefined;
        const body = (await response.json()) as {result?: unknown};
        const served = body?.result;
        return served && typeof served === 'object' && !Array.isArray(served)
            ? (served as IBrowserConfig)
            : undefined;
    } catch {
        return undefined;
    }
}

export default handler<
    {shouldRender?: boolean; portal?: IBlongPortalConfig},
    {container?: (params: object) => JSX.Element}
>(blong => {
    const {
        config: {shouldRender},
    } = blong;
    // The build-time base the served document merges over. The handler's config is `ui.portal`,
    // the realm's `portal` child; the realm-keyed document places it at `ui.portal`.
    const portalConfig = {
        ...((blong.config as Record<string, unknown> | undefined) ?? {}),
    };
    delete portalConfig.shouldRender;
    const built = {
        ui: {portal: browserConfigDocument(portalConfig)},
    } as IBrowserConfig;
    return async function ready(params, _$meta) {
        if (!globalThis.window) return;
        const [{default: React}, {default: ReactDOM}, {App}, {useAppStore}] = await Promise.all([
            import('react'),
            import('react-dom/client'),
            import('../../src/components/App/App.js'),
            import('../../src/state/appStore.js'),
        ]);

        this.config.context ||= {};
        this.config.context.container = params =>
            React.createElement(App, {handlerProxy: blong, log: this.log, ...params});

        // Seed the static document so the shell paints immediately; a read that lands later
        // replaces the store slice and the shell re-renders (`@@D-1217`).
        useAppStore.getState().setBrowserConfig(built);
        void fetchBrowserConfig().then(served => {
            if (!served) return;
            useAppStore.getState().setBrowserConfig(mergeBrowserConfig(built, served));
        });

        if (shouldRender !== undefined && !shouldRender) return;
        const rootEl =
            document.getElementById('root') ??
            (() => {
                const el = document.createElement('div');
                el.id = 'root';
                document.body.appendChild(el);
                return el;
            })();
        const root = ReactDOM.createRoot(rootEl);
        root.render(this.config.context.container(params));
    };
});
