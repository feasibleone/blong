/* eslint-disable @typescript-eslint/no-explicit-any -- the knex builder and the
   flat profile payload are intentionally untyped here, as in the other realms'
   db handlers; the spec map above is what gives the columns their names. */
import {library, type IModelDetail, type IObjectSchema} from '@feasibleone/blong';

/**
 * adapter/db/profile.ts — the read/write half of a shared-PK profile table.
 *
 * `sport.athlete` (and its four siblings) uses the party PK as its own, so the
 * generic CRUD cannot serve it: the person half lives in `party_person`, the
 * PK is not a resource PK, and nothing is generated for us. @@D-595 @@D-596
 *
 * The payload is **flat** — `athlete.firstName`, `athlete.lastName`,
 * `athlete.athleteStatus` — because the model form binds one master object and a
 * nested non-detail object has no persistence. @@D-596
 *
 * Ids travel as base64 (`binary(16)` on the wire, 24 characters), so every value
 * that reaches a binary column goes through `asBinary`.
 *
 * Related details are applied in the profile transaction (`@@D-1338`) and the server owns
 * keys, the foreign key and row scope (`@@D-1339`).
 */

type KnexQb = any;
type Meta = Record<string, unknown>;

export interface IProfileRelated {
    /** The host subject the profile belongs to, e.g. `sport`. */
    subject: string;
    /** Collected `meta/type/schema.ts` table definitions. */
    schema?: IObjectSchema;
    /** Declared related details whose rows ride with this profile. */
    details?: readonly IModelDetail[];
}

interface IColumnSchema {
    type?: string;
    format?: string;
    default?: unknown;
    anyOf?: IColumnSchema[];
}

interface IRelatedTable {
    object: string;
    table: string;
    keyField: string;
    foreignKey: string;
    properties: Record<string, IColumnSchema>;
    /** Columns the table declares required (non-optional in the TypeBox schema). */
    required: string[];
}

/** Builds the typed error the profile helper throws for a malformed detail envelope. */
type DetailError = (reason: string) => Error;

/** Builds the typed error for a procedure failure row. */
type ProcedureError = (errorMessage: string) => Error;

interface IKeyLib {
    ulid: () => string;
    uuid4: () => string;
    crockfordDecode: (data: string) => Uint8Array;
}

/** What makes one profile object from the party half plus its own row. */
export interface IProfileSpec {
    /** Object name — the root key of the payload and the table suffix. */
    object: string;
    table: string;
    key: string;
    /** `party_person` / `party_organization`. */
    partyTable: string;
    partyKey: string;
    /** Columns the profile does not own: read from and written to the party. */
    partyColumns: string[];
    /** Party object name — the payload key of the party add/edit call. */
    partyObject: string;
    /** Columns the profile owns (everything except the key). */
    columns: string[];
    /** Generated multi-crud procedure name when the profile opts in (`@@D-1352`). */
    procedureName?: string;
}

const PERSON_COLUMNS = [
    'personName',
    'firstName',
    'middleName',
    'lastName',
    'internationalName',
    'birthDate',
    'gender',
    'nationality',
    'citizenship',
    'photoUrl',
];

const ORGANISATION_COLUMNS = [
    'legalName',
    'tradingName',
    'registrationNumber',
    'taxId',
    'establishedDate',
    'industry',
    'website',
];

const SPECS: Record<string, IProfileSpec> = {
    athlete: {
        object: 'athlete',
        table: 'sport_athlete',
        key: 'athleteId',
        partyTable: 'party_person',
        partyKey: 'personId',
        partyColumns: PERSON_COLUMNS,
        partyObject: 'person',
        columns: [
            'athleteStatus',
            'careerStartDate',
            'careerEndDate',
            'primarySportId',
            'primaryDisciplineId',
            'currentFederationId',
            'currentClubId',
            'athleteNote',
        ],
        procedureName: '_sport_athleteMultiCrud',
    },
    coach: {
        object: 'coach',
        table: 'sport_coach',
        key: 'coachId',
        partyTable: 'party_person',
        partyKey: 'personId',
        partyColumns: PERSON_COLUMNS,
        partyObject: 'person',
        columns: [
            'coachStatus',
            'careerStartDate',
            'certificationNumber',
            'certificationStatus',
            'certificationValidUntil',
            'primarySportId',
            'currentFederationId',
            'coachNote',
        ],
    },
    specialist: {
        object: 'specialist',
        table: 'sport_specialist',
        key: 'specialistId',
        partyTable: 'party_person',
        partyKey: 'personId',
        partyColumns: PERSON_COLUMNS,
        partyObject: 'person',
        columns: [
            'specialistStatus',
            'expertAreaId',
            'specialtyName',
            'qualificationLevel',
            'certificationNumber',
            'certificationStatus',
            'certificationValidUntil',
            'careerStartDate',
            'specialistNote',
        ],
    },
    federation: {
        object: 'federation',
        table: 'sport_federation',
        key: 'federationId',
        partyTable: 'party_organization',
        partyKey: 'organizationId',
        partyColumns: ORGANISATION_COLUMNS,
        partyObject: 'organization',
        columns: [
            'federationShortName',
            'sportId',
            'federationStatus',
            'registerIdentifier',
            'registerSource',
            'federationNote',
        ],
    },
    club: {
        object: 'club',
        table: 'sport_club',
        key: 'clubId',
        partyTable: 'party_organization',
        partyKey: 'organizationId',
        partyColumns: ORGANISATION_COLUMNS,
        partyObject: 'organization',
        columns: ['clubShortName', 'sportId', 'clubStatus', 'registerIdentifier', 'clubNote'],
    },
};

