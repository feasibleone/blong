/**
 * Unit tests for generic procedure payload preparation, CALL execution and
 * resultset assembly (multiCrudExec.ts).
 */
import {test} from 'tap';
import {type} from '@feasibleone/blong-lib';
import {readFileSync} from 'node:fs';
import {strToBinary} from './binary.ts';
import {resolveMultiCrudLayout} from './multiCrud.ts';
import {
    assembleMultiCrudResponse,
    executeMultiCrudProcedure,
    prepareMultiCrudPayload,
} from './multiCrudExec.ts';

const sqlFixture = (name: string): string =>
    readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')
        .replace(/\r\n/g, '\n')
        .trimEnd();

const athleteDefinition = type.Object(
    {
        athleteId: type.uidNotNull(),
        athleteStatus: type.stringNotNull({maxLength: 20}),
        careerStartDate: type.dateNull(),
        athleteNote: type.stringNull({maxLength: 500}),
    },
    {constraints: {foreign: {athleteId: 'party.person.personId'}}},
);
const participationDefinition = type.Object(
    {
        participationId: type.ulid(),
        athleteId: type.uidNotNull(),
        teamName: type.stringNull({maxLength: 100}),
    },
    {constraints: {foreign: {athleteId: 'sport.athlete.athleteId'}}},
);

const lookup = (key: string) => {
    if (key === 'sport.athlete') return {definition: athleteDefinition};
    if (key === 'sport.participation') return {definition: participationDefinition};
    return undefined;
};
const model = {
    subject: 'sport',
    object: 'athlete',
    keyField: 'athleteId',
    details: [{object: 'participation', keyField: 'participationId', foreignKey: 'athleteId'}],
};
const layout = resolveMultiCrudLayout(model, lookup);
const athleteId = Buffer.from('0123456789abcdef').toString('base64');
const anotherId = Buffer.from('fedcba9876543210').toString('base64');

test('prepareMultiCrudPayload normalizes add payload, keys, FK and columns', t => {
    const dateCols = new Map([['sport_athlete', new Map([['careerStartDate', 'date' as const]])]]);
    const payload = prepareMultiCrudPayload(layout, 'add', {
        athlete: {
            athleteId,
            athleteStatus: 'active',
            careerStartDate: '2015-01-01T00:00:00.000Z',
            unknownColumn: 'dropped',
        },
        participation: {
            added: [
                {
                    athleteId: anotherId,
                    teamName: 'Team',
                    unknownDetail: 'dropped',
                },
            ],
            edited: [],
            deleted: [],
        },
    }, {dateCols});
    const main = payload.athlete as Record<string, unknown>;
    t.equal(main.athleteId, athleteId, 'supplied binary key is normalized to base64');
    t.equal(main.careerStartDate, '2015-01-01', 'ISO date is reduced to the column day');
    t.notOk('unknownColumn' in main, 'schema column filtering applies');
    const participation = payload.participation as {added: Array<Record<string, unknown>>};
    const row = participation.added[0];
    t.ok(row.participationId, 'an added detail row gets a generated key');
    t.equal(strToBinary(row.participationId as string).length, 16, 'generated key is 16 bytes');
    t.equal(row.athleteId, athleteId, 'forged foreign key is replaced with the host key');
    t.notOk('unknownDetail' in row, 'detail columns are filtered');
    t.end();
});

test('prepareMultiCrudPayload generates a missing main key and validates envelopes', t => {
    const ulidTables = (key: string) => {
        if (key === 'sport.item')
            return {
                definition: type.Object({
                    itemId: type.ulid(),
                    itemName: type.stringNotNull({maxLength: 100}),
                }),
            };
        return undefined;
    };
    const itemLayout = resolveMultiCrudLayout(
        {subject: 'sport', object: 'item', keyField: 'itemId'},
        ulidTables,
    );
    const payload = prepareMultiCrudPayload(itemLayout, 'add', {
        item: {itemName: 'One'},
    });
    const main = payload.item as Record<string, unknown>;
    t.ok(main.itemId, 'missing key is generated');
    t.equal(strToBinary(main.itemId as string).length, 16, 'generated key encodes 16 bytes');

    const edited = prepareMultiCrudPayload(layout, 'edit', {
        athlete: {athleteId, athleteStatus: 'retired'},
        participation: {
            edited: [{participationId: anotherId, teamName: 'Renamed'}],
            deleted: [anotherId, '', null],
        },
    });
    const envelope = edited.participation as {
        added: unknown[];
        edited: Array<Record<string, unknown>>;
        deleted: string[];
    };
    t.equal(envelope.edited[0].participationId, anotherId, 'edited key is normalized');
    t.same(envelope.deleted, [anotherId], 'empty deleted keys are dropped');
    t.throws(
        () =>
            prepareMultiCrudPayload(layout, 'edit', {
                athlete: {athleteId},
                participation: {edited: [{teamName: 'No key'}]},
            }),
        /needs participationId/,
    );
    t.throws(
        () =>
            prepareMultiCrudPayload(layout, 'edit', {
                athlete: {athleteId},
                participation: {surprise: []},
            }),
        /unknown change envelope key: surprise/,
    );
    t.end();
});

