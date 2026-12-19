/**
 * Golden tests for the model-driven multi-crud procedure generator (multiCrud.ts).
 */
import {test} from 'tap';
import {type} from '@feasibleone/blong-lib';
import type {TSchema} from 'typebox';
import {readFileSync} from 'node:fs';
import type {IModelSpec} from '@feasibleone/blong/types';
import type {ISchemaTable} from './types.ts';

import {generateMultiCrudProcedure, multiCrudProcedureName, resolveMultiCrudLayout} from './multiCrud.ts';

const sqlFixture = (name: string): string =>
    readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')
        .replace(/\r\n/g, '\n')
        .trimEnd();

const athleteModel: IModelSpec = {
    subject: 'sport',
    object: 'athlete',
    keyField: 'athleteId',
    details: [
        {object: 'participation', keyField: 'participationId', foreignKey: 'athleteId'},
        {object: 'campaign', keyField: 'campaignId', foreignKey: 'athleteId'},
        {object: 'qualification', keyField: 'qualificationId', foreignKey: 'athleteId'},
    ],
};

const athleteDefinition = type.Object(
    {
        athleteId: type.uidNotNull(),
        athleteStatus: type.stringNotNull({maxLength: 20}),
        careerStartDate: type.dateNull(),
        athleteNote: type.stringNull({maxLength: 500}),
    },
    {
        constraints: {
            primaryKey: 'athleteId',
            foreign: {athleteId: 'party.person.personId'},
        },
    },
);

const detailDefinition = (object: string, fields: Record<string, TSchema> = {}) =>
    type.Object(
        {
            [`${object}Id`]: type.ulid(),
            athleteId: type.uidNotNull(),
            note: type.stringNull({maxLength: 100}),
            ...fields,
        },
        {
            constraints: {
                foreign: {athleteId: 'sport.athlete.athleteId'},
            },
        },
    );

const tables = new Map<string, {definition: ReturnType<typeof type.Object>; spec?: ISchemaTable}>([
    ['sport.athlete', {definition: athleteDefinition}],
    ['sport.participation', {definition: detailDefinition('participation')}],
    [
        'sport.campaign',
        {
            definition: detailDefinition('campaign', {
                olympicStatus: type.stringNotNull({maxLength: 30}),
                programmeParticipation: type.booleanNull(),
                ratingDate: type.dateNull(),
            }),
        },
    ],
    ['sport.qualification', {definition: detailDefinition('qualification')}],
]);
const lookup = (key: string) => tables.get(key);

test('multiCrudProcedureName names the private procedure', t => {
    t.equal(multiCrudProcedureName('sport', 'athlete'), '_sport_athleteMultiCrud');
    t.end();
});

test('generateMultiCrudProcedure emits the phase-3 protocol for the athlete model', async t => {
    const {name, sql, layout} = await generateMultiCrudProcedure({
        model: athleteModel,
        lookup,
        sourceName: 'sportAthleteModel.ts',
    });
    t.equal(name, '_sport_athleteMultiCrud');
    t.equal(layout.details.length, 3);
    t.equal(sql, sqlFixture('multiCrud.athlete.sql'));
    t.end();
});

test('generateMultiCrudProcedure is deterministic', async t => {
    const first = await generateMultiCrudProcedure({model: athleteModel, lookup});
    const second = await generateMultiCrudProcedure({model: athleteModel, lookup});
    t.equal(first.sql, second.sql);
    t.end();
});

test('resource-backed and edge-bearing models call the core helpers', async t => {
    const resourceModel: IModelSpec = {
        subject: 'sport',
        object: 'team',
        keyField: 'teamId',
        details: [],
    };
    const resourceTables = new Map([
        [
            'sport.team',
            {
                definition: type.Object({
                    teamId: type.uidNotNull(),
                    teamName: type.stringNotNull({maxLength: 100}),
                }),
                spec: {
                    resource: {nameColumn: 'teamName'},
                    edges: [
                        {
                            predicate: 'hasMember',
                            table: 'sport_member',
                            object: 'member',
                            objectKey: 'memberId',
                            granted: true,
                        },
                    ],
                } as ISchemaTable,
            },
        ],
    ]);
    const {sql} = await generateMultiCrudProcedure({
        model: resourceModel,
        lookup: key => resourceTables.get(key),
    });
    t.equal(sql, sqlFixture('multiCrud.resource-edge.sql'));
    t.end();
});

test('a model with no details emits only the main resultset pair', async t => {
    const model: IModelSpec = {subject: 'sport', object: 'team', keyField: 'teamId', details: []};
    const onlyMain = new Map([
        [
            'sport.team',
            {
                definition: type.Object({
                    teamId: type.uidNotNull(),
                    teamName: type.stringNotNull({maxLength: 100}),
                }),
            },
        ],
    ]);
    const {sql} = await generateMultiCrudProcedure({
        model,
        lookup: key => onlyMain.get(key),
    });
    t.equal(sql, sqlFixture('multiCrud.no-details.sql'));
    t.end();
});

test('auto-increment main keys are generated by the database and captured for details', async t => {
    const model: IModelSpec = {
        subject: 'sport',
        object: 'entry',
        keyField: 'entryId',
        details: [{object: 'entryLine', keyField: 'entryLineId', foreignKey: 'entryId'}],
    };
    const autoIncrementTables = new Map([
        [
            'sport.entry',
            {
                definition: type.Object({
                    entryId: type.increment(),
                    entryName: type.stringNotNull({maxLength: 100}),
                }),
            },
        ],
        [
            'sport.entryLine',
            {
                definition: type.Object(
                    {
                        entryLineId: type.ulid(),
                        entryId: type.increment(),
                        lineName: type.stringNotNull({maxLength: 100}),
                    },
                    {constraints: {foreign: {entryId: 'sport.entry.entryId'}}},
                ),
            },
        ],
    ]);
    const {sql} = await generateMultiCrudProcedure({
        model,
        lookup: key => autoIncrementTables.get(key),
        sourceName: 'sportEntryModel.ts',
    });
    t.equal(sql, sqlFixture('multiCrud.auto-increment.sql'));
    t.end();
});

test('misconfigured details throw a clear migration error', t => {
    t.throws(
        () =>
            resolveMultiCrudLayout(
                {...athleteModel, details: [{object: 'missing'}]},
                key => tables.get(key),
            ),
        /related table schema not found: sport\.missing/,
        'missing table',
    );
    const badFk = new Map(tables);
    badFk.set('sport.participation', {
        definition: type.Object(
            {
                participationId: type.ulid(),
                athleteId: type.uidNotNull(),
                note: type.stringNull({maxLength: 100}),
            },
            {constraints: {foreign: {athleteId: 'sport.other.otherId'}}},
        ),
    });
    t.throws(
        () =>
            resolveMultiCrudLayout(athleteModel, key => badFk.get(key)),
        /athleteId references sport\.other\.otherId, expected sport\.athlete\.athleteId/,
        'wrong FK target',
    );
    t.throws(
        () =>
            resolveMultiCrudLayout(
                {...athleteModel, keyField: 'missingKey'},
                key => tables.get(key),
            ),
        /has no key property missingKey/,
        'missing key column',
    );
    t.end();
});