/** `binary(16)` arrives as 24 base64 characters; everything else passes through. */
const BINARY_16 = /^[A-Za-z0-9+/]{22}==$/;

function asBinary(value: unknown): unknown {
    return typeof value === 'string' && BINARY_16.test(value)
        ? Buffer.from(value, 'base64')
        : value;
}

/**
 * The profile half's `date` columns. The datepicker sends an ISO instant
 * (`2015-01-01T00:00:00.000Z`), which MySQL refuses for a `DATE` column; the day
 * is what the column stores, so the instant is reduced to its UTC calendar day.
 *
 * The generic CRUD gets this from the adapter's date-column map, but the profile
 * write is a raw knex statement and never reaches it (@@F-697).
 */
const DATE_COLUMNS = new Set(['careerStartDate', 'careerEndDate', 'certificationValidUntil']);

function asDateLiteral(value: unknown): unknown {
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? value : value.toISOString().slice(0, 10);
    }
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return value;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString().slice(0, 10);
}

function schemaBranch(prop: IColumnSchema | undefined): IColumnSchema | undefined {
    if (!prop || typeof prop !== 'object') return undefined;
    if (prop.format || prop.default || prop.type) return prop;
    if (Array.isArray(prop.anyOf)) {
        return prop.anyOf.find(branch => branch && branch.type !== 'null');
    }
    return prop;
}

function isBinaryProp(prop: IColumnSchema | undefined): boolean {
    const branch = schemaBranch(prop);
    if (!branch) return false;
    if (branch.format === 'uid' || branch.format === 'uuid') return true;
    return branch.default === 'ulid' || branch.default === 'uuid';
}

function isDateProp(prop: IColumnSchema | undefined): boolean {
    const branch = schemaBranch(prop);
    return branch?.format === 'date-time' || branch?.format === 'date';
}

function keyMarker(prop: IColumnSchema | undefined): string | undefined {
    const branch = schemaBranch(prop);
    return typeof branch?.default === 'string' ? branch.default : undefined;
}

function generateKey(
    properties: Record<string, IColumnSchema>,
    keyField: string,
    keys: IKeyLib,
): Buffer {
    const marker = keyMarker(properties[keyField]);
    if (marker === 'ulid') return Buffer.from(keys.crockfordDecode(keys.ulid()));
    if (marker === 'uuid') return Buffer.from(keys.uuid4().replace(/-/g, ''), 'hex');
    throw new Error(`cannot generate ${keyField}: column has no ulid or uuid marker`);
}

function toDbRow(
    properties: Record<string, IColumnSchema>,
    row: Record<string, unknown>,
): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [column, value] of Object.entries(row)) {
        const prop = properties[column];
        if (!prop || value === undefined) continue;
        if (isDateProp(prop)) out[column] = asDateLiteral(value);
        else if (isBinaryProp(prop)) out[column] = asBinary(value);
        else out[column] = value;
    }
    return out;
}

/**
 * Resolve declared related details against the injected table schemas.
 *
 * The declaration (`meta/model/sportAthleteDetails.ts`) is the single list of
 * related tables; this only derives each table name and verifies the single-FK
 * relation (`@@D-1337`, `@@D-1339`).
 */
