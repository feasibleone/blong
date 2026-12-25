import {ulid, withProgress} from '@feasibleone/blong-lib';
import {
    adapter,
    MIGRATION_ACTOR_ID,
    sourceOf,
    type Adapter,
    type Errors,
    type IErrorMap,
    type IHandlerProxy,
    type IMeta,
    type IModelSpec,
    type IObjectSchema,
    type Knex,
    type TQueryBuilder,
} from '@feasibleone/blong/types';
import KnexLib from 'knex';
import crypto from 'node:crypto';
import {basename} from 'node:path';
import {type TFunction, type TObject} from 'typebox';
import {v4} from 'uuid';
import yaml from 'yaml';
import {methodParts} from '../../lib.ts';
import {
    aclActionId,
    aclActionName,
    aclActorId,
    aclActorOf,
    aclAllowed,
    aclCheckSql,
    aclConfig,
    aclEntityOf,
    aclKeyColumn,
} from '../impl/acl.ts';
import {createPathRefresh, type IPathRefresh} from '../impl/pathRefresh.ts';
import {
    auditColumnNames,
    auditStamp,
    auditUpdateColumns,
    discoverAuditColumns,
    qualifiedTableName,
    tableDialect,
    type AuditColumnMap,
    type TAuditMode,
} from '../schema/knex/audit.ts';
import {withPublicKeyRetrieval} from '../schema/knex/auth.ts';
import {
    binaryToStr,
    discoverBinaryColumns,
    isBinaryColumn,
    prepareInputParams,
    prepareResultRow,
    prepareResultRows,
    strToBinary,
} from '../schema/knex/binary.ts';
import {ensureDatabase} from '../schema/knex/database.ts';
import {
    discoverDateColumns,
    prepareDateParams,
    type DateColumnMap,
} from '../schema/knex/datetime.ts';
import {wrapKnex} from '../schema/knex/json.ts';
import {
    generateMultiCrudProcedure,
    writeProcedureArtifact,
    type IModelProcedureEntry,
    type TTableLookup,
} from '../schema/knex/multiCrud.ts';
import {
    assembleMultiCrudResponse,
    executeMultiCrudProcedure,
} from '../schema/knex/multiCrudExec.ts';
import {normalizeOrderBy, orderableTerms} from '../schema/knex/order.ts';
import {
    cascadeDelete,
    countDependants,
    discoverRelations,
    type IRelationIndex,
} from '../schema/knex/relations.ts';
import {
    bindSyntheticHandlers,
    schemaProcedureBindImpl,
    schemaProcedureSyncImpl,
} from '../schema/knex/schemaMysql.ts';
import {
    attachHandlers,
    schemaTableConstraintSyncImpl,
    schemaTableSyncImpl,
} from '../schema/knex/schemaTable.ts';
import {
    misorderedForeignKeys,
    orderSchemaTables,
    type IResolvedSchemaTable,
    type SchemaTableConfig,
} from '../schema/knex/tableOrder.ts';
import {
    type IAclTableSpec,
    type IConfig,
    type IEdgeBinding,
    type IKnexConfig,
    type ISchemaTable,
    type ITableConstraints,
} from '../schema/knex/types.ts';
import {
    methodId,
    propDefault,
    propType,
    readSqlFiles,
    snakeToCamel,
    type IColumnSchema,
} from '../schema/knex/utils.ts';

// Helpers to access the binary-column map stored on the adapter context.
// Cast through `any` because the base `ServerContext & BrowserContext` type
// doesn't include this runtime property.
function getBinaryCols(ctx: object): Map<string, Set<string>> | undefined {
    return (ctx as Record<string, unknown>).binaryColumns as Map<string, Set<string>> | undefined;
}
function setBinaryCols(ctx: object, map: Map<string, Set<string>>): void {
    (ctx as Record<string, unknown>).binaryColumns = map;
}

// Helpers to access the date-column map stored on the adapter context.
function getDateCols(ctx: object): DateColumnMap | undefined {
    return (ctx as Record<string, unknown>).dateColumns as DateColumnMap | undefined;
}
function setDateCols(ctx: object, map: DateColumnMap): void {
    (ctx as Record<string, unknown>).dateColumns = map;
}

// Helpers to access the audit-column map stored on the adapter context.
function getAuditCols(ctx: object): AuditColumnMap | undefined {
    return (ctx as Record<string, unknown>).auditColumns as AuditColumnMap | undefined;
}
function setAuditCols(ctx: object, map: AuditColumnMap): void {
    (ctx as Record<string, unknown>).auditColumns = map;
}

function auditKey(ctx: object, subject: string, object: string): string {
    return qualifiedTableName(subject, object, tableDialect((ctx as {queryBuilder?: unknown}).queryBuilder));
}

/**
 * Drop the audit columns a caller sent from a write payload.
 *
 * A read of a resource-backed row returns the `core_resource` audit columns
 * (`resourceCreatedAt`, …), and a form posts the row it loaded back; writing
 * those to the entity table is an unknown column. An adopted table's own audit
 * columns are also overwritten by the stamp rather than trusted from the caller.
 */
export function stripAuditFields(
    ctx: object,
    subject: string,
    object: string,
    resourceBacked: boolean,
    row: Record<string, unknown>,
): Record<string, unknown> {
    const map = getAuditCols(ctx);
    const names = auditColumnNames(
        map?.get(auditKey(ctx, subject, object)),
        resourceBacked ? map?.get(auditKey(ctx, 'core', 'resource')) : undefined,
    );
    for (const name of names) delete row[name];
    return row;
}

function stampAudit(
    ctx: object,
    subject: string,
    object: string,
    mode: TAuditMode,
    $meta: Partial<IMeta> | undefined,
    now: unknown,
): Record<string, unknown> {
    const stamped = auditStamp(
        getAuditCols(ctx),
        auditKey(ctx, subject, object),
        mode,
        $meta,
        now,
    );
    for (const [key, value] of Object.entries(stamped)) {
        if (typeof value === 'string' && key.endsWith('By')) {
            try {
                stamped[key] = strToBinary(value);
            } catch {
                // An actor that is not a 16-byte resource id has no resource row,
                // so the column stays null rather than holding an unreadable key.
                stamped[key] = null;
            }
        }
    }
    return stamped;
}

/**
 * The params a statement binds for `table`: binary columns as Buffers, date
 * columns as the literals MySQL parses. Every write and every `where` goes
 * through here, so a handler that bypasses the schema codec (a permissive
 * validation override, a raw knex call in a realm) still stores a valid date
 * (@@F-697).
 */
function prepareParams(
    ctx: object,
    table: string,
    params: Record<string, unknown>,
): Record<string, unknown> {
    return prepareDateParams(
        prepareInputParams(params, getBinaryCols(ctx), table),
        getDateCols(ctx),
        table,
    );
}

// The foreign-key index, discovered once per connection.
function getRelations(ctx: object): IRelationIndex | undefined {
    return (ctx as Record<string, unknown>).relations as IRelationIndex | undefined;
}
function setRelations(ctx: object, index: IRelationIndex): void {
    (ctx as Record<string, unknown>).relations = index;
}

/** A model spec collected from the adapter's `createHandlers` model path (`@@D-1351`). */
export interface ICollectedModel {
    spec: IModelSpec;
    /** Absolute source file path of the loaded model module, when the loader knew it. */
    source?: string;
}

/** The model specs collected on the adapter context, keyed by `subject.object`. */
export function getModelSpecs(ctx: object): Map<string, ICollectedModel> | undefined {
    return (ctx as Record<string, unknown>).modelSpecs as
        | Map<string, ICollectedModel>
        | undefined;
}

export function setModelSpecs(ctx: object, map: Map<string, ICollectedModel>): void {
    (ctx as Record<string, unknown>).modelSpecs = map;
}

/** The generated multi-crud procedures available to generic CRUD, keyed by model. */
export function getModelProcedures(
    ctx: object,
): Map<string, IModelProcedureEntry> | undefined {
    return (ctx as Record<string, unknown>).modelProcedures as
        | Map<string, IModelProcedureEntry>
        | undefined;
}

export function setModelProcedures(
    ctx: object,
    map: Map<string, IModelProcedureEntry>,
): void {
    (ctx as Record<string, unknown>).modelProcedures = map;
}

/** Resolve the schema lookup the multi-crud generator consults. */
function schemaTableLookup(
    objectSchema: IObjectSchema,
    config: {schema?: {tables?: Record<string, number | ISchemaTable | TObject>}},
): TTableLookup {
    return (key: string) => {
        const [subject, object] = key.split('.');
        if (!subject || !object) return undefined;
        const tableConfig = config.schema?.tables?.[key];
        if (tableConfig === undefined) {
            const definition = objectSchema[subject]?.[object];
            return definition ? {definition} : undefined;
        }
        const resolved = resolveTableSpec(objectSchema, tableConfig, subject, object);
        if (!resolved.definition) return undefined;
        return {
            definition: resolved.definition,
            spec: {
                definition: resolved.definition,
                resource: resolved.resource
                    ? resolved.nameColumn
                        ? {nameColumn: resolved.nameColumn}
                        : true
                    : undefined,
                edges: resolved.edges,
                acl: resolved.acl,
            },
        };
    };
}

/**
 * Generate the procedures of every opted-in model collected on the adapter
 * context. A misconfigured model throws during schema sync; outside sync it is
 * warned about and skipped.
 */
export async function collectModelProcedures(
    config: IConfig,
    objectSchema: IObjectSchema,
    log: {warn?: (data: object, msg: string) => void} | undefined,
    strict: boolean,
): Promise<Map<string, IModelProcedureEntry>> {
    const result = new Map<string, IModelProcedureEntry>();
    const specs = getModelSpecs(config.context);
    if (!specs?.size) return result;
    const lookup = schemaTableLookup(objectSchema, config);
    for (const [key, entry] of specs) {
        if (entry.spec.storedProcedure !== true) continue;
        try {
            const generated = await generateMultiCrudProcedure({
                model: entry.spec,
                lookup,
                sourceName: entry.source ? basename(entry.source) : undefined,
            });
            result.set(key, {
                name: generated.name,
                sql: generated.sql,
                layout: generated.layout,
                source: entry.source,
            });
        } catch (error) {
            if (strict) throw error;
            log?.warn?.(
                {model: key, error: error instanceof Error ? error.message : String(error)},
                'multi-crud model procedure generation failed; falling back to inline CRUD',
            );
        }
    }
    return result;
}

/**
 * Whether a `core_resource` row exists for `id` — a shared PK may be one.
 *
 * A database that only carries a realm's own tables has no `core_resource`: the
 * binary key is then not resource-backed, and the table's own foreign keys are
 * the only references to count. Asking about a table that is not there used to
 * replace the foreign-key refusal with `ER_NO_SUCH_TABLE`.
 */
async function existingResource(qb: Knex, id: Buffer): Promise<unknown> {
    try {
        const row = (await qb('core_resource').where('resourceId', id).first('resourceId')) as
            | {resourceId?: unknown}
            | undefined;
        return row?.resourceId;
    } catch (error) {
        const {errno, code} = (error ?? {}) as {errno?: unknown; code?: unknown};
        if (errno === 1146 || code === 'ER_NO_SUCH_TABLE') return undefined;
        throw error;
    }
}

/**
 * How a referring table reads in a message: `sport_conferral` in the `sport`
 * subject is a "conferral", `party_person` a "person".
 */
function dependantLabel(subject: string, table: string): string {
    const prefix = `${subject}_`;
    const name = table.startsWith(prefix) ? table.slice(prefix.length) : table;
    return name.replace(/_/g, ' ');
}

/** ER_ROW_IS_REFERENCED_2 — a parent row a foreign key still points at. */
function isForeignKeyRefusal(error: unknown): boolean {
    const {errno, code} = (error ?? {}) as {errno?: unknown; code?: unknown};
    return errno === 1451 || code === 'ER_ROW_IS_REFERENCED_2';
}

/** The shared rebuild coordinator this connection's edge writers defer through. */
function getPathRefresh(ctx: object | undefined): IPathRefresh | undefined {
    return (ctx as {pathRefresh?: IPathRefresh} | undefined)?.pathRefresh;
}
function setPathRefresh(ctx: object, coordinator: IPathRefresh): void {
    (ctx as {pathRefresh?: IPathRefresh}).pathRefresh = coordinator;
}

/**
 * The coordinator for `config`, created on first use.
 *
 * The schema is not always resolved when the adapter builds its context (which is
 * why `start` tries as well), so this is the place that guarantees one exists
 * before a seed merge asks for it.
 */
function ensurePathRefresh(config: {
    context?: object;
    schema?: {accessPathRefresh?: boolean};
}): IPathRefresh | undefined {
    const existing = getPathRefresh(config.context);
    if (existing) return existing;
    if (!config.schema?.accessPathRefresh || !config.context) return undefined;
    const created = createPathRefresh();
    setPathRefresh(config.context, created);
    return created;
}

export type {IConfig, ISchemaTable} from '../schema/knex/types.ts';

/**
 * Verify that each generated model procedure exists in the database (the
 * release/microservice path where schema is not synced). Missing procedures
 * are warned about and removed from the map so generic CRUD falls back to its
 * inline path (`@@D-1351`).
 */
export async function verifyModelProcedures(
    knex: Knex,
    procedures: Map<string, IModelProcedureEntry>,
    log: {warn?: (data: object, msg: string) => void} | undefined,
): Promise<string[]> {
    const database =
        (knex as unknown as {client?: {config?: {connection?: {database?: string}}}})?.client
            ?.config?.connection?.database;
    const missing: string[] = [];
    for (const [key, procedure] of procedures) {
        let exists = true;
        if (database) {
            const rows = (await knex
                .select('ROUTINE_NAME')
                .from('information_schema.ROUTINES')
                .where('ROUTINE_SCHEMA', database)
                .where('ROUTINE_NAME', procedure.name)
                .where('ROUTINE_TYPE', 'PROCEDURE')) as unknown[];
            exists = rows.length > 0;
        }
        if (!exists) {
            log?.warn?.(
                {model: key, procedure: procedure.name},
                'generated multi-crud procedure missing; falling back to inline CRUD',
            );
            missing.push(key);
            procedures.delete(key);
        }
    }
    return missing;
}

