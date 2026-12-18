import assert from 'node:assert';
import {test} from 'node:test';
import {Type, type TSchema} from 'typebox';
import {Value} from 'typebox/value';
import {validation} from './validation.ts';

const athleteTable = Type.Object(
    {
        athleteId: Type.String({format: 'uid'}),
        athleteStatus: Type.String({maxLength: 20}),
        careerStartDate: Type.Optional(
            Type.Union([Type.Null(), Type.String({format: 'date-time'})]),
        ),
    },
    {constraints: {foreign: {athleteId: 'party.person.personId'}}},
);

const participationTable = Type.Object(
    {
        participationId: Type.Optional(
            Type.Union([Type.Null(), Type.String({default: 'ulid'})]),
        ),
        editionId: Type.String({format: 'uid'}),
        athleteId: Type.String({format: 'uid'}),
        sportId: Type.String({format: 'uid'}),
        participationFormat: Type.String({maxLength: 20}),
        participationStatus: Type.String({maxLength: 20}),
        teamName: Type.Optional(Type.Union([Type.Null(), Type.String({maxLength: 100})])),
    },
    {constraints: {foreign: {athleteId: 'sport.athlete.athleteId'}}},
);

const schemas = {sport: {athlete: athleteTable, participation: participationTable}};

function athleteModel() {
    return {
        subject: 'sport',
        object: 'athlete',
        public: true,
        schema: {
            properties: {
                athlete: {properties: {firstName: {title: 'First Name'}}},
            },
        },
        details: [{object: 'participation', foreignKey: 'athleteId'}],
    };
}

interface ISchemaPair {
    params: TSchema;
    result: TSchema;
}

const check = (schema: TSchema, value: unknown) => Value.Check(schema, value);

const validParticipationRow = {
    editionId: 'edition-id',
    sportId: 'sport-id',
    participationFormat: 'individual',
    participationStatus: 'planned',
};

test('generated add/edit/get validation uses table schemas for a verified related detail', () => {
    const validations = validation([athleteModel()], schemas);

    const add = validations['sport.athlete.add']() as unknown as ISchemaPair;
    const addParams = add.params as unknown as {
        properties: Record<string, {type?: string}>;
        required?: string[];
    };
    assert.ok(addParams.properties.athlete, 'main object is validated');
    assert.equal(addParams.properties.participation?.type, 'object', 'related envelope expected');
    const athleteProps = (addParams.properties.athlete as unknown as {properties?: Record<string, unknown>})
        .properties!;
    assert.ok(!('athleteId' in athleteProps), 'add omits the main key');
    assert.ok('athleteStatus' in athleteProps, 'main table columns are kept');
    assert.ok(
        check(add.params, {
            athlete: {firstName: 'Multi', athleteStatus: 'active'},
            participation: {added: [validParticipationRow]},
        }),
        'valid add envelope passes',
    );
    assert.ok(
        check(add.params, {
            athlete: {athleteStatus: 'active'},
            participation: {added: [{...validParticipationRow, athleteId: 'forged'}]},
        }),
        'an added row with a forged FK still passes validation for the server to own',
    );
    assert.ok(
        !check(add.params, {
            athlete: {athleteStatus: 'active'},
            participation: {added: [{...validParticipationRow, sportId: 7}]},
        }),
        'an added row with a wrongly typed required column fails',
    );
    assert.ok(
        !check(add.params, {
            athlete: {athleteStatus: 'active'},
            participation: {added: [{}]},
        }),
        'an added row missing required columns fails',
    );
    assert.ok(
        !check(add.params, {
            athlete: {athleteStatus: 'active'},
            participation: {added: 'not-an-array'},
        }),
        'a malformed added envelope fails',
    );
    assert.ok(
        !check(add.params, {
            athlete: {athleteStatus: 'active'},
            participation: {added: [validParticipationRow], unknown: []},
        }),
        'an unknown envelope key fails',
    );

    const edit = validations['sport.athlete.edit']() as unknown as ISchemaPair;
    assert.ok(
        !check(edit.params, {
            athlete: {athleteStatus: 'active'},
            participation: {edited: [{...validParticipationRow, participationId: 'p1'}]},
        }),
        'edit requires the main key',
    );
    assert.ok(
        check(edit.params, {
            athlete: {athleteId: 'athlete-id', athleteStatus: 'active'},
            participation: {
                added: [validParticipationRow],
                edited: [{...validParticipationRow, participationId: 'p1'}],
                deleted: ['p2'],
            },
        }),
        'valid edit envelope passes without a foreign key on edited rows',
    );
    assert.ok(
        !check(edit.params, {
            athlete: {athleteId: 'athlete-id', athleteStatus: 'active'},
            participation: {edited: [{...validParticipationRow}]},
        }),
        'an edited row requires its key',
    );

    const get = validations['sport.athlete.get']() as unknown as ISchemaPair;
    assert.ok(!check(get.params, {}), 'get requires the main key');
    assert.ok(
        check(get.params, {athleteId: 'athlete-id', extra: true}),
        'get accepts the main key and extra properties',
    );
});

