import assert from 'node:assert';
import {test} from 'tap';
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

test('generated add/edit/get validation uses table schemas for a verified related detail', t => {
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
    t.end();
});

test('generated aggregate result keeps derived and projection keys open', t => {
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
    t.end();
});

test('legacy inline details keep their optional sibling arrays', t => {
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
    t.end();
});

test('a related detail with a mismatched foreign key falls back to the existing validation', t => {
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
    t.end();
});

test('find accepts list params and either result shape', t => {
    const validations = validation(
        [{subject: 'sport', object: 'athlete', public: true}],
        schemas,
    );
    const find = validations['sport.athlete.find']() as unknown as ISchemaPair;
    assert.ok(
        check(find.params, {
            paging: {pageNumber: 1, pageSize: 20, count: true},
            orderBy: [{field: 'athleteStatus', dir: 'DESC'}],
            filterBy: {athleteStatus: 'active', careerStartDate: null},
            search: 'multi',
            select: 'athleteId, athleteStatus',
            labels: ['personName'],
            extra: 'kept for existing callers',
        }),
        'find params accept list options and extra keys',
    );
    assert.ok(!check(find.params, {paging: {pageNumber: 'first'}}), 'bad paging fails');
    assert.ok(
        check(find.result, [{athleteId: 'a1', athleteStatus: 'active', derivedName: 'x'}]),
        'bare page array passes with derived fields',
    );
    assert.ok(
        check(find.result, {
            items: [{athleteId: 'a1', athleteStatus: 'active'}],
            pagination: {recordsTotal: 1},
            extra: true,
        }),
        'paged result passes',
    );
    assert.ok(!check(find.result, {items: [{bad: 1}], pagination: {recordsTotal: 'one'}}));
    t.end();
});

test('get returns an open envelope with table fields and related detail arrays', t => {
    const validations = validation([athleteModel()], schemas);
    const get = validations['sport.athlete.get']() as unknown as ISchemaPair;
    assert.ok(
        check(get.result, {
            athlete: {athleteId: 'a1', athleteStatus: 'active', derivedLabel: 'extra'},
            participation: [
                {participationId: 'p1', editionId: 'e1', athleteId: 'a1', sportId: 's1',
                 participationFormat: 'individual', participationStatus: 'planned'},
            ],
            joinedField: 'kept',
        }),
        'get envelope keeps derived and joined fields open',
    );
    assert.ok(
        check(get.result, {
            athlete: {athleteId: 'a1', athleteStatus: 'active'},
            participation: [{participationId: 'p1', sportId: 7}],
        }) === false,
        'detail rows still validate their table columns',
    );
    t.end();
});

test('edit keeps nullable columns nullable while requiring the key', t => {
    const nullableTable = Type.Object(
        {
            noteId: Type.String(),
            noteTitle: Type.String(),
            noteBody: Type.Optional(Type.Union([Type.Null(), Type.String()])),
        },
        {constraints: {primaryKey: 'noteId'}},
    );
    const validations = validation(
        [{subject: 'note', object: 'note', public: true}],
        {note: {note: nullableTable}},
    );
    const edit = validations['note.note.edit']() as unknown as ISchemaPair;
    assert.ok(
        check(edit.params, {note: {noteId: 'n1', noteTitle: 'Title', noteBody: null}}),
        'edit accepts a null nullable column',
    );
    assert.ok(
        !check(edit.params, {note: {noteTitle: 'Title', noteBody: null}}),
        'edit requires the key without null',
    );
    assert.ok(
        check(edit.result, {note: {noteId: 'n1', noteTitle: 'Title', computed: true}}),
        'single-table edit result is an open envelope',
    );
    t.end();
});

test('remove, scan, report and dropdown carry typed params and results', t => {
    const validations = validation(
        [{subject: 'sport', object: 'athlete', public: true}],
        schemas,
    );
    const remove = validations['sport.athlete.remove']() as unknown as ISchemaPair;
    assert.ok(check(remove.params, {athleteId: 'a1', cascade: true, cascadeResource: false}));
    assert.ok(!check(remove.params, {athleteId: 'a1', cascade: 'yes'}), 'cascade is boolean');
    assert.ok(!check(remove.params, {}), 'remove requires the key');
    assert.ok(check(remove.result, 1), 'remove returns the deleted-row count');
    assert.ok(!check(remove.result, {success: true}), 'generic remove is not an object');

    const scan = validations['sport.athlete.scan']() as unknown as ISchemaPair;
    assert.ok(check(scan.params, {athleteId: 'a1'}));
    assert.ok(
        check(scan.result, {
            dependants: [{table: 'sport_participation', column: 'athleteId', count: 2, label: 'Participation'}],
            total: 2,
        }),
    );
    assert.ok(!check(scan.result, {dependants: [{count: 'two'}], total: 2}));

    const report = validations['sport.athlete.report']() as unknown as ISchemaPair;
    assert.ok(check(report.params, {paging: {pageNumber: 1, pageSize: 25}, search: 'multi'}));
    assert.ok(
        check(report.result, {
            items: [{athleteId: 'a1', athleteStatus: 'active', extra: true}],
            pagination: {recordsTotal: 1},
        }),
    );
    assert.ok(!check(report.result, [{athleteId: 'a1'}]), 'report is always the page envelope');

    const dropdown = validations['sport.dropdown.list']() as unknown as ISchemaPair;
    assert.ok(check(dropdown.params, {}));
    assert.ok(
        check(dropdown.result, {
            'sport.athlete': [{value: 'a1', label: 'Multi'}],
        }),
    );
    assert.ok(
        check(dropdown.result, {'sport.athlete': [{value: 7, label: 'Multi'}]}),
        'numeric dropdown values stay numbers',
    );
    assert.ok(!check(dropdown.result, {'sport.athlete': [{value: 'a1', label: 3}]}));
    t.end();
});

test('a model without a collected table schema keeps the permissive fallback', t => {
    const validations = validation(
        [{subject: 'sport', object: 'orphan', public: true, keyField: 'orphanId'}],
        schemas,
    );
    for (const method of ['find', 'get', 'add', 'edit', 'remove', 'report', 'scan']) {
        const entry = validations[`sport.orphan.${method}`]() as unknown as ISchemaPair;
        assert.equal(
            (entry.result as {type?: unknown}).type,
            undefined,
            `${method} result stays permissive`,
        );
        const params = method === 'add' || method === 'edit' ? {orphan: {anything: true}} : {anything: true};
        assert.ok(check(entry.params, params), `${method} params stay permissive`);
        assert.ok(check(entry.result, {anything: true}), `${method} result passes anything`);
    }
    t.end();
});