export const errorMap: IErrorMap = {
    // The method and the verb are in the *message*, not only in the log: this is the
    // one refusal a reader cannot attribute from the error name, and a caller who saw
    // it in a dialog spent a day looking for a reserved word that was not there
    // (`@@T-599` → `@@D-742`).
    'knex.generic': 'Knex Error: no operation for {operation} in {method}',
    'knex.invalid': 'Invalid Knex Operation',
    'knex.notFound': 'Knex Not Found',
    'knex.exists': 'Knex Exists',
    'knex.unique': 'Knex Unique',
    'knex.missingKey': 'Missing key value for {key}',
    'knex.procedure': 'Database procedure failed: {errorMessage}',
    // A delete that a foreign key refuses: the caller needs to know what still
    // points at the record, not the constraint name MySQL reported (`@@D-784`).
    'knex.referenced': 'Cannot delete this {object}: {references} still refer to it',
    // Record-level (ACL) refusals from the generic CRUD — the same `acl.*` family
    // the access realm declares, so a caller sees one error name wherever the
    // check runs (adapter or realm handler).
    'acl.denied': {message: 'Not allowed to access this record', statusCode: 403},
    'acl.scopeDenied': {
        message: 'Not allowed to create a record in this scope',
        statusCode: 403,
    },
    // A single-record read refuses with "not found" so it does not leak existence.
    'acl.notFound': {message: 'Record not found', statusCode: 404},
};

let _errors: Errors<typeof errorMap>;

/**
 * Log MySQL deadlock details (including the offending query) in dev mode.
 * Called from the `wrapKnex` `onDeadlock` hook for every query path through the
 * wrapped knex: CRUD builders, `raw()`/stored-procedure calls, schema sync and
 * seed merges, and queries inside `transaction()` blocks.
 */
export function logKnexDeadlock(
    config: {debug?: boolean; logLevel?: string},
    log: unknown,
    error: unknown,
): void {
    if (!config.debug && config.logLevel !== 'debug') return;
    const err = error as {
        message?: string;
        code?: string;
        errno?: number;
        sql?: string;
        sqlMessage?: string;
    };
    (log as {error?: (...args: unknown[]) => void})?.error?.(
        {
            err: err.message ?? err,
            code: err.code,
            errno: err.errno,
            sql: err.sql,
            sqlMessage: err.sqlMessage,
        },
        'knex deadlock',
    );
}

/**
 * Log transient MySQL connection-error details (including the offending query)
 * in dev mode. Called from the `wrapKnex` `onConnectionError` hook whenever a
 * query path through the wrapped knex fails with a fatal/connection error
 * (`PROTOCOL_CONNECTION_LOST` and similar) — whether or not retry is enabled.
 * This is the diagnostics breadcrumb for the intermittent CI connection drops:
 * it records which query failed and how the pool was doing at that moment.
 */
/**
 * Log a connection's own `error` event.
 *
 * Unconditionally, unlike {@link logKnexConnectionError}: an error on the *socket* is not a query the
 * pool will retry, it is a connection that died, and it is quiet only when nobody is watching —
 * which is exactly the case that cost a run its life (T-250).
 */
export function logKnexConnectionEvent(log: unknown, error: unknown): void {
    const err = error as {message?: string; code?: string; errno?: number};
    (log as {warn?: (...args: unknown[]) => void})?.warn?.(
        {err: err?.message ?? String(error), code: err?.code, errno: err?.errno},
        'a database connection failed; the pool opens another',
    );
}

/**
 * The pool options, with an `error` listener on every connection the pool creates.
 *
 * A connection's own `error` event belongs to the socket rather than to a call: mysql2 emits it
 * there, no promise ever rejects, and with no listener Node ends the process. That is how a
 * `getaddrinfo EAI_AGAIN` for a database name that did not resolve took a whole run down, from a
 * path documented as warn-and-continue (`createDatabase`'s catch never saw it — the event was on the
 * connection, not in the `await`). `afterCreate` is the one place that covers every connection the
 * pool will ever open, replacements included, and it runs the pool's own hook when one is configured
 * rather than replacing it.
 */
export const poolOptionsWithConnectionLogging = (
    configured: Record<string, unknown> | undefined,
    log: unknown,
): Record<string, unknown> => ({
    ...(configured ?? {}),
    afterCreate: (connection: unknown, done: (error?: Error) => void): void => {
        (connection as {on?: (event: string, listener: (error: unknown) => void) => void})?.on?.(
            'error',
            (error: unknown) => logKnexConnectionEvent(log, error),
        );
        const own = configured?.afterCreate;
        if (typeof own === 'function')
            (own as (c: unknown, d: (e?: Error) => void) => void)(connection, done);
        else done();
    },
});

export function logKnexConnectionError(
    config: {debug?: boolean; logLevel?: string},
    log: unknown,
    error: unknown,
): void {
    if (!config.debug && config.logLevel !== 'debug') return;
    const err = error as {
        message?: string;
        code?: string;
        errno?: number;
        fatal?: boolean;
        sql?: string;
        sqlMessage?: string;
    };
    (log as {error?: (...args: unknown[]) => void})?.error?.(
        {
            err: err.message ?? err,
            code: err.code,
            errno: err.errno,
            fatal: err.fatal,
            sql: err.sql,
            sqlMessage: err.sqlMessage,
        },
        'knex connection error',
    );
}

