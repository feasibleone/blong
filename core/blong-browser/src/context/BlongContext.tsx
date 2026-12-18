/**
 * BlongContext — the central provider that wires together all blong-browser
 * infrastructure: handler proxy, schema registry, QueryClient, etc.
 */
import type {IHandlerProxy, ILogger, IMeta} from '@feasibleone/blong';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {createContext, use, useMemo, type ReactNode} from 'react';
import {isExpectedError} from '../expected.js';
import {blongEvents} from '../lib/eventBus.js';
import {schemaRegistry as defaultSchemaRegistry} from '../schema/registry.js';
import {useAppStore, type TranslationDict} from '../state/appStore.js';
import type {IAction} from '@feasibleone/blong';
import type {IBlongError} from '../types/action.js';
import type {IPortalBrand, IPortalFeedbackConfig} from '../types/portal.js';
import type {ISchemaRegistry} from '../types/schema.js';

/** Portal-specific UI configuration accessed from IHandlerProxy.config.portal */
export interface IBlongPortalConfig {
    /** Portal name, drawn in the menubar and as the login screen's heading. */
    title?: string;
    /** Machine name of the portal; defaults to `blong-portal`. */
    name?: string;
    /** Title shown in the menubar brand slot; falls back to `title`. */
    menuTitle?: string;
    /** PrimeReact theme option id (for example `lara-blue`). */
    theme?: string;
    /** The page the portal opens on start. */
    home?: IAction;
    /** Component handlers mounted once by the shell. */
    mount?: string[];
    /** URL to fetch the OpenAPI schema document from (default: '/openapi.json') */
    schemaUrl?: string;
    /** Application base URL */
    baseUrl?: string;
    /** Enable debug mode */
    debug?: boolean;
    /**
     * TEST-ONLY: when `true`, the wrapped handler proxy is exposed as the
     * `window.__blongHandler` global so Playwright / E2E tests can invoke
     * server methods directly from the page.  Exposing the handler in a real
     * deployment would let any script call privileged methods, so this must
     * only ever be enabled by a test intent (e.g. the `playwright` intent) —
     * never in production.
     */
    testHook?: boolean;
    /**
     * Login route — when set, the global error dialog shows a "Login" button
     * that navigates here. Typically used when a dropdown / load error indicates
     * an expired session (401 / unauthenticated).
     */
    loginRoute?: string;
    /** Feedback mode wiring — the same block the merged portal config carries (`@@D-662`). */
    feedback?: IPortalFeedbackConfig;
    /**
     * The suite's brand — logo and organisation, drawn on the login screen, in
     * the menubar and in the portal's empty state. Read from here rather than
     * from the merged portal config because the login screen renders before a
     * session exists, and composing the merged config needs one.
     */
    brand?: IPortalBrand;
    /** Login screen configuration (self-registration / social login). */
    login?: {
        /**
         * Action dispatched as `component/${registerPage}` when the Register
         * button is clicked on the Login screen.
         */
        registerPage?: string;
        /**
         * Value the username field starts with. A realm that authenticates against something other
         * than a password store — a cluster identity, say — names the account here, because the
         * form requires a name even when the secret is the whole credential.
         */
        username?: string;
        /**
         * Help about the password field, revealed by a question-mark button beside its label: what
         * belongs there, and the command that produces one. Kept beside the field rather than as
         * prose on the page, so it is there when someone needs it and out of the way otherwise.
         */
        tokenHint?: {text?: string; command?: string};
    };
    /** Google OAuth configuration for the "Continue with Google" flow. */
    google?: {
        /** Authorization server base URL (real Google, or the local mock). */
        baseUrl?: string;
        clientId?: string;
        redirectUri?: string;
        scope?: string;
    };
    /**
     * Per-language translation dictionaries (English key → translated string).
     * When provided, the app registers them and `setLanguage(language)` swaps
     * the active table to the matching language's dictionary — so the UI locale
     * follows the user's preferred language returned at login.
     */
    translations?: Record<string, TranslationDict>;
    /**
     * UI languages offered by the menubar language switcher (ad-hoc switching).
     * Each entry is `{value, label}` where `value` matches a translation-
     * dictionary key.  When omitted, the switcher derives the list from the
     * keys of `translations` (and hides when fewer than two are available).
     */
    languages?: Array<{value: string; label: string}>;
    /** Database-backed dictionary readers and the collector switch; see `IPortalConfig`. */
    translation?: {
        load?: {label?: string; resource?: string};
        collect?: boolean;
    };
}

