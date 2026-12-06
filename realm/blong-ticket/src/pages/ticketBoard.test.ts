import t from 'tap';

import {
    backlogPatch,
    boardAllows,
    boardCellsOf,
    boardColumnsOf,
    boardLaneValuesOf,
    boardQuery,
    boardSectionsOf,
    dropOnBoardPatch,
    dropOnColumnPatch,
    laneOf,
    laneValuesOf,
    NONE_LABEL,
    shownOf,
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
    {stateId: 'backlog', stateName: 'Backlog', sortOrder: 10},
    {stateId: 'todo', stateName: 'To Do', sortOrder: 20},
    {stateId: 'done', stateName: 'Done', sortOrder: 30},
    {stateId: 'failed', stateName: 'Not Planned', sortOrder: 40},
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
        ticket({ticketId: 'd', stateId: 'failed'}),
    ]);
    t.same(
        columns.map(column => column.stateId),
        ['backlog', 'todo', 'done'],
        'sortOrder decides the order, not the array, and Not planned is not a column',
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
            ticket({ticketId: 'c', stateId: 'failed'}),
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
        'a state this board does not draw is reported, not lost — a deliberately hidden one is not',
    );
    t.end();
});

t.test('the lanes are the field values the sprint has, with none last', async t => {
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
        laneValuesOf(ticket({ticketId: 'b', tagName: null}), 'tag'),
        [''],
        'a ticket with no tag falls to the no-value lane',
    );
    t.end();
});

t.test('the plan host lane reads the assignment off the tags', async t => {
    t.same(
        laneValuesOf(ticket({tagName: ['plan', 'plan-host:ms-02']}), 'planHost'),
        ['ms-02'],
        'the lane says the host alone, not the label a machine writes',
    );
    t.same(
        laneValuesOf(ticket({tagName: ['plan', 'plan-host:a', 'plan-host:b']}), 'planHost'),
        ['a', 'b'],
        'a ticket two hosts name is in both lanes',
    );
    t.same(
        laneValuesOf(ticket({tagName: ['plan']}), 'planHost'),
        [''],
        'and an unassigned ticket is in None',
    );
    const sections = boardSectionsOf(
        [
            ticket({ticketId: 'a', tagName: ['plan-host:ms-02']}),
            ticket({ticketId: 'b', tagName: ['plan-host:blong-01']}),
            ticket({ticketId: 'c', tagName: ['plan-host:ms-02']}),
        ],
        'planHost',
    );
    t.same(
        sections.map(section => [section.key, section.tickets.length]),
        [
            ['blong-01', 1],
            ['ms-02', 2],
        ],
        'and every host that holds work has a lane',
    );
    t.end();
});

t.test('the reader can show a subset of the lanes', async t => {
    const tickets = [
        ticket({ticketId: 'a', tagName: ['plan-host:ms-02']}),
        ticket({ticketId: 'b', tagName: ['plan-host:blong-01']}),
    ];
    t.same(
        boardLaneValuesOf(tickets, 'planHost'),
        ['blong-01', 'ms-02'],
        'the multiselect offers the values the sprint has',
    );
    t.same(
        boardSectionsOf(tickets, 'planHost', ['ms-02']).map(section => section.key),
        ['ms-02'],
        'and a ticked value hides the lanes nobody chose',
    );
    t.same(
        boardSectionsOf(tickets, 'planHost', []).map(section => section.key),
        ['blong-01', 'ms-02'],
        'while ticking nothing means every lane',
    );
    t.end();
});

t.test("the board's choice round trips through the query string", async t => {
    t.equal(boardQuery('planHost', []), '', 'the default board is a bare address');
    t.equal(
        boardQuery('tag', ['plan', 'agent']),
        '?lane=tag&show=agent%2Cplan',
        'the field and the ticked values are named, sorted',
    );
    t.equal(laneOf('?lane=tag&show=a'), 'tag', 'and a link reopens the same field');
    t.same(shownOf('?lane=tag&show=a,b'), ['a', 'b'], 'with the same values');
    t.equal(laneOf(''), 'planHost', 'while no choice is the plan host');
    t.equal(laneOf('?lane=nonsense'), 'planHost', 'and an unknown field is ignored');
    t.end();
});

t.test('the assignee lane reads the remote name before the local id', async t => {
    t.same(
        laneValuesOf(
            ticket({assigneeResourceId: 'res-1', externalAssigneeName: 'lukaot'}),
            'assignee',
        ),
        ['lukaot'],
        'a name a reader recognises wins',
    );
    t.same(
        laneValuesOf(ticket({assigneeResourceId: 'res-1'}), 'assignee'),
        ['res-1'],
        'and the local id answers when there is no name',
    );
    t.end();
});

t.test('a drop is allowed only where the workflow says so', async t => {
    const transitions = [
        {fromStateId: 'todo', toStateId: 'inProgress'},
        {fromStateId: 'inProgress', toStateId: 'review'},
    ];
    t.equal(boardAllows(transitions, 'todo', 'inProgress'), true, 'a declared move is allowed');
    t.equal(boardAllows(transitions, 'todo', 'review'), false, 'an undeclared one is not');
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
