import t from 'tap';

import {
    checkSchema,
    validationLib,
    type TSchema,
} from '@feasibleone/blong-gogo/validationKit.ts';
import schemaDefinition from '../../meta/type/schema.ts';
import ticketTicketAdd from './ticketTicketAdd.ts';
import ticketTicketEdit from './ticketTicketEdit.ts';
import ticketTicketGet from './ticketTicketGet.ts';
import ticketTicketFind from './ticketTicketFind.ts';
import ticketWorkflowGet from './ticketWorkflowGet.ts';

const tables = await (
    schemaDefinition as unknown as (ctx: {
        lib: typeof validationLib;
    }) => Promise<Record<string, TSchema>>
)({lib: validationLib});
const schema = {ticket: tables};

async function load(definition: unknown) {
    const fn = await (
        definition as (ctx: {
            lib: typeof validationLib;
            schema: Record<string, Record<string, TSchema>>;
        }) => Promise<() => {params: TSchema; result: TSchema}>
    )({lib: validationLib, schema});
    return fn();
}

const check = checkSchema;

const ticketId = '01J00000000000000000000000';
const validTicketRow = {
    ticketId,
    ticketTitle: 'A ticket',
    ticketTypeId: 'task',
    workflowId: 'plan',
    stateId: 'todo',
    syncState: 'local',
    syncAttempts: 0,
    attemptCount: 0,
    createdAt: '2026-12-21T10:00:00.000Z',
    updatedAt: '2026-12-21T10:00:00.000Z',
};
const validTagRow = {
    tagId: '01J00000000000000000000001',
    ticketId,
    tagName: 'plan',
};
const validAssigneeRow = {
    ticketAssigneeId: '01J00000000000000000000002',
    ticketId,
    assignedAt: '2026-12-21T10:00:00.000Z',
};

t.test('ticket.add validates params and serialises ticket with tags and assignees', async t => {
    const {params, result} = await load(ticketTicketAdd);
    t.ok(
        check(params, {
            ticket: {ticketTitle: 'A ticket', ticketTypeId: 'task', tagText: 'plan\nurgent'},
            tag: [{tagName: 'plan'}],
            assignee: [{externalAssigneeId: 'blong-bot', assigneeName: 'blong-bot'}],
        }),
        'valid add params pass',
    );
    t.notOk(check(params, {ticket: {ticketTypeId: 'task'}}), 'missing ticketTitle refused');
    t.notOk(
        check(params, {ticket: {ticketTitle: 'A ticket', ticketTypeId: 'task'}, tag: [{bad: 1}]}),
        'bad tag row refused',
    );
    t.ok(
        check(result, {
            ticket: {...validTicketRow, tagText: 'plan'},
            tag: [validTagRow],
            assignee: [validAssigneeRow],
        }),
        'result keeps derived tagText and detail rows',
    );
    t.notOk(
        check(result, {ticket: {...validTicketRow, ticketTitle: 7}, tag: [], assignee: []}),
        'wrong ticket field refused',
    );
    t.end();
});

t.test('ticket.edit accepts both caller shapes and types result details', async t => {
    const {params, result} = await load(ticketTicketEdit);
    t.ok(
        check(params, {
            ticketId,
            patch: {ticketTitle: 'Renamed', sprintId: null, tagText: 'plan'},
        }),
        'narrow patch shape passes',
    );
    t.ok(
        check(params, {
            ticket: {...validTicketRow, tagText: 'plan'},
            tag: [{tagName: 'plan'}],
            assignee: [{assigneeName: 'Local', assigneeKind: 'user'}],
        }),
        'open-page shape passes',
    );
    t.notOk(check(params, {ticketId, assignee: 'nope'}), 'invalid assignee refused');
    t.ok(
        check(result, {
            ticket: {...validTicketRow, tagText: 'plan'},
            tag: [validTagRow],
            assignee: [validAssigneeRow],
        }),
        'edit result envelope passes',
    );
    t.notOk(check(result, {ticket: validTicketRow, tag: [{tagName: 1}]}), 'bad tag row refused');
    t.end();
});

t.test('ticket.get requires the key and returns the detail envelope', async t => {
    const {params, result} = await load(ticketTicketGet);
    t.ok(check(params, {ticketId}), 'key passes');
    t.notOk(check(params, {}), 'missing key refused');
    t.ok(
        check(result, {
            ticket: {...validTicketRow, tagText: 'plan'},
            tag: [validTagRow],
            assignee: [validAssigneeRow],
        }),
        'get result passes',
    );
    t.notOk(check(result, {ticket: validTicketRow, tag: [{tagName: 1}], assignee: []}), 'bad tag fails');
    t.end();
});

t.test('ticket.find accepts list params plus backlog and returns rows', async t => {
    const {params, result} = await load(ticketTicketFind);
    t.ok(
        check(params, {
            backlog: true,
            paging: {pageNumber: 1, pageSize: 25},
            orderBy: [{field: 'updatedAt', dir: 'DESC'}],
            filterBy: {stateId: 'todo', assigneeKey: 'blong-bot'},
        }),
        'list params with assigneeKey pass',
    );
    t.notOk(check(params, {paging: {pageNumber: 'first'}}), 'bad paging refused');
    t.notOk(check(params, {backlog: 'yes'}), 'bad backlog refused');
    t.ok(check(result, [{...validTicketRow, tagName: ['plan'], tagText: 'plan'}]), 'rows pass');
    t.notOk(check(result, [{ticketTitle: 7}]), 'bad row field refused');
    t.end();
});

t.test('workflow.get types states and transitions', async t => {
    const {params, result} = await load(ticketWorkflowGet);
    t.ok(check(params, {workflowId: 'plan'}), 'workflowId passes');
    t.notOk(check(params, {}), 'missing workflowId refused');
    t.ok(
        check(result, {
            workflow: {
                workflowId: 'plan',
                workflowName: 'Plan',
                workflowVersion: 1,
                initialStateId: 'backlog',
                states: [{stateId: 'backlog', stateName: 'Backlog', sortOrder: 10, stateKind: 'open'}],
                transitions: [{fromStateId: 'backlog', toStateId: 'todo'}],
            },
        }),
        'workflow result passes',
    );
    t.notOk(
        check(result, {
            workflow: {
                workflowId: 'plan',
                workflowName: 'Plan',
                workflowVersion: 1,
                states: [{stateName: 'missing id'}],
                transitions: [],
            },
        }),
        'state without stateId refused',
    );
    t.end();
});
