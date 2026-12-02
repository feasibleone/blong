import {describe, expect, it} from 'vitest';

import {normalizeMethodId, permissionGranted} from './permission.js';

/**
 * One spelling of an action (`@@D-1054`).
 *
 * A gateway authorises a method id (lower case, dots removed) while the browser store holds the
 * capability name the realm grants, and a toolbar button names the route as the handler proxy
 * spells it. The two are compared through one normaliser, so a button is never hidden by a spelling
 * the server would have accepted.
 */
describe('permission', () => {
    it('names a dotted route and a camelCase capability the same action', () => {
        expect(normalizeMethodId('agent.session.start')).toBe('agentsessionstart');
        expect(normalizeMethodId('agentSessionStart')).toBe('agentsessionstart');
        expect(permissionGranted({agentSessionStart: true}, 'agent.session.start')).toBe(true);
        expect(permissionGranted({'agent.session.start': true}, 'agentSessionStart')).toBe(true);
    });

    it('keeps a denial, an absence and a whole-session grant apart', () => {
        expect(
            permissionGranted(
                {agentSessionStart: false, agentSessionWatch: true},
                'agent.session.start',
            ),
        ).toBe(false);
        expect(permissionGranted({}, 'agent.session.start')).toBe(false);
        expect(permissionGranted(true, 'anything')).toBe(true);
        expect(permissionGranted(false, 'anything')).toBe(false);
    });

    it('treats no named permission as no gate', () => {
        expect(permissionGranted({}, null)).toBe(true);
    });
});
