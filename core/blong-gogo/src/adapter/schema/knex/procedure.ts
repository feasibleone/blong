/**
 * Knex stored-procedure builder and result reader.
 *
 * A procedure chain records individual knex query builders the same way a
 * `knex.transaction(trx => …)` callback hands a scoped builder, compiles each
 * operation through `toSQL()` and inlines its bindings as safe MySQL literals
 * — a `CREATE PROCEDURE` body cannot carry `?` parameter markers. The wrapper
 * emits a deterministic transaction with a rollback/error handler and the
 * odd-metadata / even-data resultset pair protocol (`@@D-1345` `@@D-1347`
 * `@@D-1349`).
 */
import {type Knex} from '@feasibleone/blong/types';
import {randomBytes} from 'node:crypto';
import {prettyKnex} from './prettyCompiler.ts';
import {formatSqlFragment} from './sqlFormat.ts';

/** The reserved metadata resultset name for a failed procedure call (`@@D-1347`). */
export const ERROR_RESULTSET = '__error';

/** Name emitted in the error resultset pair when the database reports an exception. */
export const PROCEDURE_ERROR_NAME = 'multiCrud.database';

/** Order of parameters of a procedure declaration. */
export type TParameterDirection = 'IN' | 'OUT' | 'INOUT';

export interface IProcedureParameter {
    /** Parameter name, without the leading `p`. */
    name: string;
    /** MySQL type, e.g. `VARCHAR(16)` or `JSON`. */
    type: string;
    direction?: TParameterDirection;
}

export interface IJsonTableColumn {
    name: string;
    /** MySQL type used in the `COLUMNS` clause. */
    type: string;
    /** JSON path relative to the source path. */
    path: string;
    /** When true, emits an `EXISTS PATH` presence column (`has_<name>`). */
    presence?: boolean;
}

export interface IJsonTableSource {
    alias: string;
    /** JSON path of the source document, e.g. `$.athlete`. */
    path: string;
    columns: IJsonTableColumn[];
    /** Expression holding the JSON document; defaults to `pPayload`. */
    document?: string;
}

/** A raw SQL expression embedded in metadata details (e.g. `pOperation`). */
export class SqlExpression {
    public readonly sql: string;
    constructor(sql: string) {
        this.sql = sql;
    }
}

export const sqlExpr = (sql: string): SqlExpression => new SqlExpression(sql);

/** Escape an identifier with backticks. */
export function quoteIdentifier(name: string): string {
    return `\`${name.replaceAll('`', '``')}\``;
}

/** Render one bind value as a safe MySQL literal. */
export function sqlLiteral(value: unknown): string {
    if (value === null || value === undefined) return 'NULL';
    if (value instanceof SqlExpression) return value.sql;
    if (Buffer.isBuffer(value)) return `X'${value.toString('hex')}'`;
    if (value instanceof Date) {
        if (Number.isNaN(value.getTime())) return 'NULL';
        return sqlLiteral(value.toISOString().slice(0, 19).replace('T', ' '));
    }
    if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
    if (typeof value === 'boolean') return value ? '1' : '0';
    if (typeof value === 'bigint') return value.toString();
    if (typeof value === 'object') return sqlLiteral(JSON.stringify(value));
    return `'${String(value)
        .replaceAll('\\', '\\\\')
        .replaceAll("'", "''")
        .replaceAll('\0', '\\0')
        .replaceAll('\n', '\\n')
        .replaceAll('\r', '\\r')
        .replaceAll('\x1a', '\\Z')}'`;
}

/**
 * Replace every `?` binding marker outside quoted strings/identifiers with the
 * next safe literal. Knex resolves identifier markers (`??`) in `toSQL()`, so
 * only value markers remain.
 */
