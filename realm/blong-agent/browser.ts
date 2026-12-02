/// <reference types="vite/client" />
import {realm} from '@feasibleone/blong';

/**
 * browser.ts — the `agent` realm's browser entry point (`@@T-796`).
 *
 * It loads the model that generates the session screens (`meta/model`), the component that renders
 * the transcript-and-composer widget the New and Open pages embed, and the subject namespace that
 * lets `agent.*` calls bind (`@@D-1054`). There is no hand-written page and no portal menu file: the
 * model aggregator generates Browse/New/Open and the menu entry, and the browse table is the list
 * the old page drew by hand.
 *
 * `meta/type` and `meta/db` are server-side and are not globbed at all, so nothing of the
 * persistence layer reaches the bundle.
 *
 * Consumed by suites that want the pages in their portal:
 *
 *   // browser.ts
 *   async function agent() {
 *       return import('@feasibleone/blong-agent/browser.ts');
 *   }
 */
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