export default adapter<IConfig>(({utError, schema: objectSchema}) => {
    _errors ||= utError.register(errorMap);

    /**
     * Master-detail: tables of `subject` whose schema declares a FK constraint
     * to the master's PK (`${subject}.${object}.${keyName}`). These are the
     * detail tables of `${subject}.${object}` — `add`/`edit` persist sibling
     * detail arrays into them and `get` returns their rows alongside the master.
     */
    const detailTables = (subject: string, object: string, keyName: string) => {
        const masterRef = `${subject}.${object}.${keyName}`;
        const result: Array<{table: string; fkColumn: string}> = [];
        for (const [name, definition] of Object.entries(objectSchema[subject] ?? {})) {
            if (name === object) continue;
            const foreign = (
                definition as {
                    constraints?: {foreign?: Record<string, string>};
                }
            )?.constraints?.foreign;
            if (!foreign) continue;
            const fkColumn = Object.keys(foreign).find(col => foreign[col] === masterRef);
            if (fkColumn) result.push({table: `${subject}_${name}`, fkColumn});
        }
        return result;
    };

    return {
        activation: {
            default: {
                type: 'knex',
                knex: {
                    client: 'mysql2',
                    connection: {
                        host: 'localhost',
                    },
                },
            },
        },
        async start() {
            const knexConfig = this.config.knex;
            // MySQL 8's default `caching_sha2_password` needs the server's key on a first login, and
            // mysql2 refuses to fetch it over a plain connection unless it is asked to (`@@D-1165`).
            // Applied to both connections this adapter opens: the bootstrap one and the pool.
            const connection = withPublicKeyRetrieval(knexConfig.connection);
            // `connect: false` also covers this: `ensureDatabase` opens a connection of its own.
            if (knexConfig.createDatabase && this.config.connect !== false) {
                try {
                    const {created, database} = await ensureDatabase(connection ?? {});
                    if (created) {
                        this.signal?.frameworkDbDatabaseCreated?.({database});
                    }
                } catch (error) {
                    // Warn-and-continue: schema sync will surface the real error.
                    this.signal?.frameworkDbDatabaseCreateFailed?.({
                        error: (error as {message?: string}).message ?? String(error),
                    });
                }
            }
            this.config.context = {
                queryBuilder: wrapKnex(
                    KnexLib({
                        ...this.config.knex,
                        ...(connection && {connection}),
                        pool: poolOptionsWithConnectionLogging(this.config.knex.pool, this.log),
                    } as IKnexConfig),
                    {
                        onDeadlock: error => logKnexDeadlock(this.config, this.log, error),
                        onConnectionError: error =>
                            logKnexConnectionError(this.config, this.log, error),
                        retry: this.config.knex.retry,
                        audit: (subject, object, mode, $meta, now) =>
                            stampAudit(this.config.context, subject, object, mode, $meta, now),
                    },
                ) as unknown as TQueryBuilder,
                // The shared rebuild: every edge writer defers through it while the
                // seed phase is open, which is what keeps the rebuild behind the
                // last write (`pathRefresh.ts`, T-174). Only a schema that declares
                // the procedure gets one.
                ...(this.config.schema?.accessPathRefresh
                    ? {pathRefresh: createPathRefresh()}
                    : {}),
            };
            super.connect();
            return super.start();
        },
        async stop(...params: unknown[]) {
            let result;
            try {
                await this.config.context.queryBuilder?.destroy();
            } finally {
                this.config.context = {};
                result = await super.stop(...params);
            }
            return result;
        },
        /**
         * After the Knex pool is ready, optionally sync the declared schema
         * (tables + procedures) and bind all DB procedures as synthetic handlers.
         *
         * When `config.namespace` is set, CRUD handlers are also auto-bound for
         * every declared table, making them reachable via normal framework
         * dispatch without writing handler files.
         */
        async ready(this: Adapter<IConfig>) {
            const schema = this.config.schema;
            const knex = this.config.context?.queryBuilder;
            // A detached adapter (`connect: false`) loads and registers without touching the
            // database: the schema sync, the seeds, the procedure binding (which lists them from
            // `information_schema`), the path drain and the binary-column discovery are all queries,
            // and the key exists for a run that only plans — `k8s` derives a tree and exits, and the
            // database it would connect to is the deployment's, which in a first deployment or a CI
            // run does not exist yet (T-235). The *policy* is the owning realm's, not this adapter's:
            // see the `k8s` block in `core/blong-server/adapter/db.ts`.
            const connecting = this.config.connect !== false;
            const self = this as unknown as Record<string, unknown>;
            const collectedModels =
                knex && connecting
                    ? await collectModelProcedures(
                          this.config,
                          objectSchema,
                          this.log,
                          schema?.sync === true,
                      )
                    : new Map<string, IModelProcedureEntry>();
            if (knex && connecting) {
                for (const [key, procedure] of collectedModels) {
                    const written = writeProcedureArtifact(
                        procedure.source,
                        procedure.name,
                        procedure.sql,
                    );
                    if (written)
                        this.log?.debug?.({model: key, file: written}, 'wrote generated model procedure');
                }
            }

            if (schema?.sync && knex && connecting) {
                // Order by the declaring realm's position in the adapter's attach order and then
                // by the realm's own numbers, so a number never mentions another realm
                // (`@@D-1176` `@@D-1177`). Resolve each declaration once: the table pass, the
                // constraint pass and the cross-realm check all read this list.
                const ordered = orderSchemaTables(
                    schema.tables as Record<string, SchemaTableConfig> | undefined,
                    this.registry?.configContributions?.(this as unknown as object),
                );
                const resolved: IResolvedSchemaTable[] = [];
                for (const entry of ordered) {
                    const [subject, object] = entry.table.split('.');
                    const {definition} = resolveTableSpec(
                        objectSchema,
                        entry.config,
                        subject,
                        object,
                    );
                    if (!definition) continue;
                    resolved.push({
                        table: entry.table,
                        tableName: entry.table.replaceAll('.', '_'),
                        realm: entry.realm,
                        realmRank: entry.realmRank,
                        definition,
                    });
                }
                this.log?.debug?.(
                    {tables: resolved.map(entry => entry.tableName)},
                    'schema sync table order',
                );
                for (const {table, realm, target, targetRealm} of misorderedForeignKeys(resolved)) {
                    this.log?.warn?.(
                        {table, realm, target, targetRealm},
                        `foreign key ${table} -> ${target} names a realm listed later; list ` +
                            `'${targetRealm}' before '${realm}' in the suite's children`,
                    );
                }
                const dropColumns = schema.dropColumns ?? false;
                const tableDefs: Array<{tableName: string; definition: TObject}> = [];
                let syncedTables = 0;
                await withProgress(
                    this.log,
                    'schema table sync',
                    (async () => {
                        for (const {tableName, definition} of resolved) {
                            await schemaTableSyncImpl(knex, tableName, definition, {
                                dropColumns,
                            });
                            tableDefs.push({tableName, definition});
                            syncedTables += 1;
                        }
                    })(),
                    {
                        getProgress: () => ({done: syncedTables, total: resolved.length}),
                    },
                );

                // Second pass: apply constraints (PKs, unique, indexes, FKs) now
                // that all tables exist.
                let syncedConstraints = 0;
                await withProgress(
                    this.log,
                    'schema constraint sync',
                    (async () => {
                        for (const {tableName: sqlName, definition} of tableDefs) {
                            // eslint-disable-next-line @typescript-eslint/no-explicit-any
                            const constraints = (definition as any).constraints as
                                | ITableConstraints
                                | undefined;
                            if (constraints) {
                                await schemaTableConstraintSyncImpl(knex, sqlName, constraints);
                                syncedConstraints += 1;
                            }
                        }
                    })(),
                    {
                        getProgress: () => ({done: syncedConstraints, total: tableDefs.length}),
                    },
                );

                // Collect procedure definitions: core helpers first, then scanned
                // folders/inline, then generated model procedures (`@@D-1348`
                // `@@D-1351`).
                const declaredDefs: Array<{name: string; sql: string}> = [];
                const procedurePaths = new Set<string>(schema.procedurePaths ?? []);
                for (const contribution of this.registry
                    ?.configContributions?.(this as unknown as object)
                    ?.values() ?? []) {
                    const paths = (
                        contribution as {schema?: {procedurePaths?: string[]}} | undefined
                    )?.schema?.procedurePaths;
                    for (const folder of paths ?? []) procedurePaths.add(folder);
                }
                for (const folder of procedurePaths) declaredDefs.push(...readSqlFiles(folder));
                for (const [name, sql] of Object.entries(schema.procedures ?? {}))
                    declaredDefs.push({name, sql});
                const coreHelperDefs = declaredDefs.filter(def => def.name.startsWith('_core_'));
                const otherDefs = declaredDefs.filter(def => !def.name.startsWith('_core_'));
                const modelDefs = [...collectedModels.values()].map(procedure => ({
                    name: procedure.name,
                    sql: procedure.sql,
                }));
                const procedureDefs = [...coreHelperDefs, ...otherDefs, ...modelDefs];
                if (procedureDefs.length > 0)
                    await withProgress(
                        this.log,
                        'schema procedure sync',
                        schemaProcedureSyncImpl(knex, procedureDefs),
                    );
            }
            if (knex && connecting && !schema?.sync) {
                // Release/microservice runs do not sync schema: verify each
                // generated procedure exists and fall back to the inline path
                // when the database lacks it (`@@D-1351`).
                await verifyModelProcedures(knex, collectedModels, this.log);
            }
            if (knex && connecting) setModelProcedures(this.config.context, collectedModels);
            if (knex && connecting) {
                const auditCols = await discoverAuditColumns(knex);
                setAuditCols(this.config.context, auditCols);
            }

            if (schema && knex && connecting) {
                // Bind all DB procedures as synthetic handlers (skips `_`-prefixed).
                await bindSyntheticHandlers(self, knex);
            }
            if (schema?.seed && connecting) {
                // Seed merges write `core_triple` edges and skip the rebuild by
                // default (see the deferral in `core.triple.merge`): each of them
                // counts itself in a durable generation, and the batch ends with
                // ONE rebuild through the coordinator, which waits for this
                // process's writers first and then rebuilds while the counters say
                // the paths are behind.  That is what makes the rebuild follow the
                // last write — a rebuild per merge is neither wanted (redundant
                // full rebuilds, and the write-vs-rebuild deadlock between
                // concurrent merges) nor sufficient, because a rebuild that merely
                // happened to be last left edges out of the paths until the next
                // start (T-174).
                const pathRefresh = ensurePathRefresh(this.config);
                let currentSeed = '';
                const seedPhase = async () => {
                    await withProgress(
                        this.log,
                        'seed data',
                        (async () => {
                            // 1. Process production seeds (db.asset modules)
                            await processSeedAssets(
                                this,
                                /\.db\.asset$/,
                                name => (currentSeed = name),
                            );
                            // 2. Process test seeds (dbTest.asset modules) only when dbTest is enabled
                            if (schema?.dbTest) {
                                await processSeedAssets(
                                    this,
                                    /\.dbTest\.asset$/,
                                    name => (currentSeed = name),
                                );
                            }
                        })(),
                        {
                            getProgress: () => ({current: currentSeed || 'starting'}),
                        },
                    );
                };
                if (pathRefresh) await pathRefresh.defer(knex, seedPhase);
                else await seedPhase();
            }
            if (knex && connecting) {
                // Every start makes the flattened paths catch up, whatever left them
                // behind: a writer in another process that counted its edges and died
                // before the batch owed the rebuild, or a rebuild that could not
                // finish. The counters are durable and every rebuild publishes what
                // it covered, so this is a no-op after a clean shutdown and the one
                // repair a crash needs — without waiting for the next write, and
                // without assuming any ordering between processes.
                const pathRefresh = ensurePathRefresh(this.config);
                if (pathRefresh) await pathRefresh.drain(knex);
            }

            // Discover binary(16) columns for Buffer <-> string conversion, the
            // date columns whose ISO values MySQL will not parse as-is, and the
            // foreign keys a scan or a cascade walks.
            if (knex && connecting) {
                setBinaryCols(this.config.context, await discoverBinaryColumns(knex));
                setDateCols(this.config.context, await discoverDateColumns(knex));
                setRelations(this.config.context, await discoverRelations(knex));
            }

            return super.ready();
        },
        async configChanged(
            diff: Map<string, {prev: unknown; next: unknown}>,
            next: unknown,
            _prev: unknown,
        ) {
            const knexChanged = Array.from(diff.keys()).some(
                (key: string) =>
                    key === this.config.id + '.knex' || key.startsWith(this.config.id + '.knex.'),
            );
            if (!knexChanged) return;
            await this.config.context?.queryBuilder?.destroy();
            const newKnexConfig =
                ((next as Record<string, unknown>)?.[this.config.id] as Record<string, unknown>)?.[
                    'knex'
                ] ?? this.config.knex;
            this.config.knex = newKnexConfig as IKnexConfig;
            this.config.context = {
                queryBuilder: wrapKnex(KnexLib(newKnexConfig as object), {
                    onDeadlock: error => logKnexDeadlock(this.config, this.log, error),
                    onConnectionError: error =>
                        logKnexConnectionError(this.config, this.log, error),
                    retry: (newKnexConfig as IKnexConfig).retry ?? this.config.knex.retry,
                    audit: (subject, object, mode, $meta, now) =>
                        stampAudit(this.config.context, subject, object, mode, $meta, now),
                }) as unknown as TQueryBuilder,
                ...(this.config.schema?.accessPathRefresh
                    ? {pathRefresh: createPathRefresh()}
                    : {}),
            };
        },
        async exec(
            params: {
                key?: string;
                select?: string;
                order?: Parameters<Knex.QueryInterface['orderBy']>[0];
                orderBy?: Parameters<Knex.QueryInterface['orderBy']>[0];
                limit?: number;
                offset?: number;
                paging?: {pageNumber: number; pageSize: number};
                filterBy?: Record<string, unknown>;
            } & Record<string, unknown>,
            $meta: IMeta,
        ) {
            const {method} = $meta;
            const [subject, object, operation] = method!.split('.');
            // The language this read answers in: a translated column is joined and
            // coalesced with the stored name, so no data is translated in the client.
            // `@@D-635`
            const language = requestLanguage($meta);
            // `{subject}.dropdown.list` — auto-bound dropdown lists for every
            // resource-backed table of the subject (see `_dropdownList`).
            if (object === 'dropdown' && operation === 'list') {
                return (
                    this as unknown as {
                        _dropdownList(s: string, meta?: IMeta): Promise<unknown>;
                    }
                )._dropdownList(subject, $meta);
            }
            // Structure discovery for the commander explorer:
            //   `{ns}.schema.list` — databases/schemas on the server
            //   `{ns}.table.list`  — tables in a schema (params.schema)
            if (object === 'schema' && operation === 'list') {
                const qb = this.config.context.queryBuilder!;
                const rows = await qb
                    .select('SCHEMA_NAME as schemaName')
                    .from('information_schema.schemata')
                    .orderBy('SCHEMA_NAME');
                return {items: rows as Array<{schemaName: string}>};
            }
            if (object === 'table' && operation === 'list') {
                const qb = this.config.context.queryBuilder!;
                // When no schema is given, scope to the adapter's own database so
                // the explorer lists the app's tables only — not every schema the
                // connection can see (information_schema, mysql, other realms' DBs).
                const schema = (params as Record<string, unknown>).schema as string | undefined;
                const database =
                    schema ??
                    (this.config.knex?.connection as {database?: string} | undefined)?.database;
                let query = qb
                    .select('TABLE_NAME as tableName', 'TABLE_TYPE as tableType')
                    .from('information_schema.tables')
                    .orderBy('TABLE_NAME');
                if (database) query = query.where('TABLE_SCHEMA', database);
                const rows = await query;
                // Drop leftover template/placeholder tables (e.g. `$subject_$object`
                // from an unresolved schema seed) — they are not real, queryable
                // tables and clicking them would surface a "table doesn't exist".
                const junk = /[\${}]/;
                // Only the tables this subject owns (`{subject}_*`) are reachable
                // via the generic `{subject}.{object}` CRUD triples; strip the
                // `{subject}_` prefix so `access.{tableName}.find` resolves to the
                // actual table (`access.user.find` → `access_user`), instead of
                // double-prefixing (`access.access_user.find` → `access_access_user`).
                const prefix = `${subject}_`;
                return {
                    items: (rows as Array<{tableName: string; tableType: string}>)
                        .filter(row => !junk.test(row.tableName))
                        .filter(row => row.tableName.startsWith(prefix))
                        .map(row => ({
                            tableName: row.tableName.slice(prefix.length),
                            tableType: row.tableType,
                        })),
                };
            }
            const table = `${subject}_${object}`;
            // An opted-in model routes get/add/edit through its generated
            // procedure (`@@D-1352`). The CALL runs on the top-level query
            // builder — never inside an outer transaction — and falls back to
            // the inline path when the procedure was not available.
            const modelProcedure = getModelProcedures(this.config.context)?.get(
                `${subject}.${object}`,
            );
            if (
                modelProcedure &&
                (operation === 'get' || operation === 'add' || operation === 'edit')
            ) {
                const qb = this.config.context.queryBuilder!;
                const call = await executeMultiCrudProcedure(
                    qb,
                    modelProcedure,
                    operation,
                    params as Record<string, unknown>,
                    {
                        dateCols: getDateCols(this.config.context),
                        actorId: ($meta as {auth?: {actorId?: string}} | undefined)?.auth?.actorId,
                    },
                );
                if (call.error) {
                    throw this.error(
                        _errors['knex.procedure']({
                            params: {errorMessage: call.error.errorMessage},
                        }),
                        $meta,
                    );
                }
                return assembleMultiCrudResponse(
                    modelProcedure.layout,
                    call.resultSets,
                    getBinaryCols(this.config.context),
                );
            }
            // ── Record-level (ACL) gates ──────────────────────────────────────
            // A table opts into record-level authorization with
            // `acl: {mode, scopes, addScope}`; everything below is a no-op for a
            // table that does not (`mode: 'none'`, the default) and for system
            // calls, which carry no `$meta.auth` (seed merges, internal dispatches).
            const aclCfg = aclConfig(this.config.schema?.acl);
            const aclActor = ($meta?.auth as {actorId?: string} | undefined)?.actorId;
            /** The guarded table's PK column (the record key). */
            const aclKeyName = (): string => aclKeyColumn(objectSchema, subject, object);

            /**
             * Gate a single-record operation (`get` / `edit` / `remove`).
             * Writes are refused with 403; a read refuses with 404 so it does not
             * leak the record's existence.
             */
            const aclCheckRecord = async (
                opts: IResolvedTableOptions,
                operation: string,
                recordId: Buffer | undefined,
            ): Promise<void> => {
                const mode = opts.acl.mode ?? 'none';
                if (mode === 'none' || !aclActor || !recordId) return;
                const actionId = await aclActionId(
                    this.config.context.queryBuilder!,
                    aclCfg,
                    method!,
                );
                if (!actionId) return; // the method is not an RBAC-managed action
                const allowed = await aclAllowed(this.config.context.queryBuilder!, {
                    cfg: aclCfg,
                    actorId: aclActorId(aclActor),
                    actionId,
                    recordRef: '?',
                    recordId,
                    scopes: opts.acl.scopes,
                    selfScope: opts.acl.selfScope,
                    mode,
                });
                if (allowed) return;
                throw this.error(
                    operation === 'get'
                        ? _errors['acl.notFound']({params: {reason: 'notFound'}})
                        : _errors['acl.denied']({params: {reason: 'denied'}}),
                    $meta,
                );
            };

            /**
             * Release the ACL rules that reference a guarded record about to be
             * removed.
             *
             * `access_acl` keeps foreign keys to `core_resource` on
             * `principalId`, `actionId` and `targetId`, so a rule left behind
             * makes the resource delete fail *after* the entity row is already
             * gone.  What remains is a resource-only ghost, and because
             * `core.resource.ensure` matches a record by name it then skips the
             * entity insert — the entity can never be created again.  A record
             * that is being removed can no longer be a principal, a target or an
             * action, so its rules go first.
             */
            const aclReleaseResource = async (
                opts: IResolvedTableOptions,
                recordId: Buffer,
                /**
                 * The transaction the removal runs in, when there is one, so the
                 * released rules and the deletes that follow them commit together.
                 */
                qb?: Knex,
            ): Promise<void> => {
                const mode = opts.acl.mode ?? 'none';
                if (mode === 'none') return;
                const target = qb ?? this.config.context.queryBuilder!;
                await target(aclCfg.table)
                    .where('principalId', recordId)
                    .orWhere('targetId', recordId)
                    .orWhere('actionId', recordId)
                    .del();
            };

            /**
             * The ACL predicate for a multi-record read, correlated on the guarded
             * table's key — applied to the query **before** paging so the result
             * set (and its total) only contains records the caller may see.
             */
            const aclReadFilter = async (
                opts: IResolvedTableOptions,
            ): Promise<{sql: string; bindings: unknown[]} | undefined> => {
                const mode = opts.acl.mode ?? 'none';
                if (mode === 'none' || !aclActor) return undefined;
                const actionId = await aclActionId(
                    this.config.context.queryBuilder!,
                    aclCfg,
                    method!,
                );
                if (!actionId) return undefined;
                return aclCheckSql({
                    cfg: aclCfg,
                    actorId: aclActorId(aclActor),
                    actionId,
                    recordRef: `${table}.${aclKeyName()}`,
                    scopes: opts.acl.scopes,
                    selfScope: opts.acl.selfScope,
                    mode,
                });
            };

            /**
             * Gate `add`, which has no record key yet: the check runs against the
             * scope named by the declaration (`addScope.column` on the payload, or
             * `addScope.predicate` reading the ids of the submitted scope edges).
             */
            const aclCheckAdd = async (
                opts: IResolvedTableOptions,
                cols: Record<string, unknown>,
                rest: Record<string, unknown>,
            ): Promise<void> => {
                const mode = opts.acl.mode ?? 'none';
                const addScope = opts.acl.addScope;
                if (mode === 'none' || !aclActor || !addScope) return;
                const ids: string[] = [];
                if (addScope.column && typeof cols[addScope.column] === 'string') {
                    ids.push(cols[addScope.column] as string);
                }
                if (addScope.predicate) {
                    // The payload array is keyed by the edge's object name
                    // (`unit`), which the declared binding owns.
                    const binding = opts.edges.find(e => e.predicate === addScope.predicate);
                    const detailObject =
                        binding?.object ?? addScope.predicate.replace(/^has/, '').toLowerCase();
                    for (const row of (rest[detailObject] as Array<Record<string, unknown>>) ??
                        []) {
                        // The scope id is the object's key in the edge row —
                        // `{unitId: '<base64>'}` for a `belongsTo` edge.
                        const found = Object.entries(row ?? {}).find(
                            ([key, value]) => key.endsWith('Id') && typeof value === 'string',
                        );
                        if (found) ids.push(found[1] as string);
                    }
                }
                if (!ids.length) return;
                const actionId = await aclActionId(
                    this.config.context.queryBuilder!,
                    aclCfg,
                    method!,
                );
                if (!actionId) return;
                const allowed = await aclAllowed(this.config.context.queryBuilder!, {
                    cfg: aclCfg,
                    actorId: aclActorId(aclActor),
                    actionId,
                    scopeIds: ids.map(id => strToBinary(id)),
                    mode,
                });
                if (!allowed) {
                    throw this.error(
                        _errors['acl.scopeDenied']({params: {reason: 'scopeDenied'}}),
                        $meta,
                    );
                }
            };

            switch (operation) {
                case 'get': {
                    const {select: _select, labels, ...where} = params;
                    const qb = this.config.context.queryBuilder!;
                    const binaryCols = getBinaryCols(this.config.context);
                    const opts = tableOptions(objectSchema, this.config, subject, object);
                    const keyName =
                        (
                            objectSchema[subject]?.[object] as
                                | {constraints?: {primaryKey?: string}}
                                | undefined
                        )?.constraints?.primaryKey ?? `${object}Id`;
                    const {
                        query: joined,
                        selections: labelSelections,
                        aliases: labelAliases,
                    } = attachLabelJoins(
                        qb(table),
                        qb.raw,
                        objectSchema,
                        this.config,
                        subject,
                        object,
                        table,
                        labels,
                        language,
                    );
                    // The row's own display name arrives with it, not from a second
                    // statement. @@D-619
                    const {query: named, selection: nameSelection} = attachResourceName(
                        joined,
                        qb.raw,
                        opts,
                        table,
                        keyName,
                        object,
                        language,
                    );
                    const {query: audited, selections: auditSelections} =
                        attachAuditSelection(
                            named,
                            qb.raw,
                            opts,
                            objectSchema,
                            subject,
                            object,
                            table,
                            keyName,
                            getAuditCols(this.config.context),
                        );
                    let query = audited;
                    const joinSelections = [
                        ...(nameSelection ? [nameSelection] : []),
                        ...auditSelections,
                        ...labelSelections,
                    ];
                    // A filter on a joined label names the alias that carries it, not
                    // the base table — filtering the Legal Name column of a club sent
                    // `where sport_club.legalName` and the database rejected it
                    // (`@@D-743`).
                    const qualify = (key: string) =>
                        labelAliases[key] ??
                        (joinSelections.length && !key.includes('.') ? `${table}.${key}` : key);
                    for (const [key, val] of Object.entries(where)) {
                        if (isBinaryColumn(binaryCols, table, key) && typeof val === 'string') {
                            query = query.where(qualify(key), strToBinary(val));
                        } else {
                            query = query.where(qualify(key), val as string | number);
                        }
                    }
                    // `*` would take the joined tables' columns too, so the base
                    // table is named once a join is in play.
                    const row = (await (
                        joinSelections.length
                            ? query.select(`${table}.*`, ...joinSelections)
                            : query
                    ).first()) as Record<string, unknown> | undefined;
                    // Capture the raw PK **before** `prepareResultRow` mutates
                    // the row in place (Buffers → base64 strings). The edge
                    // attachment needs the binary master key.
                    const masterKey = row?.[keyName];
                    // Record-level ACL: checked after the fetch so a `where` that
                    // does not carry the key (e.g. by email address) is covered too.
                    await aclCheckRecord(
                        opts,
                        'get',
                        Buffer.isBuffer(masterKey) ? masterKey : undefined,
                    );
                    const preparedRow = prepareResultRow(row, binaryCols, table);
                    if (opts.resource || isResourceBackedTable(objectSchema, subject, object)) {
                        prepareResultRow(preparedRow, binaryCols, 'core_resource');
                    }
                    const result: Record<string, unknown> = {
                        [object]: preparedRow,
                    };
                    // Master-detail: return each FK-constrained detail table's
                    // rows as sibling arrays (e.g. `line`, `payment`) so the
                    // Open form can render them alongside the master record.
                    if (masterKey !== undefined) {
                        for (const detail of detailTables(subject, object, keyName)) {
                            const detailBinaryCols = getBinaryCols(this.config.context);
                            const detailRows = (await qb(detail.table).where({
                                [detail.fkColumn]: masterKey,
                            })) as Record<string, unknown>[];
                            result[detail.table.slice(subject.length + 1)] = prepareResultRows(
                                detailRows,
                                detailBinaryCols,
                                detail.table,
                            );
                        }
                        // Graph-edge master-detail (declarative `edges`) — the
                        // rows live in `core_triple` keyed by the resource id.
                        // Only binary (resource-backed) master keys participate.
                        if (Buffer.isBuffer(masterKey)) {
                            for (const binding of opts.edges) {
                                if (!binding.table) continue; // reverse-only cleanup binding
                                const detailObject =
                                    binding.object ??
                                    binding.predicate.replace(/^has/, '').toLowerCase();
                                result[detailObject] = await attachEdgeRows(qb, masterKey, binding);
                            }
                        }
                    }
                    return result;
                }
                case 'find': {
                    const {
                        select = '*',
                        paging,
                        orderBy,
                        order = orderBy,
                        limit = paging?.pageSize,
                        offset = paging && (paging?.pageNumber - 1) * paging?.pageSize,
                        filterBy,
                        search,
                        labels,
                        ...where
                    } = params;
                    const qb = this.config.context.queryBuilder!;
                    const binaryCols = getBinaryCols(this.config.context);
                    const opts = tableOptions(objectSchema, this.config, subject, object);
                    const {
                        query: joined,
                        selections: labelSelections,
                        aliases: labelAliases,
                    } = attachLabelJoins(
                        qb(table),
                        qb.raw,
                        objectSchema,
                        this.config,
                        subject,
                        object,
                        table,
                        labels,
                        language,
                    );
                    // The row's own display name arrives with it, not from a second
                    // statement. The key is the table's declared one, so a table whose
                    // primary key is not `<object>Id` joins on the column it has.
                    // @@D-619
                    const {query: named, selection: nameSelection} = attachResourceName(
                        joined,
                        qb.raw,
                        opts,
                        table,
                        (
                            objectSchema[subject]?.[object] as
                                | {constraints?: {primaryKey?: string}}
                                | undefined
                        )?.constraints?.primaryKey ?? `${object}Id`,
                        object,
                        language,
                    );
                    const {query: audited, selections: auditSelections} =
                        attachAuditSelection(
                            named,
                            qb.raw,
                            opts,
                            objectSchema,
                            subject,
                            object,
                            table,
                            (
                                objectSchema[subject]?.[object] as
                                    | {constraints?: {primaryKey?: string}}
                                    | undefined
                            )?.constraints?.primaryKey ?? `${object}Id`,
                            getAuditCols(this.config.context),
                        );
                    let query = audited;
                    const joinSelections = [
                        ...(nameSelection ? [nameSelection] : []),
                        ...auditSelections,
                        ...labelSelections,
                    ];
                    // A join puts a second table in the statement, so the base
                    // table's own columns are named explicitly: `sportId` exists on
                    // both the row and its target, and an unqualified reference is
                    // ambiguous to MySQL. A column that is itself a label belongs to
                    // the join's alias, and filtering it by the name it is shown under
                    // is what a reader does (`@@D-743`).
                    const qualify = (key: string) =>
                        labelAliases[key] ??
                        (joinSelections.length && !key.includes('.') ? `${table}.${key}` : key);
                    for (const [key, val] of Object.entries({...filterBy, ...where})) {
                        if (isBinaryColumn(binaryCols, table, key) && typeof val === 'string') {
                            query = query.where(qualify(key), strToBinary(val));
                        } else {
                            query = query.where(qualify(key), val as string | number);
                        }
                    }
                    if (search) {
                        const stringFields = Object.entries(
                            objectSchema[subject]?.[object]?.properties ?? {},
                        )
                            .filter(([, prop]) => propType(prop) === 'string')
                            .map(([key]) => qualify(key));
                        if (stringFields.length > 0)
                            query = query.andWhere(function () {
                                for (const field of stringFields) {
                                    this.orWhereILike(field, `%${search}%`);
                                }
                            });
                    }
                    // The caller's order clause, folded into what knex reads: the
                    // browser sends `{field, dir}`, and knex formats a term it cannot
                    // read as the literal `undefined` — `order by `undefined`` and a
                    // MySQL error on every sorted column @@D-742.
                    //
                    // A term may also name something this table cannot order by: a
                    // model's display field, which the read joins in rather than
                    // stores (`targetName` on an ACL rule is built from the target's
                    // resource name), or a column from a schema that has moved. MySQL
                    // fails the whole read for it — `Unknown column 'targetName' in
                    // 'order clause'` — so an unorderable term is dropped and reported
                    // instead, and the page shows its rows rather than an error.
                    // @@D-828
                    const nameAlias = opts.resource
                        ? (opts.nameColumn ?? `${object}Name`)
                        : undefined;
                    const columnNames = Object.keys(
                        objectSchema[subject]?.[object]?.properties ?? {},
                    );
                    const {terms, dropped} = orderableTerms(
                        normalizeOrderBy(order),
                        nameAlias ? [...columnNames, nameAlias] : columnNames,
                        labelAliases,
                    );
                    for (const column of dropped)
                        this.signal?.frameworkDbOrderColumnIgnored?.({
                            subject,
                            object,
                            column,
                            table,
                        });
                    for (const term of terms) {
                        query = query.orderBy(term.column, term.order);
                    }
                    // Record-level ACL: the filter is applied before paging so both
                    // the page and its total only contain readable records.
                    const aclFilter = await aclReadFilter(opts);
                    if (aclFilter)
                        query = query.whereRaw(aclFilter.sql, aclFilter.bindings as never[]);
                    // The caller may ask for the size of the whole result as well as
                    // the page (`paging.count`). A paginator cannot open its forward
                    // arrows without it: a full page says nothing about what follows,
                    // so every page looked like the last one. Counted on the same
                    // statement — filters, search, joins and ACL all still apply — but
                    // before `limit`/`offset` and without the page's ordering.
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
                    if (offset) query = query.offset(offset);
                    const rows = (await (joinSelections.length
                        ? query.select([
                              ...(select === '*' ? [`${table}.*`] : [select]),
                              ...joinSelections,
                          ])
                        : query.select(select))) as Record<string, unknown>[];
                    const page = prepareResultRows(rows, binaryCols, table);
                    if (opts.resource || isResourceBackedTable(objectSchema, subject, object)) {
                        for (const row of page) {
                            prepareResultRow(row, binaryCols, 'core_resource');
                        }
                    }
                    // Two shapes, chosen by the caller: a bare page, which is what
                    // every caller that did not ask for a count reads, and the page
                    // with its total under the key the list widgets default to
                    // (`resultSet`).
                    return recordsTotal === undefined
                        ? page
                        : {items: page, pagination: {recordsTotal}};
                }
                case 'add': {
                    const {
                        key: keyName = `${object}Id`,
                        [object]: columns,
                        resourceName,
                        ...rest
                    } = params;
                    // Resolve the table definition from the declarative
                    // `schema.tables` entry first (falling back to the realm
                    // `objectSchema`), so namespace-scoped methods (e.g.
                    // `sql.person.add`) find their properties/FK constraints
                    // when the definition lives in the adapter table config.
                    const definition = resolveTableSpec(
                        objectSchema,
                        this.config.schema?.tables?.[`${subject}.${object}`],
                        subject,
                        object,
                    ).definition as unknown as Record<string, unknown> | undefined;
                    const properties = definition?.properties as
                        | Record<string, IColumnSchema>
                        | undefined;
                    const foreignKeys = (
                        definition?.constraints as
                            | Record<string, Record<string, string>>
                            | undefined
                    )?.foreign;
                    const binaryCols = getBinaryCols(this.config.context);
                    const opts = tableOptions(objectSchema, this.config, subject, object);
                    const cols = columns as Record<string, unknown>;
                    stripAuditFields(
                        this.config.context,
                        subject,
                        object,
                        opts.resource || isResourceBackedTable(objectSchema, subject, object),
                        cols,
                    );
                    // Resource-backed: the display name lives in
                    // `core_resource.resourceName`.  By default it is the virtual
                    // `${object}Name` field — captured for the resource row and
                    // excluded from the table insert.  A table declaring
                    // `resource: {nameColumn}` names the resource from that real
                    // column instead, which therefore stays in the insert.
                    const nameColValue = opts.resource
                        ? ((opts.nameColumn ? cols[opts.nameColumn] : cols[`${object}Name`]) as
                              | string
                              | undefined)
                        : undefined;
                    if (opts.resource && !opts.nameColumn) {
                        delete cols[`${object}Name`];
                    }
                    // Generate real PKs server-side for id columns that carry a
                    // 'uuid' / 'ulid' default marker (`type.uuid()` / `type.ulid()`
                    // are submitted as the literal placeholder) OR whose not-null
                    // id the caller did not supply on a resource-backed table
                    // (PK is a FK to `core.resource`, e.g. `type.uidNotNull()`).
                    // Track the generated key so the inserted row can be selected
                    // back by it.
                    let generatedKey: string | undefined;
                    // The whole create is ONE transaction: the type row and the
                    // resource row it ensures, the entity row, its detail rows and its
                    // graph edges (whose own sync already runs in one).  Split across
                    // autocommit statements, a failure left a `core_resource` row with
                    // no entity behind it — the ghost resource of T-102, whose name is
                    // then taken for good — or a record the caller submitted without
                    // the details and edges that were part of it.
                    return await this.config.context.queryBuilder!.transaction(async trx => {
                        const qb = trx;
                        // Ensure a `core_type` row exists (mirrors core.resource.ensure)
                        // so resource-backed inserts always get a type.
                        const ensureType = async (
                            typeAlias: string,
                        ): Promise<number | undefined> => {
                            const existing = await qb('core_type')
                                .where({typeAlias})
                                .first('typeId');
                            if (existing) return existing.typeId as number;
                            await qb('core_type').insert({typeAlias}).onConflict().ignore();
                            const inserted = await qb('core_type')
                                .where({typeAlias})
                                .first('typeId');
                            return inserted ? (inserted.typeId as number) : undefined;
                        };
                        // Create the matching `core_resource` row for a generated
                        // resource-backed PK.  The name is the entity's display label
                        // in `{subject}.dropdown.list`.
                        const ensureResourceRow = async (
                            idStr: string,
                            resourceKeyCol: string,
                        ): Promise<void> => {
                            const typeAlias = `${subject}.${object}`;
                            const typeId = await ensureType(typeAlias);
                            if (!typeId) return;
                            const name =
                                (typeof resourceName === 'string' && resourceName) ||
                                nameColValue ||
                                `${subject}.${object}.${resourceKeyCol}`;
                            await qb('core_resource')
                                .insert({
                                    resourceId: strToBinary(idStr),
                                    resourceName: name,
                                    typeId,
                                    ...stampAudit(
                                        this.config.context,
                                        'core',
                                        'resource',
                                        'create',
                                        $meta,
                                        qb.fn.now(),
                                    ),
                                })
                                .onConflict()
                                .ignore();
                        };
                        // 1) 'uuid' / 'ulid' default markers on columns: generate the value
                        //    when the caller omitted the column or submitted the literal marker
                        //    placeholder. The generated CRUD add schema omits the key, so
                        //    relying on the placeholder alone left key columns unset.
                        for (const [colName, prop] of Object.entries(properties ?? {})) {
                            const marker = propDefault(prop);
                            if (marker !== 'uuid' && marker !== 'ulid') continue;
                            const supplied = cols[colName];
                            const missing =
                                supplied === undefined ||
                                supplied === marker ||
                                (colName === keyName && supplied === null);
                            if (!missing) continue;
                            const idStr = marker === 'ulid' ? ulid() : crypto.randomUUID();
                            cols[colName] = strToBinary(idStr);
                            if (colName === keyName) generatedKey = idStr;
                            if (foreignKeys?.[colName] === 'core.resource.resourceId') {
                                await ensureResourceRow(idStr, colName);
                            }
                        }
                        // 2) Resource-backed not-null PK (no default marker, e.g.
                        //    `type.uidNotNull()`) with no key supplied by the caller.
                        if (
                            !generatedKey &&
                            cols[keyName] == null &&
                            foreignKeys?.[keyName] === 'core.resource.resourceId'
                        ) {
                            const pkProp = properties?.[keyName];
                            if (!pkProp || !propDefault(pkProp)) {
                                generatedKey = crypto.randomUUID();
                                cols[keyName] = strToBinary(generatedKey);
                                await ensureResourceRow(generatedKey, keyName);
                            }
                        }
                        // Record-level ACL: `add` has no record key yet, so the scope
                        // declared by `addScope` decides whether it may be created.
                        await aclCheckAdd(opts, cols, rest);
                        // Convert any string values for binary columns to Buffer,
                        // and ISO date strings to the literals MySQL stores.
                        const insertCols = prepareParams(this.config.context, table, {
                            ...cols,
                            ...stampAudit(
                                this.config.context,
                                subject,
                                object,
                                'create',
                                $meta,
                                qb.fn.now(),
                            ),
                        });
                        const inserted = await qb(table).insert(insertCols);
                        // Select the inserted row back by the PK. Prefer the explicit
                        // key value (post-conversion) when the caller supplied one
                        // (e.g. a real ULID/UUID string) — `insertId` only works for
                        // auto-increment PKs and is 0 for a binary-PK table.
                        const masterKey = generatedKey
                            ? strToBinary(generatedKey)
                            : ((insertCols[keyName] as Buffer | string | undefined) ?? inserted[0]);
                        const row = (await qb(table)
                            .where({[keyName]: masterKey})
                            .first()) as Record<string, unknown>;
                        const result: Record<string, unknown> = {
                            [object]: prepareResultRow(row, binaryCols, table),
                        };
                        // Master-detail: persist each sibling detail array (a param
                        // whose key names a FK-constrained detail table) with the
                        // master's key as the FK column, and return the created rows.
                        for (const [detailName, detailRows] of Object.entries(rest)) {
                            if (!Array.isArray(detailRows)) continue;
                            const detail = detailTables(subject, object, keyName).find(
                                d => d.table === `${subject}_${detailName}`,
                            );
                            if (!detail) continue;
                            for (const detailRow of detailRows) {
                                await qb(detail.table).insert(
                                    prepareParams(this.config.context, detail.table, {
                                        ...(detailRow as Record<string, unknown>),
                                        [detail.fkColumn]: masterKey,
                                        ...stampAudit(
                                            this.config.context,
                                            subject,
                                            detailName,
                                            'create',
                                            $meta,
                                            qb.fn.now(),
                                        ),
                                    }),
                                );
                            }
                            const createdRows = (await qb(detail.table).where({
                                [detail.fkColumn]: masterKey,
                            })) as Record<string, unknown>[];
                            result[detailName] = prepareResultRows(
                                createdRows,
                                getBinaryCols(this.config.context),
                                detail.table,
                            );
                        }
                        // Graph-edge master-detail: persist each declared edge from
                        // its sibling array (filtering `granted !== false` when the
                        // binding uses the pivot convention) and attach the rows.
                        if (Buffer.isBuffer(masterKey)) {
                            const opts = tableOptions(objectSchema, this.config, subject, object);
                            for (const binding of opts.edges) {
                                if (!binding.table) continue; // reverse-only cleanup binding
                                const detailObject =
                                    binding.object ??
                                    binding.predicate.replace(/^has/, '').toLowerCase();
                                const edgeRows = Array.isArray(rest[detailObject])
                                    ? (rest[detailObject] as Array<Record<string, unknown>>)
                                    : [];
                                const objectKey = binding.objectKey ?? `${detailObject}Id`;
                                const ids = edgeRows
                                    .filter(r => (binding.granted ? r.granted !== false : true))
                                    .map(r => {
                                        const id = r[objectKey];
                                        return typeof id === 'string'
                                            ? strToBinary(id).toString('hex')
                                            : undefined;
                                    })
                                    .filter((x): x is string => !!x);
                                if (ids.length) {
                                    await syncGraphEdges(qb, masterKey, binding.predicate, ids);
                                }
                                result[detailObject] = await attachEdgeRows(qb, masterKey, binding);
                            }
                        }
                        // Resource-backed: join the display name onto the master so
                        // the caller sees `${object}Name` in the created row.
                        if (opts.resource && !opts.nameColumn && Buffer.isBuffer(masterKey)) {
                            const masterRow = result[object] as Record<string, unknown> | undefined;
                            if (masterRow && typeof masterRow[`${object}Id`] === 'string') {
                                const [joined] = await joinResourceNames(
                                    qb,
                                    [masterRow],
                                    `${object}Id`,
                                    `${object}Name`,
                                );
                                result[object] = joined;
                            }
                        }
                        return result;
                    });
                }
                case 'edit': {
                    const {key: keyName = `${object}Id`, [object]: columns, ...rest} = params;
                    const binaryCols = getBinaryCols(this.config.context);
                    const opts = tableOptions(objectSchema, this.config, subject, object);
                    const cols = columns as Record<string, unknown>;
                    const {[keyName]: key, ...update} = cols as Record<string, unknown>;
                    const isBinaryKey =
                        isBinaryColumn(binaryCols, table, keyName) && typeof key === 'string';
                    // Resource-backed: the display name lives in
                    // `core_resource.resourceName`, so a change to the display
                    // field renames that row.  With `resource: {nameColumn}` the
                    // real column is updated as well (it stays in the update).
                    const nameField = opts.nameColumn ?? `${object}Name`;
                    const resourceName = opts.resource
                        ? (update[nameField] as string | undefined)
                        : undefined;
                    if (opts.resource && !opts.nameColumn) {
                        delete update[`${object}Name`];
                    }
                    stripAuditFields(
                        this.config.context,
                        subject,
                        object,
                        opts.resource || isResourceBackedTable(objectSchema, subject, object),
                        update,
                    );
                    // The whole edit is ONE transaction: the entity row, the resource
                    // rename, the detail rows and the graph edges (whose own sync
                    // already runs in one).  A failure between those statements left
                    // the caller's edit half-applied — a renamed record whose
                    // assignments were never changed, or a detail array deleted and
                    // never replaced.
                    return await this.config.context.queryBuilder!.transaction(async trx => {
                        const qb = trx;
                        // Record-level ACL: refuse an edit of a record the caller may
                        // not act on, before anything is written.
                        await aclCheckRecord(
                            opts,
                            'edit',
                            isBinaryKey ? strToBinary(key) : undefined,
                        );
                        // Convert any string values for binary columns to Buffer (the
                        // form round-trips them as base64 strings returned by `get`),
                        // and ISO date strings to the literals MySQL stores.
                        const preparedUpdate = prepareParams(this.config.context, table, {
                            ...update,
                            ...stampAudit(
                                this.config.context,
                                subject,
                                object,
                                'update',
                                $meta,
                                qb.fn.now(),
                            ),
                        });
                        // Update using Buffer for binary keys
                        if (isBinaryKey) {
                            await qb(table).where(keyName, strToBinary(key)).update(preparedUpdate);
                        } else {
                            await qb(table)
                                .where({[keyName]: key})
                                .update(preparedUpdate);
                        }
                        if (opts.resource && isBinaryKey) {
                            const resourceUpdate: Record<string, unknown> = {
                                ...(typeof resourceName === 'string' && resourceName
                                    ? {resourceName}
                                    : {}),
                                ...stampAudit(
                                    this.config.context,
                                    'core',
                                    'resource',
                                    'update',
                                    $meta,
                                    qb.fn.now(),
                                ),
                            };
                            if (Object.keys(resourceUpdate).length > 0) {
                                await qb('core_resource')
                                    .where('resourceId', strToBinary(key))
                                    .update(
                                        prepareParams(
                                            this.config.context,
                                            'core_resource',
                                            resourceUpdate,
                                        ),
                                    );
                            }
                        }
                        // Select back with Buffer → base64 conversion
                        let editQuery = qb(table);
                        if (isBinaryKey) {
                            editQuery = editQuery.where(keyName, strToBinary(key));
                        } else {
                            editQuery = editQuery.where({[keyName]: key});
                        }
                        const editRow = (await editQuery.first()) as Record<string, unknown>;
                        // Master-detail: replace each sibling detail array's rows for
                        // this master (delete existing, re-insert the payload rows).
                        const detailKey = isBinaryKey ? strToBinary(key) : key;
                        for (const [detailName, detailRows] of Object.entries(rest)) {
                            if (!Array.isArray(detailRows)) continue;
                            const detail = detailTables(subject, object, keyName).find(
                                d => d.table === `${subject}_${detailName}`,
                            );
                            if (!detail) continue;
                            await qb(detail.table)
                                .where({[detail.fkColumn]: detailKey})
                                .del();
                            for (const detailRow of detailRows) {
                                await qb(detail.table).insert(
                                    prepareParams(this.config.context, detail.table, {
                                        ...(detailRow as Record<string, unknown>),
                                        [detail.fkColumn]: detailKey,
                                        ...stampAudit(
                                            this.config.context,
                                            subject,
                                            detailName,
                                            'create',
                                            $meta,
                                            qb.fn.now(),
                                        ),
                                    }),
                                );
                            }
                        }
                        const result: Record<string, unknown> = {
                            [object]: prepareResultRow(editRow, binaryCols, table),
                        };
                        // Graph-edge master-detail: bring each declared edge in line
                        // with the submitted sibling array (when present) and re-attach
                        // the fresh edge rows to the result.
                        if (isBinaryKey) {
                            const masterKeyBuf = strToBinary(key);
                            for (const binding of opts.edges) {
                                if (!binding.table) continue; // reverse-only cleanup binding
                                const detailObject =
                                    binding.object ??
                                    binding.predicate.replace(/^has/, '').toLowerCase();
                                const edgeRows = Array.isArray(rest[detailObject])
                                    ? (rest[detailObject] as Array<Record<string, unknown>>)
                                    : undefined;
                                if (edgeRows !== undefined) {
                                    const objectKey = binding.objectKey ?? `${detailObject}Id`;
                                    const ids = edgeRows
                                        .filter(r => (binding.granted ? r.granted !== false : true))
                                        .map(r => {
                                            const id = r[objectKey];
                                            return typeof id === 'string'
                                                ? strToBinary(id).toString('hex')
                                                : undefined;
                                        })
                                        .filter((x): x is string => !!x);
                                    await syncGraphEdges(qb, masterKeyBuf, binding.predicate, ids);
                                }
                                result[detailObject] = await attachEdgeRows(
                                    qb,
                                    masterKeyBuf,
                                    binding,
                                );
                            }
                        }
                        return result;
                    });
                }
                case 'scan': {
                    // `{subject}.{object}.scan` — what still refers to this record.
                    // The delete modes a model offers are built on this answer:
                    // `block` reports it as a refusal, `prompt` asks for it before a
                    // cascade, and both name the kinds in the operator's terms
                    // (`@@D-784`).
                    const {key: keyName = `${object}Id`, [keyName]: key} = params;
                    if (!(keyName in params)) {
                        throw this.error(
                            _errors['knex.missingKey']({params: {key: keyName}}),
                            $meta,
                        );
                    }
                    const binaryCols = getBinaryCols(this.config.context);
                    const isBinaryKey =
                        isBinaryColumn(binaryCols, table, keyName) && typeof key === 'string';
                    const masterKey = isBinaryKey ? strToBinary(key as string) : key;
                    const relations = getRelations(this.config.context);
                    const qb = this.config.context.queryBuilder!;
                    if (!relations || masterKey === undefined || masterKey === null) {
                        return {dependants: [], total: 0};
                    }
                    const resourceId = Buffer.isBuffer(masterKey)
                        ? await existingResource(qb, masterKey)
                        : undefined;
                    const dependants = await countDependants(qb, relations, {
                        table,
                        key: keyName,
                        value: masterKey,
                        resourceId,
                    });
                    return {
                        dependants: dependants.map(entry => ({
                            ...entry,
                            label: dependantLabel(subject, entry.table),
                        })),
                        total: dependants.reduce((sum, entry) => sum + entry.count, 0),
                    };
                }
                case 'remove': {
                    const {key: keyName = `${object}Id`, [keyName]: key} = params;
                    if (!(keyName in params)) {
                        // `params` is the map the factory interpolates (`{key}`), not a
                        // property on the error: passing `{key}` rendered `?key?`.
                        throw this.error(
                            _errors['knex.missingKey']({params: {key: keyName}}),
                            $meta,
                        );
                    }
                    const binaryCols = getBinaryCols(this.config.context);
                    const opts = tableOptions(objectSchema, this.config, subject, object);
                    const isBinaryKey =
                        isBinaryColumn(binaryCols, table, keyName) && typeof key === 'string';
                    const masterKey = isBinaryKey ? strToBinary(key as string) : key;
                    if (!masterKey) {
                        throw this.error(
                            _errors['knex.missingKey']({params: {key: keyName}}),
                            $meta,
                        );
                    }
                    // `cascade` is the caller's answer to the question `scan`
                    // answers: it takes the referring rows with it instead of
                    // refusing the delete.
                    const cascade = params.cascade === true;
                    const qb = this.config.context.queryBuilder!;
                    // Record-level ACL: refuse to delete a record the caller may
                    // not act on before anything is touched.
                    await aclCheckRecord(
                        opts,
                        'remove',
                        Buffer.isBuffer(masterKey) ? masterKey : undefined,
                    );
                    // The removal itself is ONE transaction, because a request must
                    // not half-apply: the rules that reference the record, its
                    // FK-constrained detail rows, its graph edges, the rebuild that
                    // follows them, the entity row and at last the resource row.
                    // Split across autocommit statements, a failure anywhere left the
                    // flattened paths granting what the graph no longer held — the
                    // entity row and the resource row disagreeing about whether the
                    // record exists, with nothing recording the difference.
                    return await qb.transaction(async trx => {
                        try {
                            // Release the rules that reference the record first, before the
                            // entity row is deleted (see `aclReleaseResource`).
                            if (Buffer.isBuffer(masterKey)) {
                                await aclReleaseResource(opts, masterKey, trx);
                            }
                            // Cascade: the caller answered `scan` and asked for the
                            // referring rows to go too. The walk deletes them deepest
                            // first, so the entity row below is not blocked by a
                            // constraint the caller has already agreed to break.
                            if (cascade) {
                                const relations = getRelations(this.config.context);
                                if (relations) {
                                    const roots = [{table, column: keyName, value: masterKey}];
                                    if (
                                        Buffer.isBuffer(masterKey) &&
                                        params.cascadeResource !== false &&
                                        (await existingResource(trx, masterKey))
                                    ) {
                                        roots.push({
                                            table: 'core_resource',
                                            column: 'resourceId',
                                            value: masterKey,
                                        });
                                    }
                                    const result = await cascadeDelete(trx, relations, roots);
                                    // A cascaded child that was resource-backed left its
                                    // resource row behind; drop it once nothing points at
                                    // it any more. A resource another row still needs is
                                    // left alone rather than failing the delete.
                                    for (const resourceId of result.resources) {
                                        try {
                                            await trx('core_resource')
                                                .where('resourceId', resourceId as never)
                                                .del();
                                        } catch {
                                            // Still referenced: keep it.
                                        }
                                    }
                                }
                            }
                            // Master-detail: delete each FK-constrained detail table's
                            // rows for this master before the master row, so a
                            // non-cascading FK does not block the delete. A cascade has
                            // already removed them — and it had to run first, because a
                            // detail that has children of its own (an edition with a
                            // participation) cannot be deleted before them: this delete
                            // alone is refused by the grandchild (@@F-699).
                            for (const detail of detailTables(subject, object, keyName)) {
                                await trx(detail.table)
                                    .where({[detail.fkColumn]: masterKey})
                                    .del();
                            }
                            // Graph edges: delete the subject's own edges and (when the
                            // binding declares `reverse`) the edges pointing AT it.
                            if (Buffer.isBuffer(masterKey)) {
                                const subjectBuf = masterKey as Buffer;
                                for (const binding of opts.edges) {
                                    await trx('core_triple')
                                        .where('subjectId', subjectBuf)
                                        .where('predicateName', binding.predicate)
                                        .del();
                                    if (binding.reverse) {
                                        await trx('core_triple')
                                            .where('objectId', subjectBuf)
                                            .where('predicateName', binding.predicate)
                                            .del();
                                    }
                                }
                                // The rebuild follows the edge deletes, and it has to run
                                // before the resource row goes: `core_path` holds a
                                // foreign key to `core_resource`, and the rebuild is what
                                // drops the paths that pointed at this record.
                                if (opts.edges.length) {
                                    await trx.raw('CALL access_pathRefresh()');
                                }
                            }
                            // Entity row first — its PK is a FK to `core_resource`, so
                            // the resource row must be deleted only after the entity row.
                            const removed = isBinaryKey
                                ? await trx(table).where(keyName, masterKey).del()
                                : await trx(table)
                                      .where({[keyName]: key})
                                      .del();
                            // Resource-backed: delete the `core_resource` row last.
                            if (Buffer.isBuffer(masterKey) && opts.resource) {
                                await trx('core_resource').where('resourceId', masterKey).del();
                            }
                            return removed;
                        } catch (error) {
                            // MySQL names a constraint, not a kind of record. `scan`
                            // knows which tables still point here, so a refused delete
                            // is answered in the caller's vocabulary — wherever in the
                            // transaction the refusal came from (`@@D-784`).
                            if (!isForeignKeyRefusal(error)) throw error;
                            const relations = getRelations(this.config.context);
                            const dependants = relations
                                ? await countDependants(trx, relations, {
                                      table,
                                      key: keyName,
                                      value: masterKey,
                                      resourceId: Buffer.isBuffer(masterKey)
                                          ? await existingResource(trx, masterKey)
                                          : undefined,
                                  })
                                : [];
                            throw this.error(
                                _errors['knex.referenced']({
                                    params: {
                                        object,
                                        references: dependants.length
                                            ? dependants
                                                  .map(
                                                      entry =>
                                                          `${entry.count} ${dependantLabel(subject, entry.table)}`,
                                                  )
                                                  .join(', ')
                                            : 'other records',
                                    },
                                }),
                                $meta,
                            );
                        }
                    });
                }
                case 'merge': {
                    const {key = `${object}Id`, [object]: objectRows, resourceType} = params;
                    let rows = objectRows as Array<Record<string, unknown>>;
                    const opts = tableOptions(objectSchema, this.config, subject, object);
                    const resourceBacked =
                        opts.resource || isResourceBackedTable(objectSchema, subject, object);
                    // One transaction, for the same reason the add and edit cases
                    // have one: the resources this merge creates and the rows it
                    // writes commit together or not at all.
                    return await this.config.context.queryBuilder!.transaction(async trx => {
                        const qb = trx;
                        if (resourceType) {
                            // create or lookup resourceId for each row based on its `name` property
                            const typeId = (
                                await qb('core_type')
                                    .where({typeAlias: resourceType})
                                    .first('typeId')
                            )?.typeId;
                            if (!typeId) {
                                throw this.error(
                                    _errors['knex.notFound']({
                                        message: `Resource type not found: ${resourceType}`,
                                    }),
                                    $meta,
                                );
                            }
                            const resources = (
                                await qb('core_resource')
                                    .join('core_type', 'core_resource.typeId', 'core_type.typeId')
                                    .where('core_type.typeAlias', resourceType)
                                    .whereIn(
                                        'core_resource.resourceName',
                                        rows
                                            .map(r => r.name)
                                            .filter(
                                                (name): name is string =>
                                                    typeof name === 'string' && name !== '',
                                            ),
                                    )
                                    .select('resourceId', 'resourceName')
                            ).reduce(
                                (acc, row) => {
                                    acc[row.resourceName] = row.resourceId;
                                    return acc;
                                },
                                {} as Record<string, Buffer>,
                            );
                            const existingResourceIds: Buffer[] = [];
                            const newResources = [];
                            for (const row of rows) {
                                const name = row.name as string | undefined;
                                if (name) {
                                    const found = resources[name];
                                    if (!found) {
                                        const resourceId = Buffer.alloc(16);
                                        v4(undefined, resourceId);
                                        newResources.push({
                                            resourceId,
                                            resourceName: name,
                                            typeId,
                                            ...stampAudit(
                                                this.config.context,
                                                'core',
                                                'resource',
                                                'create',
                                                $meta,
                                                qb.fn.now(),
                                            ),
                                        });
                                        row[key] = resourceId;
                                    } else {
                                        row[key] = found;
                                        existingResourceIds.push(found);
                                    }
                                }
                            }
                            if (newResources.length > 0)
                                await qb('core_resource').insert(newResources);
                            if (opts.resource && existingResourceIds.length > 0) {
                                const resourceAudit = prepareParams(
                                    this.config.context,
                                    'core_resource',
                                    stampAudit(
                                        this.config.context,
                                        'core',
                                        'resource',
                                        'update',
                                        $meta,
                                        qb.fn.now(),
                                    ),
                                );
                                if (Object.keys(resourceAudit).length > 0) {
                                    await qb('core_resource')
                                        .whereIn('resourceId', existingResourceIds)
                                        .update(resourceAudit);
                                }
                            }
                            rows = rows.map(({name: _, ...row}) => row);
                        }
                        // Convert string values for binary columns to Buffer before insert
                        const preparedRows = rows.map(row => {
                            stripAuditFields(
                                this.config.context,
                                subject,
                                object,
                                resourceBacked,
                                row,
                            );
                            return prepareParams(this.config.context, table, {
                                ...row,
                                ...stampAudit(
                                    this.config.context,
                                    subject,
                                    object,
                                    'create',
                                    $meta,
                                    qb.fn.now(),
                                ),
                            });
                        });
                        if (preparedRows.length === 0)
                            return qb(table).insert(preparedRows).onConflict(key).merge();
                        const auditEntry = getAuditCols(this.config.context)?.get(
                            auditKey(this.config.context, subject, object),
                        );
                        if (!auditEntry) {
                            return qb(table).insert(preparedRows).onConflict(key).merge();
                        }
                        const updateColumns = auditUpdateColumns(
                            auditEntry,
                            preparedRows.flatMap(row => Object.keys(row)),
                        );
                        return qb(table).insert(preparedRows).onConflict(key).merge(updateColumns);
                    });
                }
                case 'insert': {
                    const qb = this.config.context.queryBuilder!;
                    const resourceBacked = isResourceBackedTable(objectSchema, subject, object);
                    const stampRow = (row: Record<string, unknown>) =>
                        prepareParams(
                            this.config.context,
                            table,
                            {
                                ...stripAuditFields(
                                    this.config.context,
                                    subject,
                                    object,
                                    resourceBacked,
                                    row,
                                ),
                                ...stampAudit(
                                    this.config.context,
                                    subject,
                                    object,
                                    'update',
                                    $meta,
                                    qb.fn.now(),
                                ),
                            },
                        );
                    return qb(table).insert(
                        Array.isArray(params)
                            ? params.map(row => stampRow(row as Record<string, unknown>))
                            : stampRow(params as Record<string, unknown>),
                    );
                }
                case 'update': {
                    const {select: _select, ...where} = params;
                    const qb = this.config.context.queryBuilder!;
                    const values = {
                        ...stripAuditFields(
                            this.config.context,
                            subject,
                            object,
                            isResourceBackedTable(objectSchema, subject, object),
                            {...((_select ?? {}) as Record<string, unknown>)},
                        ),
                        ...stampAudit(
                            this.config.context,
                            subject,
                            object,
                            'update',
                            $meta,
                            qb.fn.now(),
                        ),
                    };
                    return qb(table)
                        .where(
                            prepareParams(
                                this.config.context,
                                table,
                                where as Record<string, unknown>,
                            ),
                        )
                        .update(prepareParams(this.config.context, table, values));
                }
                case 'delete': {
                    return this.config.context.queryBuilder!(table)
                        .where(prepareParams(this.config.context, table, params))
                        .del();
                }
            }
            // The one throw in this switch that a reader cannot attribute from the
            // error: the method was routed here, so its verb looked like CRUD to the
            // gateway, and no case above claimed it. Naming the verb in the log is
            // what turns "Knex Error" into a diagnosis — without it the only trace
            // is the dialog a caller sees @@D-742.
            this.signal?.frameworkDbOperationMissing?.({operation, method: method ?? 'unknown'});
            throw this.error(
                _errors['knex.generic']({
                    params: {method: method ?? '(none)', operation: operation ?? '(none)'},
                }),
                $meta,
            );
        },
        /**
         * `{subject}.dropdown.list` — produce `{value, label}` pairs for every
         * resource-backed table of the subject.  A table is resource-backed when
         * its PK (or any column) is a FK to `core.resource.resourceId`.
         *
         * Entries are resolved directly from `core_resource` (joined with
         * `core_type` by `typeAlias = ${subject}.${object}`), so every realm gets
         * dropdowns for free, matching the `blong-mock` `{subject}.dropdown.list`
         * shape (`{value: base64, label: resourceName}`).
         *
         * Per-table overrides are declared via the `dropdown` option on the table
         * spec (see `ISchemaTable`): `typeAlias`, `joinTable`, `joinColumn`,
         * `labelColumn`.
         */
        /**
         * Evaluate the record-level ACL for one record — or for one or more
         * scopes, which is what `add` needs (the record has no key yet).
         *
         * Realm handlers cannot import this module (the runtime is not a library
         * dependency of a realm), so they reach it through the port —
         * `await this.aclCheck({recordId}, $meta)` — while the generic CRUD calls
         * the same helper directly.
         *
         * `guarded: false` means the table does not opt into the ACL, or the
         * method is not an RBAC-managed action at all: the caller is allowed.
         * `actionId` (a raw Buffer — this call never crosses a realm boundary)
         * and `predicate` are returned even for an unguarded entity, so a caller
         * can reuse them for its own live-permission check.
         */
        async aclCheck(
            params: {
                /** Guarded entity as `subject.object` — defaults to the entity of `method`. */
                entity?: string;
                /** The method whose action is checked — defaults to `$meta.method`. */
                method?: string;
                /** Binary record key as a base64/hex string. */
                recordId?: string;
                /** Scope ids (used by `add`) as base64/hex strings. */
                scopeIds?: string[];
                /** Actor id override — defaults to `$meta.auth.actorId`. */
                actorId?: string;
            },
            $meta?: IMeta,
        ): Promise<{
            guarded: boolean;
            allowed: boolean;
            entity?: string;
            predicate?: string;
            actionId?: Buffer;
        }> {
            const qb = this.config?.context?.queryBuilder;
            const method = params.method ?? $meta?.method;
            const actor = params.actorId ?? aclActorOf($meta);
            if (!qb || !method) return {guarded: false, allowed: true};
            const entity = params.entity ?? aclEntityOf(method);
            const predicate = methodParts(method).split('.').pop();
            const [subject, object] = entity ? entity.split('.') : [undefined, undefined];
            const spec =
                subject && object
                    ? resolveTableSpec(
                          objectSchema,
                          this.config?.schema?.tables?.[`${subject}.${object}`],
                          subject,
                          object,
                      ).acl
                    : undefined;
            const cfg = aclConfig(this.config?.schema?.acl);
            const actionId = await aclActionId(qb, cfg, method);
            const mode = spec?.mode ?? 'none';
            const verdict = {entity, predicate, actionId};
            if (!actionId || mode === 'none' || !actor) {
                return {guarded: false, allowed: true, ...verdict};
            }
            const allowed = await aclAllowed(qb, {
                cfg,
                actionId,
                actorId: aclActorId(actor),
                recordRef: params.recordId ? '?' : undefined,
                recordId: params.recordId ? strToBinary(params.recordId) : undefined,
                scopeIds: params.scopeIds?.map(id => strToBinary(id)),
                scopes: spec?.scopes,
                selfScope: spec?.selfScope,
                mode,
            });
            return {guarded: true, allowed, ...verdict};
        },

        /**
         * The ACL predicate that filters a whole result set, correlated on the
         * guarded table's key column — realm handlers apply it with
         * `query.whereRaw(sql, bindings)` before paging.  Returns `undefined`
         * when the entity is not guarded.
         */
        async aclFilter(
            params: {entity: string; method?: string; actorId?: string},
            $meta?: IMeta,
        ): Promise<{sql: string; bindings: unknown[]} | undefined> {
            const method = params.method ?? $meta?.method;
            const [subject, object] = params.entity.split('.');
            const actor = params.actorId ?? aclActorOf($meta);
            const qb = this.config?.context?.queryBuilder;
            const spec = resolveTableSpec(
                objectSchema,
                this.config?.schema?.tables?.[params.entity],
                subject,
                object,
            ).acl;
            const mode = spec?.mode ?? 'none';
            if (mode === 'none' || !actor || !method || !qb) return undefined;
            const cfg = aclConfig(this.config?.schema?.acl);
            const actionId = await aclActionId(qb, cfg, method);
            if (!actionId) return undefined;
            return aclCheckSql({
                cfg,
                actionId,
                actorId: aclActorId(actor),
                recordRef: `${subject}_${object}.${aclKeyColumn(objectSchema, subject, object)}`,
                scopes: spec?.scopes,
                selfScope: spec?.selfScope,
                mode,
            });
        },

        /**
         * `{subject}.dropdown.list` — produce `{value, label}` pairs for every
         * resource-backed table of the subject.  A table is resource-backed when
         * its PK (or any column) is a FK to `core.resource.resourceId`.
         *
         * Entries are resolved directly from `core_resource` (joined with
         * `core_type` by `typeAlias = ${subject}.${object}`), so every realm gets
         * dropdowns for free, matching the `blong-mock` `{subject}.dropdown.list`
         * shape (`{value: base64, label: resourceName}`).
         *
         * Per-table overrides are declared via the `dropdown` option on the table
         * spec (see `ISchemaTable`): `typeAlias`, `joinTable`, `joinColumn`,
         * `labelColumn`.
         */
        async _dropdownList(
            this: Adapter<IConfig>,
            subject: string,
            $meta?: IMeta,
        ): Promise<Record<string, Array<{value: string; label: string}>>> {
            const qb = this.config.context?.queryBuilder;
            if (!qb) return {};
            const result: Record<string, Array<{value: string; label: string}>> = {};
            const tables = this.config.schema?.tables ?? {};
            for (const [tableName, tableConfig] of Object.entries(tables)) {
                const [s, object] = tableName.split('.');
                if (s !== subject) continue;
                const {definition, dropdown} = resolveTableSpec(
                    objectSchema,
                    tableConfig,
                    s,
                    object,
                );
                if (!definition) continue;
                // Resource-backed?  Any FK pointing at core.resource.resourceId.
                const foreign = (
                    definition as unknown as {
                        constraints?: {foreign?: Record<string, string | {references?: string}>};
                    }
                )?.constraints?.foreign;
                const isResourceBacked = Object.entries(foreign ?? {}).some(([, fk]) =>
                    typeof fk === 'string'
                        ? fk === 'core.resource.resourceId'
                        : fk?.references === 'core.resource.resourceId',
                );
                if (!isResourceBacked) continue;
                const typeAlias = dropdown?.typeAlias ?? `${s}.${object}`;
                const labelColumn = dropdown?.labelColumn ?? 'resourceName';
                // A dropdown is data, so it is translated by the query that produces
                // it, in the caller's language, with the stored name as fallback —
                // the widget never rewrites an option label. `@@D-635`
                const language = requestLanguage($meta);
                const translate = !!language && labelColumn === 'resourceName';
                let query = qb('core_resource as r')
                    .join('core_type as t', 't.typeId', 'r.typeId')
                    .where('t.typeAlias', typeAlias);
                if (translate) {
                    query = query.leftJoin({r_t: 'core_translation'}, builder => {
                        builder.on('r_t.resourceId', '=', 'r.resourceId');
                        builder.onVal('r_t.languageCode', '=', language!);
                    });
                }
                query = translate
                    ? query.select(
                          'r.resourceId',
                          qb.raw('COALESCE(r_t.translatedName, r.resourceName) as label'),
                      )
                    : query.select('r.resourceId', `r.${labelColumn} as label`);
                if (dropdown?.joinTable) {
                    const joinColumn = dropdown.joinColumn ?? `${object}Id`;
                    query = query.join(
                        dropdown.joinTable,
                        `${dropdown.joinTable}.${joinColumn}`,
                        'r.resourceId',
                    );
                }
                // Record-level ACL: a dropdown is a read path, so a guarded entity
                // must not offer records the caller may not read.
                const aclSpec = resolveTableSpec(objectSchema, tableConfig, s, object).acl;
                const aclMode = aclSpec?.mode ?? 'none';
                const dropdownActor = ($meta?.auth as {actorId?: string} | undefined)?.actorId;
                if (aclMode !== 'none' && dropdownActor) {
                    const dropdownAcl = aclConfig(this.config.schema?.acl);
                    const actionId = await aclActionId(
                        qb,
                        dropdownAcl,
                        aclActionName(s, object, 'find'),
                    );
                    if (actionId) {
                        const filter = aclCheckSql({
                            cfg: dropdownAcl,
                            actorId: aclActorId(dropdownActor),
                            actionId,
                            recordRef: 'r.resourceId',
                            scopes: aclSpec?.scopes,
                            selfScope: aclSpec?.selfScope,
                            mode: aclMode,
                        });
                        query = query.whereRaw(filter.sql, filter.bindings as never[]);
                    }
                }
                // Alphabetical unless a realm overrides the list with an order of its
                // own: MySQL returns rows in no particular order, so a picker built
                // from this map listed the classifiers as the storage engine felt like
                // it (`@@D-784`).
                const rows = (await query.orderBy('label', 'asc')) as Array<{
                    resourceId: Buffer;
                    label: string;
                }>;
                result[`${s}.${object}`] = rows.map(r => ({
                    value: r.resourceId.toString('base64'),
                    label: r.label,
                }));
            }
            return result;
        },
        /**
         * Load model mocks when `config.mock` is `true`
         */
        async createHandlers({
            handlers,
            layerApi,
            kind,
            source,
        }: {
            handlers: object;
            layerApi: IHandlerProxy<unknown>;
            kind: string;
            source?: string;
        }) {
            if (kind === 'model' && this.config?.context) {
                const ctx = this.config.context;
                let collected = getModelSpecs(ctx);
                if (!collected) {
                    collected = new Map();
                    setModelSpecs(ctx, collected);
                }
                for (const handler of Object.values(handlers)) {
                    if (typeof handler !== 'function') continue;
                    const spec = (await (handler as () => Promise<IModelSpec>)()) as
                        | IModelSpec
                        | undefined;
                    if (!spec?.subject || !spec.object) continue;
                    collected.set(`${spec.subject}.${spec.object}`, {
                        spec,
                        source: sourceOf(handler) ?? source,
                    });
                }
            }
            if (this.config?.mock && kind === 'model') {
                const {mock} = await import('@feasibleone/blong-mock');
                const models = await Promise.all(
                    Object.values(handlers)
                        .filter(handler => {
                            if (typeof this.config?.mock === 'boolean') return this.config.mock;
                            const handlerName = handler.name;
                            if (typeof this.config?.mock?.[handlerName] === 'boolean')
                                return this.config.mock[handlerName];
                            return Object.values(
                                this.config?.mock as Record<string, boolean | RegExp>,
                            ).some(
                                pattern => pattern instanceof RegExp && pattern.test(handlerName),
                            );
                        })
                        .map(model => model()),
                );
                return await mock.apply(this, [models, layerApi]);
            }
        },
        /**
         * Create or synchronise a database table from a TypeBox `TObject` schema.
         */
        async schemaTableSync(
            this: Adapter<IConfig>,
            tableName: string,
            schema: TObject,
            options: {dropColumns?: boolean} = {},
        ): Promise<{created: boolean; added: string[]; dropped: string[]}> {
            if (!this.config.context?.queryBuilder)
                throw new Error('Knex queryBuilder not available');
            return schemaTableSyncImpl(
                this.config.context.queryBuilder!,
                tableName,
                schema,
                options,
            );
        },
        /**
         * Synchronise stored procedures to the database.
         *
         * Accepts either a directory path (all `.sql` files are loaded) or an
         * array of `{name, sql}` objects.  Only procedures whose body differs
         * from the current definition are re-created.
         */
        async schemaProcedureSync(
            this: Adapter<IConfig>,
            procedures: string | Array<{name: string; sql: string}>,
        ): Promise<{created: string[]; skipped: string[]}> {
            if (!this.config.context?.queryBuilder)
                throw new Error('Knex queryBuilder not available');
            return schemaProcedureSyncImpl(this.config.context.queryBuilder!, procedures);
        },
        /**
         * Discover stored procedures whose names start with `namespace` and
         * generate a callable handler function and TypeBox schema for each.
         * Procedures starting with `_` are excluded.
         */
        async schemaProcedureBind(
            this: Adapter<IConfig>,
            namespace: string,
            schema?: string,
        ): Promise<{
            handlers: Record<string, (params: Record<string, unknown>) => Promise<unknown>>;
            schemas: Record<string, TFunction>;
        }> {
            if (!this.config.context?.queryBuilder)
                throw new Error('Knex queryBuilder not available');
            return schemaProcedureBindImpl(this.config.context.queryBuilder!, namespace, schema);
        },
        /**
         * Bind a map of handler functions as synthetic own-property handlers.
         * Each handler is stored under its `methodId` key AND its camelCase name
         * (for `super` calls in object-form realm handler overrides).
         */
        schemaHandlersBind(
            this: Adapter<IConfig>,
            handlers: Record<string, (params: Record<string, unknown>) => Promise<unknown>>,
        ): void {
            attachHandlers(this as unknown as Record<string, unknown>, handlers);
        },
    };
});

