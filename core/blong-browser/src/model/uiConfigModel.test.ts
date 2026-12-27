import {describe, expect, it} from 'vitest';

import type {IModelSpec} from '@feasibleone/blong';

import definition from '../../meta/model/uiConfigModel.ts';
import {THEME_OPTIONS} from '../components/Theme/themeRegistry.js';
import {PORTAL_SETTING_KEYS} from '../components/App/App.js';

const BRAND_KEYS = new Set([
    'logoUrl',
    'markUrl',
    'markHeight',
    'logoHeight',
    'logoIcon',
    'orgTitle',
    'orgLogoUrl',
    'orgIcon',
]);

describe('uiConfigModel', () => {
    it('roots the schema at ui.portal.portal and exposes only read settings', async () => {
        const factory = definition as unknown as () => () => Promise<IModelSpec>;
        const spec = await factory()();

        expect(spec.subject).toBe('ui');
        expect(spec.object).toBe('config');
        expect(spec.pages).toBe('none');
        expect(spec.schema?.properties).toHaveProperty('ui');

        const widgets = Object.values(spec.cards ?? {}).flatMap(card => card.widgets ?? []);
        for (const entry of widgets) {
            const path = typeof entry === 'string' ? entry : entry.name;
            expect(path.startsWith('ui.portal.portal.')).toBe(true);
            const segments = path.slice('ui.portal.portal.'.length).split('.');
            expect(PORTAL_SETTING_KEYS).toContain(segments[0]);
            if (segments[0] === 'brand') {
                expect(segments).toHaveLength(2);
                expect(BRAND_KEYS.has(segments[1] ?? '')).toBe(true);
            } else {
                expect(segments).toHaveLength(1);
            }
        }

        const appearance = spec.cards?.appearance;
        expect(appearance?.widgets).toEqual(['ui.portal.portal.theme']);
        const portal = spec.schema?.properties?.ui?.properties?.portal?.properties?.portal;
        const theme = portal?.properties?.theme as
            | {widget?: {options?: Array<{value: string; label: string}>}}
            | undefined;
        expect(theme?.widget?.options).toEqual(
            THEME_OPTIONS.map(option => ({value: option.id, label: option.label})),
        );
    });
});
