import {handler} from '@feasibleone/blong';
import type {IMeta} from '@feasibleone/blong/types';
import type {JSX} from 'react/jsx-runtime';
import type {IBlongPortalConfig} from '../../src/context/BlongContext.js';
import {
    browserConfigDocument,
    mergeBrowserConfig,
    type IBrowserConfig,
} from '../../src/browserConfig.ts';

type BrowserConfigCall = (params: object, $meta?: IMeta) => Promise<unknown>;

export default handler<{shouldRender?: boolean; portal?: IBlongPortalConfig}, {container?: (params: object) => JSX.Element}>(
    (blong) => {
        const {config: {shouldRender}} = blong;
        // The build-time base the served document merges over. The handler's config is `ui.portal`,
        // the realm's `portal` child; the realm-keyed document places it at `ui.portal`.
        const portalConfig = {
            ...((blong.config as Record<string, unknown> | undefined) ?? {}),
        };
        delete portalConfig.shouldRender;
        const built = {
            ui: {portal: browserConfigDocument(portalConfig)},
        } as IBrowserConfig;
        return async function ready(params, $meta) {
            if (!globalThis.window) return;
            const [{default: React}, {default: ReactDOM}, {App}, {useAppStore}] =
                await Promise.all([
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
            const call = (
                (blong as unknown as {handler?: Record<string, BrowserConfigCall | undefined>})
                    .handler ?? {}
            )['browser.config.get'];
            if (typeof call === 'function') {
                void Promise.resolve()
                    .then(() => call({}, $meta ?? {}))
                    .then(served => {
                        if (!served || typeof served !== 'object' || Array.isArray(served))
                            return;
                        useAppStore
                            .getState()
                            .setBrowserConfig(mergeBrowserConfig(built, served as IBrowserConfig));
                    })
                    .catch(() => {
                        // No server half, a 401 or a broken answer: the static document stands.
                    });
            }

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
    },
);
