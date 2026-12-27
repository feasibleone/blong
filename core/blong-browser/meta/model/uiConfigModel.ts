import {model} from '@feasibleone/blong';

import {THEME_OPTIONS} from '../../src/components/Theme/themeRegistry.ts';

/**
 * `uiConfigModel` — the browser realm's contribution to the configuration editor.
 *
 * A part model registers no page (`pages: 'none'`); the editor auto-discovers it and places its
 * schema and cards under the realm key `ui`, which is the browser document slice (`@@D-1565`
 * `@@D-1228`). The paths mirror what `App.tsx` reads from `ui.portal.portal`; `languages` and
 * `home` are structured values without a form widget and stay out for now (`@@D-1567`).
 */
export default model(
    () =>
        async function uiConfigModel() {
            return {
                subject: 'ui',
                object: 'config',
                pages: 'none',
                objectTitle: 'Portal',
                schema: {
                    properties: {
                        ui: {
                            title: 'Portal',
                            properties: {
                                portal: {
                                    title: 'Portal',
                                    properties: {
                                        portal: {
                                            title: 'Portal',
                                            properties: {
                                                title: {title: 'Title', type: 'string'},
                                                menuTitle: {title: 'Menu title', type: 'string'},
                                                brand: {
                                                    title: 'Brand',
                                                    type: 'object',
                                                    properties: {
                                                        logoUrl: {title: 'Logo URL', type: 'string'},
                                                        markUrl: {title: 'Mark URL', type: 'string'},
                                                        markHeight: {
                                                            title: 'Mark height',
                                                            type: 'string',
                                                        },
                                                        logoHeight: {
                                                            title: 'Logo height',
                                                            type: 'string',
                                                        },
                                                        logoIcon: {
                                                            title: 'Logo icon',
                                                            type: 'string',
                                                        },
                                                        orgTitle: {
                                                            title: 'Organisation title',
                                                            type: 'string',
                                                        },
                                                        orgLogoUrl: {
                                                            title: 'Organisation logo URL',
                                                            type: 'string',
                                                        },
                                                        orgIcon: {
                                                            title: 'Organisation icon',
                                                            type: 'string',
                                                        },
                                                    },
                                                },
                                                theme: {
                                                    title: 'Theme',
                                                    type: 'string',
                                                    widget: {
                                                        type: 'dropdown',
                                                        options: THEME_OPTIONS.map(option => ({
                                                            value: option.id,
                                                            label: option.label,
                                                        })),
                                                    },
                                                },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
                cards: {
                    identity: {
                        label: 'Identity',
                        widgets: [
                            'ui.portal.portal.title',
                            'ui.portal.portal.menuTitle',
                            'ui.portal.portal.brand.orgTitle',
                        ],
                    },
                    branding: {
                        label: 'Branding',
                        widgets: [
                            'ui.portal.portal.brand.logoUrl',
                            'ui.portal.portal.brand.logoHeight',
                            'ui.portal.portal.brand.logoIcon',
                            'ui.portal.portal.brand.markUrl',
                            'ui.portal.portal.brand.markHeight',
                            'ui.portal.portal.brand.orgLogoUrl',
                            'ui.portal.portal.brand.orgIcon',
                        ],
                    },
                    appearance: {
                        label: 'Appearance',
                        widgets: ['ui.portal.portal.theme'],
                    },
                },
            };
        },
);
