/**
 * ticketBoard.ts — the board's arithmetic, with no React in it (`@@T-886`).
 *
 * A board is three reads crossed with one another: a sprint's tickets, the workflow's states and a
 * facet the reader picks. That crossing is where the thinking is, so it lives here — a pure
 * function over plain rows — and the page is left with the drawing and the two gestures.
 *
 * The two gestures are different writes and must not be confused: dragging a card between columns
 * moves the *state* (`ticket.ticket.edit` with `stateId`), while a card dragged onto the board from
 * the backlog sets the *sprint* (`sprintId`). One is the workflow's permission, the other is what
 * the board is for.
 */

/** One ticket row, as `ticket.ticket.find` answers it. */
export interface IBoardTicket {
    ticketId: string;
    ticketTitle?: string;
    ticketTypeId?: string | null;
    stateId?: string | null;
    sprintId?: string | null;
    workflowId?: string | null;
    assigneeResourceId?: string | null;
    externalAssigneeName?: string | null;
    mirrorId?: string | null;
    tagName?: string[] | null;
    updatedAt?: string;
}

/** One state of a workflow, in the order the workflow declares. */
export interface IBoardState {
    stateId: string;
    stateName?: string;
    sortOrder?: number;
    stateKind?: string;
}

/** The fields a reader may cut the board by: the horizontal lanes. */
export type BoardLane = 'planHost' | 'type' | 'assignee' | 'tag' | 'mirror';

/** The lanes the page offers, in the order its toolbar lists them; the first is the default. */
export const BOARD_LANES: Array<{value: BoardLane; label: string}> = [
    {value: 'planHost', label: 'Plan host'},
    {value: 'type', label: 'Ticket type'},
    {value: 'assignee', label: 'Assignee'},
    {value: 'tag', label: 'Tag'},
    {value: 'mirror', label: 'External system'},
];

/** The tag prefix that says which host a ticket is assigned to.
 *
 * It is the same `plan-host:<host>` label `blong-dev plan claim` writes, so the lane a reader picks
 * is the assignment a worker acts on (`@@D-1114`).
 */
export const PLAN_HOST_PREFIX = 'plan-host:';

/**
 * The states a board does not draw.
 *
 * `failed` is GitHub's **Not planned**: the work will not happen, so a column for it would be a
 * lane of things nobody is going to move, and the board is a picture of the work in flight. The
 * ticket is still listed in Browse, and a card in that state is not a stray — the board knows the
 * state and chose not to draw it.
 */
export const BOARD_HIDDEN_STATES: ReadonlySet<string> = new Set(['failed']);

/** A lane of the grid: one field value, with its tickets still ungrouped by state. */
export interface IBoardSection {
    /** The lane value; `''` is the lane of tickets that name none in the chosen field. */
    key: string;
    label: string;
    tickets: IBoardTicket[];
}

/** What a lane's label says for a ticket that names no value in the field. */
export const NONE_LABEL = 'None';

/**
 * The value of a ticket in one lane.
 *
 * A ticket with several tags appears under each of them: a lane answers "what is in this tag", and a
 * ticket cut in half so it could sit in one lane would answer a question nobody asked. `planHost`
 * reads the tags that carry the prefix and answers the host alone, so the lane says `ms-02` rather
 * than the label a machine writes. `null` is the no-value case and is spelled `''` so a section
 * never collides with a real value.
 */
export function laneValuesOf(ticket: IBoardTicket, lane: BoardLane): string[] {
    switch (lane) {
        case 'planHost': {
            const hosts = (ticket.tagName ?? [])
                .filter(tag => tag.startsWith(PLAN_HOST_PREFIX))
                .map(tag => tag.slice(PLAN_HOST_PREFIX.length).trim())
                .filter(Boolean);
            return hosts.length > 0 ? hosts : [''];
        }
        case 'type':
            return [ticket.ticketTypeId ?? ''];
        case 'assignee':
            return [ticket.externalAssigneeName ?? ticket.assigneeResourceId ?? ''];
        case 'tag':
            return ticket.tagName && ticket.tagName.length > 0 ? [...ticket.tagName] : [''];
        case 'mirror':
            return [ticket.mirrorId ?? ''];
        default:
            return [''];
    }
}

/** A lane's label: the field value, or the word a reader expects when there is none. */
export const sectionLabelOf = (key: string): string => (key === '' ? NONE_LABEL : key);

/**
 * Every lane value the tickets name — what the reader's multiselect offers.
 *
 * Sorted alphabetically with the no-value lane last, because "None" is the shelf things fall off
 * rather than a category to pick first; a value that only a filtered view would show is not here,
 * so the list is the board's own vocabulary and not a realm-wide dictionary.
 */
export function boardLaneValuesOf(tickets: IBoardTicket[], lane: BoardLane): string[] {
    const values = new Set<string>();
    for (const ticket of tickets) {
        for (const value of laneValuesOf(ticket, lane)) values.add(value);
    }
    return [...values].sort((left, right) => {
        if (left === right) return 0;
        if (left === '') return 1;
        if (right === '') return -1;
        return left.localeCompare(right);
    });
}