/**
 * Process asset modules matching the given regex pattern.
 * Iterates over all realm asset modules, reads YAML/JSON files and dispatches
 * their contents as handler method calls.
 */
async function processSeedAssets(
    ctx: Adapter<IConfig>,
    pattern: RegExp,
    onProgress?: (name: string) => void,
): Promise<void> {
    for (const realm of (await ctx.attach?.(
        pattern,
        [] as Array<{
            assets: Record<string, string>;
        }>,
    )) ?? []) {
        if (!realm?.assets) continue;
        for (const [name, path] of Object.entries<string>(realm.assets).sort(([, a], [, b]) =>
            ctx.platform.basename(a).localeCompare(ctx.platform.basename(b)),
        )) {
            const extname = ctx.platform.extname(path);
            const method = methodParts(ctx.platform.basename(path, extname).split('-').pop()!);
            onProgress?.(name);
            ctx.signal?.frameworkAssetProcessing?.({name, path, method});
            if (extname === '.yaml' || extname === '.yml') {
                const params = yaml.parse(
                    ctx.platform
                        .readFileSync(path.startsWith('file://') ? path.slice(7) : path, {
                            encoding: 'utf-8',
                        })
                        .toString('utf-8'),
                );
                await ctx.handle!(params, {method, auth: {actorId: MIGRATION_ACTOR_ID}});
            } else if (extname === '.json') {
                const params = JSON.parse(
                    ctx.platform
                        .readFileSync(path.startsWith('file://') ? path.slice(7) : path, {
                            encoding: 'utf-8',
                        })
                        .toString('utf-8'),
                );
                await ctx.handle!(params, {method, auth: {actorId: MIGRATION_ACTOR_ID}});
            }
        }
    }
}

