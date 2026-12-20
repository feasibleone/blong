/**
 * Generic adapter execution of a generated multi-crud procedure (`@@D-1352`).
 *
 * Prepares the server-owned normalized aggregate/envelope payload (key
 * generation, FK stamping, schema column filtering, binary/date encoding),
 * CALLs the procedure on the top-level query builder, and assembles the
 * metadata/data pairs into the aggregate response.
 */
import {ulid} from '@feasibleone/blong-lib';
import {type Knex} from '@feasibleone/blong/types';
import {randomUUID} from 'node:crypto';
import {strToBinary} from './binary.ts';
import {normalizeDateValue, type DateColumnMap} from './datetime.ts';
import {callProcedure, type IProcedureCallResult, type IProcedureErrorRow} from './procedure.ts';
import {
    hasAuditColumns,
    isAuditColumnName,
    type IColumnLayout,
    type IDetailLayout,
    type IMultiCrudLayout,
} from './multiCrud.ts';
import {parseJsonRow} from './json.ts';

type Dict = Record<string, unknown>;

function isRecord(value: unknown): value is Dict {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toBase64(value: unknown): unknown {
    if (Buffer.isBuffer(value)) return value.toString('base64');
    if (typeof value === 'string') return strToBinary(value).toString('base64');
    return value;
}

function normalizeValue(
    column: IColumnLayout,
    value: unknown,
    dateCols?: DateColumnMap,
    tableName?: string,
): unknown {
    if (value === undefined) return undefined;
    if (column.binary) return toBase64(value);
    const dateKind =
        (tableName ? dateCols?.get(tableName)?.get(column.name) : undefined) ?? column.dateKind;
    if (dateKind && dateKind !== 'time') {
        return normalizeDateValue(value, dateKind);
    }
    return value;
}

function generateBinaryKey(column: IColumnLayout): string {
    if (column.marker === 'ulid') return toBase64(strToBinary(ulid())) as string;
    return toBase64(randomUUID()) as string;
}

/** Caller-supplied audit values are never trusted; the procedure stamps its own. */
function withoutAudit(input: Dict): Dict {
    const out: Dict = {};
    for (const [key, value] of Object.entries(input)) {
        if (!isAuditColumnName(key)) out[key] = value;
    }
    return out;
}

function normalizeRow(
    columns: IColumnLayout[],
    input: Dict,
    options: {
        keyField?: string;
        generateKey?: boolean;
        allowedExtra?: string[];
        dateCols?: DateColumnMap;
        tableName?: string;
    } = {},
): Dict {
    const byName = new Map(columns.map(column => [column.name, column]));
    const out: Dict = {};
    for (const [name, rawValue] of Object.entries(input)) {
        const column = byName.get(name);
        if (!column) {
            if (options.allowedExtra?.includes(name)) out[name] = rawValue;
            continue;
        }
        let value = rawValue;
        if (column.name === options.keyField && options.generateKey) {
            const marker = column.marker;
            const needsKey =
                value === undefined ||
                value === null ||
                value === '' ||
                (marker !== undefined && value === marker) ||
                (column.binary && (marker === 'ulid' || marker === 'uuid'));
            if (needsKey && (marker === 'ulid' || marker === 'uuid' || column.binary)) {
                value = generateBinaryKey(column);
            } else if (needsKey && !column.binary) {
                value = marker === 'ulid' ? ulid() : randomUUID();
            }
        }
        out[name] = normalizeValue(column, value, options.dateCols, options.tableName);
    }
    if (options.keyField && options.generateKey && out[options.keyField] === undefined) {
        const keyColumn = byName.get(options.keyField);
        if (keyColumn && (keyColumn.marker === 'ulid' || keyColumn.marker === 'uuid' || keyColumn.binary)) {
            out[keyColumn.name] = generateBinaryKey(keyColumn);
        }
    }
    return out;
}

function envelopeOf(detail: IDetailLayout, raw: unknown): Dict {
    if (raw === undefined) return {};
    if (!isRecord(raw)) {
        throw new Error(`${detail.object} change envelope must be an object`);
    }
    for (const key of Object.keys(raw)) {
        if (!['added', 'edited', 'deleted'].includes(key)) {
            throw new Error(`unknown change envelope key: ${key}`);
        }
    }
    return raw;
}

function arrayOf(detail: IDetailLayout, raw: unknown, key: string): unknown[] {
    if (raw === undefined) return [];
    if (!Array.isArray(raw)) throw new Error(`${detail.object}.${key} must be an array`);
    return raw;
}

function prepareDetailEnvelope(
    detail: IDetailLayout,
    raw: unknown,
    hostKey: unknown,
    dateCols?: DateColumnMap,
): Dict {
    const envelope = envelopeOf(detail, raw);
    if (!Object.keys(envelope).length) return {};
    const columns = detail.table.columns;
    const out: Dict = {};
    const addedRaw = arrayOf(detail, envelope.added, 'added');
    if (addedRaw !== undefined) {
        out.added = addedRaw.map(item => {
            if (!isRecord(item)) throw new Error(`an added ${detail.object} row must be an object`);
            const clean = withoutAudit(item);
            delete clean[detail.keyField];
            delete clean[detail.foreignKey];
            const row = normalizeRow(columns, clean, {
                keyField: detail.keyField,
                generateKey: true,
                dateCols,
                tableName: detail.table.tableName,
            });
            const key = row[detail.keyField];
            if (key === undefined || key === null || key === '') {
                const keyColumn = detail.keyColumn;
                row[detail.keyField] =
                    keyColumn.marker === 'ulid' || keyColumn.marker === 'uuid' || keyColumn.binary
                        ? generateBinaryKey(keyColumn)
                        : randomUUID();
            }
            row[detail.foreignKey] = hostKey;
            return row;
        });
    }
    const editedRaw = arrayOf(detail, envelope.edited, 'edited');
    if (editedRaw !== undefined) {
        out.edited = editedRaw.map(item => {
            if (!isRecord(item)) throw new Error(`an edited ${detail.object} row must be an object`);
            const clean = withoutAudit(item);
            delete clean[detail.foreignKey];
            const row = normalizeRow(columns, clean, {
                dateCols,
                tableName: detail.table.tableName,
            });
            const keyValue = row[detail.keyField];
            if (keyValue === undefined || keyValue === null || keyValue === '') {
                throw new Error(`an edited ${detail.object} row needs ${detail.keyField}`);
            }
            return row;
        });
    }
    const deletedRaw = arrayOf(detail, envelope.deleted, 'deleted');
    if (deletedRaw !== undefined) {
        out.deleted = deletedRaw
            .map(item => {
                if (isRecord(item)) return item[detail.keyField];
                return item;
            })
            .filter(item => item !== undefined && item !== null && item !== '')
            .map(item => normalizeValue(detail.keyColumn, item, dateCols, detail.table.tableName));
    }
    return out;
}

/**
 * Build the normalized payload the generated procedure consumes.
 */
export function prepareMultiCrudPayload(
    layout: IMultiCrudLayout,
    operation: 'get' | 'add' | 'edit',
    params: Dict,
    options: {dateCols?: DateColumnMap; actorId?: string} = {},
): Dict {
    const {model, main, details} = layout;
    const rawMain = isRecord(params[model.object]) ? (params[model.object] as Dict) : params;
    const payload: Dict = {};
    const allowedExtra =
        main.spec?.resource && !(typeof main.spec.resource === 'object' && main.spec.resource.nameColumn)
            ? [`${model.object}Name`]
            : [];
    if (operation === 'get') {
        const nested = params[model.object];
        const keyValue =
            params[main.keyField] ??
            (isRecord(nested) ? nested[main.keyField] : undefined) ??
            rawMain[main.keyField];
        payload[model.object] = {
            [main.keyField]: normalizeValue(main.keyColumn, keyValue),
        };
        return payload;
    }
    const normalizedMain = normalizeRow(main.columns, withoutAudit(rawMain), {
        keyField: main.keyField,
        generateKey: operation === 'add',
        allowedExtra,
        dateCols: options.dateCols,
        tableName: main.tableName,
    });
    // A resource-backed PK without a marker is generated server-side like the
    // generic add does for `core.resource` keys (`@@D-1339`).
    if (
        operation === 'add' &&
        main.spec?.resource &&
        (normalizedMain[main.keyField] === undefined || normalizedMain[main.keyField] === null)
    ) {
        normalizedMain[main.keyField] = toBase64(randomUUID());
    }
    if (operation === 'edit') {
        const keyValue = normalizedMain[main.keyField];
        if (keyValue === undefined || keyValue === null || keyValue === '') {
            throw new Error(`${main.keyField} is required`);
        }
    }
    payload[model.object] = normalizedMain;
    const hostKey = normalizedMain[main.keyField];
    for (const detail of details) {
        const raw = params[detail.object];
        if (raw === undefined) continue;
        payload[detail.object] = prepareDetailEnvelope(detail, raw, hostKey, options.dateCols);
    }
    // Edge-bearing models carry sibling arrays (e.g. `target`) that the
    // generated procedure reconciles through `_core_tripleSync`.
    for (const binding of main.spec?.edges ?? []) {
        if (!binding.table) continue;
        const edgeObject =
            binding.object ?? binding.predicate.replace(/^has/, '').toLowerCase();
        const raw = params[edgeObject];
        if (!Array.isArray(raw)) continue;
        const objectKey = binding.objectKey ?? `${edgeObject}Id`;
        payload[edgeObject] = raw
            .filter(isRecord)
            .map(row => {
                const out: Dict = {};
                const keyValue = row[objectKey];
                if (Buffer.isBuffer(keyValue)) out[objectKey] = keyValue.toString('base64');
                else if (keyValue !== undefined) out[objectKey] = keyValue;
                if (binding.granted && row.granted !== undefined) out.granted = row.granted;
                return out;
            });
    }
    if (hasAuditColumns(layout)) {
        payload.$audit = {actorId: normalizeActor(options.actorId)};
    }
    return payload;
}

function normalizeActor(actorId: unknown): string | null {
    if (actorId === null || actorId === undefined) return null;
    try {
        return strToBinary(String(actorId)).toString('base64');
    } catch {
        return null;
    }
}

/** Execute the generated procedure with the normalized payload. */
export async function executeMultiCrudProcedure(
    knex: Knex,
    procedure: {name: string; layout: IMultiCrudLayout},
    operation: 'get' | 'add' | 'edit',
    params: Dict,
    options: {dateCols?: DateColumnMap; actorId?: string} = {},
): Promise<IProcedureCallResult & {payload: Dict}> {
    const payload = prepareMultiCrudPayload(procedure.layout, operation, params, options);
    const result = await callProcedure(knex, procedure.name, [
        operation,
        JSON.stringify(payload),
    ]);
    return {...result, payload};
}

/**
 * Assemble the metadata/data resultset pairs into the aggregate response
 * `{main, detail…}`. Buffer values become base64 and `*JSON` strings parse.
 */
export function assembleMultiCrudResponse(
    layout: IMultiCrudLayout,
    resultSets: IProcedureCallResult['resultSets'],
    binaryCols: Map<string, Set<string>> | undefined,
): Dict {
    const out: Dict = {};
    const tableOf = new Map<string, string>();
    tableOf.set(layout.model.object, layout.main.tableName);
    for (const detail of layout.details) tableOf.set(detail.object, detail.table.tableName);
    for (const detail of layout.details) out[detail.object] = [];
    for (const set of resultSets) {
        const name = String(set.metadata.resultSetName);
        const tableName = tableOf.get(name);
        if (!tableName) continue;
        const rows = set.data.map(row => {
            const copy = {...row};
            const binary = binaryCols?.get(tableName);
            if (binary) {
                for (const column of binary) {
                    if (Buffer.isBuffer(copy[column])) {
                        copy[column] = (copy[column] as Buffer).toString('base64');
                    }
                }
            }
            return parseJsonRow(copy);
        });
        if (name === layout.model.object) out[name] = rows[0];
        else out[name] = rows;
    }
    return out;
}

/** Whether a procedure error row needs mapping to a typed adapter error. */
export function procedureErrorOf(result: IProcedureCallResult): IProcedureErrorRow | undefined {
    return result.error;
}
