import type {
    IModelDetailResolved,
    IModelSpec,
    IObjectSchema,
    ValidationFn,
} from '@feasibleone/blong';
import {Type, type TObject, type TSchema} from 'typebox';
import {withDefaults} from './defaults.ts';
import {
    detailTablesOf,
    envelopeOf,
    foreignTarget,
    keyFieldOf,
    keyParamsOf,
    listParamsOf,
    jsonSafeSchema,
    nonNullBranch,
    objectOf,
    openRow,
    readParamsOf,
    requestRowOf,
    requiredOf,
    tableOf,
    type IEnvelopeDetail,
    type ITableSchema,
} from './schema.ts';

interface IVerifiedDetail {
    detail: IModelDetailResolved;
    table: ITableSchema;
}

function verifyDetail(
    model: ReturnType<typeof withDefaults>,
    detail: IModelDetailResolved,
    schemas: IObjectSchema | undefined,
    keyField: string,
): IVerifiedDetail | undefined {
    if (!detail.modelReference) return undefined;
    const table = tableOf(schemas, detail.subject, detail.relatedObject);
    if (!table) return undefined;
    if (!(detail.keyField in (table.properties ?? {}))) return undefined;
    const expected = `${model.subject}.${model.object}.${keyField}`;
    if (foreignTarget(table, detail.foreignKey) !== expected) return undefined;
    return {detail, table};
}

function relatedEnvelope({detail, table}: IVerifiedDetail): TObject {
    const properties = Object.fromEntries(
        Object.entries((table.properties ?? {}) as Record<string, TSchema>).map(([name, schema]) => [
            name,
            jsonSafeSchema(schema, name),
        ]),
    );
    const required = requiredOf(table);
    const keyProperty = nonNullBranch(properties[detail.keyField]);

    const addedProperties = {...properties};
    delete addedProperties[detail.keyField];
    delete addedProperties[detail.foreignKey];
    const added = objectOf(
        addedProperties,
        required.filter(field => field !== detail.keyField && field !== detail.foreignKey),
        true,
    );

    const editedProperties = {...properties, [detail.keyField]: keyProperty};
    delete editedProperties[detail.foreignKey];
    const editedRequired = required.filter(field => field !== detail.foreignKey);
    if (!editedRequired.includes(detail.keyField)) editedRequired.push(detail.keyField);
    const edited = objectOf(editedProperties, editedRequired, true);

    const deleted = Type.Array(keyProperty);
    return Type.Object(
        {
            added: Type.Optional(Type.Array(added)),
            edited: Type.Optional(Type.Array(edited)),
            deleted: Type.Optional(deleted),
        },
        {additionalProperties: false},
    );
}

function pageResult(table: TObject): TObject {
    return Type.Object(
        {
            items: Type.Array(openRow(table)),
            pagination: Type.Object(
                {recordsTotal: Type.Number()},
                {additionalProperties: true},
            ),
        },
        {additionalProperties: true},
    );
}

function findResult(table: TObject): TSchema {
    return Type.Union([Type.Array(openRow(table)), pageResult(table)]);
}

function scanResult(): TObject {
    return Type.Object(
        {
            dependants: Type.Array(
                Type.Object(
                    {
                        table: Type.String(),
                        column: Type.String(),
                        count: Type.Number(),
                        label: Type.String(),
                    },
                    {additionalProperties: true},
                ),
            ),
            total: Type.Number(),
        },
        {additionalProperties: true},
    );
}

function dropdownResult(): TSchema {
    return Type.Record(
        Type.String(),
        Type.Array(
            Type.Object(
                {value: Type.Union([Type.String(), Type.Number()]), label: Type.String()},
                {additionalProperties: true},
            ),
        ),
    );
}

/**
 * Build gateway validation for models with verified related details (`@@D-1334`) and the
 * add/edit/get key and envelope rules (`@@D-1335`). Table schemas are the source of the
 * generated CRUD shapes (`@@D-1465` `@@D-1466`).
 */
