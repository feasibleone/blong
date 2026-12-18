/// <reference types="vite/client" />
/**
 * browser.ts — `analytics` realm entry point (browser platform).
 *
 * A browser-only realm: one mount (`browser/orchestrator/component/analyticsStart.ts`)
 * and one pure module (`src/analytics.ts`). It has no server half, no model, no pages and no
 * fixture; the portal orchestrator imports the `component` group on its own.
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
        ? import.meta.glob(['./browser/orchestrator/**/*.ts'])
        : ['./browser/orchestrator'],
    config: {
        default: {
            orchestrator: true,
            component: true,
        },
    },
}));
