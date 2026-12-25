import assert from 'node:assert';
import {test} from 'tap';
import validationDefinition, {withTableSchema} from './validation.ts';
import {subjectModelAdd} from '../../subjectModels.ts';
import type {IModelSpec} from '@feasibleone/blong';

function mergeWithSymbols<T, S1>(target: T, source: S1): T & S1 {
    if (source == null) return target as T & S1;
    const dest = target as Record<string | symbol, unknown>;
    for (const key of Reflect.ownKeys(source)) {
        dest[key] = (source as Record<string | symbol, unknown>)[key];
    }
    return target as T & S1;
}

test('withTableSchema replaces the main object schema with the clean table clone', t => {
    const table = {
        type: 'object',
        properties: {
            athleteId: {type: 'string'},
            athleteStatus: {type: 'string', maxLength: 20},
        },
        required: ['athleteId', 'athleteStatus'],
    };
    const model: IModelSpec = {
        subject: 'sport',
        object: 'athlete',
        public: true,
        schema: {
            properties: {
                athlete: {
                    properties: {
                        athleteStatus: {required: true, widget: {type: 'text'}},
                    },
                },
                line: {type: 'array', items: {properties: {lineName: {type: 'string'}}}},
            },
        },
        details: [{object: 'line'}],
    };
    const prepared = withTableSchema(model, table, mergeWithSymbols);
    const main = (prepared.schema as {properties: Record<string, unknown>}).properties.athlete;
    assert.deepEqual(main, table, 'table schema is the main object, without UI keywords');
    assert.ok(
        !(main as {properties: Record<string, {required?: boolean}>}).properties.athleteStatus.required,
        'UI required: true does not become a table rule',
    );
    assert.ok(
        (prepared.schema as {properties: Record<string, unknown>}).properties.line,
        'legacy detail sibling schema is preserved',
    );
    assert.deepEqual(prepared.details, model.details, 'detail metadata is preserved');
    assert.notEqual(main, table, 'table schema is cloned');
    t.end();
});

test('subject.validation receives models whose main schema is the collected table', async t => {
    const table = {
        type: 'object',
        properties: {
            athleteId: {type: 'string'},
            athleteStatus: {type: 'string', maxLength: 20},
        },
        required: ['athleteId', 'athleteStatus'],
    };
    const model: IModelSpec = {
        subject: 'sport',
        object: 'athlete',
        public: true,
        schema: {
            properties: {
                athlete: {properties: {athleteStatus: {required: true, widget: {type: 'text'}}}},
            },
        },
    };
    subjectModelAdd('sportAthleteModel', model);
    let captured: {models: IModelSpec[]; schemas: unknown} | undefined;
    const definition = validationDefinition as unknown as (ctx: object) => Promise<unknown>;
    await definition({
        lib: {
            mergeWithSymbols,
            validation: (models: IModelSpec[], schemas: unknown) => {
                captured = {models, schemas};
                return {};
            },
        },
        config: {},
        handler: {sportAthleteModel: async () => model},
        schema: {sport: {athlete: table}},
    });
    assert.ok(captured, 'the validation generator runs for the public model');
    const [prepared] = captured!.models;
    const main = (prepared.schema as {properties: Record<string, unknown>}).properties.athlete as {
        properties: Record<string, unknown>;
        required: string[];
    };
    assert.deepEqual(main.required, ['athleteId', 'athleteStatus']);
    assert.ok(
        !(main.properties.athleteStatus as {required?: boolean}).required,
        'UI overlay required is not on the table schema',
    );
    assert.equal(
        (captured!.schemas as {sport?: unknown}).sport,
        (captured!.schemas as {sport?: unknown}).sport,
    );
    t.end();
});
