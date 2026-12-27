/// <reference types="vite/client" />
/**
 * browser.ts — `analytics` realm entry point (browser platform).
 *
 * A browser-only realm: one mount (`browser/orchestrator/component/analyticsStart.ts`), one pure
 * module (`src/analytics.ts`) and its configuration model (`meta/model`), which the configuration
 * editor auto-discovers. It has no server half, no pages and no fixture; the portal orchestrator
 * imports the `component` group on its own.
 *
 * Consumed by suites that want the `analytics` domain:
 *
 *   // browser.ts
 *   async function analytics() {
 *       return import('@feasibleone/blong-analytics/browser.ts');
 *   }
 */
import {realm} from '@feasibleone/blong';

export default realm(() => ({
    url: import.meta.url,
    children: globalThis.window
        ? import.meta.glob(['./meta/model/**/*.ts', './browser/orchestrator/**/*.ts'])
        : ['./meta/model', './browser/orchestrator'],
    config: {
        default: {
            meta: true,
            orchestrator: true,
            component: true,
        },
    },
}));