type AnyHandlerProxy = IHandlerProxy<Record<string, unknown>>;

/** Context value shape */
export interface IBlongContextValue {
    /** Handler proxy — call methods via handler.subjectObjectPredicate(params, $meta) */
    handler: AnyHandlerProxy['handler'];
    /** Runtime configuration — portal UI settings in config.portal */
    config: Record<string, unknown> & {portal?: IBlongPortalConfig};
    /** Injected Library functions from the handler group */
    lib: AnyHandlerProxy['lib'];
    /** Typed errors from the realm's error layer */
    errors: AnyHandlerProxy['errors'];
    /** Schema registry for OpenAPI schema resolution */
    schemaRegistry: ISchemaRegistry;
    /** TanStack Query client (created internally, exposed for advanced use) */
    queryClient: QueryClient;
    /** Logger instance */
    log?: ILogger;
}

const BlongContext = createContext<IBlongContextValue | null>(null);

/** Hook to access the blong context value — throws if used outside provider */
export function useBlong(): IBlongContextValue {
    const ctx = use(BlongContext);
    if (!ctx) throw new Error('[blong-browser] useBlong must be used inside <BlongProvider>');
    return ctx;
}

export interface IBlongProviderProps {
    /**
     * Handler proxy injected by the browser platform (from ready.ts).
     * config.portal may contain schemaUrl, baseUrl, debug, loginRoute.
     */
    handlerProxy: IHandlerProxy<{portal?: IBlongPortalConfig} & Record<string, unknown>>;
    /** Logger instance */
    log?: ILogger;
    /** Custom schema registry (default: singleton) */
    schemaRegistry?: ISchemaRegistry;
    children: ReactNode;
}

/** Creates a single QueryClient per provider instance */
function createQueryClient() {
    return new QueryClient({
        defaultOptions: {
            queries: {
                staleTime: 5 * 60 * 1000, // 5 minutes
                retry: 1,
                refetchOnWindowFocus: false,
            },
        },
    });
}

/**
 * Runtime error types that indicate an expired/invalid session.  The MLE
 * codec already attempts a token renewal; when that fails the
 * remaining 401 surfaces here and the user is asked to log in again.
 */
