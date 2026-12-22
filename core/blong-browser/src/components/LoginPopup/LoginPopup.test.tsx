import {fireEvent, waitFor} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {useAppStore} from '../../state/appStore.js';
import {render, screen} from '../../test/render.js';
import {muteErrorMirrors} from '../../test/setup.js';
import {LoginPopup} from './LoginPopup.js';

beforeEach(() => {
    useAppStore.setState(s => ({
        ...s,
        error: null,
        loginPrompt: false,
        portal: {...s.portal, tabs: [], activeTabId: null},
    }));
});

describe('LoginPopup', () => {
    it('closes on successful authLogin and clears a pending error, keeping the tab', async () => {
        const dispatch = vi.fn(async (method: string) => {
            if (method === 'authLogin') return {step: 'success'};
            return {};
        });
        useAppStore.setState(s => ({
            ...s,
            error: {type: 'error.pending', message: 'Pending error'},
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
        render(<LoginPopup />, {dispatch});
        fireEvent.change(document.querySelector('input[name="username"]')!, {
            target: {value: 'testAdmin'},
        });
        fireEvent.change(document.querySelector('input[name="password"]')!, {
            target: {value: 'testPassword'},
        });
        fireEvent.click(screen.getByRole('button', {name: /login/i}));

        await waitFor(() => expect(useAppStore.getState().loginPrompt).toBe(false));
        expect(useAppStore.getState().error).toBeNull();
        expect(useAppStore.getState().portal.tabs).toHaveLength(1);
        expect(useAppStore.getState().portal.tabs[0].id).toBe('tab-1');
    });

    it(
        'keeps the prompt open and shows a message when authLogin fails',
        muteErrorMirrors(async () => {
            const dispatch = vi.fn(async (method: string) => {
                if (method === 'authLogin')
                    throw Object.assign(new Error('Bad credentials'), {
                        type: 'identity.invalidCredentials',
                    });
                return {};
            });
            useAppStore.setState(s => ({...s, loginPrompt: true}));
            render(<LoginPopup />, {dispatch});
            fireEvent.click(screen.getByRole('button', {name: /login/i}));

            await waitFor(() => expect(screen.getByText('Bad credentials')).toBeInTheDocument());
            expect(useAppStore.getState().loginPrompt).toBe(true);
        }, ['authLogin failed', 'Bad credentials']),
    );
});