export function inlineBindings(sql: string, bindings: readonly unknown[]): string {
    let out = '';
    let index = 0;
    let quote: string | undefined;
    for (let i = 0; i < sql.length; i += 1) {
        const ch = sql[i];
        if (quote) {
            out += ch;
            if (ch === '\\' && quote !== '`') {
                out += sql[++i] ?? '';
            } else if (ch === quote) {
                if (sql[i + 1] === quote && quote !== '`') {
                    out += sql[++i];
                } else {
                    quote = undefined;
                }
            }
            continue;
        }
        if (ch === "'" || ch === '"' || ch === '`') {
            quote = ch;
            out += ch;
            continue;
        }
        if (ch === '?') {
            if (index >= bindings.length) {
                throw new Error('procedure SQL has more placeholders than bindings');
            }
            out += sqlLiteral(bindings[index++]);
            continue;
        }
        out += ch;
    }
    if (index !== bindings.length) {
        throw new Error(
            `procedure SQL used ${index} of ${bindings.length} bindings`,
        );
    }
    return out;
}

function jsonTableSql(source: IJsonTableSource, document = 'pPayload'): string {
    const columns = source.columns.map(column =>
        column.presence
            ? `${column.name} TINYINT EXISTS PATH ${sqlLiteral(column.path)}`
            : `${column.name} ${column.type} PATH ${sqlLiteral(column.path)} NULL ON EMPTY`,
    );
    const doc = source.document ?? document;
    return `JSON_TABLE(${doc}, ${sqlLiteral(source.path)} COLUMNS (${columns.join(', ')})) AS ${quoteIdentifier(source.alias)}`;
}

function metadataSql(name: string, details: Record<string, unknown>): string {
    const pairs = Object.entries(details).flatMap(([key, value]) => [
        sqlLiteral(key),
        value instanceof SqlExpression ? value.sql : sqlLiteral(value),
    ]);
    const detailsSql = pairs.length ? `JSON_OBJECT(${pairs.join(', ')})` : "JSON_OBJECT()";
    return `SELECT ${sqlLiteral(name)} AS resultSetName, ${detailsSql} AS details`;
}

/** The builder callback shape: a scoped, recording knex surface. */
export type IRecordingKnex = Knex & {
    jsonTable(alias: string): unknown;
};

export type TProcedureStep = (qb: IRecordingKnex) => Promise<void> | void;

interface IStep {
    kind: 'chain' | 'resultset';
    name?: string;
    details?: Record<string, unknown>;
    build: TProcedureStep;
}

/** Compiler used only to render query builders to MySQL SQL; it never connects (`@@D-1482`). */
let compiler: Knex | undefined;
function sqlCompiler(): Knex {
    compiler ??= prettyKnex();
    return compiler;
}

function indentBlock(sql: string, level: number): string {
    const prefix = '    '.repeat(Math.max(0, level));
    return sql
        .split('\n')
        .map(line => (line.trim().length > 0 ? `${prefix}${line}` : line))
        .join('\n');
}

/** Wrap a knex builder so awaiting it records its SQL instead of executing it. */
function recordingBuilder(builder: unknown, out: string[]): unknown {
    const target = builder as {
        toSQL?: () => {sql: string; bindings: unknown[]};
    };
    return new Proxy(target as object, {
        get(obj, prop, receiver) {
            if (prop === 'then') {
                return (
                    onFulfilled?: ((value: unknown) => unknown) | null,
                    onRejected?: ((reason: unknown) => unknown) | null,
                ) => {
                    try {
                        const compiled = target.toSQL?.();
                        if (!compiled) throw new Error('recording builder has no toSQL()');
                        out.push(inlineBindings(compiled.sql, compiled.bindings));
                        return Promise.resolve(undefined).then(onFulfilled, onRejected);
                    } catch (error) {
                        return Promise.reject(error).then(undefined, onRejected);
                    }
                };
            }
            const value = Reflect.get(obj, prop, obj);
            if (typeof value !== 'function') return value;
            return (...args: unknown[]) => {
                const result = value.apply(obj, args);
                if (result === obj) return receiver;
                if (result && typeof result === 'object' && 'toSQL' in (result as object)) {
                    return recordingBuilder(result, out);
                }
                return result;
            };
        },
    });
}

