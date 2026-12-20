import type {
    IModelDetailResolved,
    IModelSpec,
    IObjectSchema,
    ValidationFn,
} from '@feasibleone/blong';
import {Type, type TObject, type TSchema} from 'typebox';
import {withDefaults} from './defaults.ts';

interface ITableSchema extends TObject {
    constraints?: {
        foreign?: Record<string, string | {references?: string}>;
    };
}

interface IVerifiedDetail {
    detail: IModelDetailResolved;
    table: ITableSchema;
}

function tableOf(
    schemas: IObjectSchema | undefined,
    subject: string,
    object: string,
): ITableSchema | undefined {
    const table = schemas?.[subject]?.[object] as unknown as ITableSchema | undefined;
    return table && typeof table === 'object' && table.properties ? table : undefined;
}

function foreignTarget(table: ITableSchema, foreignKey: string): string | undefined {
    const foreign = table.constraints?.foreign?.[foreignKey];
    if (typeof foreign === 'string') return foreign;
    if (foreign && typeof foreign === 'object' && typeof foreign.references === 'string') {
        return foreign.references;
    }
    return undefined;
}

function requiredOf(table: TObject): string[] {
    return Array.isArray(table.required) ? [...table.required] : [];
}

/** The branch of a nullable property that rejects null. */
function nonNullBranch(schema: TSchema | undefined): TSchema {
    if (!schema) return Type.String();
    const anyOf = (schema as {anyOf?: TSchema[]}).anyOf;
    if (Array.isArray(anyOf)) {
        const branches = anyOf.filter(branch => (branch as {type?: string})?.type !== 'null');
        if (branches.length === 1) return branches[0]!;
        if (branches.length > 1) return Type.Union(branches);
    }
    return schema;
}

function objectOf(
    properties: Record<string, TSchema>,
    required: string[],
    additionalProperties: boolean,
): TObject {
    return Type.Object(
        {...properties},
        {required, additionalProperties},
    );
}

function verifyDetail(
    model: ReturnType<typeof withDefaults>,
    detail: IModelDetailResolved,
    schemas: IObjectSchema | undefined,
): IVerifiedDetail | undefined {
    if (!detail.modelReference) return undefined;
    const table = tableOf(schemas, detail.subject, detail.relatedObject);
    if (!table) return undefined;
    if (!(detail.keyField in (table.properties ?? {}))) return undefined;
    const expected = `${model.subject}.${model.object}.${model.keyField}`;
    if (foreignTarget(table, detail.foreignKey) !== expected) return undefined;
    return {detail, table};
}

function mainRequest(table: TObject, keyField: string, mode: 'add' | 'edit'): TObject {
    const properties = {...(table.properties ?? {})} as Record<string, TSchema>;
    const required = requiredOf(table).filter(field => field !== keyField);
    if (mode === 'add') {
        delete properties[keyField];
    } else {
        if (!(keyField in properties)) properties[keyField] = Type.String();
        properties[keyField] = nonNullBranch(properties[keyField]);
        if (!required.includes(keyField)) required.push(keyField);
    }
    return objectOf(properties, required, true);
}

function getParams(table: TObject, keyField: string): TObject {
    const keySchema = nonNullBranch((table.properties ?? {})[keyField] as TSchema | undefined);
    return Type.Object({[keyField]: keySchema}, {required: [keyField], additionalProperties: true});
}

function relatedEnvelope({detail, table}: IVerifiedDetail): TObject {
    const properties = (table.properties ?? {}) as Record<string, TSchema>;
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

function aggregateResult(
    object: string,
    mainTable: TObject,
    verified: IVerifiedDetail[],
): TObject {
    const properties: Record<string, TSchema> = {
        [object]: objectOf(
            (mainTable.properties ?? {}) as Record<string, TSchema>,
            requiredOf(mainTable),
            true,
        ),
    };
    for (const {detail, table} of verified) {
        properties[detail.relatedObject] = Type.Array(
            objectOf(
                (table.properties ?? {}) as Record<string, TSchema>,
                requiredOf(table),
                true,
            ),
        );
    }
    return Type.Object(properties, {
        required: [object, ...verified.map(({detail}) => detail.relatedObject)],
        additionalProperties: true,
    });
}

/**
 * Build gateway validation for models with verified related details (`@@D-1334`) and the
 * add/edit/get key and envelope rules (`@@D-1335`).
 */
export function validation(models: IModelSpec[], schemas?: IObjectSchema): Record<string, ValidationFn> {
    const validations: Record<string, ValidationFn> = {};
    for (const rawModel of models) {
        const model = withDefaults(rawModel);
        const {subject, object, keyField} = model;
        const mainTable = tableOf(schemas, subject, object);
        const details = model.details ?? [];
        const verified = details
            .map(detail => verifyDetail(model, detail, schemas))
            .filter((entry): entry is IVerifiedDetail => entry !== undefined);
        const multiCrud = Boolean(mainTable && verified.length > 0);

        const legacyDetailProps = () =>
            Object.fromEntries(
                details
                    .filter(detail => !verified.some(entry => entry.detail === detail))
                    .map(detail => [
                        detail.object,
                        Type.Optional(
                            model.schema?.properties?.[detail.object] ?? Type.Unknown(),
                        ),
                    ]),
            );
        const crudParams = () =>
            Type.Object({
                [object]: model.schema?.properties?.[object] ?? Type.Unknown(),
                ...legacyDetailProps(),
            });

        const addEditParams = (mode: 'add' | 'edit') => {
            if (!multiCrud) return crudParams();
            return Type.Object({
                [object]: mainRequest(mainTable!, keyField, mode),
                ...legacyDetailProps(),
                ...Object.fromEntries(
                    verified.map(entry => [
                        entry.detail.relatedObject,
                        Type.Optional(relatedEnvelope(entry)),
                    ]),
                ),
            });
        };

        const result = () =>
            multiCrud
                ? aggregateResult(object, mainTable!, verified)
                : Type.Awaited(Type.Unknown());

        Object.assign(validations, {
            [`${subject}.${object}.find`]: () => ({
                params: Type.Unknown(),
                result: Type.Awaited(Type.Unknown()),
                description: `Find ${object} with optional paging`,
            }),
            [`${subject}.${object}.get`]: () => ({
                params: multiCrud ? getParams(mainTable!, keyField) : Type.Unknown(),
                result: result(),
                description: `Get ${object} by key`,
            }),
            [`${subject}.${object}.report`]: () => ({
                params: Type.Unknown(),
                result: Type.Awaited(Type.Unknown()),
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
                params: Type.Unknown(),
                result: Type.Awaited(Type.Unknown()),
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
                params: Type.Unknown(),
                result: Type.Awaited(Type.Unknown()),
                description: `Count the records that refer to one ${object}`,
                authorizeAs: `${subject}.${object}.remove`,
            }),
            [`${subject}.dropdown.list`]: () => ({
                params: Type.Unknown(),
                result: Type.Awaited(Type.Unknown()),
                description: `Get dropdown options for all objects in ${subject}`,
            }),
        });
    }
    return validations;
}
