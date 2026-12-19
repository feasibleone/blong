import {act} from '@testing-library/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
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
                return (params: object = {}, $meta: object = {}) => dispatch(method, params, $meta);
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

/** The plain JSON-RPC answer for the served browser configuration. */
function servedConfig(result: unknown) {
    return {
        ok: true,
        status: 200,
        json: async () => ({jsonrpc: '2.0', id: 1, result}),
    } as Response;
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

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('portal ready — browser configuration read', () => {
    it('reads the served document once over plain JSON-RPC and merges it over the static config', async () => {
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
        const fetchMock = vi.fn(async () => servedConfig(served));
        vi.stubGlobal('fetch', fetchMock);
        const dispatch = vi.fn<Dispatch>(async method => {
            if (method === 'portalConfigMerge') {
                return {name: 'portal', title: 'Static', menu: []};
            }
            return {};
        });
        await renderReady(dispatch, {
            title: 'Static',
            brand: {logoUrl: '/static.svg', orgTitle: 'Org'},
        });

        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
        expect(url).toBe('/rpc/browser/config/get');
        expect(init.method).toBe('POST');
        expect(JSON.parse(String(init.body))).toEqual({
            jsonrpc: '2.0',
            id: 1,
            method: 'browser.config.get',
            params: {},
        });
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

    it('still renders the static configuration when the read is refused', async () => {
        const fetchMock = vi.fn(async () => ({ok: false, status: 401}) as Response);
        vi.stubGlobal('fetch', fetchMock);
        const dispatch = vi.fn<Dispatch>(async method => {
            if (method === 'portalConfigMerge') {
                return {name: 'portal', title: 'Static', menu: []};
            }
            return {};
        });
        await renderReady(dispatch, {title: 'Static'});

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(document.querySelector('.blong-portal')).toBeInTheDocument();
        expect(useAppStore.getState().browserConfig).toEqual({
            ui: {portal: {portal: {title: 'Static'}}},
        });
        expect(useAppStore.getState().portal.portalConfig?.title).toBe('Static');
    });
});
