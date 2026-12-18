/**
 * ticketTimelinePage.tsx — a ticket's history and the box that adds to it (`@@T-885`).
 *
 * The Open page is generated from `meta/model/ticketTicketModel.ts`, and a table cannot draw a
 * history: the events of one ticket are a conversation in time, not rows a reader sorts. So the
 * model mounts this as a `component` widget on the ticket's own `ticketId`, and everything it needs
 * it reads from the two routes the realm already publishes — `ticket.event.find` for the timeline and
 * `ticket.event.add` for the comment the composer posts, which is the same call an agent's summary
 * arrives through (`@@T-882`).
 *
 * The component re-reads after a post rather than trusting the row it just wrote: an event may come
 * from the mirror or an agent between the two reads, and a timeline that shows only what this window
 * wrote would be a transcript of one reader rather than of the ticket.
 */
import {Markdown, useBlong} from '@feasibleone/blong-browser';
import type {IWidgetProps} from '@feasibleone/blong/types';
import React, {useCallback, useEffect, useMemo, useState} from 'react';

import './ticketTimeline.css';

/** One row of `ticket.event.find`, as the realm answers it. */
interface ITicketEvent {
    eventId?: string;
    eventKind?: string;
    eventText?: string | null;
    actorResourceId?: string | null;
    externalActorId?: string | null;
    externalActorName?: string | null;
    createdAt?: string;
}

/** The handler proxy, typed for the two-argument call every portal handler takes. */
type ICall = (params: object, meta: object) => Promise<unknown>;

/**
 * Who an event is attributed to.
 *
 * The three columns are one answer to a reader: the local actor is a node in the resource graph and
 * carries no name in this row, so a row that has only that id says so rather than inventing one
 * (`@@D-1080`).
 */
const authorOf = (event: ITicketEvent): string =>
    event.externalActorName ??
    event.externalActorId ??
    (event.actorResourceId ? `resource ${event.actorResourceId}` : 'system');

/** The moment an event happened, in the reader's own time zone. */
const whenOf = (event: ITicketEvent): string => {
    const at = event.createdAt ? Date.parse(event.createdAt) : Number.NaN;
    return Number.isNaN(at) ? '' : new Date(at).toLocaleString();
};

/** What kind of event this is, as the badge says it. */
const kindLabel = (kind: string | undefined): string => {
    switch (kind) {
        case 'comment':
            return 'Comment';
        case 'state':
            return 'State';
        case 'assign':
            return 'Assignee';
        case 'sync':
            return 'Mirror';
        case 'conflict':
            return 'Conflict';
        default:
            return kind ? kind.charAt(0).toUpperCase() + kind.slice(1) : 'Event';
    }
};

/**
 * TicketTimeline — the widget the ticket's Open page mounts.
 *
 * `value` is the ticket id the form loaded. A widget with no id draws nothing: an Open page whose
 * record is not saved yet has no history to show, and a composer there would post to nothing.
 */
export function TicketTimeline({value, readOnly, disabled}: IWidgetProps): React.ReactElement {
    const {handler} = useBlong();
    const call = handler as unknown as Record<string, ICall | undefined>;
    const ticketId = typeof value === 'string' && value.length > 0 ? value : '';
    const [events, setEvents] = useState<ITicketEvent[]>([]);
    const [draft, setDraft] = useState('');
    const [error, setError] = useState<string | undefined>(undefined);
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        if (!ticketId) {
            setEvents([]);
            return;
        }
        try {
            const found = (await call['ticket.event.find']?.({ticketId, limit: 200}, {})) as
                | {events?: ITicketEvent[]}
                | undefined;
            setEvents(found?.events ?? []);
        } catch (failure) {
            setError((failure as Error).message);
        }
    }, [call, ticketId]);

    // The first paint reads the history; a ticket that changes under the page (another reader, an
    // agent's release) reaches it on the next mount rather than through a poll (`@@T-885`).
    useEffect(() => {
        void load();
    }, [load]);

    const post = useCallback(async () => {
        const text = draft.trim();
        if (!ticketId || text === '' || busy) return;
        setBusy(true);
        setError(undefined);
        try {
            await call['ticket.event.add']?.({ticketId, eventKind: 'comment', eventText: text}, {});
            setDraft('');
            await load();
        } catch (failure) {
            setError((failure as Error).message);
        } finally {
            setBusy(false);
        }
    }, [busy, call, draft, load, ticketId]);

    const ordered = useMemo(
        () =>
            [...events].sort(
                (left, right) =>
                    Date.parse(String(left.createdAt ?? '')) -
                    Date.parse(String(right.createdAt ?? '')),
            ),
        [events],
    );

    if (!ticketId)
        return (
            <p className="ticket-timeline-empty">
                Save the ticket first: a history needs a ticket to belong to.
            </p>
        );

    return (
        <div className="ticket-timeline w-full">
            {error ? (
                <p
                    className="ticket-timeline-error"
                    role="alert"
                >
                    {error}
                </p>
            ) : null}
            <ol className="ticket-timeline-list">
                {ordered.length === 0 ? (
                    <li className="ticket-timeline-empty">
                        Nothing has happened to this ticket yet.
                    </li>
                ) : (
                    ordered.map(event => (
                        <li
                            key={event.eventId ?? `${event.eventKind}-${event.createdAt}`}
                            className="ticket-timeline-event"
                            data-kind={event.eventKind}
                        >
                            <div className="ticket-timeline-head">
                                <span className="ticket-timeline-kind">
                                    {kindLabel(event.eventKind)}
                                </span>
                                <span className="ticket-timeline-author">{authorOf(event)}</span>
                                <time className="ticket-timeline-time">{whenOf(event)}</time>
                            </div>
                            {event.eventText ? (
                                // A comment is markdown — a person writes a list, an agent writes a
                                // fence — and the renderer is the one the whole portal uses
                                // (`@@T-887`).
                                <Markdown
                                    className="ticket-timeline-text"
                                    text={event.eventText}
                                />
                            ) : null}
                        </li>
                    ))
                )}
            </ol>
            <div className="ticket-timeline-compose">
                <textarea
                    className="ticket-timeline-input"
                    value={draft}
                    rows={3}
                    placeholder="Add a comment"
                    readOnly={readOnly === true || disabled === true}
                    onChange={change => setDraft(change.target.value)}
                />
                <button
                    type="button"
                    className="ticket-timeline-post"
                    disabled={readOnly === true || disabled === true || busy || draft.trim() === ''}
                    onClick={() => void post()}
                >
                    {busy ? 'Posting…' : 'Comment'}
                </button>
            </div>
        </div>
    );
}