export {attachHandlers, methodId, snakeToCamel};

/** Resolved per-table CRUD options (resource-backed + graph-edge bindings). */
export interface IResolvedTableOptions {
    /** Whether the table is resource-backed (PK → `core.resource`). */
    resource: boolean;
    /**
     * Real display-name column when it is not the virtual `${object}Name`
     * (declared as `resource: {nameColumn}`) — the resource row is named from it
     * and the column stays a normal table column.
     */
    nameColumn?: string;
    /** Declarative graph-edge master-detail bindings. */
    edges: IEdgeBinding[];
    /** Record-level ACL guard (`mode` defaults to `none`). */
    acl: IAclTableSpec;
}

/**
 * Resolve a `schema.tables` entry into its definition + dropdown override.
 *
 * A table entry is one of:
 * - a plain order number → definition from `objectSchema[subject][object]`
 * - an `ISchemaTable` spec `{definition?, order?, dropdown?, resource?, edges?}`
 *   — definition falls back to `objectSchema[subject][object]`
 * - a bare TypeBox `TObject`
 */
function resolveTableSpec(
    objectSchema: IObjectSchema,
    tableConfig: number | ISchemaTable | TObject | undefined,
    subject: string,
    object: string,
): {
    definition?: TObject;
    dropdown?: ISchemaTable['dropdown'];
    resource?: boolean;
    nameColumn?: string;
    edges?: IEdgeBinding[];
    acl?: IAclTableSpec;
} {
    if (tableConfig === undefined) return {};
    if (typeof tableConfig === 'number') {
        return {definition: objectSchema[subject]?.[object]};
    }
    if (typeof tableConfig === 'object' && tableConfig !== null) {
        // An ISchemaTable spec — either with an explicit `definition`, or a
        // partial spec (e.g. only `{order, dropdown}`) that falls back to the
        // realm schema for its definition.
        if (
            'definition' in tableConfig ||
            'order' in tableConfig ||
            'dropdown' in tableConfig ||
            'resource' in tableConfig ||
            'edges' in tableConfig ||
            'acl' in tableConfig
        ) {
            const spec = tableConfig as ISchemaTable;
            const resourceSpec =
                typeof spec.resource === 'object' && spec.resource !== null
                    ? spec.resource
                    : undefined;
            return {
                definition: spec.definition ?? objectSchema[subject]?.[object],
                dropdown: spec.dropdown,
                resource: resourceSpec ? true : spec.resource === true,
                nameColumn: resourceSpec?.nameColumn,
                edges: spec.edges,
                acl: spec.acl,
            };
        }
        return {definition: tableConfig as TObject};
    }
    return {};
}