function relatedTables(spec: IProfileSpec, related?: IProfileRelated): IRelatedTable[] {
    if (!related?.details?.length) return [];
    const tables: IRelatedTable[] = [];
    for (const detail of related.details) {
        const parts = detail.object.split('.');
        const relatedObject = parts[parts.length - 1]!;
        const subject = parts.length === 2 ? parts[0]! : related.subject;
        const keyField = detail.keyField ?? `${relatedObject}Id`;
        const foreignKey = detail.foreignKey ?? `${spec.object}Id`;
        const tableSchema = related.schema?.[subject]?.[relatedObject] as unknown as
            | {
                  properties?: Record<string, IColumnSchema>;
                  required?: string[];
                  constraints?: {foreign?: Record<string, string | {references?: string}>};
              }
            | undefined;
        const properties = tableSchema?.properties;
        if (!tableSchema || !properties) {
            throw new Error(`related table schema not found: ${subject}.${relatedObject}`);
        }
        if (!(keyField in properties)) {
            throw new Error(
                `related table ${subject}.${relatedObject} has no key property ${keyField}`,
            );
        }
        const foreign = tableSchema.constraints?.foreign?.[foreignKey];
        const target =
            typeof foreign === 'string'
                ? foreign
                : foreign && typeof foreign === 'object'
                  ? foreign.references
                  : undefined;
        const expected = `${related.subject}.${spec.object}.${spec.key}`;
        if (target !== expected) {
            throw new Error(
                `related table ${subject}.${relatedObject} ${foreignKey} references ${target ?? 'nothing'}, expected ${expected}`,
            );
        }
        tables.push({
            object: relatedObject,
            table: `${subject}_${relatedObject}`,
            keyField,
            foreignKey,
            properties,
            required: Array.isArray(tableSchema.required) ? [...tableSchema.required] : [],
        });
    }
    return tables;
}

async function readRelated(
    qb: KnexQb,
    tables: IRelatedTable[],
    hostId: unknown,
): Promise<Record<string, Record<string, unknown>[]>> {
    const hostKey = asBinary(hostId);
    const result: Record<string, Record<string, unknown>[]> = {};
    for (const table of tables) {
        const rows = (await qb(table.table).where(table.foreignKey, hostKey).limit(50)) as Array<
            Record<string, unknown>
        >;
        result[table.object] = rows.map(wireRow);
    }
    return result;
}

function requireArray(value: unknown, label: string, fail: DetailError): unknown[] {
    if (value === undefined) return [];
    if (!Array.isArray(value)) throw fail(`${label} must be an array`);
    return value;
}

/**
 * An added row must carry every non-null column the table declares, except the
 * key and host foreign key the server owns. The gateway validates the same
 * rule for public calls; the handler path checks it before the procedure so a
 * missing `sportId` is refused with a typed error rather than MySQL's
 * "Column 'sportId' cannot be null".
 */
function requireAddedColumns(
    table: IRelatedTable,
    row: Record<string, unknown>,
    fail: DetailError,
): void {
    for (const column of table.required) {
        if (column === table.keyField || column === table.foreignKey) continue;
        const value = row[column];
        if (value === undefined || value === null || value === '') {
            throw fail(`added ${table.object} row needs ${column}`);
        }
    }
}

/** Convert Buffers in a normalized row to the base64 strings the procedure JSON consumes. */
function buffersToJson(row: Record<string, unknown>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
        if (value === undefined) continue;
        out[key] = Buffer.isBuffer(value) ? value.toString('base64') : value;
    }
    return out;
}

/** A binary key in the base64 spelling the procedure's FROM_BASE64 expects. */
function procedureKey(value: unknown): unknown {
    const binary = asBinary(value);
    return Buffer.isBuffer(binary) ? binary.toString('base64') : value;
}

/** The caller's actor as the base64 binary key the procedure stamps. */
function procedureActor($meta: Meta, keys?: IKeyLib): string | null {
    const actor = ($meta?.auth as {actorId?: unknown} | undefined)?.actorId;
    if (typeof actor !== 'string' || !actor) return null;
    try {
        let bytes: Buffer | undefined;
        const hex = actor.replaceAll('-', '');
        if (/^[0-9a-f]{32}$/i.test(hex)) bytes = Buffer.from(hex, 'hex');
        else if (actor.length === 26 && keys) bytes = Buffer.from(keys.crockfordDecode(actor));
        else if (/^[A-Za-z0-9+/]{22}(={2})?$/.test(actor) || /^[A-Za-z0-9+/]{24}$/.test(actor))
            bytes = Buffer.from(actor, 'base64');
        return bytes?.length === 16 ? bytes.toString('base64') : null;
    } catch {
        return null;
    }
}

/**
 * Normalize the related change envelopes into the JSON aggregate the generated
 * procedure consumes: server-generated keys for added rows, host FK and base64
 * binary/date encodings (`@@D-1346` `@@D-1352`).
 */