export function validation(models: IModelSpec[], schemas?: IObjectSchema): Record<string, ValidationFn> {
    const validations: Record<string, ValidationFn> = {};
    for (const rawModel of models) {
        const model = withDefaults(rawModel);
        const {subject, object} = model;
        const mainTable = tableOf(schemas, subject, object);
        const keyField = keyFieldOf(mainTable, model.keyField, object);
        const details = model.details ?? [];
        const verified = details
            .map(detail => verifyDetail(model, detail, schemas, keyField))
            .filter((entry): entry is IVerifiedDetail => entry !== undefined);

        const legacyDetailProps = () =>
            Object.fromEntries(
                details
                    .filter(detail => !verified.some(entry => entry.detail === detail))
                    .map(detail => [
                        detail.object,
                        Type.Optional(
                            // Legacy inline detail has no table to type it from (`@@D-1465`).
                            model.schema?.properties?.[detail.object] ?? Type.Unknown(),
                        ),
                    ]),
            );
        const addEditParams = (mode: 'add' | 'edit') => {
            if (!mainTable) {
                // A model whose table schema was not collected keeps the permissive
                // fallback; no required list is fabricated (`@@D-1465`).
                return Type.Object({
                    [object]: model.schema?.properties?.[object] ?? Type.Unknown(),
                    ...legacyDetailProps(),
                });
            }
            return Type.Object({
                [object]: requestRowOf(mainTable, keyField, mode),
                ...legacyDetailProps(),
                ...Object.fromEntries(
                    verified.map(entry => [
                        entry.detail.relatedObject,
                        Type.Optional(relatedEnvelope(entry)),
                    ]),
                ),
            });
        };

        const resultDetails = (): IEnvelopeDetail[] => {
            const entries: IEnvelopeDetail[] = verified.map(({detail, table}) => ({
                object: detail.relatedObject,
                table,
                required: true,
            }));
            for (const reference of detailTablesOf(schemas, subject, object, keyField)) {
                if (entries.some(entry => entry.object === reference.object)) continue;
                entries.push({object: reference.object, table: reference.table});
            }
            return entries;
        };

        const result = (): TSchema =>
            mainTable ? envelopeOf(object, openRow(mainTable), resultDetails()) : Type.Unknown();

        Object.assign(validations, {
            [`${subject}.${object}.find`]: () => ({
                params: mainTable ? listParamsOf(mainTable) : Type.Unknown(),
                result: mainTable ? findResult(mainTable) : Type.Unknown(),
                description: `Find ${object} with optional paging`,
            }),
            [`${subject}.${object}.get`]: () => ({
                params: mainTable ? readParamsOf(mainTable, keyField) : Type.Unknown(),
                result: result(),
                description: `Get ${object} by key`,
            }),
            [`${subject}.${object}.report`]: () => ({
                params: mainTable ? listParamsOf(mainTable) : Type.Unknown(),
                result: mainTable ? pageResult(mainTable) : Type.Unknown(),
                description: `Get report data for ${object} with optional paging`,
            }),
            [`${subject}.${object}.edit`]: () => ({
                params: addEditParams('edit'),
                result: result(),
                description: `Edit ${object} by key`,
            }),
            [`${subject}.${object}.add`]: () => ({
                params: addEditParams('add'),
                result: result(),
                description: `Add new ${object}`,
            }),
            [`${subject}.${object}.remove`]: () => ({
                params: mainTable
                    ? keyParamsOf(mainTable, keyField, {
                          cascade: Type.Optional(Type.Boolean()),
                          cascadeResource: Type.Optional(Type.Boolean()),
                      })
                    : Type.Unknown(),
                result: mainTable ? Type.Number() : Type.Unknown(),
                description: `Remove ${object} by key`,
            }),
            /**
             * The question a delete asks first: which records still refer to this
             * one, counted per kind. It is a route of its own so the browse page can
             * ask it without a realm handler, and it is authorized by the `remove`
             * action — whoever may delete the record may learn what a delete would
             * take with it, so no capability has to be seeded for it. `@@D-784`
             */
            [`${subject}.${object}.scan`]: () => ({
                params: mainTable ? keyParamsOf(mainTable, keyField) : Type.Unknown(),
                result: mainTable ? scanResult() : Type.Unknown(),
                description: `Count the records that refer to one ${object}`,
                authorizeAs: `${subject}.${object}.remove`,
            }),
            [`${subject}.dropdown.list`]: () => ({
                params: Type.Object({}),
                result: dropdownResult(),
                description: `Get dropdown options for all objects in ${subject}`,
            }),
        });
    }
    return validations;
}
