/**
 * ticketSessionsPage.tsx — the agent sessions a ticket was worked in (`@@T-919`).
 *
 * A ticket that an agent ran is worked in a session, and the session is where the transcript is: the
 * Open page cannot draw it, and a reader looking at a ticket wants to know which runs happened. The
 * model mounts this as a `component` widget on the ticket's own `ticket.ticketId`, and the rows come
 * from the agent realm's route — `agent.session.find` with the ticket's id.
 *
 * The card lists and does not open: `IWidgetProps` gives a widget a value and a change handler and
 * nothing that switches the app's page, so the transcript is reached from the Sessions page the
 * agent realm already publishes. Making a row open its transcript needs a navigation callback on the
 * widget contract, which is recorded as the deferred half (`@@T-928`).
 *
 * A ticket nobody ran draws nothing at all: an empty card would be a section of the page that says
 * "no agent" for every ticket a person made by hand.
 */
import {useAction, useBlong} from '@feasibleone/blong-browser';
import type {IWidgetProps} from '@feasibleone/blong/types';
import React, {useCallback, useEffect, useState} from 'react';

import './ticketSessions.css';

/** The handler proxy, typed for the two-argument call every portal handler takes. */
type ICall = (params: object, meta: object) => Promise<unknown>;

/** One row of `agent.session.find`, as the agent realm answers it. */
interface IAgentSessionRow {
    sessionId?: string;
    status?: string;
    engineAccount?: string;
    modelName?: string | null;
    workerId?: string;
    turnCount?: number | null;
    lastActivityAt?: string | null;
    updatedAt?: string | null;
    createdAt?: string | null;
}

/** The moment a session last moved, in the reader's own time zone. */
const whenOf = (row: IAgentSessionRow): string => {
    const text = row.lastActivityAt ?? row.updatedAt ?? row.createdAt ?? '';
    const at = text ? Date.parse(text) : Number.NaN;
    return Number.isNaN(at) ? '' : new Date(at).toLocaleString();
};

export function TicketSessions({
    id,
    name,
    value,
    ticketId: fromParam,
}: IWidgetProps & {ticketId?: string}): React.ReactElement | null {
    const {handler} = useBlong();
    // A page is an action the hook resolves: `agent.session.open` is not in the registry, and
    // `useAction` reads `component/<page>` the way the menu does (`@@D-1119`).
    const sessionPage = useAction('agent.session.open', 'page');
    const call = handler as unknown as Record<string, ICall | undefined>;
    // The ticket id comes from the widget's resolved `params`; the field's own value is a mount
    // point and says nothing.
    const ticketId = fromParam ?? (value == null ? '' : String(value));
    const [sessions, setSessions] = useState<IAgentSessionRow[]>([]);
    const [error, setError] = useState<string | undefined>(undefined);

    const load = useCallback(async () => {
        if (ticketId === '') return;
        try {
            const found = (await call['agent.session.find']?.(
                {ticketId, paging: {pageNumber: 1, pageSize: 100}},
                // A deployment that runs no agent realm answers this route with a routing failure,
                // and the card is decoration: declaring it keeps the proxy from raising the
                // global error dialog over a page whose every ticket would carry one. The error is
                // still thrown, so the card below draws nothing.
                {expect: 'remote.bindingFailed'},
            )) as {sessions?: IAgentSessionRow[]} | undefined;
            setSessions(found?.sessions ?? []);
        } catch (failure) {
            // A refusal the caller cannot act on (a deployment with no agent realm, or one whose
            // caller may not read sessions) leaves the ticket page a ticket page.
            setError((failure as Error).message);
        }
    }, [call, ticketId]);

    useEffect(() => {
        void load();
    }, [load]);

    if (error !== undefined || sessions.length === 0) return null;

    return (
        <div
            className="ticket-sessions"
            id={id ?? name}
            data-testid="ticket-sessions"
        >
            <ul className="ticket-sessions-list">
                {sessions.map(row => {
                    const sessionId = String(row.sessionId ?? '');
                    return (
                        <li
                            key={sessionId}
                            className="ticket-sessions-row"
                            data-session={sessionId}
                        >
                            {/* A row is a button: the transcript is a page of its own, and the
                                list is how a reader gets to it (`@@T-928`). */}
                            <button
                                type="button"
                                className="ticket-sessions-open"
                                title="Open the transcript"
                                onClick={() => void sessionPage.open({sessionId})}
                            >
                                <span className="ticket-sessions-status">
                                    {row.status ?? 'session'}
                                </span>
                                <span className="ticket-sessions-meta">
                                    {[row.engineAccount, row.modelName, row.workerId]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </span>
                                <span className="ticket-sessions-when">{whenOf(row)}</span>
                            </button>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
