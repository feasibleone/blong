/**
 * The realm-major schema table order and the cross-realm foreign-key warning.
 *
 * The merged `schema.tables` map carries no realm, so the order is recovered from the handler group
 * that declared each key: the realm rank is the group's position in the adapter's attach order and
 * the number is compared only inside the realm (`@@D-1176` `@@D-1177` `@@D-1179` `@@D-1180`).
 */
import type {TObject} from 'typebox';
import t from 'tap';

import {
    type IResolvedSchemaTable,
    misorderedForeignKeys,
    orderSchemaTables,
} from './tableOrder.ts';

const contributions = (
    groups: Array<[string, Record<string, number>]>,
): Map<string, object> =>
    new Map(groups.map(([group, tables]) => [group, {schema: {tables}}]));

const keys = (ordered: ReturnType<typeof orderSchemaTables>) => ordered.map(entry => entry.table);

t.test('two realms numbered alike stay realm-major', async t => {
    const ordered = orderSchemaTables(
        {'a.one': 360, 'a.two': 370, 'b.one': 360, 'b.two': 370},
        contributions([
            ['a.db', {'a.one': 360, 'a.two': 370}],
            ['b.db', {'b.one': 360, 'b.two': 370}],
        ]),
    );
    t.same(keys(ordered), ['a.one', 'a.two', 'b.one', 'b.two'], 'realm first, numbers second');
    t.same(
        ordered.map(entry => entry.realm),
        ['a', 'a', 'b', 'b'],
        'every key keeps the realm that declared it',
    );
    t.end();
});

t.test('a repeated number inside a realm keeps declaration order', async t => {
    const ordered = orderSchemaTables(
        {'a.cycle': 360, 'a.area': 360, 'a.person': 361},
        contributions([['a.db', {'a.cycle': 360, 'a.area': 360, 'a.person': 361}]]),
    );
    t.same(keys(ordered), ['a.cycle', 'a.area', 'a.person'], 'the number repeats, the order does not');
    t.end();
});

t.test('a key no contribution claims follows every realm in its own order', async t => {
    const ordered = orderSchemaTables(
        {'b.one': 360, 'extra.one': 1, 'a.one': 370, 'extra.two': 2},
        contributions([
            ['a.db', {'a.one': 370}],
            ['b.db', {'b.one': 360}],
        ]),
    );
    t.same(
        keys(ordered),
        ['a.one', 'b.one', 'extra.one', 'extra.two'],
        'the unclaimed keys rank last and keep their numbers',
    );
    t.equal(ordered[2].realmRank, Infinity, 'and they carry no realm');
    t.end();
});

t.test('a key declared twice belongs to the later contribution', async t => {
    const ordered = orderSchemaTables(
        {'a.one': 360, 'b.one': 360},
        contributions([
            ['a.db', {'a.one': 360, 'b.one': 360}],
            ['b.db', {'b.one': 360}],
        ]),
    );
    t.same(keys(ordered), ['a.one', 'b.one'], 'b declares the shared key, so b owns it');
    t.equal(ordered[1].realm, 'b', 'the later realm is the owner');
    t.end();
});

t.test('contribution order decides, not the merged map order', async t => {
    const ordered = orderSchemaTables(
        {'b.one': 360, 'a.one': 360},
        contributions([
            ['a.db', {'a.one': 360}],
            ['b.db', {'b.one': 360}],
        ]),
    );
    t.same(keys(ordered), ['a.one', 'b.one'], 'a attached first although b is first in the map');
    t.end();
});

const withForeign = (reference: string | {references: string}): TObject =>
    ({
        type: 'object',
        properties: {},
        constraints: {foreign: {fk: reference}},
    }) as unknown as TObject;

const resolved = (
    entries: Array<{table: string; realm?: string; realmRank: number; foreign?: string}>,
): IResolvedSchemaTable[] =>
    entries.map(({table, realm, realmRank, foreign}) => ({
        table,
        tableName: table.replace('.', '_'),
        realm,
        realmRank,
        definition: withForeign(foreign ?? 'core.resource.resourceId'),
    }));

t.test('a foreign key into a later realm is reported', async t => {
    const records = misorderedForeignKeys(
        resolved([
            {table: 'sport.athlete', realm: 'sport', realmRank: 0, foreign: 'party.person.personId'},
            {table: 'party.person', realm: 'party', realmRank: 1},
        ]),
    );
    t.same(records, [
        {
            table: 'sport.athlete',
            realm: 'sport',
            target: 'party.person',
            targetRealm: 'party',
        },
    ]);
    t.end();
});

t.test('an earlier target, a later same-realm target and an unclaimed target are silent', async t => {
    const records = misorderedForeignKeys(
        resolved([
            {table: 'a.one', realm: 'a', realmRank: 1, foreign: 'b.one.oneId'},
            {table: 'a.two', realm: 'a', realmRank: 1, foreign: 'a.three.threeId'},
            {table: 'a.three', realm: 'a', realmRank: 1},
            {table: 'b.one', realm: 'b', realmRank: 0},
            {table: 'a.free', realm: 'a', realmRank: 1, foreign: 'extra.one.oneId'},
            {table: 'extra.one', realmRank: Infinity},
        ]),
    );
    t.same(records, [], 'only a target in a later realm is a misorder');
    t.end();
});

t.test('a reference object is read as well as a string', async t => {
    const records = misorderedForeignKeys(
        resolved([
            {
                table: 'sport.athlete',
                realm: 'sport',
                realmRank: 0,
                foreign: 'party.person.personId',
            },
            {table: 'party.person', realm: 'party', realmRank: 1},
        ]).map(entry =>
            entry.table === 'sport.athlete'
                ? {
                      ...entry,
                      definition: {
                          type: 'object',
                          properties: {},
                          constraints: {
                              foreign: {
                                  fk: {
                                      references: 'party.person.personId',
                                      onDelete: 'CASCADE',
                                  },
                              },
                          },
                      } as unknown as TObject,
                  }
                : entry,
        ),
    );
    t.equal(records.length, 1, 'the object form is a foreign key too');
    t.equal(records[0].target, 'party.person');
    t.end();
});

t.test('a spec object declares its order, and a missing declaration is zero', async t => {
    const ordered = orderSchemaTables(
        {
            'a.spec': {order: 361},
            'a.plain': undefined as unknown as number,
            'a.zero': {definition: {type: 'object', properties: {}} as TObject},
        },
        contributions([['a.db', {'a.spec': 361, 'a.plain': 1, 'a.zero': 2}]]),
    );
    t.same(keys(ordered), ['a.plain', 'a.zero', 'a.spec'], 'a spec carries its own number');
    t.end();
});

t.test('an absent map or contribution list is empty, not an error', async t => {
    t.same(orderSchemaTables(undefined, undefined), [], 'nothing declared, nothing ordered');
    t.end();
});
