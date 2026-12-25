import assert from 'node:assert';
import {test} from 'tap';
import {Type, type TSchema} from 'typebox';
import {Value} from 'typebox/value';
import {
    envelopeOf,
    keyFieldOf,
    keyParamsOf,
    listParamsOf,
    openRow,
    readParamsOf,
    requestRowOf,
} from './schema.ts';

const check = (schema: TSchema, value: unknown) => Value.Check(schema, value);

const athleteTable = Type.Object(
    {
        athleteId: Type.String({format: 'uid'}),
        athleteStatus: Type.String({maxLength: 20}),
        careerStartDate: Type.Union([Type.Null(), Type.String({format: 'date-time'})]),
        nickname: Type.Optional(Type.Union([Type.Null(), Type.String({maxLength: 50})])),
    },
    {required: ['athleteId', 'athleteStatus', 'careerStartDate']},
);

test('openRow keeps nullable columns and leaves results open', t => {
    const row = openRow(athleteTable);
    assert.equal((row as {additionalProperties?: boolean}).additionalProperties, true);
    assert.deepEqual(row.required, ['athleteId', 'athleteStatus', 'careerStartDate']);
    assert.ok(check(row, {athleteId: 'a1', athleteStatus: 'active', careerStartDate: null}));
    assert.ok(
        check(row, {
            athleteId: 'a1',
            athleteStatus: 'active',
            careerStartDate: null,
            derivedName: 'Joined',
        }),
        'extra joined fields pass',
    );
    assert.ok(
        !check(row, {athleteId: 'a1', athleteStatus: 'active', careerStartDate: 7}),
        'typed column still rejects a wrong value',
    );
    t.end();
});

test('keyFieldOf prefers the declared primary key over the model key fallback', t => {
    const table = Type.Object(
        {memberCode: Type.String(), memberName: Type.String()},
        {constraints: {primaryKey: 'memberCode'}} as never,
    );
    assert.equal(keyFieldOf(table as never, 'memberId', 'member'), 'memberCode');
    assert.equal(keyFieldOf(undefined, 'memberKey', 'member'), 'memberKey');
    assert.equal(keyFieldOf(undefined, undefined, 'member'), 'memberId');
    t.end();
});

test('keyParamsOf uses a custom primary key and falls back when the property is absent', t => {
    const table = Type.Object(
        {memberCode: Type.Union([Type.Null(), Type.String()])},
        {constraints: {primaryKey: 'memberCode'}} as never,
    );
    const params = keyParamsOf(table as never, 'ignoredKey');
    assert.ok(check(params, {memberCode: 'M-1'}));
    assert.ok(!check(params, {memberCode: null}), 'nullable key branch is rejected for a key param');
    assert.ok(!check(params, {}), 'key is required');
    assert.ok(check(params, {memberCode: 'M-1', extra: true}), 'extra params pass');

    const missing = keyParamsOf(Type.Object({name: Type.String()}) as never, 'recordId');
    assert.ok(check(missing, {recordId: 'r1'}));
    assert.ok(!check(missing, {recordId: 1}), 'missing key property falls back to a string');
    t.end();
});

test('listParamsOf carries paging, ordering, filtering, search, select and labels', t => {
    const params = listParamsOf(athleteTable);
    assert.ok(
        check(params, {
            paging: {pageNumber: 1, pageSize: 25, count: true},
            orderBy: [{field: 'athleteStatus', dir: 'ASC'}],
            filterBy: {athleteStatus: 'active', careerStartDate: null},
            search: 'multi',
            select: ['athleteId', 'athleteStatus'],
            labels: ['personName'],
            extra: true,
        }),
    );
    assert.ok(
        check(params, {orderBy: 'athleteStatus desc'}),
        'a single order string passes',
    );
    assert.ok(
        !check(params, {paging: {pageNumber: 'one'}}),
        'wrong paging type fails',
    );
    assert.ok(
        !check(params, {filterBy: {careerStartDate: 7}}),
        'filterBy keeps the column type',
    );
    t.end();
});

test('readParamsOf adds select and labels to the key params', t => {
    const params = readParamsOf(athleteTable, 'athleteId');
    assert.ok(
        check(params, {
            athleteId: 'a1',
            select: 'athleteId, athleteStatus',
            labels: ['personName'],
        }),
    );
    assert.ok(!check(params, {}), 'key is required');
    t.end();
});

test('requestRowOf omits the key on add and requires it on edit without losing nullability', t => {
    const add = requestRowOf(athleteTable, 'athleteId', 'add');
    const addProps = (add.properties ?? {}) as Record<string, unknown>;
    assert.ok(!('athleteId' in addProps), 'add omits the key');
    assert.ok(
        check(add, {
            athleteStatus: 'active',
            careerStartDate: null,
            nickname: null,
            extra: 'allowed',
        }),
    );
    assert.ok(
        !check(add, {athleteStatus: 'active'}),
        'required table columns stay required',
    );

    const edit = requestRowOf(athleteTable, 'athleteId', 'edit');
    assert.ok(edit.required?.includes('athleteId'));
    assert.ok(
        check(edit, {
            athleteId: 'a1',
            athleteStatus: 'active',
            careerStartDate: null,
            nickname: null,
        }),
        'nullable columns stay nullable on edit',
    );
    assert.ok(
        !check(edit, {
            athleteId: null,
            athleteStatus: 'active',
            careerStartDate: null,
        }),
        'edit key rejects null',
    );
    t.end();
});

test('envelopeOf keeps the main row under the object key and opens the result', t => {
    const detailTable = Type.Object({
        participationId: Type.String(),
        athleteId: Type.String(),
    });
    const result = envelopeOf('athlete', openRow(athleteTable), [
        {object: 'participation', table: detailTable, required: true},
    ]);
    assert.equal((result as {additionalProperties?: boolean}).additionalProperties, true);
    assert.deepEqual(result.required, ['athlete', 'participation']);
    assert.ok(
        check(result, {
            athlete: {athleteId: 'a1', athleteStatus: 'active', careerStartDate: null},
            participation: [{participationId: 'p1', athleteId: 'a1', extra: 1}],
            derived: true,
        }),
    );
    assert.ok(
        !check(result, {
            athlete: {athleteId: 'a1', athleteStatus: 'active', careerStartDate: null},
        }),
        'a required detail array is required',
    );
    t.end();
});

test('table row schemas strip SQL default markers so Decode cannot inject them', t => {
    const table = Type.Object({
        id: Type.Optional(Type.Union([Type.Null(), Type.String({default: 'uuid'})])),
        externalJSON: Type.Optional(Type.Union([Type.Null(), Type.String()])),
    });
    const row = openRow(table);
    const properties = row.properties as Record<
        string,
        {default?: unknown; anyOf?: Array<{default?: unknown}>}
    >;
    assert.equal(properties.id?.default, undefined);
    assert.equal(properties.id?.anyOf?.[1]?.default, undefined);
    assert.ok(
        check(row, {id: '1', externalJSON: {stored: true}}),
        '*JSON columns accept parsed objects',
    );
    const params = listParamsOf(table);
    const filterBy = params.properties?.filterBy as {
        properties?: Record<string, {default?: unknown; anyOf?: Array<{default?: unknown}>}>;
    };
    assert.equal(filterBy?.properties?.id?.default, undefined);
    assert.equal(filterBy?.properties?.id?.anyOf?.[1]?.default, undefined);
    t.end();
});