test('generated aggregate result keeps derived and projection keys open', () => {
    const validations = validation([athleteModel()], schemas);
    const add = validations['sport.athlete.add']() as unknown as ISchemaPair;
    const result = add.result as unknown as {
        additionalProperties?: boolean;
        properties: Record<string, {properties?: Record<string, unknown>}>;
        required: string[];
    };
    assert.equal(result.additionalProperties, true, 'aggregate result is open');
    assert.deepEqual(result.required, ['athlete', 'participation']);
    assert.ok(
        result.properties.athlete.properties?.athleteStatus,
        'main object carries table schema fields',
    );
    assert.ok(
        (result.properties.participation as unknown as {items?: {properties?: Record<string, unknown>}})
            .items?.properties?.participationId,
        'related array carries table schema row fields',
    );
    assert.ok(
        check(add.result, {
            athlete: {athleteId: 'a1', athleteStatus: 'active', personName: 'Multi Crud'},
            participation: [
                {
                    participationId: 'p1',
                    editionId: 'edition-id',
                    athleteId: 'a1',
                    sportId: 'sport-id',
                    participationFormat: 'individual',
                    participationStatus: 'planned',
                    derivedLabel: 'extra',
                },
            ],
            campaigns: [],
        }),
        'aggregate result keeps derived and read-only projection keys',
    );
});

test('legacy inline details keep their optional sibling arrays', () => {
    const validations = validation(
        [
            {
                subject: 'invoice',
                object: 'invoice',
                public: true,
                schema: {
                    properties: {
                        invoice: {properties: {invoiceName: {title: 'Name'}}},
                        line: {items: {properties: {lineName: {type: 'string'}}}},
                    },
                },
                details: [{object: 'line'}],
            },
        ],
        {
            invoice: {
                invoice: Type.Object({invoiceId: Type.String(), invoiceName: Type.String()}),
                line: Type.Object({lineId: Type.String(), invoiceId: Type.String()}),
            },
        },
    );
    const add = validations['invoice.invoice.add']() as unknown as ISchemaPair;
    const params = add.params as unknown as {
        properties: Record<string, {type?: string}>;
    };
    assert.equal(params.properties.line?.type, 'array', 'legacy detail stays an array');
    assert.ok(
        check(add.params, {
            invoice: {invoiceName: 'Legacy'},
            line: [{lineName: 'Row'}],
        }),
        'legacy sibling array payload passes',
    );
});

test('a related detail with a mismatched foreign key falls back to the existing validation', () => {
    const badSchemas = {
        sport: {
            athlete: athleteTable,
            participation: Type.Object(
                {
                    participationId: Type.Optional(Type.String()),
                    athleteId: Type.String(),
                },
                {constraints: {foreign: {athleteId: 'sport.club.clubId'}}},
            ),
        },
    };
    const validations = validation([athleteModel()], badSchemas);
    const add = validations['sport.athlete.add']() as unknown as ISchemaPair;
    const params = add.params as unknown as {
        properties: Record<string, {type?: string}>;
    };
    assert.equal(
        params.properties.participation?.type,
        'array',
        'mismatched FK keeps the fallback detail array validation',
    );
});
