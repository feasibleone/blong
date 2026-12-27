import {useBlong} from '@feasibleone/blong-browser';
import {useCallback, useEffect, useRef, useState} from 'react';

/**
 * The session row, kept current for as long as the page is open (`@@D-1550` `@@D-1551`).
 *
 * The page needs the whole row — linked ticket and plan, host, model, metrics, activity — which the
 * watch stream does not carry. One indexed `agent.session.get` read immediately on a session change,
 * then every ten seconds while the page is visible, is the read; visibility and focus ask again at
 * once, so a returning reader is not waiting for the next tick. Each answer replaces the whole row,
 * and a failed read leaves the last row in place for the next tick to retry.
 */

type ICall = (params: object, meta: object) => Promise<unknown>;

/** One row of `agent.session.find` / `agent.session.get`. */
export interface ISessionRow {
    sessionId: string;
    ticketTitle?: string;
    ticketId?: string;
    /** The conversation a chat session answers in: `platform:account:conversationId`. */
    channelKey?: string;
    /** How the session was opened: a ticket, a chat channel, a person's prompt, an issue. */
    source?: string;
    status?: string;
    workerId?: string;
    personaId?: string;
    modelName?: string;
    /** The directory the session works in, so a tool's absolute path can be shown relative to it. */
    workspacePath?: string;
    /** The plan this session published, recorded by `agent.session.link`. */
    planSlug?: string;
    /** The ticket the plan became, when the ticket realm tracks it. */
    planTicketId?: string;
    /** Where the plan is read: its issue, or the ticket's page. */
    planUrl?: string;
    turnCount?: number;
    lastActivityAt?: string;
    updatedAt?: string;
    metric?: {
        turnCount?: number;
        messageTokens?: number;
        toolCount?: number;
        /** The per-tool fold, as the column carries it: an object or the JSON it was stored as. */
        tools?: unknown;
        lastEventAt?: number | string | null;
    };
}

export const SESSION_ROW_POLL_MS = 10_000;

export function useSessionRow(
    sessionId: string | undefined,
    initialRow?: ISessionRow,
): {row: ISessionRow | undefined; refresh: () => Promise<ISessionRow | undefined>} {
    const {handler} = useBlong();
    const call = handler as unknown as Record<string, ICall | undefined>;
    // The row belongs to the session it was read for, so a session change falls back to the seed
    // immediately without a render-time reset.
    const [stored, setStored] = useState<{
        sessionId: string | undefined;
        row: ISessionRow | undefined;
    }>(() => ({sessionId, row: initialRow}));
    const row = stored.sessionId === sessionId ? stored.row : initialRow;
    const sessionIdRef = useRef(sessionId);
    sessionIdRef.current = sessionId;
    const callRef = useRef(call);
    callRef.current = call;

    const refresh = useCallback(async (): Promise<ISessionRow | undefined> => {
        const id = sessionIdRef.current;
        if (!id) return undefined;
        try {
            const found = (await callRef.current['agent.session.get']?.({sessionId: id}, {})) as
                | {session?: ISessionRow}
                | undefined;
            const next = found?.session;
            if (next && sessionIdRef.current === id) {
                setStored({sessionId: id, row: next});
                return next;
            }
        } catch {
            // A read that failed says nothing about the row; the next tick asks again.
        }
        return undefined;
    }, []);

    useEffect(() => {
        if (!sessionId) return undefined;
        let cancelled = false;
        let timer: ReturnType<typeof setInterval> | undefined;
        const read = async (): Promise<void> => {
            try {
                const found = (await call['agent.session.get']?.({sessionId}, {})) as
                    | {session?: ISessionRow}
                    | undefined;
                const next = found?.session;
                if (!cancelled && next) setStored({sessionId, row: next});
            } catch {
                // Keep the last row; the next tick asks again.
            }
        };
        const start = (): void => {
            if (timer !== undefined) return;
            timer = setInterval(() => {
                void read();
            }, SESSION_ROW_POLL_MS);
        };
        const stop = (): void => {
            if (timer === undefined) return;
            clearInterval(timer);
            timer = undefined;
        };
        // The first read happens on session change even while hidden; the interval only runs while
        // the page is visible.
        void read();
        if (document.visibilityState === 'visible') start();
        const onVisibility = (): void => {
            if (document.visibilityState === 'visible') {
                void read();
                start();
            } else stop();
        };
        const onFocus = (): void => {
            void read();
            if (document.visibilityState === 'visible') start();
        };
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('focus', onFocus);
        return () => {
            cancelled = true;
            stop();
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('focus', onFocus);
        };
    }, [sessionId, call]);

    return {row, refresh};
}