function procedureEnvelopes(
    tables: IRelatedTable[],
    hostKey: unknown,
    params: Record<string, unknown>,
    keys: IKeyLib,
    fail: DetailError,
): Record<string, unknown> {
    const payload: Record<string, unknown> = {};
    for (const table of tables) {
        const raw = params[table.object];
        if (raw === undefined) continue;
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            throw fail(`${table.object} change envelope must be an object`);
        }
        const envelope = raw as Record<string, unknown>;
        for (const key of Object.keys(envelope)) {
            if (!['added', 'edited', 'deleted'].includes(key)) {
                throw fail(`unknown change envelope key: ${key}`);
            }
        }
        const added = requireArray(envelope.added, `${table.object}.added`, fail) as Array<
            Record<string, unknown>
        >;
        const edited = requireArray(envelope.edited, `${table.object}.edited`, fail) as Array<
            Record<string, unknown>
        >;
        const deleted = requireArray(envelope.deleted, `${table.object}.deleted`, fail);
        const out: Record<string, unknown> = {};
        out.added = added.map(item => {
            if (!item || typeof item !== 'object' || Array.isArray(item)) {
                throw fail(`an added ${table.object} row must be an object`);
            }
            requireAddedColumns(table, item, fail);
            const row = toDbRow(table.properties, item);
            delete row[table.keyField];
            delete row[table.foreignKey];
            row[table.keyField] = generateKey(table.properties, table.keyField, keys).toString(
                'base64',
            );
            row[table.foreignKey] = hostKey;
            return buffersToJson(row);
        });
        out.edited = edited.map(item => {
            if (!item || typeof item !== 'object' || Array.isArray(item)) {
                throw fail(`an edited ${table.object} row must be an object`);
            }
            const keyValue = item[table.keyField];
            if (keyValue === undefined || keyValue === null || keyValue === '') {
                throw fail(`an edited ${table.object} row needs ${table.keyField}`);
            }
            const row = toDbRow(table.properties, item);
            delete row[table.foreignKey];
            if (row[table.keyField] === undefined) row[table.keyField] = keyValue;
            return buffersToJson(row);
        });
        out.deleted = deleted
            .filter(keyValue => keyValue !== undefined && keyValue !== null && keyValue !== '')
            .map(keyValue => procedureKey(keyValue));
        payload[table.object] = out;
    }
    return payload;
}

/** CALL the profile's selected procedure and normalize its metadata/data pairs. */
async function callProfileProcedure(
    qb: KnexQb,
    spec: IProfileSpec,
    operation: 'get' | 'add' | 'edit',
    payload: Record<string, unknown>,
    procedureError: ProcedureError,
): Promise<{
    main?: Record<string, unknown>;
    details: Record<string, Array<Record<string, unknown>>>;
}> {
    if (typeof qb?.callProcedure !== 'function') {
        throw new Error(`procedure ${spec.procedureName} is not available on this query builder`);
    }
    const result = (await qb.callProcedure(spec.procedureName, [
        operation,
        JSON.stringify(payload),
    ])) as {
        resultSets?: Array<{
            metadata?: {resultSetName?: unknown};
            data?: Array<Record<string, unknown>>;
        }>;
        error?: {errorMessage?: string};
    };
    if (result?.error) throw procedureError(result.error.errorMessage ?? 'procedure failed');
    let main: Record<string, unknown> | undefined;
    const details: Record<string, Array<Record<string, unknown>>> = {};
    for (const set of result?.resultSets ?? []) {
        const name = String(set.metadata?.resultSetName ?? '');
        const rows = (set.data ?? []).map(row => wireRow(row));
        if (name === spec.object) main = rows[0];
        else if (name) details[name] = rows;
    }
    return {main, details};
}

function attachProcedureDetails(
    spec: IProfileSpec,
    tables: IRelatedTable[],
    details: Record<string, Array<Record<string, unknown>>>,
    result: Record<string, unknown>,
): Record<string, unknown> {
    for (const table of tables) result[table.object] = details[table.object] ?? [];
    for (const [name, rows] of Object.entries(details)) {
        if (!(name in result) && name !== spec.object) result[name] = rows;
    }
    return result;
}

/**
 * Apply a related table's change envelope inside the profile transaction.
 *
 * Added rows ignore client key/FK, get a server-generated key and the host FK;
 * edited rows must carry their key and match both key and host FK; deleted keys
 * match both key and host FK (`@@D-1339`).
 */
