/**
 * useAction — primary hook for all action types.
 * Abstracts page actions, query actions, and mutation actions behind one API.
 */
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {useCallback, useMemo} from 'react';
import {useBlong} from '../context/BlongContext.js';
import {isAuthError, promptLogin} from '../lib/authError.js';
import {ulid} from '../lib/ulid.js';
import {useAppStore} from '../state/appStore.js';
import type {
    IBlongError,
    IMutationAction,
    IPageAction,
    IQueryAction,
    ITypedAction,
    IUseActionResult,
} from '../types/action.js';
import type {ITab} from '../types/portal.js';

function isComponentAction(a?: ITypedAction): a is IPageAction {
    return !a || 'component' in a;
}
function isMutationAction(a: ITypedAction): a is IMutationAction {
    return a && 'mutates' in a && a.mutates === true;
}
function isQueryAction(a: ITypedAction): a is IQueryAction {
    return a && 'method' in a && !('mutates' in a);
}

/**
 * useAction — invoke or subscribe to an action by name.
 *
 * @param actionName - Registered action name (e.g. 'model.coral.fetch')
 * @param params - Static params merged with action-level params
 */
/**
 * A page's descriptor: what `component/<page>` answers. The browser's menu opens a page with the
 * same two facts, so a page is not a second kind of action — it is one this hook can resolve.
 */
interface IPageDescriptor {
    title?: string;
    component?: (
        params?: Record<string, unknown>,
    ) => Promise<React.ComponentType> | React.ComponentType;
}

export function useAction<TResult = unknown>(
    actionName: string,
    type?: 'page' | 'query' | 'mutation',
    params?: Record<string, unknown>,
): IUseActionResult<TResult> {
    const {handler} = useBlong();
    const queryClient = useQueryClient();
    const actions = useAppStore(s => s.actions);
    const openTab = useAppStore(s => s.openTab);
    const showError = useAppStore(s => s.showError);
    const action = useMemo(
        () =>
            actions[actionName] ??
            (actionName &&
                !actionName.startsWith('component') &&
                // A page name is not a method: it is resolved against `component/<name>` when it is
                // opened, so the fallback stays empty rather than naming a call nobody can make.
                (type === 'page'
                    ? undefined
                    : ({
                          method: actionName,
                          type: type || 'query',
                          ...(type === 'mutation' && {mutates: true}),
                      } as ITypedAction))),
        [actionName, actions, type],
    );

    // Resolve method name for query/mutation actions
    const method = !isComponentAction(action)
        ? (action.method ?? (action as IQueryAction).handler ?? actionName)
        : actionName;

    // Merge params: action-level static params then call-time params
    const mergedParams = useCallback(
        (callParams?: Record<string, unknown>) => {
            const actionParams =
                !isComponentAction(action) && action.params
                    ? typeof action.params === 'function'
                        ? action.params(callParams ?? {})
                        : action.params
                    : {};
            return {
                ...(params ?? {}),
                ...(actionParams as Record<string, unknown>),
                ...(callParams ?? {}),
            };
        },
        [action, params],
    );

    // ── Page / open action ─────────────────────────────────────────────────
    // Always declared unconditionally — used when action is absent or page-type.
    const open = useCallback(
        async (callParams?: Record<string, unknown>) => {
            const resolved = mergedParams(callParams);
            const registered = actions[actionName];
            try {
                if (registered && isComponentAction(registered)) {
                    const component = await registered.component(resolved);
                    const tab: ITab = {
                        id: ulid(),
                        actionName,
                        params: resolved,
                        title: registered.title,
                        component,
                    };
                    openTab(tab);
                    return;
                }
                // A page name the registry knows nothing about is a page: the menu resolves it from
                // `component/<name>`, and a widget that wants to send a reader somewhere does the
                // same thing (`@@D-1119`). A toolbar declares the route itself in some models
                // (`method: 'component/ticket.ticket.open'`), so that spelling is taken as it is.
                const call = handler as unknown as Record<
                    string,
                    ((p: object, m: object) => Promise<unknown>) | undefined
                >;
                const route = actionName.startsWith('component/')
                    ? actionName
                    : `component/${actionName}`;
                const descriptor = (await call[route]?.(resolved, {})) as
                    | IPageDescriptor
                    | undefined;
                if (descriptor?.component) {
                    const tab: ITab = {
                        id: ulid(),
                        actionName,
                        params: resolved,
                        title: descriptor.title ?? actionName,
                        component: await descriptor.component(resolved),
                    };
                    openTab(tab);
                    return;
                }
                showError({
                    type: 'error.action.notfound',
                    message: `Action "${actionName}" not found`,
                });
            } catch (err) {
                if (isAuthError(err)) {
                    promptLogin();
                } else {
                    showError({type: 'error.component.load', message: String(err)});
                }
            }
        },
        [actions, actionName, mergedParams, openTab, showError, handler],
    );

    // ── Query action ─────────────────────────────────────────────────────
    // Always declared unconditionally; enabled only when action is a query action.
    const {
        data,
        isLoading,
        error: queryError,
        refetch,
    } = useQuery<TResult, IBlongError>({
        queryKey: [method, params ?? {}],
        queryFn: () => handler[method](mergedParams(), {}) as Promise<TResult>,
        enabled: !!action && isQueryAction(action),
        staleTime: 0,
    });

    const queryCall = useCallback(
        (callParams?: Record<string, unknown>) =>
            handler[method](mergedParams(callParams), {}) as Promise<TResult>,
        [method, mergedParams, handler],
    );

    // ── Mutation action ────────────────────────────────────────────────────
    // Always declared unconditionally; only triggered when mutateAsync is called.
    const {
        mutateAsync,
        isPending,
        error: mutationError,
    } = useMutation<TResult, IBlongError, Record<string, unknown>>({
        mutationFn: callParams => handler[method](mergedParams(callParams), {}) as Promise<TResult>,
        onSuccess: () => {
            if (isMutationAction(action)) {
                const invalidates = (action as IMutationAction).invalidates ?? [];
                for (const name of invalidates) {
                    const invalidAction = actions[name];
                    const invalidMethod =
                        invalidAction && !isComponentAction(invalidAction)
                            ? (invalidAction.method ??
                              (invalidAction as IQueryAction).handler ??
                              name)
                            : name;
                    void queryClient.invalidateQueries({queryKey: [invalidMethod]});
                }
            }
        },
    });

    const mutationCall = useCallback(
        (callParams?: Record<string, unknown>) => mutateAsync(callParams ?? {}),
        [mutateAsync],
    );

    // ── Return based on action type ────────────────────────────────────────
    if (actionName && (type === 'page' || isComponentAction(action))) {
        return {call: open, open, loading: false};
    }

    if (isQueryAction(action)) {
        return {
            call: queryCall,
            open: queryCall as IUseActionResult<TResult>['open'],
            data,
            loading: isLoading,
            error: queryError ?? undefined,
            refetch: () => refetch().then(r => r.data!),
        };
    }

    if (isMutationAction(action)) {
        return {
            call: mutationCall,
            open: mutationCall as IUseActionResult<TResult>['open'],
            loading: isPending,
            error: mutationError ?? undefined,
        };
    }

    // Fallback
    return {call: async () => undefined, open: () => undefined, loading: false};
}