/**
 * Resolve the declarative CRUD options for `subject.object` from the schema
 * table config. Tables declared with `resource: true` (or an `edges` binding)
 * get the resource-backed + graph-edge generic behaviour.
 */
function tableOptions(
    objectSchema: IObjectSchema,
    config: {schema?: {tables?: Record<string, number | ISchemaTable | TObject>}} | undefined,
    subject: string,
    object: string,
): IResolvedTableOptions {
    const tableConfig = config?.schema?.tables?.[`${subject}.${object}`];
    const spec =
        tableConfig !== undefined
            ? resolveTableSpec(objectSchema, tableConfig, subject, object)
            : {};
    const edges = spec.edges ?? [];
    return {
        // `resource` is declared explicitly — an `edges` binding alone does NOT
        // switch on the resource-backed name machinery (a table may carry edges
        // while keeping its own display-name column).
        resource: spec.resource === true,
        nameColumn: spec.nameColumn,
        edges,
        acl: spec.acl ?? {},
    };
}

/**
 * Batched join of `core_resource.resourceName` onto rows as the given name
 * field (e.g. `roleName`). Row ids are base64/hex strings (post
 * `prepareResultRow`); rows that already carry the name field are left as-is.
 *
 * A read folds this into its own statement (`attachResourceName`); what remains here
 * is the create, which has just written the resource row and needs the name it may
 * have inherited from an existing one, and the edge rows, whose table may carry a
 * display column of its own that must win. `@@D-619`
 */
