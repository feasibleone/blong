/**
 * Audit column discovery and stamping for the knex adapter.
 *
 * The contract is four prefixed columns per table — `<object>CreatedAt`,
 * `<object>CreatedBy`, `<object>UpdatedAt`, `<object>UpdatedBy` (`@@D-1146`). A table
 * that has adopted it is detected by the column suffix, and a legacy bare
 * `createdAt`/`updatedAt` pair is mirrored while it survives (`@@D-1156`).
 */
import {type IMeta, type Knex} from '@feasibleone/blong/types';

export interface IAuditLegacyColumns {
    createdAt?: string;
    createdBy?: string;
    updatedAt?: string;
    updatedBy?: string;
}

export interface IAuditColumns {
    createdAt?: string;
    createdBy?: string;
    updatedAt?: string;
    updatedBy?: string;
    legacy: IAuditLegacyColumns;
}

export type AuditColumnMap = Map<string, IAuditColumns>;

export type TAuditMode = 'create' | 'update';

/** The server dialect a table name is qualified for. */
export function tableDialect(knex: unknown): string | undefined {
    return (knex as {client?: {dialect?: string}} | undefined)?.client?.dialect;
}

/**
 * The fully qualified table name for a subject/object pair.
 *
 * MySQL puts every table in one database: `subject_object`. MSSQL keeps one
 * schema per subject: `subject.object`, and an exception may pass the pair
 * separately when the physical table differs.
 */
export function qualifiedTableName(subject: string, object: string, dialect?: string): string {
    return dialect === 'mssql' ? `${subject}.${object}` : `${subject}_${object}`;
}

const PREFIXED = /^(.+)(CreatedAt|CreatedBy|UpdatedAt|UpdatedBy)$/;
const LEGACY_NAMES = ['createdAt', 'createdBy', 'updatedAt', 'updatedBy'] as const;
type TLegacyName = (typeof LEGACY_NAMES)[number];
const LEGACY_TO_KEY: Record<TLegacyName, keyof IAuditLegacyColumns> = {
    createdAt: 'createdAt',
    createdBy: 'createdBy',
    updatedAt: 'updatedAt',
    updatedBy: 'updatedBy',
};
const SUFFIX_TO_KEY = {
    CreatedAt: 'createdAt',
    CreatedBy: 'createdBy',
    UpdatedAt: 'updatedAt',
    UpdatedBy: 'updatedBy',
} as const;

/**
 * Discover the audit columns from INFORMATION_SCHEMA once during adapter `ready()`.
 *
 * A table without any prefixed audit column is absent from the map and is written
 * unchanged, so adopting the contract is opt-in per table (`@@D-1149`).
 */
export async function discoverAuditColumns(knex: Knex): Promise<AuditColumnMap> {
    const dialect = tableDialect(knex);
    const rows: Array<{
        TABLE_SCHEMA?: string;
        TABLE_NAME: string;
        COLUMN_NAME: string;
        DATA_TYPE?: string;
    }> = await knex
        .from('INFORMATION_SCHEMA.COLUMNS')
        .select('TABLE_SCHEMA', 'TABLE_NAME', 'COLUMN_NAME', 'DATA_TYPE');
    const byTable = new Map<string, Array<{name: string; dataType?: string}>>();
    for (const row of rows) {
        const table =
            dialect === 'mssql'
                ? qualifiedTableName(row.TABLE_SCHEMA ?? '', row.TABLE_NAME, dialect)
                : row.TABLE_NAME;
        const columns = byTable.get(table);
        const column = {name: row.COLUMN_NAME, dataType: row.DATA_TYPE?.toLowerCase()};
        if (columns) columns.push(column);
        else byTable.set(table, [column]);
    }
    const map: AuditColumnMap = new Map();
    for (const [table, columns] of byTable) {
        const entry: IAuditColumns = {legacy: {}};
        let adopted = false;
        for (const {name: column, dataType} of columns) {
            const match = PREFIXED.exec(column);
            if (match) {
                entry[SUFFIX_TO_KEY[match[2] as keyof typeof SUFFIX_TO_KEY]] = column;
                adopted = true;
                continue;
            }
            if ((LEGACY_NAMES as readonly string[]).includes(column)) {
                const legacyKey = LEGACY_TO_KEY[column as TLegacyName];
                if (
                    dataType === undefined ||
                    legacyKey === 'createdAt' ||
                    legacyKey === 'updatedAt' ||
                    dataType === 'binary' ||
                    dataType === 'varbinary'
                ) {
                    entry.legacy[legacyKey] = column;
                }
            }
        }
        if (adopted) map.set(table, entry);
    }
    return map;
}

/**
 * The values to write for one table in the given mode.
 *
 * `create` stamps all four columns, `update` only the updated pair; the legacy
 * mirror receives the same values while its columns exist (`@@D-1150` `@@D-1156`).
 * The actor columns carry no FK and an absent caller yields `null` rather than
 * leaving a caller-supplied value in place (`@@D-1151`).
 */
export function auditStamp(
    map: AuditColumnMap | undefined,
    table: string,
    mode: TAuditMode,
    $meta: Partial<IMeta> | undefined,
    now: unknown,
): Record<string, unknown> {
    const entry = map?.get(table);
    if (!entry) return {};
    const actor =
        (($meta as {auth?: {actorId?: string}} | undefined)?.auth?.actorId ?? null) as
            | string
            | null;
    const result: Record<string, unknown> = {};
    const set = (key: keyof IAuditColumns, legacyKey: TLegacyName, value: unknown) => {
        const column = entry[key];
        if (typeof column === 'string') result[column] = value;
        const legacy = entry.legacy[LEGACY_TO_KEY[legacyKey]];
        if (legacy) result[legacy] = value;
    };
    if (mode === 'create') {
        set('createdAt', 'createdAt', now);
        set('createdBy', 'createdBy', actor);
        set('updatedAt', 'updatedAt', now);
        set('updatedBy', 'updatedBy', actor);
    } else {
        set('updatedAt', 'updatedAt', now);
        set('updatedBy', 'updatedBy', actor);
    }
    return result;
}

/**
 * Every audit column name an entry declares, prefixed and legacy.
 *
 * A caller may round-trip a row it read back — which carries the joined
 * `core_resource` audit columns on a resource-backed table — and an edit must
 * discard those rather than write them to the entity table.
 */
export function auditColumnNames(...entries: Array<IAuditColumns | undefined>): string[] {
    const names = new Set<string>();
    for (const entry of entries) {
        if (!entry) continue;
        for (const column of [
            entry.createdAt,
            entry.createdBy,
            entry.updatedAt,
            entry.updatedBy,
            ...Object.values(entry.legacy),
        ]) {
            if (column) names.add(column);
        }
    }
    return [...names];
}

/**
 * The columns an upsert may refresh on conflict: every inserted column except
 * the created pair (and the legacy created timestamp mirror), so a re-run keeps
 * who and when created the row (`@@D-1155`).
 */
export function auditUpdateColumns(
    entry: IAuditColumns | undefined,
    columns: Iterable<string>,
): string[] {
    const created = new Set<string>(
        [
            entry?.createdAt,
            entry?.createdBy,
            entry?.legacy.createdAt,
            entry?.legacy.createdBy,
        ].filter((column): column is string => !!column),
    );
    return [...new Set(columns)].filter(column => !created.has(column));
}