async function applyRelated(
    trx: KnexQb,
    spec: IProfileSpec,
    hostId: unknown,
    tables: IRelatedTable[],
    params: Record<string, unknown>,
    keys: IKeyLib,
    $meta: Meta | undefined,
    fail: DetailError,
): Promise<void> {
    if (!tables.length) return;
    const hostKey = asBinary(hostId);
    for (const table of tables) {
        const raw = params[table.object];
        if (raw === undefined) continue;
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            throw fail(`${table.object} change envelope must be an object`);
        }
        const envelope = raw as Record<string, unknown>;
        for (const key of Object.keys(envelope)) {
            if (!['added', 'edited', 'deleted'].includes(key)) {
                throw fail(`unknown change envelope key: ${key}`);
            }
        }
        const added = requireArray(envelope.added, `${table.object}.added`, fail) as Array<
            Record<string, unknown>
        >;
        const edited = requireArray(envelope.edited, `${table.object}.edited`, fail) as Array<
            Record<string, unknown>
        >;
        const deleted = requireArray(envelope.deleted, `${table.object}.deleted`, fail);

        for (const item of added) {
            if (!item || typeof item !== 'object' || Array.isArray(item)) {
                throw fail(`an added ${table.object} row must be an object`);
            }
            requireAddedColumns(table, item, fail);
            const row = toDbRow(table.properties, item);
            delete row[table.keyField];
            delete row[table.foreignKey];
            row[table.keyField] = generateKey(table.properties, table.keyField, keys);
            row[table.foreignKey] = hostKey;
            await trx(table.table).insert({
                ...row,
                ...trx.audit($meta ?? {}, 'create', 'sport', table.object),
            });
        }

        for (const item of edited) {
            if (!item || typeof item !== 'object' || Array.isArray(item)) {
                throw fail(`an edited ${table.object} row must be an object`);
            }
            const keyValue = item[table.keyField];
            if (keyValue === undefined || keyValue === null || keyValue === '') {
                throw fail(`an edited ${table.object} row needs ${table.keyField}`);
            }
            const keyBuffer = asBinary(keyValue);
            const row = toDbRow(table.properties, item);
            delete row[table.keyField];
            delete row[table.foreignKey];
            const owned = await trx(table.table)
                .where({[table.keyField]: keyBuffer, [table.foreignKey]: hostKey})
                .first(table.keyField);
            if (!owned) {
                throw fail(
                    `${table.object} ${String(keyValue)} does not belong to this ${spec.object}`,
                );
            }
            const audit = trx.audit($meta ?? {}, 'update', 'sport', table.object);
            if (Object.keys(row).length || Object.keys(audit).length) {
                await trx(table.table)
                    .where({[table.keyField]: keyBuffer, [table.foreignKey]: hostKey})
                    .update({...row, ...audit});
            }
        }

        for (const keyValue of deleted) {
            if (keyValue === undefined || keyValue === null || keyValue === '') continue;
            await trx(table.table)
                .where({[table.keyField]: asBinary(keyValue), [table.foreignKey]: hostKey})
                .delete();
        }
    }
}

/** The spec for a profile object; throws when the object is not a profile. */
function profileSpec(object: string): IProfileSpec {
    const spec = SPECS[object];
    if (!spec) throw new Error(`not a profile object: ${object}`);
    return spec;
}

/**
 * The table a flat payload column is read from — the party half or the profile row.
 *
 * The payload is flat, so a caller names a column without its table (`legalName`,
 * `clubShortName`); the two halves live in different tables, and a clause that
 * names the wrong one is `Unknown column 'sport_club.legalName' in 'where clause'`
 * (`@@D-743`). A column in neither list keeps the profile table, so a typo still
 * reads as the same error it always did.
 */
function carrierOf(spec: IProfileSpec, column: string): string {
    return spec.partyColumns.includes(column) ? spec.partyTable : spec.table;
}

/**
 * `binary(16)` columns must leave as base64 — the generic CRUD does this in
 * `prepareResultRows`, and a raw Buffer would reach the client as
 * `{type: 'Buffer', data: [...]}` and match nothing.
 */
function wireRow(row: Record<string, unknown>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
        out[key] = Buffer.isBuffer(value) ? value.toString('base64') : value;
    }
    return out;
}

/** A join of the profile row and its party row, with the key kept unambiguous. */
function profileQuery(qb: KnexQb, spec: IProfileSpec) {
    const select = [
        `${spec.table}.*`,
        ...spec.partyColumns.map(column => `${spec.partyTable}.${column}`),
    ];
    return qb(`${spec.table}`)
        .join(spec.partyTable, `${spec.table}.${spec.key}`, `${spec.partyTable}.${spec.partyKey}`)
        .select(select);
}

/**
 * `find` — the flat projection, filtered and paged like the generic list.
 *
 * The browse widget sends `orderBy` as an array of `{field, dir}`; a plain
 * `order` string is accepted too, because both shapes reach the server.
 */
