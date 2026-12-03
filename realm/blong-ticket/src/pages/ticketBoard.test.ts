import t from 'tap';

import {
    backlogPatch,
    boardAllows,
    boardCellsOf,
    boardColumnsOf,
    boardSectionsOf,
    dropOnBoardPatch,
    dropOnColumnPatch,
    facetValuesOf,
    NONE_LABEL,
    type IBoardTicket,
} from './ticketBoard.ts';

/**
 * The board's arithmetic (`@@T-886`).
 *
 * The page draws what these answer, so the cases pinned here are the ones a sprint actually holds:
 * a ticket in a column of its workflow, a ticket whose state this board does not draw, a ticket with
 * no sprint, and the two gestures — which are two different writes.
 */

const states = [
    {stateId: 'todo', stateName: 'To Do', sortOrder: 20},
    {stateId: 'claimed', stateName: 'Claimed', sortOrder: 10},
    {stateId: 'done', stateName: 'Done', sortOrder: 30},
];

const ticket = (over: Partial<IBoardTicket>): IBoardTicket => ({
    ticketId: 't1',
    ticketTitle: 'One',
    stateId: 'todo',
    ...over,
});

t.test('the columns are the workflow states in the workflow order', async t => {
    const columns = boardColumnsOf(states, [
        ticket({ticketId: 'a', stateId: 'todo'}),
        ticket({ticketId: 'b', stateId: 'todo'}),
        ticket({ticketId: 'c', stateId: 'done'}),
    ]);
    t.same(
        columns.map(column => column.stateId),
        ['claimed', 'todo', 'done'],
        'sortOrder decides the order, not the array',
    );
    t.same(
        columns.map(column => column.count),
        [0, 2, 1],
        'a column with no card is still a column, and says how many it has',
    );
    t.end();
});

t.test('a lane is the cards of one column, and a stray is named rather than dropped', async t => {
    const columns = boardColumnsOf(states, []);
    const section = {
        key: 'task',
        label: 'task',
        tickets: [
            ticket({ticketId: 'a', stateId: 'todo'}),
            ticket({ticketId: 'b', stateId: 'elsewhere'}),
        ],
    };
    const {cells, stray} = boardCellsOf(section, columns);
    t.same(
        cells.map(cell => cell.tickets.map(row => row.ticketId)),
        [[], ['a'], []],
        'each card sits in the column its state names',
    );
    t.same(
        stray.map(row => row.ticketId),
        ['b'],
        'a state this board does not draw is reported, not lost',
    );
    t.end();
});

t.test('the lanes are the facet values the sprint has, with none last', async t => {
    const tickets = [
        ticket({ticketId: 'a', ticketTypeId: 'task'}),
        ticket({ticketId: 'b', ticketTypeId: 'issue'}),
        ticket({ticketId: 'c', ticketTypeId: null}),
        ticket({ticketId: 'd', ticketTypeId: 'issue'}),
    ];
    const sections = boardSectionsOf(tickets, 'type');
    t.same(
        sections.map(section => section.key),
        ['issue', 'task', ''],
        'alphabetically, with the no-value lane last',
    );
    t.equal(sections[2]?.label, NONE_LABEL, 'and the no-value lane says so');
    t.equal(sections[0]?.tickets.length, 2, 'a lane holds every card of its value');
    t.end();
});

t.test('a ticket of several tags is in every lane it names', async t => {
    const sections = boardSectionsOf([ticket({ticketId: 'a', tagName: ['plan', 'agent']})], 'tag');
    t.same(
        sections.map(section => section.key),
        ['agent', 'plan'],
        'both lanes list it',
    );
    t.same(
        facetValuesOf(ticket({ticketId: 'b', tagName: null}), 'tag'),
        [''],
        'a ticket with no tag falls to the no-value lane',
    );
    t.end();
});

t.test('the assignee facet reads the remote name before the local id', async t => {
    t.same(
        facetValuesOf(
            ticket({assigneeResourceId: 'res-1', externalAssigneeName: 'lukaot'}),
            'assignee',
        ),
        ['lukaot'],
        'a name a reader recognises wins',
    );
    t.same(
        facetValuesOf(ticket({assigneeResourceId: 'res-1'}), 'assignee'),
        ['res-1'],
        'and the local id answers when there is no name',
    );
    t.end();
});

t.test('a drop is allowed only where the workflow says so', async t => {
    const transitions = [
        {fromStateId: 'todo', toStateId: 'claimed'},
        {fromStateId: 'claimed', toStateId: 'done'},
    ];
    t.equal(boardAllows(transitions, 'todo', 'claimed'), true, 'a declared move is allowed');
    t.equal(boardAllows(transitions, 'todo', 'done'), false, 'an undeclared one is not');
    t.equal(
        boardAllows(transitions, 'todo', 'todo'),
        false,
        'and a card dropped on itself is no move',
    );
    t.end();
});

t.test('the two gestures are two different writes', async t => {
    t.same(dropOnColumnPatch('done'), {stateId: 'done'}, 'a column writes the state');
    t.same(dropOnBoardPatch('sprint-1'), {sprintId: 'sprint-1'}, 'the board writes the sprint');
    t.same(backlogPatch(), {sprintId: null}, 'and the backlog writes it away');
    t.end();
});