test('prepareMultiCrudPayload stamps the actor and discards caller audit values', t => {
    const auditTables = (key: string) => {
        if (key === 'sport.thing')
            return {
                definition: type.Object({
                    thingId: type.uidNotNull(),
                    thingName: type.stringNotNull({maxLength: 100}),
                    ...type.audit('thing'),
                }),
            };
        if (key === 'sport.thingLine')
            return {
                definition: type.Object(
                    {
                        thingLineId: type.ulid(),
                        thingId: type.uidNotNull(),
                        thingLineName: type.stringNotNull({maxLength: 100}),
                        ...type.audit('thingLine'),
                    },
                    {constraints: {foreign: {thingId: 'sport.thing.thingId'}}},
                ),
            };
        return undefined;
    };
    const auditLayout = resolveMultiCrudLayout(
        {
            subject: 'sport',
            object: 'thing',
            keyField: 'thingId',
            details: [{object: 'thingLine', keyField: 'thingLineId', foreignKey: 'thingId'}],
        },
        auditTables,
    );
    const actorId = '01234567-89ab-cdef-0123-456789abcdef';
    const payload = prepareMultiCrudPayload(
        auditLayout,
        'add',
        {
            thing: {
                thingId: athleteId,
                thingName: 'Thing',
                thingCreatedAt: '2000-01-01T00:00:00.000Z',
                thingCreatedBy: 'not-a-key',
            },
            thingLine: {
                added: [
                    {
                        thingId: anotherId,
                        thingLineName: 'Line',
                        thingLineCreatedBy: 'not-a-key',
                    },
                ],
            },
        },
        {actorId},
    );
    t.same(
        payload.$audit,
        {actorId: strToBinary(actorId).toString('base64')},
        'the caller actor is normalized to the binary column value',
    );
    t.notOk('thingCreatedBy' in (payload.thing as Record<string, unknown>), 'a forged main actor is dropped');
    const line = (payload.thingLine as {added: Array<Record<string, unknown>>}).added[0];
    t.notOk('thingLineCreatedBy' in line, 'a forged detail actor is dropped');
    const unauthenticated = prepareMultiCrudPayload(
        auditLayout,
        'edit',
        {thing: {thingId: athleteId, thingName: 'Thing'}},
        {actorId: 'not-a-key'},
    );
    t.same(unauthenticated.$audit, {actorId: null}, 'an unreadable actor becomes null');
    t.end();
});

test('prepareMultiCrudPayload prepares a get payload and requires edit keys', t => {
    const payload = prepareMultiCrudPayload(layout, 'get', {athleteId});
    t.same(payload, {athlete: {athleteId}});
    t.throws(() => prepareMultiCrudPayload(layout, 'edit', {athlete: {}}), /athleteId is required/);
    t.end();
});

test('executeMultiCrudProcedure CALLs with operation and normalized JSON payload', async t => {
    const calls: Array<{sql: string; bindings: unknown[]}> = [];
    const fakeKnex = {
        async raw(sql: string, bindings: unknown[] = []) {
            calls.push({sql, bindings});
            return [
                [
                    [{resultSetName: 'athlete', details: {}}],
                    [{athleteId}],
                    [{resultSetName: 'participation', details: {}}],
                    [],
                ],
                [],
            ];
        },
    };
    const result = await executeMultiCrudProcedure(
        fakeKnex as never,
        {name: '_sport_athleteMultiCrud', layout},
        'get',
        {athleteId},
    );
    t.equal(calls[0].sql, sqlFixture('multiCrudExec.call.sql'));
    t.equal(calls[0].bindings[0], 'get');
    t.same(JSON.parse(calls[0].bindings[1] as string), {athlete: {athleteId}});
    t.equal(result.resultSets.length, 2);
    t.notOk(result.error);

    const errorKnex = {
        async raw() {
            return [
                [
                    [{resultSetName: '__error', details: {operation: 'edit'}}],
                    [{errorName: 'multiCrud.database', errorMessage: 'nope'}],
                ],
                [],
            ];
        },
    };
    const failed = await executeMultiCrudProcedure(
        errorKnex as never,
        {name: '_sport_athleteMultiCrud', layout},
        'get',
        {athleteId},
    );
    t.equal(failed.error?.errorName, 'multiCrud.database');
    t.equal(failed.error?.errorMessage, 'nope');
    t.end();
});

test('assembleMultiCrudResponse returns the aggregate with base64 binary values', t => {
    const binaryCols = new Map<string, Set<string>>([
        ['sport_athlete', new Set(['athleteId'])],
        ['sport_participation', new Set(['participationId', 'athleteId'])],
    ]);
    const result = assembleMultiCrudResponse(
        layout,
        [
            {
                metadata: {resultSetName: 'athlete', details: {}},
                data: [{athleteId: Buffer.from('0123456789abcdef'), athleteStatus: 'active'}],
            },
            {
                metadata: {resultSetName: 'participation', details: {}},
                data: [
                    {
                        participationId: Buffer.from('fedcba9876543210'),
                        athleteId: Buffer.from('0123456789abcdef'),
                        teamName: 'Team',
                    },
                ],
            },
        ],
        binaryCols,
    );
    t.equal((result.athlete as Record<string, unknown>).athleteId, athleteId);
    t.equal((result.athlete as Record<string, unknown>).athleteStatus, 'active');
    const rows = result.participation as Array<Record<string, unknown>>;
    t.equal(rows.length, 1);
    t.equal(rows[0].participationId, anotherId);
    t.equal(rows[0].athleteId, athleteId);
    const empty = assembleMultiCrudResponse(layout, [], binaryCols);
    t.same(empty.participation, [], 'missing detail pair still yields an empty array');
    t.end();
});
