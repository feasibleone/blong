import t from 'tap';

import {checkSchema, validationLib, type TSchema} from '@feasibleone/blong-gogo/validationKit.ts';
import validationDefinition from './orchestrator/kukum/validation.ts';

const validations = (await (
    validationDefinition as unknown as (ctx: {lib: typeof validationLib}) => Promise<
        Record<string, () => {params: unknown; result: unknown; description: string}>
    >
)({lib: validationLib}));

const check = (shape: unknown, value: unknown) =>
    checkSchema(shape as TSchema, value);

t.test('generated kukum route catalogue validates a known operation', async t => {
    const get = validations['kukum.handler.get'];
    t.ok(get, 'per-primitive route is generated');
    const {params, result} = get();
    t.ok(
        check(params, {
            target: '.',
            subject: 'demo',
            object: 'thing',
            params: {predicate: 'check'},
            dryRun: true,
        }),
        'operation params pass',
    );
    t.notOk(check(params, {platform: 'mainframe'}), 'invalid platform refused');
    t.notOk(check(params, {dryRun: 'yes'}), 'dryRun must be boolean');
    t.ok(
        check(result, {
            primitive: 'handler',
            predicate: 'get',
            kind: 'default',
            files: [{path: 'demoThingCheck.ts', content: 'x', action: 'create', handWritten: false}],
            written: [],
            skipped: [],
            diagnostics: {
                diagnostics: [
                    {tool: 'tsc', severity: 'error', message: 'bad', rule: 'TS1'},
                ],
                errors: 1,
                warnings: 0,
            },
            warnings: ['note'],
            extra: true,
        }),
        'operation result passes',
    );
    t.notOk(check(result, {primitive: 'handler'}), 'required result fields enforced');
    t.notOk(check(result, {primitive: 'handler', predicate: 'unknown', kind: 'default', files: [], written: [], skipped: []}), 'unknown predicate refused');
    t.end();
});

t.test('meta kukum routes keep their real response shapes', async t => {
    const primitive = validations['kukum.primitive.find']();
    t.ok(
        check(primitive.result, [
            {
                id: 'handler',
                title: 'Handler',
                skill: 'blong-handler',
                summary: 'Adds a handler',
                kinds: ['default'],
                defaultKind: 'default',
                predicates: ['find', 'get', 'add', 'edit', 'check'],
            },
        ]),
        'catalogue array passes',
    );
    t.notOk(check(primitive.result, {primitive: 'handler'}), 'catalogue is an array');

    const sourceGet = validations['kukum.source.get']();
    t.ok(check(sourceGet.params, {path: 'engine.ts', target: '.'}), 'source path param passes');
    t.ok(
        check(sourceGet.result, {
            path: 'engine.ts',
            source: 'export const x = 1;',
            instructions: [],
            generated: false,
        }),
        'source.get result passes',
    );
    t.notOk(check(sourceGet.result, {path: 'engine.ts'}), 'source fields required');
    t.end();
});
