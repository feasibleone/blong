/**
 * ticketBoardPage.tsx — one sprint's board, in lanes of workflow states (`@@T-886`).
 *
 * Three reads make the page: `ticket.sprint.find` fills the selector, `ticket.workflow.get` says
 * which columns exist and which moves they allow, and `ticket.ticket.find` brings the sprint's
 * tickets plus the backlog beside them. The crossing of the three lives in `ticketBoard.ts`, so this
 * file is the drawing and the two gestures.
 *
 * The gestures are deliberately different writes. A card dragged between columns moves the state,
 * and the board asks `boardAllows` first: a drop the workflow refuses is refused here, so the card
 * never travels and comes back. A backlog card dropped on the board takes the sprint, and a card
 * dropped back on the backlog gives it up — that is what the board is for, and it is not a state
 * change at all.
 */
import {useBlong} from '@feasibleone/blong-browser';
import React, {useCallback, useEffect, useMemo, useState} from 'react';

import './ticketBoard.css';
import {
    backlogPatch,
    BOARD_LANES,
    boardAllows,
    boardCellsOf,
    boardColumnsOf,
    boardLaneValuesOf,
    boardQuery,
    boardSectionsOf,
    dropOnBoardPatch,
    dropOnColumnPatch,
    laneOf,
    shownOf,
    type BoardLane,
    type IBoardState,
    type IBoardTicket,
} from './ticketBoard.js';

/** The handler proxy, typed for the two-argument call every portal handler takes. */
type ICall = (params: object, meta: object) => Promise<unknown>;

/** One row of `ticket.sprint.find`. */
interface ISprintRow {
    sprintId: string;
    sprintName?: string;
    sprintStatus?: string;
    sprintSort?: number;
}

/** One row of `ticket.workflow.get`. */
interface IWorkflowRow {
    workflowId: string;
    workflowName?: string;
    states: IBoardState[];
    transitions: Array<{fromStateId: string; toStateId: string}>;
}

/** What a dragged card carries. The two kinds are the two gestures. */
type IDragPayload = {kind: 'card'; ticket: IBoardTicket} | {kind: 'backlog'; ticket: IBoardTicket};

/** A card, draggable, with the few things a reader needs to see at a glance. */
function BoardCard({
    ticket,
    onDragStart,
}: {
    ticket: IBoardTicket;
    onDragStart: (event: React.DragEvent<HTMLDivElement>) => void;
}): React.ReactElement {
    return (
        <div
            className="ticket-board-card"
            draggable
            onDragStart={onDragStart}
            data-ticket={ticket.ticketId}
            title={ticket.ticketTitle}
        >
            <span className="ticket-board-card-title">{ticket.ticketTitle ?? ticket.ticketId}</span>
            <span className="ticket-board-card-meta">
                {[ticket.ticketTypeId, ...(ticket.tagName ?? [])].filter(Boolean).join(' · ')}
            </span>
        </div>
    );
}

/**
 * One lane's columns, or the empty lane a sprint with no tickets still shows.
 *
 * An empty board is still a board: the workflow's states are its columns whether or not a card sits
 * in them, and a grid that vanished when the sprint was empty would look like a page that failed to
 * load. So the columns are drawn from the workflow alone, and only the cards are missing.
 */
function BoardColumns({
    cells,
    columns,
    onDrop,
}: {
    cells: Array<Array<IBoardTicket> | undefined>;
    columns: ReturnType<typeof boardColumnsOf>;
    onDrop: (stateId: string, event: React.DragEvent<HTMLDivElement>) => void;
}): React.ReactElement {
    return (
        <div className="ticket-board-lane-columns">
            {columns.map((column, index) => (
                <div
                    key={column.stateId}
                    className="ticket-board-column"
                    data-state={column.stateId}
                    onDragOver={event => event.preventDefault()}
                    onDrop={event => onDrop(column.stateId, event)}
                >
                    <header className="ticket-board-column-head">
                        <span>{column.stateName ?? column.stateId}</span>
                        <span className="ticket-board-count">{cells[index]?.length ?? 0}</span>
                    </header>
                    {(cells[index] ?? []).map(ticket => (
                        <BoardCard
                            key={ticket.ticketId}
                            ticket={ticket}
                            onDragStart={event => carry(event, {kind: 'card', ticket})}
                        />
                    ))}
                </div>
            ))}
        </div>
    );
}

/**
 * TicketBoardPage — the board itself.
 *
 * The sprint is a **filter**, not a requirement: the page opens with none chosen and draws every
 * ticket a sprint holds (`@@T-891`). That is the board a first visit should show — the work in
 * flight across sprints — and picking a sprint narrows it. The tickets no sprint holds stay in the
 * backlog beside the grid either way, which is what the backlog is.
 */