function recordingKnex(
    builder: ProcedureBuilder,
    out: string[],
): IRecordingKnex {
    const compile = sqlCompiler();
    const callable = (table: string) => recordingBuilder(compile(table), out);
    const proxy = new Proxy(callable as unknown as object, {
        apply(_target, _thisArg, args: unknown[]) {
            return recordingBuilder((compile as unknown as (name: string) => unknown)(args[0] as string), out);
        },
        get(_target, prop) {
            if (prop === 'raw')
                return (sql: string, bindings: unknown[] = []) =>
                    recordingBuilder(compile.raw(sql, bindings as never), out);
            if (prop === 'jsonTable')
                return (alias: string) =>
                    recordingBuilder(compile.raw(builder.jsonTableSql(alias)), out);
            const value = Reflect.get(compile as unknown as object, prop, compile);
            return typeof value === 'function' ? value.bind(compile) : value;
        },
    });
    return proxy as unknown as IRecordingKnex;
}

/**
 * Builds one deterministic `CREATE PROCEDURE` statement from a sequence of
 * recorded knex queries, JSON_TABLE sources and resultset declarations.
 */
export class ProcedureBuilder {
    public readonly params: IProcedureParameter[] = [];
    readonly #sources = new Map<string, IJsonTableSource>();
    readonly #steps: IStep[] = [];
    /** The transaction wrapper is on by default; ad-hoc DDL shares it. */
    public readonly name: string;
    #transaction: boolean;
    constructor(name: string, options: {transaction?: boolean} = {}) {
        this.name = name;
        this.#transaction = options.transaction !== false;
    }

    /** Declare an `IN`/`OUT`/`INOUT` parameter (idempotent by name). */
    param(name: string, type: string, direction: TParameterDirection = 'IN'): this {
        const existing = this.params.find(p => p.name === name);
        if (existing) {
            existing.type = type;
            existing.direction = direction;
        } else {
            this.params.push({name, type, direction});
        }
        return this;
    }

    /** Register a `JSON_TABLE` derived source and return its SQL expression. */
    jsonTable(source: IJsonTableSource): this {
        this.#sources.set(source.alias, source);
        return this;
    }

    /** Raw SQL used inside a `JSON_TABLE(...) AS alias` FROM clause. */
    jsonTableSql(alias: string): string {
        const source = this.#sources.get(alias);
        if (!source) throw new Error(`unknown JSON_TABLE source: ${alias}`);
        return jsonTableSql(source);
    }

    /** Record a chain of awaited knex statements. */
    chain(build: TProcedureStep): this {
        this.#steps.push({kind: 'chain', build});
        return this;
    }

    /**
     * Declare a metadata/data resultset pair. The odd metadata row names this
     * resultset (the next data resultset) and carries its details; the callback
     * records the even data query.
     */
    resultset(
        name: string,
        details: Record<string, unknown>,
        build: TProcedureStep,
    ): this {
        this.#steps.push({kind: 'resultset', name, details, build});
        return this;
    }

    /** Compile the full deterministic `CREATE PROCEDURE` statement. */
    async compile(): Promise<string> {
        const body: string[] = [];
        for (const step of this.#steps) {
            if (step.kind === 'resultset') {
                body.push(metadataSql(step.name!, step.details!));
            }
            const out: string[] = [];
            await step.build(recordingKnex(this, out));
            body.push(...out);
        }
        const params = this.params.length
            ? `(${this.params
                  .map(p => `${p.direction ?? 'IN'} ${p.name} ${p.type}`)
                  .join(', ')})`
            : '()';
        const operation = this.params.some(p => p.name === 'pOperation')
            ? 'pOperation'
            : sqlLiteral('unknown');
        const handler = indentBlock(
            formatSqlFragment(`DECLARE EXIT HANDLER FOR SQLEXCEPTION
BEGIN
    GET DIAGNOSTICS CONDITION 1 @_blongSqlState = RETURNED_SQLSTATE, @_blongErrno = MYSQL_ERRNO, @_blongError = MESSAGE_TEXT;
    ROLLBACK;
    SELECT ${sqlLiteral(ERROR_RESULTSET)} AS resultSetName, JSON_OBJECT('operation', ${operation}) AS details;
    SELECT ${sqlLiteral(PROCEDURE_ERROR_NAME)} AS errorName, @_blongError AS errorMessage, JSON_OBJECT('sqlState', @_blongSqlState, 'mysqlErrno', @_blongErrno) AS errorDetails;
END;`),
            1,
        );
        const formatted = body.map(statement => indentBlock(formatSqlFragment(statement), 1));
        const inner = formatted.length ? `${formatted.join(';\n')};` : '';
        const transaction = this.#transaction
            ? `${indentBlock('START TRANSACTION;', 1)}\n${inner}\n${indentBlock('COMMIT;', 1)}`
            : inner;
        return `CREATE PROCEDURE ${quoteIdentifier(this.name)}${params}
BEGIN
${handler}
${transaction}
END`;
    }
}