async function profileFind(
    qb: KnexQb,
    object: string,
    params: Record<string, unknown> = {},
): Promise<Record<string, unknown>[] | Record<string, unknown>> {
    const spec = profileSpec(object);
    const {
        select: _select,
        paging,
        orderBy,
        order = orderBy,
        limit = (paging as {pageSize?: number} | undefined)?.pageSize,
        offset,
        filterBy,
        search,
        ...where
    } = params as Record<string, any>;

    let query = profileQuery(qb, spec);

    for (const [column, value] of Object.entries({...filterBy, ...where})) {
        if (value === undefined || value === null) continue;
        query = query.where(`${carrierOf(spec, column)}.${column}`, asBinary(value) as never);
    }

    if (search) {
        const columns = [...spec.partyColumns, ...spec.columns]
            .filter(column => /Name$|^firstName$|^lastName$/.test(column))
            .map(column => `${carrierOf(spec, column)}.${column}`);
        query = query.andWhere(function (this: KnexQb) {
            for (const column of columns) this.orWhereILike(column, `%${search}%`);
        });
    }

    if (Array.isArray(order)) {
        // The term names its carrier for the same reason a filter does: the
        // statement reads two tables, so an unqualified name is a question about
        // which one the reader meant the moment a column exists in both.
        const terms = order
            .map((entry: {field?: string; dir?: string}) => ({
                column: typeof entry?.field === 'string' ? entry.field : '',
                order: (entry?.dir ?? 'asc').toLowerCase(),
            }))
            .filter(term => term.column.length > 0)
            .map(term => ({...term, column: `${carrierOf(spec, term.column)}.${term.column}`}));
        if (terms.length) query = query.orderBy(terms);
    } else if (order) {
        query = query.orderBy(order);
    }

    const pageOffset =
        offset ?? (paging ? ((paging.pageNumber ?? 1) - 1) * (limit ?? 0) : undefined);
    // The browser's paginator asks for the size of the whole register with the
    // page (`paging.count`), because a full page says nothing about what follows
    // it and its forward arrows would stay disabled. Counted on the same join and
    // the same filters, before `limit`/`offset`.
    let recordsTotal: number | undefined;
    if ((paging as {count?: boolean} | undefined)?.count) {
        const counted = (await query
            .clone()
            .clearSelect()
            .clearOrder()
            .count({total: '*'})
            .first()) as {total?: number | string} | undefined;
        recordsTotal = Number(counted?.total ?? 0);
    }
    if (limit) query = query.limit(limit);
    if (pageOffset) query = query.offset(pageOffset);

    const rows = ((await query) as Array<Record<string, unknown>>).map(wireRow);
    // The page alone, or the page with its total under the key the list widget
    // reads (`resultSet`, `items` by default).
    return recordsTotal === undefined ? rows : {items: rows, pagination: {recordsTotal}};
}

/**
 * `get` — one flat row by its profile key, wrapped the way the editor expects.
 *
 * The generic `get` answers `{[object]: row}` with each detail array as a
 * sibling; the editor's `loadAction` reads the object root, so a bare row leaves
 * the form empty and `waitForFormData` times out.
 */
async function profileGet(
    qb: KnexQb,
    object: string,
    params: Record<string, unknown> = {},
    related?: IProfileRelated,
    procedureError: ProcedureError = errorMessage => new Error(errorMessage),
): Promise<Record<string, unknown> | undefined> {
    const spec = profileSpec(object);
    const id = params[spec.key];
    const tables = relatedTables(spec, related);
    let result: Record<string, unknown>;
    if (spec.procedureName) {
        const {main, details} = await callProfileProcedure(
            qb,
            spec,
            'get',
            {[spec.object]: {[spec.key]: procedureKey(id)}},
            procedureError,
        );
        if (!main) return undefined;
        const party = await qb(spec.partyTable)
            .where(spec.partyKey, asBinary(id))
            .select(spec.partyColumns)
            .first();
        result = {[spec.object]: {...(party ? wireRow(party) : {}), ...main}};
        attachProcedureDetails(spec, tables, details, result);
    } else {
        const row = await profileQuery(qb, spec)
            .where(`${spec.table}.${spec.key}`, asBinary(id))
            .first();
        if (!row) return undefined;
        result = {[spec.object]: wireRow(row)};
        Object.assign(result, await readRelated(qb, tables, id));
    }

    // Read-only projections that stay until their own related-model declarations land.
    if (object === 'athlete') {
        const key = asBinary(id);
        const projection = async (table: string, column: string) =>
            ((await qb(table).where(column, key).limit(50)) as Array<Record<string, unknown>>).map(
                wireRow,
            );
        result.conferrals = await projection('sport_conferral', 'recipientResourceId');
        result.attachments = await projection('sport_attachment', 'targetResourceId');
    }

    return result;
}

/** Split a flat payload into the party half and the profile half. */
function splitPayload(spec: IProfileSpec, payload: Record<string, unknown>) {
    const party: Record<string, unknown> = {};
    const own: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(payload)) {
        if (key === spec.key || key === 'name') continue;
        if (spec.partyColumns.includes(key)) party[key] = value;
        else if (spec.columns.includes(key)) own[key] = value;
    }
    return {party, own};
}

/** The full name a person is labelled with, derived when the form leaves it out. */
function personNameOf(party: Record<string, unknown>): string | undefined {
    if (typeof party.personName === 'string' && party.personName.trim()) {
        return party.personName.trim();
    }
    return composedNameOf(party);
}

/** The name the parts spell, when the form sent any of them. */
function composedNameOf(party: Record<string, unknown>): string | undefined {
    const parts = [party.firstName, party.middleName, party.lastName].filter(
        part => typeof part === 'string' && part.trim(),
    );
    return parts.length ? parts.join(' ') : undefined;
}

/**
 * The profile half's own columns carry the FK ids (`primarySportId`, …) as the
 * 24-character base64 the browser sends; the column is `binary(16)`, so a string
 * written as-is is rejected as too long. `asBinary` leaves every other value
 * alone.
 */
