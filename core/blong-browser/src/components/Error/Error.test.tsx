import {act} from '@testing-library/react';
import {beforeEach, describe, expect, it} from 'vitest';
import {useAppStore} from '../../state/appStore.js';
import {render, screen} from '../../test/render.js';
import {ErrorDialog} from './Error.js';

beforeEach(() => {
    useAppStore.setState(s => ({...s, error: null, loginPrompt: false}));
});

describe('ErrorDialog', () => {
    it('renders nothing when there is no error', () => {
        useAppStore.setState(s => ({...s, error: null}));
        const {container} = render(<ErrorDialog />);
        // No dialog rendered
        expect(container.querySelector('.blong-error-dialog')).toBeNull();
    });

    it('renders error message when error is set', () => {
        act(() => {
            useAppStore.setState(s => ({
                ...s,
                error: {
                    type: 'some.error',
                    message: 'Something went wrong',
                    print: 'Something went wrong',
                },
            }));
        });
        render(<ErrorDialog />);
        expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    });

    it('shows validation errors as a list', () => {
        act(() => {
            useAppStore.setState(s => ({
                ...s,
                error: {
                    type: 'validation.error',
                    message: 'Validation failed',
                    validation: [
                        {field: 'email', message: 'Invalid email'},
                        {field: 'name', message: 'Required'},
                    ],
                },
            }));
        });
        render(<ErrorDialog />);
        expect(screen.getByText(/Invalid email/)).toBeInTheDocument();
        expect(screen.getByText(/Required/)).toBeInTheDocument();
    });

    it('routes an auth error to the login popup instead of rendering a dialog', () => {
        act(() => {
            useAppStore.setState(s => ({
                ...s,
                error: {type: 'login.refreshTokenExpired', message: 'Session expired'},
            }));
        });
        const {container} = render(<ErrorDialog />);
        expect(container.querySelector('.blong-error-dialog')).toBeNull();
        expect(useAppStore.getState().loginPrompt).toBe(true);
        expect(useAppStore.getState().error).toBeNull();
    });

    it('still renders the dialog for a non-auth server error', () => {
        act(() => {
            useAppStore.setState(s => ({
                ...s,
                error: {type: 'server.error', message: 'Server unavailable'},
            }));
        });
        render(<ErrorDialog />);
        expect(screen.getByText('Server unavailable')).toBeInTheDocument();
        expect(document.querySelector('.blong-error-dialog')).not.toBeNull();
        expect(useAppStore.getState().loginPrompt).toBe(false);
    });
});
