/// <reference types="vite/client" />
import {browser} from '@feasibleone/blong';
import pkg from './package.json' with {type: 'json'};

/**
 * index.browser.ts — standalone browser bootstrap for `sport`.
 *
 * Where this build keeps its static files (`public/` → the bundle root). The
 * prefix is `/s/` in an app build and `/` in Storybook, so the brand logo is
 * named from it rather than from a path that only one of the two serves.
 */
const assetBase = import.meta.env?.BASE_URL ?? './';

export default browser(blong => ({
    url: import.meta.url,
    pkg: {
        name: pkg.name,
        version: pkg.version,
    },
    /**
     * The namespaces this entry configures.
     *
     * `ui` is here because the `integration` block below reaches into it: a
     * config block's keys are checked against this schema, and a namespace that is
     * only ever named as a child was typed as an unknown property (`@@F-634`).
     */
    validation: blong.type.Object({
        sport: blong.type.Object({}),
        ui: blong.type.Object({}),
        feedback: blong.type.Object({}),
        access: blong.type.Object({}),
        viewer: blong.type.Object({}),
        analytics: blong.type.Object({}),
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
        async function party() {
            return import('@feasibleone/blong-party/browser.ts');
        },
        /**
         * The access realm's browser half: the `access.*` subject namespace and the
         * self-service profile component the account menu opens.
         *
         * The server loads this realm from the framework loader, but the browser does
         * not — a portal whose `profile.page` names `access.user.profile` without this
         * child resolves the name to nothing and the menu entry opens an empty tab.
         */
        async function access() {
            return import('@feasibleone/blong-access/browser.ts');
        },
        /** Translation tables and their editor pages */
        async function core() {
            return import('@feasibleone/blong-core/browser.ts');
        },
        async function gateway() {
            return import('@feasibleone/blong-gateway/browser.ts');
        },
        async function sport() {
            return import('./browser.ts');
        },
        /**
         * The store the profile page and the document editor upload to (`@@D-845`).
         *
         * The browser platform stores nothing itself — it calls the server's `blob.upload.*` — so what
         * the child gives the page is the namespace it may write to (`@@D-854`). The portal also mints
         * the read cookie from the method the realm publishes, which is why the child is here at all.
         */
        async function blob() {
            return import('@feasibleone/blong-blob/browser.ts');
        },
        /**
         * Feedback capture and its review page.
         *
         * The browser half is generic — the toggle, the callouts and the document
         * live in `blong-browser` — and the method names below are what point it at
         * this realm (`@@D-662`).
         */
        async function feedback() {
            return import('@feasibleone/blong-feedback/browser.ts');
        },
        /**
         * The records this deployment's own processes wrote: Observability → Logs.
         *
         * The page reads `viewer.entry.*` from the gateway that served it, and the capability that
         * opens it is seeded by the deployment's migration (`@@D-946`).
         */
        async function viewer() {
            return import('@feasibleone/blong-viewer/browser.ts');
        },
        /**
         * Google Analytics tag installation and per-tab `page_view` reporting, configured from
         * `browser.config.analytics.measurementId`.
         */
        async function analytics() {
            return import('@feasibleone/blong-analytics/browser.ts');
        },
    ],
    config: {
        default: {
            ui: {
                portal: {
                    portal: {
                        menuTitle: '',
                        title: 'National Olympic Information Platform',
                        // The suite's brand. The login screen, the menubar and the
                        // portal's empty state all read this block, so one entry here
                        // is what turns the default globe-and-"Blong Portal" into
                        // something a deployment belongs to.
                        brand: {
                            // The committee's lockup, extracted from the approved
                            // PDF (`@@D-792`): the lion above the bowl, the rings
                            // and the committee's name. The name is a smudge in
                            // the 28px menubar slot, so the toolbar draws the
                            // emblem alone and the login screen and the empty
                            // state get the whole mark. It is a portrait lockup —
                            // 98 x 175 — so the default 8rem welcome height draws
                            // it a third as wide as a square mark would be; the
                            // empty state is where it is meant to be read, so it
                            // is named at three times that.
                            logoUrl: `${assetBase}sport-logo-mark.svg`,
                            logoHeight: '24rem',
                            markUrl: `${assetBase}sport-logo-mark.svg`,
                            orgTitle: 'Bulgarian Olympic Committee',
                            // orgIcon: 'pi pi-building',
                        },
                        // The self-service profile page, opened from the top-right
                        // account menu. `page` is the component method, `get` the read the
                        // avatar is drawn from; without the block the menu has no "Profile"
                        // entry at all, which is what left a deployment with no way to
                        // change a password or a language.
                        profile: {
                            page: 'access.user.profile',
                            get: 'access.profile.get',
                        },
                        // Where the database half of the dictionary comes from.
                        // `blong-browser` reads these names from the merged portal
                        // config, so it needs no dependency on core (`D-630`).
                        translation: {
                            load: {
                                label: 'core.label.list',
                            },
                        },
                        // Feedback mode: the toggle appears in the menubar, and the
                        // methods it and the review page call are named here so
                        // `blong-browser` stays free of the feedback package
                        // (`@@D-662`).
                        feedback: {
                            enabled: true,
                            submit: 'feedback.session.add',
                            permission: 'feedback.session.add',
                            find: 'feedback.session.find',
                            get: 'feedback.session.get',
                            shot: 'feedback.shot.get',
                            prose: 'feedback.prose.render',
                            update: 'feedback.session.update',
                            // Dictation in a callout (`@@D-758`): the browser's
                            // own recogniser, so nothing is bundled and nothing
                            // is downloaded. `language` is left out on purpose —
                            // the engine follows the browser's locale, and the
                            // Bulgarian dictionary this suite ships is not the
                            // same thing as the person's microphone language.
                            speech: {engine: 'webSpeech'},
                        },
                        // The realms mounted once by the shell; analytics installs the tag from the
                        // merged browser configuration (`@@D-1219`).
                        mount: ['analytics.start'],
                    },
                },
            },
            blong: {},
            login: {},
            party: {},
            core: {},
            gateway: {},
            blob: {},
            sport: {},
            feedback: {},
            // Empty, and not optional: the loader skips a child whose name the
            // merged config does not carry, so `access: {}` is what makes the
            // realm load at all (the account menu's profile page lives in it).
            access: {},
            // The same for the Logs page: its menu entry and the tab it opens come
            // from the viewer realm, and a portal that does not name it has no way
            // to read the records the deployment is already sending (`@@D-946`).
            viewer: {},
            analytics: {},
        },
        // TEST-ONLY: the `integration` intent (active in a browser run) exposes the
        // wrapped handler as `window.__blongHandler` and the store as
        // `window.__blongStore`, which a Playwright spec reads to see the state the
        // pages do not print. A deployment runs `release`, never `integration`.
        integration: {
            ui: {
                portal: {
                    portal: {
                        testHook: true,
                    },
                },
            },
        },
        // The Test runs console ships only with the `test-ui` intent: the page
        // handler is always discovered, but a normal portal does not link it.
        'test-ui': {
            ui: {
                portal: {
                    portal: {
                        menu: [
                            {
                                id: 'test',
                                title: 'Test',
                                items: [
                                    {
                                        title: 'Test runs',
                                        method: 'sport.test.run',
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
            sport: {},
        } as never,
    },
}));
