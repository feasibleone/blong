/**
 * Shared table-schema helpers for generated CRUD validation (`@@D-1465` `@@D-1468`).
 *
 * Pure TypeBox builders over the collected table schema: a result row stays open (`@@D-1466`)
 * so joined and derived fields survive serialisation, while request rows keep the table's
 * required and nullable rules.
 */
import type {
    IEnvelopeDetail,
    IObjectSchema,
    ISchemaDetailTable,
    ITableSchema,
} from '@feasibleone/blong';
import {Type, type TObject, type TSchema} from 'typebox';

export type {
    IEnvelopeDetail,
    IObjectSchema,
    ISchemaDetailTable,
    ITableSchema,
    TObject,
    TSchema,
};

export function isTableSchema(value: unknown): value is ITableSchema {
    return Boolean(value) && typeof value === 'object' && 'properties' in (value as object);
}

function cloneValue<T>(value: T): T {
    if (Array.isArray(value)) return value.map(cloneValue) as T;
    if (!value || typeof value !== 'object') return value;
    const out: Record<PropertyKey, unknown> = {};
    for (const key of Reflect.ownKeys(value)) {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (!descriptor) continue;
        if ('value' in descriptor) descriptor.value = cloneValue(descriptor.value);
        Object.defineProperty(out, key, descriptor);
    }
    return out as T;
}

const JSON_COLUMN = /JSON$/;

/**
 * Make a table schema safe for Fastify's JSON-Schema serializer and request decoding: bigint is
 * not a JSON type, `*JSON` columns are decoded objects/arrays at runtime, and schema `default`
 * values are SQL column markers rather than request defaults (TypeBox `Value.Decode` would
 * otherwise inject `'uuid'` / `'ulid'` / `'auto-increment'` into matching payloads).
 */
export function jsonSafeSchema<T extends TSchema>(schema: T, columnName?: string): T {
    if (columnName && JSON_COLUMN.test(columnName)) return Type.Any() as unknown as T;
    const cloned = cloneValue(schema) as Record<string, unknown>;
    const visit = (node: unknown): void => {
        if (Array.isArray(node)) {
            for (const entry of node) visit(entry);
            return;
        }
        if (!node || typeof node !== 'object') return;
        const record = node as Record<string, unknown>;
        delete record.default;
        if (record.type === 'bigint') {
            record.type = 'string';
            if (record.pattern === undefined) record.pattern = '^-?\\d+$';
        }
        for (const key of ['anyOf', 'oneOf', 'allOf', 'prefixItems', 'items']) {
            if (key in record) visit(record[key]);
        }
        if (record.properties && typeof record.properties === 'object') {
            for (const property of Object.values(record.properties as Record<string, unknown>)) {
                visit(property);
            }
        }
    };
    visit(cloned);
    return cloned as T;
}

export function tableOf(
    schemas: IObjectSchema | undefined,
    subject: string,
    object: string,
): ITableSchema | undefined {
    const table = schemas?.[subject]?.[object] as unknown as ITableSchema | undefined;
    return table && isTableSchema(table) ? table : undefined;
}

export function foreignTarget(table: TObject, foreignKey: string): string | undefined {
    const foreign = (table as ITableSchema).constraints?.foreign?.[foreignKey];
    if (typeof foreign === 'string') return foreign;
    if (foreign && typeof foreign === 'object' && typeof foreign.references === 'string') {
        return foreign.references;
    }
    return undefined;
}

export function requiredOf(table: TObject): string[] {
    return Array.isArray(table.required) ? [...table.required] : [];
}

/** The branch of a nullable property that rejects null. */
export function nonNullBranch(schema: TSchema | undefined): TSchema {
    if (!schema) return Type.String();
    const anyOf = (schema as {anyOf?: TSchema[]}).anyOf;
    if (Array.isArray(anyOf)) {
        const branches = anyOf.filter(branch => (branch as {type?: string})?.type !== 'null');
        if (branches.length === 1) return branches[0]!;
        if (branches.length > 1) return Type.Union(branches);
    }
    return schema;
}

/** Resolve the key field: the table primary key first, then the model key, then `${object}Id`. */
export function keyFieldOf(
    table: TObject | undefined,
    keyField?: string,
    object?: string,
): string {
    const primary = (table as ITableSchema | undefined)?.constraints?.primaryKey;
    if (typeof primary === 'string' && primary) return primary;
    if (primary && typeof primary === 'object' && primary.columns?.length === 1) {
        return primary.columns[0]!;
    }
    return keyField ?? `${object ?? 'record'}Id`;
}

export function objectOf(
    properties: Record<string, TSchema>,
    required: string[],
    additionalProperties?: boolean,
): TObject {
    return Type.Object(
        {...properties},
        additionalProperties === undefined
            ? {required}
            : {required, additionalProperties},
    );
}

/** A result row: the table's properties and required fields, open for derived columns. */
export function openRow(table: TObject): TObject {
    const properties = Object.fromEntries(
        Object.entries((table.properties ?? {}) as Record<string, TSchema>).map(([key, schema]) => [
            key,
            jsonSafeSchema(schema, key),
        ]),
    );
    return objectOf(properties, requiredOf(table), true);
}