async function joinResourceNames(
    qb: Knex,
    rows: Record<string, unknown>[],
    idField: string,
    nameField: string,
): Promise<Record<string, unknown>[]> {
    if (!rows.length) return rows;
    const ids = rows
        .map(r => (typeof r[idField] === 'string' ? (r[idField] as string) : undefined))
        .filter((x): x is string => !!x);
    if (!ids.length) return rows;
    const found = (await qb('core_resource')
        .whereIn(
            'resourceId',
            ids.map(id => strToBinary(id)),
        )
        .select('resourceId', 'resourceName')) as Array<{resourceId: Buffer; resourceName: string}>;
    const names = new Map<string, string>();
    for (const r of found) names.set(r.resourceId.toString('hex'), r.resourceName);
    return rows.map(row => {
        if (row[nameField] !== undefined) return row;
        const id = typeof row[idField] === 'string' ? (row[idField] as string) : undefined;
        if (!id) return row;
        const name = names.get(strToBinary(id).toString('hex'));
        return name !== undefined ? ({...row, [nameField]: name} as Record<string, unknown>) : row;
    });
}

/**
 * The language a read should answer in, taken from `$meta.language`.
 *
 * A gateway sets it from the token's `language` claim, or from the
 * `x-blong-language` header the browser sends with its active language. English
 * needs no join at all: the stored name *is* the English name and every translated
 * column falls back to it, so `undefined` means "read the base table". `@@D-635`
 */