const AUTH_ERROR_TYPES = new Set([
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

/** Whether an error indicates the session is no longer usable (needs re-login). */
function isAuthError(error: unknown): boolean {
    const e = error as {
        type?: string;
        statusCode?: number;
        res?: {statusCode?: number};
    };
    return (
        e?.res?.statusCode === 401 || e?.statusCode === 401 || AUTH_ERROR_TYPES.has(e?.type ?? '')
    );
}

/**
 * Wrap the handler proxy so all method calls emit action events and surface
 * non-validation errors via the global error dialog automatically.
 * Field-validation errors are intentionally left for the form to handle.
 * The error is always re-thrown so callers can still react if needed.
 */
function wrapHandlerProxy(handler: AnyHandlerProxy['handler']): AnyHandlerProxy['handler'] {
    return new Proxy(handler, {
        get(target, prop: string | symbol) {
            if (typeof prop === 'symbol')
                return (target as Record<symbol, unknown>)[prop as symbol];
            const fn = (target as Record<string, unknown>)[prop as string];
            if (typeof fn !== 'function') return fn;
            const method = String(prop);
            return async (...args: unknown[]) => {
                const [params] = args;
                blongEvents.emit('action:before', {method, params});
                try {
                    const result = await (fn as (...a: unknown[]) => Promise<unknown>)(...args);
                    blongEvents.emit('action:success', {method, params, result});
                    return result;
                } catch (err) {
                    blongEvents.emit('action:error', {method, params, error: err});
                    const blongErr = err as Partial<IBlongError>;
                    // A caller that declared the failure — `{...$meta, expect: 'x.y'}` —
                    // gets it recorded, not broadcast: the same demotion the server
                    // applies at every adapter boundary, so a deliberate refusal in a
                    // flow leaves no error line and no dialog (@@D-695).
                    if (isExpectedError(blongErr.type, (args[1] as IMeta | undefined)?.expect)) {
                        console.debug(`[blong] ${method} failed as declared`, {
                            type: blongErr.type,
                        });
                        throw err;
                    }
                    // Name the failed call in the console. A popup that says only
                    // "Not Found" does not say what was not found, and neither does
                    // the dialog's own log line — the method is the context that
                    // turns that into a one-second answer. This is also the only
                    // record of a validation failure, which shows no popup at all.
                    // Parameter *keys* are logged, not values: a login call carries
                    // credentials as values.
                    console.error(`[blong] ${method} failed`, {
                        params: Object.keys((params as object | undefined) ?? {}),
                        error: err,
                    });
                    if (!blongErr.validation?.length) {
                        if (isAuthError(err)) {
                            // Token renewal already failed in the codec — ask the
                            // user to log in again via the popup (no auto-retry).
                            useAppStore.getState().setLoginPrompt(true);
                        } else {
                            useAppStore.getState().showError({
                                type: blongErr.type ?? 'error',
                                message: blongErr.message ?? 'An unexpected error occurred.',
                                print: blongErr.print,
                            } as IBlongError);
                        }
                    }
                    throw err;
                }
            };
        },
    }) as AnyHandlerProxy['handler'];
}

/** Provider component — wrap your application root with this */
export function BlongProvider({
    handlerProxy,
    schemaRegistry = defaultSchemaRegistry,
    log,
    children,
}: IBlongProviderProps) {
    const queryClient = useMemo(() => createQueryClient(), []);

    const {handler, config, lib, errors} = handlerProxy;

    const wrappedHandler = useMemo(() => wrapHandlerProxy(handler), [handler]);

    // TEST-ONLY test hook: expose the wrapped handler (`__blongHandler`) and the
    // app store (`__blongStore`) on `window` for Playwright / E2E tests.  Gated
    // behind `config.portal.testHook` — a flag that is ONLY set by a test intent
    // (e.g. `playwright`), never in production, so a real deployment never
    // exposes the handler proxy or the store to page scripts.
    if (
        typeof window !== 'undefined' &&
        (config as {portal?: IBlongPortalConfig}).portal?.testHook
    ) {
        const win = window as unknown as Record<string, unknown>;
        win.__blongHandler = wrappedHandler;
        win.__blongStore = useAppStore;
        win.__blongEvents = blongEvents;
    }

    const value = useMemo<IBlongContextValue>(
        () => ({
            handler: wrappedHandler,
            config: config as Record<string, unknown> & {portal?: IBlongPortalConfig},
            lib,
            errors,
            schemaRegistry,
            queryClient,
            log,
        }),
        [wrappedHandler, config, lib, errors, schemaRegistry, queryClient, log],
    );

    return (
        <BlongContext value={value}>
            <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        </BlongContext>
    );
}

/**
 * Create a minimal IHandlerProxy from a dispatch function.
 * Useful in tests and Storybook where the full runtime is not available.
 */
export function makeHandlerProxy(
    dispatch: (method: string, params?: Record<string, unknown>, $meta?: IMeta) => Promise<unknown>,
    config: {portal?: IBlongPortalConfig} & Record<string, unknown> = {},
): IHandlerProxy<{portal?: IBlongPortalConfig} & Record<string, unknown>> {
    const handler = new Proxy({} as Record<string, unknown>, {
        get(_, prop: string | symbol) {
            if (typeof prop === 'symbol') return undefined;
            const method = String(prop);
            return (params: Record<string, unknown>, $meta?: IMeta) =>
                dispatch(method, params, $meta);
        },
    });
    return {
        config,
        handler,
        lib: {} as AnyHandlerProxy['lib'],
        errors: {},
        utBus: {info: () => ({encrypt: {}, sign: {}})},
        gateway: {config: () => ({public: {sign: {}, encrypt: {}}})},
        apiSchema: {},
    } as unknown as IHandlerProxy<{portal?: IBlongPortalConfig} & Record<string, unknown>>;
}
