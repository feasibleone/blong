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

/** The facets a reader may cut the board by: the horizontal sections. */
export type BoardFacet = 'type' | 'assignee' | 'tag' | 'mirror';

/** The facets the page offers, in the order its toolbar lists them. */
export const BOARD_FACETS: Array<{value: BoardFacet; label: string}> = [
    {value: 'type', label: 'Ticket type'},
    {value: 'assignee', label: 'Assignee'},
    {value: 'tag', label: 'Tag'},
    {value: 'mirror', label: 'External system'},
];

/** A lane of the grid: one facet value, with its tickets still ungrouped by state. */
export interface IBoardSection {
    /** The facet value the lane is for; `''` is the lane of tickets that name none. */
    key: string;
    label: string;
    tickets: IBoardTicket[];
}

/** What a lane's label says for a ticket that names no value in the facet. */
export const NONE_LABEL = 'None';

/**
 * The value of a ticket in one facet.
 *
 * A ticket with several tags appears under each of them: a lane answers "what is in this tag", and a
 * ticket cut in half so it could sit in one lane would answer a question nobody asked. `null` is
 * the no-value case and is spelled `''` so a section never collides with a real value.
 */
export function facetValuesOf(ticket: IBoardTicket, facet: BoardFacet): string[] {
    switch (facet) {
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

/** A lane's label: the facet value, or the word a reader expects when there is none. */
export const sectionLabelOf = (key: string): string => (key === '' ? NONE_LABEL : key);

/**
 * The board's lanes, newest-touched lane first and alphabetically inside.
 *
 * The lanes are the facet values the sprint's tickets actually have, not every value in the realm: a
 * board with a lane per tag anybody ever used would be mostly empty. The no-value lane goes last,
 * because "None" is the shelf things fall off rather than a category to read first.
 */
export function boardSectionsOf(tickets: IBoardTicket[], facet: BoardFacet): IBoardSection[] {
    const lanes = new Map<string, IBoardTicket[]>();
    for (const ticket of tickets) {
        for (const key of facetValuesOf(ticket, facet)) {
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
    return {cells, stray: section.tickets.filter(ticket => !known.has(ticket.stateId ?? ''))};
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