function toBinaryRecord(row: Record<string, unknown>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
        out[key] = DATE_COLUMNS.has(key) ? asDateLiteral(value) : asBinary(value);
    }
    return out;
}

/**
 * `add` — create the party row first, then the profile row under the same id.
 *
 * The party call goes through the handler proxy (`partyPersonAdd` /
 * `partyOrganizationAdd`), so the resource row, its label and the party's own
 * validation all happen where they belong.
 */
async function profileCreate(
    qb: KnexQb,
    object: string,
    params: Record<string, unknown>,
    partyAdd: (params: unknown, meta: Meta) => Promise<unknown>,
    $meta: Meta,
    related?: IProfileRelated,
    keys?: IKeyLib,
    fail: DetailError = reason => new Error(reason),
    procedureError: ProcedureError = errorMessage => new Error(errorMessage),
): Promise<unknown> {
    const spec = profileSpec(object);
    const tables = relatedTables(spec, related);
    const {party, own} = splitPayload(spec, (params[spec.object] ?? {}) as Record<string, unknown>);

    if (spec.partyObject === 'person') {
        const personName = personNameOf(party);
        if (!personName) throw new Error('a person needs personName or a first and last name');
        party.personName = personName;
    } else if (!party.legalName) {
        throw new Error('an organisation needs legalName');
    }

    // The literal `uuid` marker is what makes the generic add generate the PK
    // and the `core_resource` row (the registration path in blong-access does
    // the same); a party row sent without it inserts no id at all.
    party[spec.partyKey] = 'uuid';

    const created = (await partyAdd({[spec.partyObject]: party}, $meta)) as Record<string, any>;
    const partyRow = created?.[spec.partyObject] ?? created;
    const id = partyRow?.[spec.partyKey] ?? partyRow?.[spec.key];
    if (!id) throw new Error(`party create returned no ${spec.partyKey}`);

    let details: Record<string, Array<Record<string, unknown>>> | undefined;
    if (spec.procedureName) {
        const hostKey = procedureKey(id);
        const payload = {
            [spec.object]: {...buffersToJson(toBinaryRecord(own)), [spec.key]: hostKey},
            ...procedureEnvelopes(tables, hostKey, params, keys!, fail),
            $audit: {actorId: procedureActor($meta, keys)},
        };
        details = (
            await callProfileProcedure(
                qb,
                spec,
                'add',
                payload as Record<string, unknown>,
                procedureError,
            )
        ).details;
    } else {
        const record = {...toBinaryRecord(own), [spec.key]: asBinary(id)};
        await qb.transaction(async (trx: KnexQb) => {
            await trx(spec.table).insert({
                ...record,
                ...trx.audit($meta, 'create', 'sport', spec.object),
            });
            await applyRelated(trx, spec, id, tables, params, keys!, $meta, fail);
        });
    }

    const main = {...party, ...own, [spec.key]: id};
    const result: Record<string, unknown> = {[spec.object]: main};
    if (details) attachProcedureDetails(spec, tables, details, result);
    else Object.assign(result, await readRelated(qb, tables, id));
    return result;
}

/**
 * `edit` — update the party half, then the profile half.
 *
 * The key never moves: it is the person's resource id, and the profile row is
 * the same human in another role.
 */
async function profileUpdate(
    qb: KnexQb,
    object: string,
    params: Record<string, unknown>,
    partyEdit: (params: unknown, meta: Meta) => Promise<unknown>,
    $meta: Meta,
    related?: IProfileRelated,
    keys?: IKeyLib,
    fail: DetailError = reason => new Error(reason),
    procedureError: ProcedureError = errorMessage => new Error(errorMessage),
): Promise<unknown> {
    const spec = profileSpec(object);
    const tables = relatedTables(spec, related);
    const payload = (params[spec.object] ?? {}) as Record<string, unknown>;
    const id = payload[spec.key];
    if (!id) throw new Error(`${spec.key} is required`);

    const {party, own} = splitPayload(spec, payload);
    if (spec.partyObject === 'person') {
        // The page shows the full name and does not take it, so the value it sends back is the one it
        // loaded — stale the moment a part is edited. The parts are the source of truth: when the form
        // sent any of them, the name is what they spell (the rule the create path applies too).
        const composed = composedNameOf(party);
        const personName = composed ?? personNameOf(party);
        if (personName) party.personName = personName;
    }

    if (Object.keys(party).length) {
        await partyEdit({[spec.partyObject]: {...party, [spec.partyKey]: id}}, $meta);
    }

    let details: Record<string, Array<Record<string, unknown>>> | undefined;
    if (spec.procedureName) {
        const hostKey = procedureKey(id);
        const payload = {
            [spec.object]: {...buffersToJson(toBinaryRecord(own)), [spec.key]: hostKey},
            ...procedureEnvelopes(tables, hostKey, params, keys!, fail),
            $audit: {actorId: procedureActor($meta, keys)},
        };
        details = (
            await callProfileProcedure(
                qb,
                spec,
                'edit',
                payload as Record<string, unknown>,
                procedureError,
            )
        ).details;
    } else {
        await qb.transaction(async (trx: KnexQb) => {
            const audit = trx.audit($meta, 'update', 'sport', spec.object);
            if (Object.keys(own).length || Object.keys(audit).length) {
                await trx(spec.table)
                    .where(spec.key, asBinary(id))
                    .update({...toBinaryRecord(own), ...audit});
            }
            await applyRelated(trx, spec, id, tables, params, keys!, $meta, fail);
        });
    }

    const main = {...party, ...own, [spec.key]: id};
    const result: Record<string, unknown> = {[spec.object]: main};
    if (details) attachProcedureDetails(spec, tables, details, result);
    else Object.assign(result, await readRelated(qb, tables, id));
    return result;
}