/** The normalized result of one procedure CALL. */
export interface IProcedureResultSet {
    metadata: Record<string, unknown>;
    data: Array<Record<string, unknown>>;
}

export interface IProcedureErrorRow {
    errorName: string;
    errorMessage: string;
    errorDetails?: unknown;
}

export interface IProcedureCallResult {
    resultSets: IProcedureResultSet[];
    error?: IProcedureErrorRow;
}

function isPlainRow(value: unknown): value is Record<string, unknown> {
    return (
        !!value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        !Buffer.isBuffer(value) &&
        !(value instanceof Date)
    );
}

function isResultSetHeader(value: unknown): boolean {
    if (!isPlainRow(value)) return false;
    return (
        'affectedRows' in value &&
        ('insertId' in value || 'fieldCount' in value || 'warningStatus' in value)
    );
}

function isFieldRow(value: unknown): boolean {
    if (!isPlainRow(value)) return false;
    return 'columnType' in value || ('name' in value && 'type' in value && 'table' in value);
}

/**
 * Collect the raw result-set row arrays from the mysql2/knex `CALL` result.
 * Handles the wrapped `[rowsOrSets, fields]` shape, nested result-set arrays
 * and ResultSetHeader / field packets MySQL inserts between sets.
 */
export function collectCallResultSets(result: unknown): Array<Array<Record<string, unknown>>> {
    const sets: Array<Array<Record<string, unknown>>> = [];
    const rowsOf = (set: unknown[]): Array<Record<string, unknown>> =>
        set.filter(
            (item): item is Record<string, unknown> =>
                isPlainRow(item) && !isResultSetHeader(item) && !isFieldRow(item),
        );
    const visit = (value: unknown[]): void => {
        if (value.length === 0) return;
        if (value.every(item => isPlainRow(item))) {
            sets.push(rowsOf(value));
            return;
        }
        if (value.every(item => isResultSetHeader(item) || isFieldRow(item))) return;
        for (const item of value) {
            if (!Array.isArray(item)) continue;
            if (item.length === 0) {
                sets.push([]);
            } else if (item.every(entry => isPlainRow(entry))) {
                sets.push(rowsOf(item));
            } else {
                visit(item);
            }
        }
    };
    // A knex raw result is `[rowsOrSets, fields]`. The fields array holds
    // column-definition arrays (and MySQL appends null for a resultset with no
    // columns), so it is distinguishable from a plain array of result sets.
    if (Array.isArray(result) && result.length === 2 && Array.isArray(result[0])) {
        const second = result[1] as unknown[] | null;
        const secondLooksLikeFields =
            second === null ||
            (Array.isArray(second) &&
                second.every(
                    item => item == null || Array.isArray(item) || isFieldRow(item),
                ));
        if (secondLooksLikeFields) {
            visit(result[0] as unknown[]);
            return sets;
        }
    }
    if (Array.isArray(result)) visit(result);
    return sets;
}

function parseJsonMaybe(value: unknown): unknown {
    if (typeof value !== 'string') return value;
    try {
        return JSON.parse(value);
    } catch {
        return value;
    }
}

/**
 * Normalize a `CALL` result into metadata/data pairs. On the reserved
 * `__error` pair, partial pairs are discarded and the error row is surfaced.
 */