/** The open row for a collected table, or an open object when the table was not collected. */
export function openRowOf(
    schemas: IObjectSchema | undefined,
    subject: string,
    object: string,
): TObject {
    const table = tableOf(schemas, subject, object);
    return table ? openRow(table) : Type.Object({}, {additionalProperties: true});
}

export function partialRowOf(table: TObject): TObject {
    const properties = Object.fromEntries(
        Object.entries((table.properties ?? {}) as Record<string, TSchema>).map(([key, schema]) => [
            key,
            Type.Optional(jsonSafeSchema(schema, key)),
        ]),
    );
    return Type.Object(properties, {additionalProperties: true});
}

export function keyParamsOf(
    table: TObject | undefined,
    keyField: string,
    extra?: Record<string, TSchema>,
): TObject {
    const key = keyFieldOf(table, keyField);
    const keySchema = jsonSafeSchema(
        nonNullBranch(table ? ((table.properties ?? {}) as Record<string, TSchema>)[key] : undefined),
        key,
    );
    return Type.Object({[key]: keySchema, ...extra}, {required: [key], additionalProperties: true});
}

export function pagingOf(): TObject {
    return Type.Object({
        pageNumber: Type.Optional(Type.Number()),
        pageSize: Type.Optional(Type.Number()),
        count: Type.Optional(Type.Boolean()),
    });
}

function orderTermOf(): TSchema {
    return Type.Union([
        Type.String(),
        Type.Object({
            field: Type.Optional(Type.String()),
            column: Type.Optional(Type.String()),
            dir: Type.Optional(Type.String()),
            order: Type.Optional(Type.String()),
        }),
    ]);
}

function orderByOf(): TSchema {
    return Type.Optional(
        Type.Union([orderTermOf(), Type.Array(orderTermOf())]),
    );
}

function selectOf(): TSchema {
    return Type.Optional(Type.Union([Type.String(), Type.Array(Type.String())]));
}

function labelsOf(): TSchema {
    return Type.Optional(Type.Array(Type.String()));
}

/** The shared list params: paging, ordering, filtering, search, projection and labels. */
export function listParamsOf(table?: TObject): TObject {
    const properties: Record<string, TSchema> = {
        paging: Type.Optional(pagingOf()),
        orderBy: orderByOf(),
        filterBy: Type.Optional(
            table ? partialRowOf(table) : Type.Record(Type.String(), Type.Unknown()),
        ),
        search: Type.Optional(Type.String()),
        select: selectOf(),
        labels: labelsOf(),
    };
    return Type.Object(properties, {additionalProperties: true});
}

/** A single-row get/list projection extra shared by the keyed read route. */
export function readParamsOf(
    table: TObject | undefined,
    keyField: string,
): TObject {
    return keyParamsOf(table, keyField, {
        select: selectOf(),
        labels: labelsOf(),
    });
}

export function requestRowOf(
    table: TObject,
    keyField: string,
    mode: 'add' | 'edit',
): TObject {
    const key = keyFieldOf(table, keyField);
    const properties = Object.fromEntries(
        Object.entries((table.properties ?? {}) as Record<string, TSchema>).map(([name, schema]) => [
            name,
            jsonSafeSchema(schema, name),
        ]),
    );
    const required = requiredOf(table).filter(field => field !== key);
    if (mode === 'add') {
        delete properties[key];
    } else {
        if (!(key in properties)) properties[key] = Type.String();
        properties[key] = jsonSafeSchema(nonNullBranch(properties[key]));
        if (!required.includes(key)) required.push(key);
    }
    return objectOf(properties, required, true);
}

/** An open aggregate result envelope: the main row plus detail arrays or rows. */
export function envelopeOf(
    object: string,
    row: TSchema,
    details: IEnvelopeDetail[] = [],
): TObject {
    const properties: Record<string, TSchema> = {[object]: row};
    const required = [object];
    for (const detail of details) {
        const detailRow = detail.row ?? (detail.table ? openRow(detail.table) : Type.Unknown());
        const value = detail.array === false ? detailRow : Type.Array(detailRow);
        properties[detail.object] = detail.required ? value : Type.Optional(value);
        if (detail.required && !required.includes(detail.object)) required.push(detail.object);
    }
    return Type.Object(properties, {required, additionalProperties: true});
}

/** Tables of `subject` whose declared foreign key points at the master record. */
export function detailTablesOf(
    schemas: IObjectSchema | undefined,
    subject: string,
    object: string,
    keyField: string,
): ISchemaDetailTable[] {
    const masterRef = `${subject}.${object}.${keyField}`;
    const result: ISchemaDetailTable[] = [];
    for (const [name, raw] of Object.entries(schemas?.[subject] ?? {})) {
        if (name === object) continue;
        const table = raw as unknown as ITableSchema;
        if (!isTableSchema(table)) continue;
        const foreign = table.constraints?.foreign ?? {};
        const foreignKey = Object.keys(foreign).find(
            key => foreignTarget(table, key) === masterRef,
        );
        if (foreignKey) result.push({object: name, table, foreignKey});
    }
    return result;
}