/**
 * `remove` — delete the profile row, then the party row behind it.
 *
 * The PK is shared: one person may hold two profiles (a coach who is also a
 * specialist), so the party row is only removed once no other profile table
 * still holds the id — otherwise the second role would lose its name.
 *
 * The profile row is deleted through the generic `remove` (`super.exec`), not with a
 * raw statement: rows of the realm that point at it (a participation, a campaign, a
 * qualification) are foreign keys, and the generic path is what cascades them when
 * the caller asked for it (`cascade`). The party row is deleted the same way once no
 * sibling profile holds the id, so the conferrals, attachments and affiliations that
 * hang off its `core_resource` row go with it — the orphans T-613 describes.
 *
 * `cascadeResource: false` on the profile step keeps the person's own resource out of
 * the profile cascade: while a sibling profile still holds the id, the conferrals a
 * person carries belong to the person, not to the role being removed.
 */
async function profileRemove(
    qb: KnexQb,
    object: string,
    params: Record<string, unknown>,
    partyRemove: (params: unknown, meta: Meta) => Promise<unknown>,
    $meta: Meta,
    selfRemove: (params: unknown, meta: Meta) => Promise<unknown>,
): Promise<unknown> {
    const spec = profileSpec(object);
    const payload = (params[spec.object] ?? params) as Record<string, unknown>;
    const id = payload[spec.key] ?? params[spec.key];
    if (!id) throw new Error(`${spec.key} is required`);

    const cascade = params.cascade === true;
    const key = asBinary(id);
    await selfRemove({[spec.key]: id, cascade, cascadeResource: false}, $meta as never);

    // Each profile table has its own key column, so the sibling check asks each
    // spec for its own.
    const held = await Promise.all(
        Object.values(SPECS)
            .filter(sibling => sibling.table !== spec.table)
            .map(sibling => qb(sibling.table).where(sibling.key, key).first(sibling.key)),
    );
    if (held.some(Boolean)) return {[spec.object]: {...payload, [spec.key]: id}};

    // `remove` reads the key at the top level of the payload, not nested under
    // the object — a `{person: {personId}}` call is refused as a missing key.
    await partyRemove({[spec.partyKey]: id, cascade}, $meta);
    return {[spec.object]: {...payload, [spec.key]: id}};
}

export default library(({lib, errors}) => {
    const keys = lib as unknown as IKeyLib;
    /** `sport.invalidDetail` — a malformed related-detail envelope or added row. */
    const fail: DetailError = reason =>
        (errors.sportInvalidDetail as (params: unknown) => Error)({params: {reason}});
    /** `knex.procedure` — a failure row returned by the generated procedure. */
    const procedureError: ProcedureError = errorMessage =>
        (errors['knex.procedure'] as (params: unknown) => Error)({params: {errorMessage}});
    return {
        profileSpec,
        profileFind,
        profileGet: (
            qb: KnexQb,
            object: string,
            params: Record<string, unknown>,
            related?: IProfileRelated,
        ) => profileGet(qb, object, params, related, procedureError),
        profileCreate: (
            qb: KnexQb,
            object: string,
            params: Record<string, unknown>,
            partyAdd: (params: unknown, meta: Meta) => Promise<unknown>,
            $meta: Meta,
            related?: IProfileRelated,
        ) =>
            profileCreate(qb, object, params, partyAdd, $meta, related, keys, fail, procedureError),
        profileUpdate: (
            qb: KnexQb,
            object: string,
            params: Record<string, unknown>,
            partyEdit: (params: unknown, meta: Meta) => Promise<unknown>,
            $meta: Meta,
            related?: IProfileRelated,
        ) =>
            profileUpdate(
                qb,
                object,
                params,
                partyEdit,
                $meta,
                related,
                keys,
                fail,
                procedureError,
            ),
        profileRemove,
    };
});