export function readProcedureResults(raw: unknown): IProcedureCallResult {
    const sets = collectCallResultSets(raw);
    const resultSets: IProcedureResultSet[] = [];
    for (let i = 0; i < sets.length; i += 2) {
        const metadataSet = sets[i];
        const metadata = metadataSet?.[0];
        if (!metadata || typeof metadata.resultSetName !== 'string') {
            throw new Error('procedure result does not start with a metadata resultset');
        }
        const data = (sets[i + 1] ?? []).map(row => ({...row}));
        const name = metadata.resultSetName;
        if (name === ERROR_RESULTSET) {
            const row = data[0] ?? {};
            const error: IProcedureErrorRow = {
                errorName: typeof row.errorName === 'string' ? row.errorName : PROCEDURE_ERROR_NAME,
                errorMessage:
                    typeof row.errorMessage === 'string' ? row.errorMessage : 'procedure failed',
            };
            if (row.errorDetails !== undefined) {
                error.errorDetails = parseJsonMaybe(row.errorDetails);
            }
            return {resultSets: [], error};
        }
        resultSets.push({
            metadata: {
                ...metadata,
                details: parseJsonMaybe(metadata.details),
            },
            data,
        });
    }
    return {resultSets};
}

/** Throw the error pair the database returned, if any. */
export function assertProcedureSuccess(result: IProcedureCallResult): IProcedureResultSet[] {
    if (result.error) {
        const failure = new Error(result.error.errorMessage) as Error & {
            errorName: string;
            errorDetails?: unknown;
            procedureError: IProcedureErrorRow;
        };
        failure.errorName = result.error.errorName;
        failure.errorDetails = result.error.errorDetails;
        failure.procedureError = result.error;
        throw failure;
    }
    return result.resultSets;
}

/** A safe random procedure name for an ad-hoc sequence. */
export function randomProcedureName(prefix = 'adhoc'): string {
    return `_${prefix}_${randomBytes(8).toString('hex')}`;
}

/**
 * Run one procedure CALL and read its resultset pairs. The procedure must be
 * called on the top-level query builder: MySQL DDL and `CALL` cannot run inside
 * a caller transaction in a way that nests the procedure's own transaction.
 */
export async function callProcedure(
    knex: Knex,
    name: string,
    params: Record<string, unknown> | unknown[] = {},
    parameters: readonly IProcedureParameter[] = [],
): Promise<IProcedureCallResult> {
    let values: unknown[];
    if (Array.isArray(params)) {
        values = params;
    } else {
        values = parameters
            .filter(p => p.direction !== 'OUT')
            .map(p => params[p.name] ?? params[snakeToCamelName(p.name)]);
    }
    const placeholders = values.map(() => '?').join(', ');
    const raw = (await knex.raw(
        `CALL ${quoteIdentifier(name)}(${placeholders})`,
        values as never[],
    )) as unknown;
    return readProcedureResults(raw);
}

function snakeToCamelName(name: string): string {
    return name.replace(/([-_]\w)/g, match => match[1].toUpperCase());
}

/**
 * Create a procedure under a random name, CALL it, read its resultset pairs
 * and drop it in the `finally` path — success and failure alike.
 *
 * MySQL stored-procedure DDL implicitly commits, so this helper cannot wrap an
 * existing caller transaction; it must run on the top-level query builder.
 */
export async function runAdHocProcedure(
    knex: Knex,
    build: (builder: ProcedureBuilder) => Promise<void> | void,
    params: Record<string, unknown> | unknown[] = {},
    options: {name?: string; prefix?: string} = {},
): Promise<IProcedureCallResult> {
    const builder = new ProcedureBuilder(options.name ?? randomProcedureName(options.prefix));
    await build(builder);
    const sql = await builder.compile();
    const name = builder.name;
    try {
        await knex.raw(sql);
        return await callProcedure(knex, name, params, builder.params);
    } finally {
        await knex.raw(`DROP PROCEDURE IF EXISTS ${quoteIdentifier(name)}`);
    }
}

/** Mark a JSON_TABLE column that should carry an `EXISTS PATH` presence flag. */
export function presenceColumn(name: string): IJsonTableColumn {
    return {name: `has_${name}`, type: 'TINYINT', path: `$."${name}"`, presence: true};
}