export function TicketBoardPage(): React.ReactElement {
    const {handler} = useBlong();
    const call = handler as unknown as Record<string, ICall | undefined>;
    const [sprints, setSprints] = useState<ISprintRow[]>([]);
    const [sprintId, setSprintId] = useState('');
    // The lane and the values shown are the reader's choice, and the query string is where they
    // live: a board is a link somebody sends, and a reload must open the same one (`@@D-1114`).
    const [lane, setLane] = useState<BoardLane>(() => laneOf(window.location.search));
    const [shown, setShown] = useState<string[]>(() => shownOf(window.location.search));
    const [tickets, setTickets] = useState<IBoardTicket[]>([]);
    const [workflow, setWorkflow] = useState<IWorkflowRow | undefined>(undefined);
    const [backlog, setBacklog] = useState<IBoardTicket[]>([]);
    const [error, setError] = useState<string | undefined>(undefined);
    const [busy, setBusy] = useState(false);

    // The selector, once: the sprints a board may be drawn for.
    useEffect(() => {
        void (async () => {
            try {
                // The selector lists the sprints the realm has, not the first page of them: a
                // board that could not choose the sprint it was asked for is a board with a
                // hidden limit in it (`@@T-892`).
                const found = (await call['ticket.sprint.find']?.({limit: 500}, {})) as
                    | {sprints?: ISprintRow[]}
                    | undefined;
                const rows = found?.sprints ?? [];
                setSprints(rows);
            } catch (failure) {
                setError((failure as Error).message);
            }
        })();
    }, [call]);

    const load = useCallback(async () => {
        try {
            const onBoard = (await call['ticket.ticket.find']?.(
                {
                    ...(sprintId ? {filterBy: {sprintId}} : {}),
                    paging: {pageNumber: 1, pageSize: 500},
                },
                {},
            )) as IBoardTicket[] | undefined;
            // With no sprint chosen the read is every ticket, so the grid keeps the ones a sprint
            // holds: the ones it does not are the backlog beside it, and drawing them twice would
            // make the two views disagree about which list a card belongs to.
            const rows = (onBoard ?? []).filter(row => sprintId !== '' || Boolean(row.sprintId));
            setTickets(rows);
            const waiting = (await call['ticket.ticket.find']?.(
                {backlog: true, paging: {pageNumber: 1, pageSize: 500}},
                {},
            )) as IBoardTicket[] | undefined;
            setBacklog(waiting ?? []);
            // The columns are the workflow the sprint's own tickets name, so a realm running two
            // workflows draws each board by its own states; with no ticket yet, the realm's first
            // definition is what a new card would join.
            const workflowId = rows.find(row => row.workflowId)?.workflowId ?? 'plan';
            const found = (await call['ticket.workflow.get']?.({workflowId}, {})) as
                | {workflow?: IWorkflowRow}
                | undefined;
            setWorkflow(found?.workflow);
        } catch (failure) {
            setError((failure as Error).message);
        }
    }, [call, sprintId]);

    useEffect(() => {
        void load();
    }, [load]);

    const columns = useMemo(
        () => boardColumnsOf(workflow?.states ?? [], tickets),
        [tickets, workflow],
    );
    const sections = useMemo(() => boardSectionsOf(tickets, lane, shown), [lane, shown, tickets]);
    const laneValues = useMemo(() => boardLaneValuesOf(tickets, lane), [lane, tickets]);

    /** Keep the address, and the page's own state, saying the same thing. */
    const choose = useCallback((nextLane: BoardLane, nextShown: string[]) => {
        setLane(nextLane);
        setShown(nextShown);
        const query = boardQuery(nextLane, nextShown);
        window.history.replaceState(null, '', `${window.location.pathname}${query}`);
    }, []);

    const patch = useCallback(
        async (ticketId: string, body: Record<string, unknown>) => {
            if (busy) return;
            setBusy(true);
            setError(undefined);
            try {
                await call['ticket.ticket.edit']?.({ticketId, patch: body}, {});
                await load();
            } catch (failure) {
                setError((failure as Error).message);
            } finally {
                setBusy(false);
            }
        },
        [busy, call, load],
    );

    const dropOnColumn = useCallback(
        (toStateId: string, event: React.DragEvent<HTMLDivElement>) => {
            event.preventDefault();
            const payload = payloadOf(event);
            if (!payload) return;
            if (payload.kind === 'backlog') {
                // A ticket the board does not hold yet has no place in its states: it takes the
                // sprint first, and the next drag is the one that moves it inside the board. With
                // no sprint chosen there is nothing to put it on, so the board says so rather than
                // guessing which sprint a reader meant.
                if (!sprintId) {
                    setError('Choose a sprint to put a ticket on the board.');
                    return;
                }
                void patch(payload.ticket.ticketId, dropOnBoardPatch(sprintId));
                return;
            }
            const from = payload.ticket.stateId ?? '';
            if (!boardAllows(workflow?.transitions ?? [], from, toStateId)) {
                setError(
                    `${workflow?.workflowName ?? 'The workflow'} does not allow ${from || 'this state'} → ${toStateId}`,
                );
                return;
            }
            void patch(payload.ticket.ticketId, dropOnColumnPatch(toStateId));
        },
        [patch, sprintId, workflow],
    );

    const dropOnBacklog = useCallback(
        (event: React.DragEvent<HTMLDivElement>) => {
            event.preventDefault();
            const payload = payloadOf(event);
            if (!payload) return;
            void patch(payload.ticket.ticketId, backlogPatch());
        },
        [patch],
    );

    return (
        <div className="ticket-board">
            <div className="ticket-board-toolbar">
                <label className="ticket-board-field">
                    Sprint
                    <select
                        value={sprintId}
                        onChange={change => setSprintId(change.target.value)}
                        data-testid="board-sprint"
                    >
                        {/* No sprint chosen is every sprint: the filter starts cleared, and a
                            reader who does not care which sprint a card is in still sees the
                            board. */}
                        <option value="">All sprints</option>
                        {sprints.map(sprint => (
                            <option
                                key={sprint.sprintId}
                                value={sprint.sprintId}
                            >
                                {sprint.sprintName ?? sprint.sprintId}
                                {sprint.sprintStatus ? ` (${sprint.sprintStatus})` : ''}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="ticket-board-field">
                    Lanes
                    <select
                        value={lane}
                        onChange={change => choose(change.target.value as BoardLane, [])}
                        data-testid="board-lane"
                    >
                        {BOARD_LANES.map(entry => (
                            <option
                                key={entry.value}
                                value={entry.value}
                            >
                                {entry.label}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="ticket-board-field">
                    Show
                    {/*
                        A native multiple select rather than a widget: the page's other controls are
                        native and the board needs the same affordance with no dependency. Ticking
                        nothing means every lane, which is what a board with no choice yet shows.
                    */}
                    <select
                        multiple
                        size={Math.min(6, Math.max(2, laneValues.length))}
                        value={shown}
                        onChange={change =>
                            choose(
                                lane,
                                [...change.target.selectedOptions].map(option => option.value),
                            )
                        }
                        data-testid="board-lane-values"
                    >
                        {laneValues.map(value => (
                            <option
                                key={value === '' ? '__none__' : value}
                                value={value}
                            >
                                {value === '' ? 'None' : value}
                            </option>
                        ))}
                    </select>
                </label>
            </div>
            {error ? (
                <p
                    className="ticket-board-error"
                    role="alert"
                >
                    {error}
                </p>
            ) : null}
            <div className="ticket-board-body">
                <div
                    className="ticket-board-grid"
                    data-testid="board-grid"
                >
                    {sections.length === 0 ? (
                        <section
                            className="ticket-board-lane"
                            data-lane=""
                        >
                            <h3 className="ticket-board-lane-title">
                                This sprint has no tickets yet
                            </h3>
                            <BoardColumns
                                cells={[]}
                                columns={columns}
                                onDrop={dropOnColumn}
                            />
                        </section>
                    ) : (
                        sections.map(section => {
                            const {cells, stray} = boardCellsOf(section, columns);
                            return (
                                <section
                                    key={section.key}
                                    className="ticket-board-lane"
                                    data-lane={section.key}
                                >
                                    <h3 className="ticket-board-lane-title">{section.label}</h3>
                                    <BoardColumns
                                        cells={cells.map(cell => cell.tickets)}
                                        columns={columns}
                                        onDrop={dropOnColumn}
                                    />
                                    {stray.length > 0 ? (
                                        <p className="ticket-board-stray">
                                            {stray.length} ticket(s) in a state this workflow no
                                            longer draws.
                                        </p>
                                    ) : null}
                                </section>
                            );
                        })
                    )}
                </div>
                <aside
                    className="ticket-board-backlog"
                    data-testid="board-backlog"
                    onDragOver={event => event.preventDefault()}
                    onDrop={dropOnBacklog}
                >
                    <h3 className="ticket-board-lane-title">Backlog</h3>
                    {backlog.length === 0 ? (
                        <p className="ticket-board-empty">Nothing is waiting.</p>
                    ) : (
                        backlog.map(ticket => (
                            <BoardCard
                                key={ticket.ticketId}
                                ticket={ticket}
                                onDragStart={event => carry(event, {kind: 'backlog', ticket})}
                            />
                        ))
                    )}
                </aside>
            </div>
        </div>
    );
}

/** Put the dragged card on the transfer, so the drop handler knows what and which gesture. */
function carry(event: React.DragEvent<HTMLDivElement>, payload: IDragPayload): void {
    event.dataTransfer.setData('application/x-ticket-board', JSON.stringify(payload));
    event.dataTransfer.effectAllowed = 'move';
}

/** Read what a drop carried; a drop from outside the board carries nothing and is ignored. */
function payloadOf(event: React.DragEvent<HTMLDivElement>): IDragPayload | undefined {
    const raw = event.dataTransfer.getData('application/x-ticket-board');
    if (!raw) return undefined;
    try {
        return JSON.parse(raw) as IDragPayload;
    } catch {
        return undefined;
    }
}