/**
 * The board's lanes: the values in the chosen field, showing only the ones a reader ticked.
 *
 * The lanes are the values the sprint's tickets actually have, not every value in the realm: a board
 * with a lane per tag anybody ever used would be mostly empty. `shown` narrows that further — a
 * lane of a host nobody is looking at is noise — and an empty list means every lane, because a
 * reader who ticked nothing is a reader who has not chosen yet.
 */
export function boardSectionsOf(
    tickets: IBoardTicket[],
    lane: BoardLane,
    shown?: Iterable<string>,
): IBoardSection[] {
    const wanted = shown === undefined ? undefined : new Set(shown);
    const lanes = new Map<string, IBoardTicket[]>();
    for (const ticket of tickets) {
        for (const key of laneValuesOf(ticket, lane)) {
            if (wanted && wanted.size > 0 && !wanted.has(key)) continue;
            lanes.set(key, [...(lanes.get(key) ?? []), ticket]);
        }
    }
    return [...lanes.entries()]
        .map(([key, rows]) => ({key, label: sectionLabelOf(key), tickets: rows}))
        .sort((left, right) => {
            if (left.key === right.key) return 0;
            if (left.key === '') return 1;
            if (right.key === '') return -1;
            return left.key.localeCompare(right.key);
        });
}

/** The query string a board's choice makes, so a board is a link a person can send. */
export function boardQuery(lane: BoardLane, shown: string[]): string {
    const params = new URLSearchParams();
    if (lane !== BOARD_LANES[0]?.value) params.set('lane', lane);
    if (shown.length > 0) params.set('show', [...shown].sort().join(','));
    const text = params.toString();
    return text === '' ? '' : `?${text}`;
}

/** The lane a query string names, or the default. */
export function laneOf(search: string): BoardLane {
    const named = new URLSearchParams(search).get('lane');
    return BOARD_LANES.some(entry => entry.value === named)
        ? (named as BoardLane)
        : BOARD_LANES[0]!.value;
}

/** The values a query string shows, or none — which the sections read as "all of them". */
export function shownOf(search: string): string[] {
    const text = new URLSearchParams(search).get('show');
    if (!text) return [];
    return text
        .split(',')
        .map(value => value.trim())
        .filter(Boolean);
}

/** One column of one lane: a state, and the cards sitting in it. */
export interface IBoardCell {
    stateId: string;
    tickets: IBoardTicket[];
}

/** One drawn column: the state, whatever the lane. */
export interface IBoardColumn extends IBoardState {
    /** How many tickets the whole board puts in this state. */
    count: number;
}

/**
 * The board's columns: the workflow's states in its own order.
 *
 * Every state is a column even when no card is in it — a lane whose "done" column vanished would
 * move its cards sideways under the reader's eyes as work advanced.
 */
export function boardColumnsOf(states: IBoardState[], tickets: IBoardTicket[]): IBoardColumn[] {
    return [...states]
        .filter(state => !BOARD_HIDDEN_STATES.has(state.stateId))
        .sort((left, right) => (left.sortOrder ?? 0) - (right.sortOrder ?? 0))
        .map(state => ({
            ...state,
            count: tickets.filter(ticket => (ticket.stateId ?? '') === state.stateId).length,
        }));
}

/**
 * One lane's cards, per column, in the columns' order.
 *
 * A ticket whose state is not a column of this workflow — a ticket moved by another workflow, or a
 * state a deployment removed — is not drawn in any cell and comes back from `stray`, so the page
 * can say so instead of dropping it silently.
 */
export function boardCellsOf(
    section: IBoardSection,
    columns: IBoardColumn[],
): {cells: IBoardCell[]; stray: IBoardTicket[]} {
    const cells = columns.map(column => ({
        stateId: column.stateId,
        tickets: section.tickets.filter(ticket => (ticket.stateId ?? '') === column.stateId),
    }));
    const known = new Set(columns.map(column => column.stateId));
    return {
        cells,
        // A hidden state is not a stray: the board knows it and does not draw it, so a card in it is
        // left out silently rather than reported as a state the workflow no longer has.
        stray: section.tickets.filter(
            ticket =>
                !known.has(ticket.stateId ?? '') && !BOARD_HIDDEN_STATES.has(ticket.stateId ?? ''),
        ),
    };
}

/**
 * Whether the workflow lets a card move from one column to another.
 *
 * The board asks before it writes: a drop the realm would refuse then shows as a card going back
 * where it came from, which reads as a broken board rather than as a rule.
 */
export function boardAllows(
    transitions: Array<{fromStateId: string; toStateId: string}>,
    fromStateId: string,
    toStateId: string,
): boolean {
    if (fromStateId === toStateId) return false;
    return transitions.some(
        move => move.fromStateId === fromStateId && move.toStateId === toStateId,
    );
}

/** The patch a card dropped in a column writes: the state, and nothing else. */
export const dropOnColumnPatch = (toStateId: string): {stateId: string} => ({stateId: toStateId});

/** The patch putting a ticket on the board writes: the sprint, and nothing else. */
export const dropOnBoardPatch = (sprintId: string): {sprintId: string} => ({sprintId});

/** The patch taking a ticket off the board writes: no sprint at all. */
export const backlogPatch = (): {sprintId: null} => ({sprintId: null});
