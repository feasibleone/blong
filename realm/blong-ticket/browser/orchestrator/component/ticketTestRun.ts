import unchanged from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';

/**
 * `ticket.test.run` — the Test runs page.
 *
 * The page lazy-loads from `src/pages/` so the Node tap runner can load this
 * handler without resolving `.tsx`. The menu item is declared only in the
 * `test-ui` config block of `index.browser.ts`, so a normal `ticket` portal
 * does not link to it.
 */
export default handler(function ticketTestRun() {
    return {
        'ticket.test.run': async () => ({
            title: 'Test runs',
            icon: 'pi pi-play',
            component: async () => {
                const {TestRunTicketPage} =
                    await import('../../../src/pages/ticketTestRunPage.js');
                return TestRunTicketPage;
            },
        }),
    };
});
