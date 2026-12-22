import {act} from '@testing-library/react';
import type {Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import readyDefinition from '../orchestrator/portal/ready.ts';
import {useAppStore} from './state/appStore.js';

/**
 * `ready` creates its React root itself and never hands it back, so the test
 * captures it here and unmounts it after each case. Without the unmount a
 * PrimeReact debounce timer outlives the jsdom window and fires during vitest's
 * teardown (`window is not defined`), an unhandled error that fails the file
 * after every test passed.
 */
const roots = vi.hoisted(() => [] as Root[]);

vi.mock('react-dom/client', async importOriginal => {
    const actual = await importOriginal<Record<string, unknown>>();
    const actualCreateRoot = actual.createRoot as typeof import('react-dom/client').createRoot;
    const createRoot: typeof actualCreateRoot = (...args) => {
        const root = actualCreateRoot(...args);
        roots.push(root);
        return root;
    };
    const actualDefault = actual.default as Record<string, unknown>;
    return {...actual, createRoot, default: {...actualDefault, createRoot}};
});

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

afterEach(async () => {
    vi.unstubAllGlobals();
    await act(async () => {
        roots.splice(0).forEach(root => root.unmount());
    });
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
