/**
 * Tests for collecting opted-in model procedures, writing their `.sql`
 * artifact and verifying availability outside schema sync (`@@D-1351`).
 */
import {test} from 'tap';
import {type} from '@feasibleone/blong-lib';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {
    collectModelProcedures,
    getModelProcedures,
    getModelSpecs,
    setModelProcedures,
    setModelSpecs,
    verifyModelProcedures,
} from './knex.ts';
import {writeProcedureArtifact} from '../schema/knex/multiCrud.ts';

const objectSchema = {
    sport: {
        athlete: type.Object(
            {
                athleteId: type.uidNotNull(),
                athleteStatus: type.stringNotNull({maxLength: 20}),
            },
            {constraints: {foreign: {athleteId: 'party.person.personId'}}},
        ),
        participation: type.Object(
            {
                participationId: type.ulid(),
                athleteId: type.uidNotNull(),
            },
            {constraints: {foreign: {athleteId: 'sport.athlete.athleteId'}}},
        ),
        plain: type.Object({
            plainId: type.ulid(),
            plainName: type.stringNotNull({maxLength: 50}),
        }),
    },
};

test('collectModelProcedures generates opted-in models only and carries their source path', async t => {
    const context: Record<string, unknown> = {};
    setModelSpecs(
        context,
        new Map([
            [
                'sport.athlete',
                {
                    spec: {
                        subject: 'sport',
                        object: 'athlete',
                        keyField: 'athleteId',
                        storedProcedure: true,
                        details: [{object: 'participation'}],
                    },
                    source: '/repo/realm/blong-sport/meta/model/sportAthleteModel.ts',
                },
            ],
            [
                'sport.plain',
                {
                    spec: {subject: 'sport', object: 'plain', keyField: 'plainId'},
                    source: '/repo/src/plainModel.ts',
                },
            ],
        ]),
    );
    t.equal(getModelSpecs(context)?.size, 2, 'model specs are stored on the context');
    const config = {
        context,
        schema: {
            tables: {
                'sport.athlete': {order: 1},
                'sport.participation': {order: 2},
                'sport.plain': {order: 3},
            },
        },
    };
    const procedures = await collectModelProcedures(
        config as never,
        objectSchema as never,
        undefined,
        true,
    );
    t.equal(procedures.size, 1, 'only the opted-in model gets a procedure');
    const entry = procedures.get('sport.athlete');
    t.ok(entry, 'athlete procedure collected');
    t.equal(entry?.name, '_sport_athleteMultiCrud');
    t.match(entry?.sql ?? '', /Generated from model sport\.athlete \(sportAthleteModel\.ts\)/);
    t.equal(entry?.source, '/repo/realm/blong-sport/meta/model/sportAthleteModel.ts');
    t.equal(entry?.layout.details.length, 1);
    setModelProcedures(context, procedures);
    t.equal(getModelProcedures(context)?.get('sport.athlete')?.name, '_sport_athleteMultiCrud');
    t.end();
});

test('collectModelProcedures throws on misconfiguration in sync and warns outside sync', async t => {
    const context: Record<string, unknown> = {};
    setModelSpecs(
        context,
        new Map([
            [
                'sport.broken',
                {
                    spec: {
                        subject: 'sport',
                        object: 'broken',
                        keyField: 'brokenId',
                        storedProcedure: true,
                    },
                },
            ],
        ]),
    );
    const config = {context, schema: {tables: {}}};
    await t.rejects(
        collectModelProcedures(config as never, objectSchema as never, undefined, true),
        /main table schema not found/,
    );
    const warnings: Array<{data: object; msg: string}> = [];
    const result = await collectModelProcedures(
        config as never,
        objectSchema as never,
        {warn: (data, msg) => warnings.push({data, msg})},
        false,
    );
    t.equal(result.size, 0);
    t.equal(warnings.length, 1);
    t.match(warnings[0].msg, /falling back to inline CRUD/);
    t.end();
});

test('writeProcedureArtifact writes only when content differs', t => {
    const dir = mkdtempSync(join(tmpdir(), 'blong-proc-'));
    try {
        const source = join(dir, 'sportAthleteModel.ts');
        const target = writeProcedureArtifact(source, '_sport_athleteMultiCrud', 'CREATE 1');
        t.equal(target, join(dir, '_sport_athleteMultiCrud.sql'));
        t.equal(readFileSync(target!, 'utf8'), 'CREATE 1');
        t.equal(
            writeProcedureArtifact(source, '_sport_athleteMultiCrud', 'CREATE 1'),
            undefined,
            'unchanged content is not rewritten',
        );
        t.equal(
            writeProcedureArtifact(source, '_sport_athleteMultiCrud', 'CREATE 2'),
            target,
            'changed content is rewritten',
        );
        t.equal(readFileSync(target!, 'utf8'), 'CREATE 2');
        t.equal(writeProcedureArtifact(undefined, '_x', 'CREATE 3'), undefined, 'no source skips');
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
    t.end();
});

test('verifyModelProcedures warns about and drops missing procedures', async t => {
    const existing = new Set(['_sport_athleteMultiCrud']);
    const makeBuilder = () => {
        let routine = '';
        const builder = {
            select() {
                return builder;
            },
            from() {
                return builder;
            },
            where(field: string, value: unknown) {
                if (field === 'ROUTINE_NAME') routine = String(value);
                return builder;
            },
            then(
                onFulfilled?: (value: unknown) => unknown,
                onRejected?: (reason: unknown) => unknown,
            ) {
                return Promise.resolve(
                    existing.has(routine) ? [{ROUTINE_NAME: routine}] : [],
                ).then(onFulfilled, onRejected);
            },
        };
        return builder;
    };
    const knex = Object.assign(() => makeBuilder(), {
        select: () => makeBuilder(),
        client: {config: {connection: {database: 'db'}}},
    });
    const procedures = new Map([
        [
            'sport.athlete',
            {
                name: '_sport_athleteMultiCrud',
                sql: '',
                layout: {} as never,
            },
        ],
        [
            'sport.missing',
            {
                name: '_sport_missingMultiCrud',
                sql: '',
                layout: {} as never,
            },
        ],
    ]);
    const warnings: string[] = [];
    const missing = await verifyModelProcedures(knex as never, procedures, {
        warn: (_data, msg) => warnings.push(msg),
    });
    t.same(missing, ['sport.missing']);
    t.notOk(procedures.has('sport.missing'), 'missing procedure is removed for fallback');
    t.ok(procedures.has('sport.athlete'), 'existing procedure remains routable');
    t.equal(warnings.length, 1);
    t.equal(warnings[0], 'generated multi-crud procedure missing; falling back to inline CRUD');
    t.end();
});
