import {test} from 'tap';

import {ConformanceError, conformanceGate} from './Registry.ts';
import {
    checkApi,
    checkErrorMap,
    checkFactory,
    checkModel,
    checkSchema,
    checkValidation,
} from './definitionCheck.ts';
import type {IConformanceProblem} from '@feasibleone/blong/types';

const kinds = (problems: Array<{kind: string; severity: string}>): string[] =>
    problems.map(problem => `${problem.kind}:${problem.severity}`);

test('checkModel accepts a valid spec and reports missing or wip pieces', t => {
    t.same(
        checkModel({
            subject: 'demo',
            object: 'item',
            nameField: 'item.itemName',
            schema: {properties: {item: {properties: {}}}},
        }),
        [],
        'a complete model is accepted',
    );
    t.same(
        kinds(checkModel({subject: 'demo'})),
        ['model-missing-object:error'],
        'a model without object is an error',
    );
    t.same(
        kinds(checkModel({subject: 'demo', object: 'item', public: true})),
        ['model-missing-table:wip'],
        'a public model without its table is wip',
    );
    t.same(
        kinds(checkModel({subject: 'demo', object: 'item', nameField: 'other.itemName'})),
        ['model-nameField-outside-schema:wip'],
        'a nameField outside its object is wip',
    );
    t.same(kinds(checkModel([])), ['model-not-object:error'], 'an array is rejected');
    t.end();
});

test('checkSchema accepts TypeBox tables and rejects arrays and array constraints', t => {
    t.same(
        checkSchema({
            item: {
                type: 'object',
                properties: {itemId: {type: 'string'}},
                constraints: {unique: {itemName: {}}},
            },
        }),
        [],
        'a TypeBox table with object constraints is accepted',
    );
    t.same(
        kinds(checkSchema([])),
        ['schema-not-object:error'],
        'an array of tables is rejected',
    );
    t.same(
        kinds(checkSchema({item: []})),
        ['schema-invalid-table:error'],
        'a table that is an array is rejected',
    );
    t.same(
        kinds(checkSchema({item: {type: 'object', properties: {}, constraints: []}})),
        ['schema-constraints-array:error'],
        'array constraints are rejected',
    );
    t.end();
});

test('checkValidation, checkApi, checkErrorMap and checkFactory reject wrong shapes', t => {
    t.same(checkValidation(() => ({})), [], 'a validation function is accepted');
    t.same(checkValidation({item: () => ({})}), [], 'a record of functions is accepted');
    t.equal(checkValidation('nope').length, 1, 'a primitive validation value is rejected');
    t.same(checkApi({namespace: {demo: ['a.yaml']}}), [], 'namespace is accepted');
    t.same(checkApi({url: 'file:///a.yaml'}), [], 'url is accepted');
    t.equal(checkApi({}).length, 1, 'an api without namespace or url is rejected');
    t.same(checkErrorMap({'item.notFound': 'Item {id} not found'}), [], 'a string map is accepted');
    t.same(
        checkErrorMap({'item.invalid': {message: 'bad', statusCode: 400}}),
        [],
        'a record definition is accepted',
    );
    t.equal(checkErrorMap({'item.bad': 42}).length, 1, 'a malformed entry is rejected');
    t.same(checkFactory(() => undefined), [], 'a function is accepted');
    t.same(checkFactory({ok: true}), [], 'an object is accepted');
    t.equal(checkFactory(42).length, 1, 'a primitive factory result is rejected');
    t.end();
});

test('conformanceGate warns, then fails once according to severity and intent', t => {
    const problems: IConformanceProblem[] = [
        {file: 'a.ts', kind: 'placement', severity: 'error', message: 'misplaced'},
        {file: 'b.ts', kind: 'shape', severity: 'error', message: 'bad shape'},
    ];
    const warnings: string[] = [];
    let thrown: unknown;
    try {
        conformanceGate(problems, ['integration'], 'start', problem =>
            warnings.push(problem.file),
        );
    } catch (error) {
        thrown = error;
    }
    t.ok(thrown instanceof ConformanceError, 'start throws one aggregate error');
    const aggregate = thrown as ConformanceError;
    t.same(aggregate.problems, problems, 'it carries every problem');
    t.match(aggregate.message, /1\. a\.ts/, 'the message is numbered');
    t.match(aggregate.message, /2\. b\.ts/, 'and lists every problem');
    t.same(warnings, ['a.ts', 'b.ts'], 'every problem was warned first');

    const wip: IConformanceProblem[] = [
        {file: 'c.ts', kind: 'model-missing-table', severity: 'wip', message: 'wip'},
    ];
    t.equal(conformanceGate(wip, ['dev'], 'start'), true, 'wip survives under dev');
    t.throws(
        () => conformanceGate(wip, ['integration'], 'start'),
        ConformanceError,
        'wip fails outside dev',
    );
    t.equal(
        conformanceGate(wip, ['release'], 'reload'),
        false,
        'reload refuses a failing change without throwing',
    );
    t.end();
});
