import {describe, expect, it} from 'vitest';
import {browserConfigDocument, mergeBrowserConfig} from './browserConfig.js';

describe('mergeBrowserConfig', () => {
    it('overlays later layers and keeps absent members', () => {
        const built = {
            ui: {portal: {portal: {title: 'Static', brand: {logoUrl: '/a.svg', orgTitle: 'Org'}}}},
            analytics: {},
        };
        const served = {
            ui: {portal: {portal: {title: 'Served', brand: {logoUrl: '/b.svg'}}}},
        };
        const merged = mergeBrowserConfig(built, served);
        expect(merged.ui).toEqual({
            portal: {
                portal: {title: 'Served', brand: {logoUrl: '/b.svg', orgTitle: 'Org'}},
            },
        });
        expect(merged.analytics).toEqual({});
        expect(built.ui.portal.portal.title).toBe('Static');
        expect(served.ui.portal.portal.brand).toEqual({logoUrl: '/b.svg'});
    });

    it('treats null as an explicit value and undefined as absent', () => {
        const merged = mergeBrowserConfig(
            {ui: {portal: {portal: {theme: 'dark', title: 'Static'}}}},
            {ui: {portal: {portal: {theme: null, title: undefined}}}},
            {analytics: {measurementId: 'G-TEST'}},
        );
        expect((merged.ui as {portal: {portal: Record<string, unknown>}}).portal.portal).toEqual({
            theme: null,
            title: 'Static',
        });
        expect(merged.analytics).toEqual({measurementId: 'G-TEST'});
    });

    it('replaces arrays and leaves inputs untouched', () => {
        const built = {ui: {portal: {portal: {languages: [{value: 'en', label: 'English'}]}}}};
        const served = {ui: {portal: {portal: {languages: [{value: 'bg', label: 'Български'}]}}}};
        const merged = mergeBrowserConfig(built, served);
        expect((merged.ui as {portal: {portal: {languages: unknown}}}).portal.portal.languages).toEqual(
            [{value: 'bg', label: 'Български'}],
        );
        expect(
            (built.ui.portal.portal.languages as Array<{value: string}>)[0].value,
        ).toBe('en');
    });
});

describe('browserConfigDocument', () => {
    it('drops the loader keys and leaves the deployment document', () => {
        const document = browserConfigDocument({
            namespace: 'browser',
            imports: ['browser.config'],
            databaseSource: '',
            publicRealms: ['ui'],
            id: 'browser.config',
            pkg: {name: '@feasibleone/blong-browser', version: '1.0.0'},
            ui: {portal: {portal: {title: 'Served'}}},
            analytics: {measurementId: 'G-TEST'},
        });
        expect(document).toEqual({
            ui: {portal: {portal: {title: 'Served'}}},
            analytics: {measurementId: 'G-TEST'},
        });
    });
});
