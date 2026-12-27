import {model} from '@feasibleone/blong';

import {MEASUREMENT_ID_PATTERN} from '../../src/analytics.ts';

/**
 * `analyticsConfigModel` — the analytics realm's contribution to the configuration editor.
 *
 * A part model registers no page (`pages: 'none'`); the editor auto-discovers it and places its
 * schema and card under the realm key `analytics`, which is also the browser document slice
 * (`@@D-1566` `@@D-1228`). The pattern is the one `measurementIdOf` reads, so the form and the
 * runtime guard cannot diverge (`@@D-1569`).
 */
export default model(
    () =>
        async function analyticsConfigModel() {
            return {
                subject: 'analytics',
                object: 'config',
                pages: 'none',
                objectTitle: 'Analytics',
                schema: {
                    properties: {
                        analytics: {
                            title: 'Analytics',
                            properties: {
                                measurementId: {
                                    title: 'Measurement ID',
                                    type: 'string',
                                    pattern: MEASUREMENT_ID_PATTERN.source,
                                },
                            },
                        },
                    },
                },
                cards: {
                    analytics: {
                        label: 'Google Analytics',
                        widgets: ['analytics.measurementId'],
                    },
                },
            };
        },
);
