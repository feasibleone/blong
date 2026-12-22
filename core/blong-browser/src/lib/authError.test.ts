import {beforeEach, describe, expect, it} from 'vitest';
import {useAppStore} from '../state/appStore.js';
import {AUTH_ERROR_TYPES, isAuthError, promptLogin} from './authError.js';

beforeEach(() => {
    useAppStore.setState(s => ({...s, error: null, loginPrompt: false}));
});

describe('isAuthError', () => {
    it('recognizes every declared auth error type', () => {
        expect(AUTH_ERROR_TYPES.size).toBeGreaterThan(0);
        for (const type of AUTH_ERROR_TYPES) {
            expect(isAuthError({type}), type).toBe(true);
        }
    });

    it('recognizes the reported session-expiry types', () => {
        expect(isAuthError({type: 'login.refreshTokenExpired'})).toBe(true);
        expect(isAuthError({type: 'login.sessionExpired'})).toBe(true);
        expect(isAuthError({type: 'rpc.refreshFailed'})).toBe(true);
    });

    it('recognizes HTTP 401 in each transport shape', () => {
        expect(isAuthError({statusCode: 401})).toBe(true);
        expect(isAuthError({res: {statusCode: 401}})).toBe(true);
        expect(isAuthError({response: {statusCode: 401}})).toBe(true);
        expect(isAuthError({params: {code: 401}})).toBe(true);
    });

    it('leaves a non-auth error false', () => {
        expect(isAuthError({type: 'validation.error', message: 'Bad input'})).toBe(false);
        expect(isAuthError(new Error('network down'))).toBe(false);
        expect(isAuthError({statusCode: 500, res: {statusCode: 500}})).toBe(false);
        expect(isAuthError(null)).toBe(false);
        expect(isAuthError(undefined)).toBe(false);
    });
});

describe('promptLogin', () => {
    it('shows the login prompt and clears the error dialog', () => {
        useAppStore.setState(s => ({
            ...s,
            error: {type: 'some.error', message: 'Something went wrong'},
            loginPrompt: false,
        }));
        promptLogin();
        expect(useAppStore.getState().loginPrompt).toBe(true);
        expect(useAppStore.getState().error).toBeNull();
    });
});
