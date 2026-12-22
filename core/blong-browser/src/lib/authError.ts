/**
 * Session-expiry contract shared by the handler proxy, page-open paths, the
 * error dialog and the action hook.
 *
 * One classifier decides which failures mean "the session is no longer usable"
 * and one helper raises the login popup, so no path can disagree about the
 * answer or leave the generic error dialog on screen for an auth failure.
 */
import {useAppStore} from '../state/appStore.js';

/** Runtime error types that indicate an expired or invalid session. */
export const AUTH_ERROR_TYPES = new Set([
    'identity.unauthenticated',
    'identity.invalidCredentials',
    'identity.sessionExpired',
    'rpc.jwtInvalid',
    'rpc.refreshFailed',
    'gateway.jwtMissingHeader',
    'login.refreshTokenExpired',
    'login.sessionNotFound',
    'login.sessionRevoked',
    'login.sessionInactive',
    'login.sessionExpired',
    'login.invalidCookie',
]);

interface IAuthErrorShape {
    type?: unknown;
    statusCode?: unknown;
    res?: {statusCode?: unknown};
    response?: {statusCode?: unknown};
    params?: {code?: unknown};
}

/**
 * Whether an error indicates the session is no longer usable (needs re-login).
 *
 * Accepts both typed auth errors and the HTTP-401 shapes a codec or transport
 * wraps around one, so every caller treats the same failure the same way.
 */
export function isAuthError(error: unknown): boolean {
    const e = (typeof error === 'object' && error !== null ? error : {}) as IAuthErrorShape;
    if (typeof e.type === 'string' && AUTH_ERROR_TYPES.has(e.type)) return true;
    return (
        e.statusCode === 401 ||
        e.res?.statusCode === 401 ||
        e.response?.statusCode === 401 ||
        e.params?.code === 401
    );
}

/** Raise the login popup and clear any error dialog that was showing. */
export function promptLogin(): void {
    const store = useAppStore.getState();
    store.clearError();
    store.setLoginPrompt(true);
}

/**
 * Wrap a raw handler proxy so an auth failure in a deferred page-descriptor
 * read raises the login popup before the error is re-thrown. Non-auth failures
 * pass through unchanged.
 */
export function guardAuthHandler<T>(handler: T): T {
    return new Proxy(handler as object, {
        get(target, prop, receiver) {
            const member = Reflect.get(target, prop, receiver);
            if (typeof member !== 'function') return member;
            return async (...args: unknown[]) => {
                try {
                    return await (member as (...a: unknown[]) => Promise<unknown>).apply(
                        target,
                        args,
                    );
                } catch (error) {
                    if (isAuthError(error)) promptLogin();
                    throw error;
                }
            };
        },
    }) as T;
}
