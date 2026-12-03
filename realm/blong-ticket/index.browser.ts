import unchanged from '@feasibleone/blong';
import {browser} from '@feasibleone/blong';
import pkg from './package.json' with {type: 'json'};

/**
 * index.browser.ts — standalone browser bootstrap for `ticket`.
 */
export default browser(blong => ({
    url: import.meta.url,
    pkg: {
        name: pkg.name,
        version: pkg.version,
    },
    validation: blong.type.Object({
        ticket: blong.type.Object({}),
    }),
    children: [
        async function blong() {
            return import('@feasibleone/blong-realm/browser.ts');
        },
        async function ui() {
            return import('@feasibleone/blong-browser/browser.ts');
        },
        async function login() {
            return import('@feasibleone/blong-login/browser.ts');
        },
        async function ticket() {
            return import('./browser.ts');
        },
    ],
    config: {
        default: {
            ui: {
                portal: {
                    portal: {
                        title: 'Blong Ticket',
                        menu: [
                            {
                                id: 'work',
                                title: 'Work',
                                items: [
                                    {
                                        title: 'Board',
                                        method: 'ticket.board.page',
                                        icon: 'pi pi-table',
                                    },
                                ],
                            },
                        ],
                    },
                },
            },
            blong: {},
            login: {},
            ticket: {},
        },
        // TEST-ONLY: an `integration` run of the portal exposes the wrapped handler as
        // `window.__blongHandler`, which a Playwright spec reads to seed the rows its
        // picture is of — the board's sprint and the tickets the browse capture filters to
        // (`@@T-892`). Set here rather than in `core/blong-realm` because the suite composes
        // the realms and only a suite knows its run is a test run; a deployment merges
        // `release`, where this block is absent.
        integration: {
            ui: {
                portal: {
                    portal: {
                        testHook: true,
                    },
                },
            },
        } as never,
        // The Test runs console ships only with the `test-ui` intent: the page
        // handler is always discovered, but a normal portal does not link it.
        //
        // A menu is one array and an intent's array replaces the one below it rather than
        // merging into it, so the block has to repeat the Board item: a `test-ui` run is
        // exactly the run the Playwright spec makes, and a board nobody can click is a spec
        // that waits five seconds for a menu entry which was never rendered (`@@T-892`).
        'test-ui': {
            ui: {
                portal: {
                    portal: {
                        menu: [
                            {
                                id: 'work',
                                title: 'Work',
                                items: [
                                    {
                                        title: 'Board',
                                        method: 'ticket.board.page',
                                        icon: 'pi pi-table',
                                    },
                                ],
                            },
                            {
                                id: 'test',
                                title: 'Test',
                                items: [
                                    {
                                        title: 'Test runs',
                                        method: 'ticket.test.run',
                                        icon: 'pi pi-play',
                                    },
                                ],
                            },
                        ],
                    },
                },
            },
            blong: {},
            login: {},
            ticket: {},
        } as never,
    },
}));
