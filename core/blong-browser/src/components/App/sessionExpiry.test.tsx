import {render as tlRender} from '@testing-library/react';
import {useEffect} from 'react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {makeHandlerProxy, useBlong} from '../../context/BlongContext.js';
import {useAppStore} from '../../state/appStore.js';
import {act, fireEvent, flushEffects, screen, waitFor} from '../../test/render.js';
import {muteErrorMirrors} from '../../test/setup.js';
import {App} from './App.js';

const authError = (type: string) => Object.assign(new Error('Session expired'), {type});

beforeEach(() => {
    useAppStore.setState(s => ({
        ...s,
        browserConfig: {},
        error: null,
        loginPrompt: false,
        portal: {tabs: [], activeTabId: null, portalConfig: null},
        auth: {token: 't', profile: null, permissions: {}, isAuthenticated: true},
    }));
});

function HandlerTrigger({method}: {method: string}) {
    const {handler} = useBlong();
    useEffect(() => {
        void (handler as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)
            [method]({}, {})
            .catch(() => undefined);
    }, [handler, method]);
    return null;
}

describe('session expiry', () => {
    it('a menu click while the session is expired opens the login popup and no tab', async () => {
        const error = authError('login.sessionExpired');
        const dispatch = vi.fn(async (method: string) => {
            if (method === 'portalConfigMerge')
                return {
                    name: 'portal',
                    title: 'App',
                    menu: [{title: 'Users', method: 'access.user.browse'}],
                };
            if (method === 'component/access.user.browse')
                return {
                    title: 'Users',
                    icon: 'pi pi-users',
                    component: async () => {
                        throw error;
                    },
                };
            return {};
        });
        tlRender(<App handlerProxy={makeHandlerProxy(dispatch)} />);
        await flushEffects();
        await flushEffects();

        const item = await screen.findByTestId('portal-menu-access-user-browse');
        fireEvent.click(item);
        await flushEffects();
        await flushEffects();

        expect(useAppStore.getState().loginPrompt).toBe(true);
        expect(useAppStore.getState().error).toBeNull();
        expect(useAppStore.getState().portal.tabs).toHaveLength(0);
        expect(document.querySelector('.blong-login-popup')).not.toBeNull();
        expect(document.querySelector('.blong-error-dialog')).toBeNull();
    });

    it.each(['login.refreshTokenExpired', 'rpc.refreshFailed'])(
        'a call failing with %s opens the login popup, not the error dialog',
        async type => {
            await muteErrorMirrors(async () => {
                const dispatch = vi.fn(async (method: string) => {
                    if (method === 'portalConfigMerge')
                        return {name: 'portal', title: 'App', menu: []};
                    if (method === 'accessUserFind') throw authError(type);
                    return {};
                });
                tlRender(
                    <App handlerProxy={makeHandlerProxy(dispatch)}>
                        <HandlerTrigger method="accessUserFind" />
                    </App>,
                );
                await flushEffects();
                await flushEffects();

                expect(useAppStore.getState().loginPrompt).toBe(true);
                expect(useAppStore.getState().error).toBeNull();
                expect(document.querySelector('.blong-login-popup')).not.toBeNull();
                expect(document.querySelector('.blong-error-dialog')).toBeNull();
            }, ['accessUserFind failed', 'Session expired'])();
        },
    );

    it('a non-auth failure still shows the error dialog and does not raise the login popup', async () => {
        await muteErrorMirrors(async () => {
            const dispatch = vi.fn(async (method: string) => {
                if (method === 'portalConfigMerge') return {name: 'portal', title: 'App', menu: []};
                if (method === 'accessUserFind')
                    throw Object.assign(new Error('Server down'), {type: 'server.error'});
                return {};
            });
            tlRender(
                <App handlerProxy={makeHandlerProxy(dispatch)}>
                    <HandlerTrigger method="accessUserFind" />
                </App>,
            );
            await flushEffects();
            await flushEffects();

            expect(useAppStore.getState().loginPrompt).toBe(false);
            expect(useAppStore.getState().error?.type).toBe('server.error');
            expect(document.querySelector('.blong-error-dialog')).not.toBeNull();
            expect(document.querySelector('.blong-login-popup')).toBeNull();
        }, ['accessUserFind failed', 'Server down', 'error dialog'])();
    });

    it('submitting valid credentials closes the popup and clears the pending error, keeping the tab', async () => {
        const dispatch = vi.fn(async (method: string) => {
            if (method === 'portalConfigMerge') return {name: 'portal', title: 'App', menu: []};
            if (method === 'authLogin') return {step: 'success'};
            return {};
        });
        useAppStore.setState(s => ({
            ...s,
            error: {type: 'error.pending', message: 'Stale error'},
            loginPrompt: true,
            portal: {
                ...s.portal,
                tabs: [
                    {
                        id: 'tab-1',
                        actionName: 'access.user.browse',
                        params: {},
                        title: 'Users',
                        component: () => <div>Users</div>,
                    },
                ],
                activeTabId: 'tab-1',
            },
        }));
        tlRender(<App handlerProxy={makeHandlerProxy(dispatch)} />);
        await flushEffects();
        await flushEffects();

        await act(async () => {
            fireEvent.change(document.querySelector('input[name="username"]')!, {
                target: {value: 'testAdmin'},
            });
            fireEvent.change(document.querySelector('input[name="password"]')!, {
                target: {value: 'testPassword'},
            });
            fireEvent.click(screen.getByRole('button', {name: /login/i}));
        });

        await waitFor(() => expect(useAppStore.getState().loginPrompt).toBe(false));
        expect(useAppStore.getState().error).toBeNull();
        expect(useAppStore.getState().portal.tabs).toHaveLength(1);
        expect(useAppStore.getState().portal.activeTabId).toBe('tab-1');
        expect(document.querySelector('.blong-login-popup')).toBeNull();
    });
});
