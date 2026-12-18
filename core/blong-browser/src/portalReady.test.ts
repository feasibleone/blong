import {act} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import readyDefinition from '../orchestrator/portal/ready.ts';
import {useAppStore} from './state/appStore.js';

type Dispatch = (method: string, params?: object, $meta?: object) => Promise<unknown>;

function fakeLayer(dispatch: Dispatch, config: Record<string, unknown>) {
    const handler = new Proxy(
        {},
        {
            get(_target, prop) {
                if (typeof prop === 'symbol') return undefined;
                const method = String(prop);
                return (params: object = {}, $meta: object = {}) =>
                    dispatch(method, params, $meta);
            },
        },
    );
    return {
        config,
        handler,
        lib: {},
        errors: {},
        utBus: {info: () => ({encrypt: {}, sign: {}})},
        gateway: {config: () => ({public: {sign: {}, encrypt: {}}})},
        apiSchema: {},
    };
}

async function renderReady(dispatch: Dispatch, portal: Record<string, unknown>) {
    const blong = fakeLayer(dispatch, {shouldRender: true, portal});
    const factory = readyDefinition as unknown as (
        layer: unknown,
    ) => (params: object, $meta?: object) => Promise<void>;
    const ready = factory(blong);
    const port = {config: {} as Record<string, unknown>, log: undefined};
    await act(async () => {
        await ready.call(port, {}, {});
        await new Promise(resolve => setTimeout(resolve, 0));
    });
    await act(async () => {
        await new Promise(resolve => setTimeout(resolve, 0));
    });
    return port;
}

beforeEach(() => {
    document.body.innerHTML = '';
    useAppStore.setState(state => ({
        ...state,
        browserConfig: {},
        portal: {tabs: [], activeTabId: null, portalConfig: null},
        auth: {...state.auth, isAuthenticated: true},
    }));
});

describe('portal ready — browser configuration read', () => {
    it('reads the served document once, merges it over the static config and stores it', async () => {
        const served = {
            ui: {
                portal: {
                    portal: {
                        title: 'Served',
                        brand: {logoUrl: '/served.svg'},
                    },
                },
            },
        };
        const dispatch = vi.fn<Dispatch>(async method => {
            if (method === 'browser.config.get') return served;
            if (method === 'portalConfigMerge') {
                return {name: 'portal', title: 'Static', menu: []};
            }
            return {};
        });
        await renderReady(dispatch, {
            title: 'Static',
            brand: {logoUrl: '/static.svg', orgTitle: 'Org'},
        });

        const reads = dispatch.mock.calls.filter(([method]) => method === 'browser.config.get');
        expect(reads).toHaveLength(1);
        expect(useAppStore.getState().browserConfig).toEqual({
            ui: {
                portal: {
                    portal: {
                        title: 'Served',
                        brand: {logoUrl: '/served.svg', orgTitle: 'Org'},
                    },
                },
            },
        });
        expect(document.querySelector('.blong-portal')).toBeInTheDocument();
        expect(useAppStore.getState().portal.portalConfig?.title).toBe('Served');
    });

    it('still renders the static configuration when the read is rejected', async () => {
        const dispatch = vi.fn<Dispatch>(async method => {
            if (method === 'browser.config.get') throw new Error('method not found');
            if (method === 'portalConfigMerge') {
                return {name: 'portal', title: 'Static', menu: []};
            }
            return {};
        });
        await renderReady(dispatch, {title: 'Static'});

        expect(
            dispatch.mock.calls.filter(([method]) => method === 'browser.config.get'),
        ).toHaveLength(1);
        expect(document.querySelector('.blong-portal')).toBeInTheDocument();
        expect(useAppStore.getState().browserConfig).toEqual({
            ui: {portal: {portal: {title: 'Static'}}},
        });
        expect(useAppStore.getState().portal.portalConfig?.title).toBe('Static');
    });
});