function requestLanguage($meta?: Partial<IMeta>): string | undefined {
    const declared = ($meta as {language?: unknown} | undefined)?.language;
    const languageId =
        typeof declared === 'string'
            ? declared
            : (declared as {languageId?: unknown} | undefined)?.languageId;
    if (typeof languageId !== 'string' || !languageId) return undefined;
    return /^en(-|_|$)/i.test(languageId) ? undefined : languageId;
}

/**
 * Left join `core_translation` for one resource alias and project the name in the
 * requested language, falling back to the stored one.
 *
 * `resourceAlias` is a `core_resource` alias already joined into the statement; the
 * translation alias is derived from it, so two keys to one table (an athlete and a
 * coach, both people) never share a join. `raw` is the knex instance's own builder,
 * because a `COALESCE` cannot be expressed as a column name. `@@D-635`
 */
function attachTranslationJoin(
    query: Knex.QueryBuilder,
    raw: Knex['raw'],
    resourceAlias: string,
    nameColumn: string,
    language: string,
    field: string,
): {query: Knex.QueryBuilder; selection: Knex.Raw} {
    const alias = `${resourceAlias}_t`;
    const joined = query.leftJoin({[alias]: 'core_translation'}, builder => {
        builder.on(`${alias}.resourceId`, '=', `${resourceAlias}.resourceId`);
        builder.onVal(`${alias}.languageCode`, '=', language);
    });
    return {
        query: joined,
        selection: raw('COALESCE(??.translatedName, ??.??) as ??', [
            alias,
            resourceAlias,
            nameColumn,
            field,
        ]),
    };
}

/**
 * Project the row's own display name in the same statement as the row.
 *
 * A resource-backed table keeps its display name in `core_resource.resourceName`,
 * keyed by the row's own key — the same shape as a label join, so a read can name it
 * with one left join and one selection instead of a second query per result.
 *
 * A table declaring `resource: {nameColumn}` keeps the name in a column of its own
 * instead, and the row is what a caller reads, so the translation replaces that
 * column **in place**: the selection is appended after `<table>.*` and MySQL
 * resolves a repeated column name to the last one, which leaves an English row
 * untouched and a translated row translated. `@@D-619` `@@D-635`
 */
function attachResourceName(
    query: Knex.QueryBuilder,
    raw: Knex['raw'],
    opts: IResolvedTableOptions,
    table: string,
    keyName: string,
    object: string,
    language?: string,
): {query: Knex.QueryBuilder; selection?: string | Knex.Raw} {
    if (!opts.resource) return {query};
    if (opts.nameColumn) {
        const withResource = query.leftJoin(
            'core_resource',
            'core_resource.resourceId',
            `${table}.${keyName}`,
        );
        // Nothing to join for English: the column already holds the stored name.
        if (!language) return {query: withResource};
        const alias = 'name_translation';
        const joined = withResource.leftJoin({[alias]: 'core_translation'}, builder => {
            builder.on(`${alias}.resourceId`, '=', `${table}.${keyName}`);
            builder.onVal(`${alias}.languageCode`, '=', language);
        });
        return {
            query: joined,
            selection: raw('COALESCE(??.translatedName, ??.??) as ??', [
                alias,
                table,
                opts.nameColumn,
                opts.nameColumn,
            ]),
        };
    }
    const joined = query.leftJoin(
        'core_resource',
        'core_resource.resourceId',
        `${table}.${keyName}`,
    );
    if (language) {
        const translated = attachTranslationJoin(
            joined,
            raw,
            'core_resource',
            'resourceName',
            language,
            `${object}Name`,
        );
        return {query: translated.query, selection: translated.selection};
    }
    return {
        query: joined,
        selection: `core_resource.resourceName as ${object}Name`,
    };
}

export function isResourceBackedTable(
    objectSchema: IObjectSchema,
    subject: string,
    object: string,
): boolean {
    const definition = objectSchema[subject]?.[object] as
        | {
              constraints?: {
                  primaryKey?: string | {columns?: string[]};
                  foreign?: Record<string, string | {references?: string}>;
              };
          }
        | undefined;
    const pk =
        typeof definition?.constraints?.primaryKey === 'string'
            ? definition.constraints.primaryKey
            : (definition?.constraints?.primaryKey?.columns?.[0] ?? `${object}Id`);
    const fk = definition?.constraints?.foreign?.[pk];
    const reference = typeof fk === 'string' ? fk : fk?.references;
    return reference === 'core.resource.resourceId';
}

/**
 * Select the four audit columns under their prefixed names (`@@D-1146`).
 *
 * A resource-backed row takes them from the `core_resource` join; a table that
 * still carries its legacy bare column reads it as a fallback until the backfill
 * and drop (`@@D-1156`).
 */
export function attachAuditSelection(
    query: Knex.QueryBuilder,
    raw: Knex['raw'],
    opts: IResolvedTableOptions,
    objectSchema: IObjectSchema,
    subject: string,
    object: string,
    table: string,
    keyName: string,
    auditMap: AuditColumnMap | undefined,
): {query: Knex.QueryBuilder; selections: Array<string | Knex.Raw>} {
    const resourceBacked =
        opts.resource || isResourceBackedTable(objectSchema, subject, object);
    const tableEntry = auditMap?.get(table);
    const resourceEntry = auditMap?.get('core_resource');
    const useCoreResource = resourceBacked && !tableEntry && !!resourceEntry;
    if (useCoreResource && !opts.resource) {
        query = query.leftJoin(
            'core_resource',
            'core_resource.resourceId',
            `${table}.${keyName}`,
        );
    }
    const source = useCoreResource ? 'core_resource' : table;
    const entry = useCoreResource ? resourceEntry : tableEntry;
    if (!entry) return {query, selections: []};
    const selections: Array<string | Knex.Raw> = [];
    const fields = ['createdAt', 'createdBy', 'updatedAt', 'updatedBy'] as const;
    for (const key of fields) {
        const column = entry[key];
        if (!column) continue;
        const legacy = entry.legacy[key];
        selections.push(
            legacy
                ? raw('COALESCE(??.??, ??.??) as ??', [source, column, source, legacy, column])
                : raw('??.?? as ??', [source, column, column]),
        );
    }
    return {query, selections};
}

/**
 * Attach a `LEFT JOIN` for each label a read asks for, and collect the select
 * expressions that project them.
 *
 * A key column stores a key, and a key is not what a reader wants. The model names
 * the label it wants to read (`widget.body`), the browser sends those names with
 * the read (`labels`), and the label arrives with the row from the same SQL
 * statement — no second query, no per-cell lookup.
 *
 * Both sides are derived, never trusted: a requested label must be
 * `<fk minus Id>Name` for a foreign key the table actually declares, the target
 * table comes from that declaration, and the label column comes from the target's
 * own metadata — `dropdown.labelColumn`, then `resource.nameColumn`, then
 * `core_resource.resourceName`. A name that matches no declared foreign key is
 * ignored, so the parameter can widen no query. Every join is a left join, so a
 * record whose key points nowhere still comes back, with the label empty.
 *
 * The alias map is the other half of the answer: a browse column read from the
 * joined table is filterable by the name it is displayed under, and that name
 * belongs to the alias, not to the base table `@@D-743`.
 * @@D-614
 */
export function attachLabelJoins(
    query: Knex.QueryBuilder,
    raw: Knex['raw'],
    objectSchema: IObjectSchema,
    config: {schema?: {tables?: Record<string, number | ISchemaTable | TObject>}} | undefined,
    subject: string,
    object: string,
    table: string,
    labels: unknown,
    language?: string,
): {
    query: Knex.QueryBuilder;
    selections: Array<string | Knex.Raw>;
    aliases: Record<string, string>;
} {
    if (!Array.isArray(labels)) return {query, selections: [], aliases: {}};
    const definition = resolveTableSpec(
        objectSchema,
        config?.schema?.tables?.[`${subject}.${object}`],
        subject,
        object,
    ).definition as unknown as
        | {
              constraints?: {
                  foreign?: Record<string, string | {references?: string}>;
              };
          }
        | undefined;
    const foreign = definition?.constraints?.foreign ?? {};
    const wanted = labels.filter(
        (name): name is string =>
            typeof name === 'string' && /^[A-Za-z][A-Za-z0-9]*Name$/.test(name),
    );
    if (!wanted.length) return {query, selections: [], aliases: {}};

    let joined = query;
    const selections: Array<string | Knex.Raw> = [];
    const aliases: Record<string, string> = {};
    for (const labelField of wanted) {
        const fkColumn = `${labelField.slice(0, -'Name'.length)}Id`;
        const declaration = foreign[fkColumn];
        const reference = typeof declaration === 'string' ? declaration : declaration?.references;
        const [targetSubject, targetObject] = (reference ?? '').split('.');
        if (!targetSubject || !targetObject) continue;
        const target = resolveTableSpec(
            objectSchema,
            config?.schema?.tables?.[`${targetSubject}.${targetObject}`],
            targetSubject,
            targetObject,
        );
        const targetDefinition = target.definition as unknown as
            | {constraints?: {primaryKey?: string}}
            | undefined;
        const targetKey = targetDefinition?.constraints?.primaryKey ?? `${targetObject}Id`;
        const labelColumn = target.dropdown?.labelColumn ?? target.nameColumn;
        // The alias is derived from the key column, so two keys to one table (an
        // athlete and a coach, both people) never collide.
        const alias = `label_${fkColumn}`;
        if (labelColumn) {
            joined = joined.leftJoin(
                {[alias]: `${targetSubject}_${targetObject}`},
                `${alias}.${targetKey}`,
                `${table}.${fkColumn}`,
            );
            selections.push(`${alias}.${labelColumn} as ${labelField}`);
            aliases[labelField] = `${alias}.${labelColumn}`;
        } else if (target.resource) {
            joined = joined.leftJoin(
                {[alias]: 'core_resource'},
                `${alias}.resourceId`,
                `${table}.${fkColumn}`,
            );
            if (language) {
                const translated = attachTranslationJoin(
                    joined,
                    raw,
                    alias,
                    'resourceName',
                    language,
                    labelField,
                );
                joined = translated.query;
                selections.push(translated.selection);
            } else {
                selections.push(`${alias}.resourceName as ${labelField}`);
            }
            // A filter compares the stored name: the translation is a projection,
            // so the column the alias carries is what a `where` has to name.
            aliases[labelField] = `${alias}.resourceName`;
        }
    }
    return {query: joined, selections, aliases};
}

/**
 * The hex object ids of a subject's graph edges (`core_triple`).
 */
async function edgeObjectIds(qb: Knex, subjectId: Buffer, predicate: string): Promise<string[]> {
    const rows = (await qb('core_triple')
        .where('subjectId', subjectId)
        .where('predicateName', predicate)
        .select('objectId')) as Array<{objectId: Buffer}>;
    return rows.map(r => r.objectId.toString('hex'));
}

/**
 * Bring `subjectId -predicate-> objectId` edges in line with `objectHexIds`
 * (add missing, delete stale, refresh `access_path` once).
 */
async function syncGraphEdges(
    qb: Knex,
    subjectId: Buffer,
    predicate: string,
    objectHexIds: string[],
): Promise<void> {
    const existing = await edgeObjectIds(qb, subjectId, predicate);
    const existingSet = new Set(existing);
    const target = new Set(objectHexIds);
    const toAdd = objectHexIds.filter(id => !existingSet.has(id));
    const toRemove = existing.filter(id => !target.has(id));
    if (!toAdd.length && !toRemove.length) return;
    await qb.transaction(async trx => {
        if (toAdd.length) {
            await trx('core_triple').insert(
                toAdd.map(objectId => ({
                    subjectId,
                    predicateName: predicate,
                    objectId: Buffer.from(objectId, 'hex'),
                })),
            );
        }
        if (toRemove.length) {
            await trx('core_triple')
                .where('subjectId', subjectId)
                .where('predicateName', predicate)
                .whereIn(
                    'objectId',
                    toRemove.map(id => Buffer.from(id, 'hex')),
                )
                .del();
        }
        await trx.raw('CALL access_pathRefresh()');
    });
}

/**
 * Attach a graph-edge binding's rows to a result as a sibling array: the edge
 * object rows joined with their resource name (and a `granted: true` marker
 * when the binding uses the `granted` pivot convention).
 */
async function attachEdgeRows(
    qb: Knex,
    subjectId: Buffer,
    binding: IEdgeBinding,
): Promise<Record<string, unknown>[]> {
    const object = binding.object ?? binding.predicate.replace(/^has/, '').toLowerCase();
    const objectKey = binding.objectKey ?? `${object}Id`;
    const nameField = binding.nameField ?? `${object}Name`;
    const ids = await edgeObjectIds(qb, subjectId, binding.predicate);
    if (!ids.length) return [];
    const rows = (await qb(binding.table)
        .whereIn(
            objectKey,
            ids.map(hex => Buffer.from(hex, 'hex')),
        )
        .select('*')) as Record<string, unknown>[];
    // Prepare binary keys to base64 before joining names — joinResourceNames
    // expects string ids (base64/hex), not Buffers.
    const prepared = rows.map(row => ({
        ...row,
        [objectKey]: binaryToStr(row[objectKey] as Buffer),
    }));
    const named = await joinResourceNames(qb, prepared, objectKey, nameField);
    return named.map(row => (binding.granted ? {...row, granted: true} : row));
}
