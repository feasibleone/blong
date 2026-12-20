/**
 * Model-driven multi-crud stored-procedure generator (`@@D-1345` .. `@@D-1348`).
 *
 * Resolves an opted-in model's main table and related detail tables from the
 * collected table schemas, builds the `get`/`add`/`edit` chain over a normalized
 * JSON aggregate/envelope payload using `JSON_TABLE`, emits the odd-metadata /
 * even-data resultset pairs and calls the `_core_*` helper procedures for
 * resource-backed, named or edge-bearing main tables.
 */
import {type IModelDetail, type IModelSpec} from '@feasibleone/blong/types';
import {type ISchemaTable} from './types.ts';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {type TObject} from 'typebox';
import {presenceColumn, ProcedureBuilder, quoteIdentifier as q, sqlExpr, sqlLiteral} from './procedure.ts';
import {propBranch, propDefault, propType} from './utils.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type IColumnProp = Record<string, any>;

export interface IColumnLayout {
    name: string;
    prop: IColumnProp;
    branch: IColumnProp;
    type: string;
    binary: boolean;
    dateKind?: 'date' | 'datetime' | 'time';
    marker?: string;
    /** SQL type used in a `JSON_TABLE … COLUMNS` clause. */
    jsonType: string;
}

export interface ITableLayout {
    /** `subject.object` key in the resolved schema map. */
    key: string;
    subject: string;
    object: string;
    tableName: string;
    keyField: string;
    keyColumn: IColumnLayout;
    columns: IColumnLayout[];
    definition: TObject;
    spec?: ISchemaTable;
}

export interface IDetailLayout {
    /** Payload key / resultset name (the related object name). */
    object: string;
    table: ITableLayout;
    keyField: string;
    keyColumn: IColumnLayout;
    foreignKey: string;
    foreignColumn: IColumnLayout;
    /** Original model detail declaration. */
    detail: IModelDetail;
}

export interface IMultiCrudLayout {
    procedureName: string;
    model: IModelSpec;
    main: ITableLayout;
    details: IDetailLayout[];
}

export interface IMultiCrudTableEntry {
    definition: TObject;
    spec?: ISchemaTable;
}

export type TAuditRole = 'createdAt' | 'createdBy' | 'updatedAt' | 'updatedBy';

const AUDIT_SUFFIXES: Array<[string, TAuditRole]> = [
    ['CreatedAt', 'createdAt'],
    ['CreatedBy', 'createdBy'],
    ['UpdatedAt', 'updatedAt'],
    ['UpdatedBy', 'updatedBy'],
];

function auditRoleOf(name: string): TAuditRole | undefined {
    for (const [suffix, role] of AUDIT_SUFFIXES) {
        if (name.length > suffix.length && name.endsWith(suffix)) return role;
    }
    return undefined;
}

export function isAuditColumnName(name: string): boolean {
    return auditRoleOf(name) !== undefined;
}

function auditRolesOf(columns: IColumnLayout[]): Map<string, TAuditRole> {
    const roles = new Map<string, TAuditRole>();
    for (const column of columns) {
        const role = auditRoleOf(column.name);
        if (role) roles.set(column.name, role);
    }
    return roles;
}

/** Whether any table in the layout declares the prefixed audit contract. */
export function hasAuditColumns(layout: IMultiCrudLayout): boolean {
    return (
        layout.main.columns.some(column => auditRoleOf(column.name) !== undefined) ||
        layout.details.some(detail =>
            detail.table.columns.some(column => auditRoleOf(column.name) !== undefined),
        )
    );
}

/** A generated procedure kept on the adapter context for generic CRUD routing. */
export interface IModelProcedureEntry {
    name: string;
    sql: string;
    layout: IMultiCrudLayout;
    source?: string;
}

/**
 * Write the deterministic `.sql` artifact beside the model file, only when its
 * content differs. Best effort: a read-only deployed source tree skips writing
 * while procedure sync still uses the generated SQL (`@@D-1350`).
 */
export function writeProcedureArtifact(
    sourcePath: string | undefined,
    name: string,
    sql: string,
): string | undefined {
    if (!sourcePath) return undefined;
    const target = join(dirname(sourcePath), `${name}.sql`);
    try {
        if (existsSync(target) && readFileSync(target, 'utf8') === sql) return undefined;
        writeFileSync(target, sql);
        return target;
    } catch {
        return undefined;
    }
}

/** Table resolver keyed by `subject.object`. */
export type TTableLookup = (key: string) => IMultiCrudTableEntry | undefined;

export interface IGenerateMultiCrudOptions {
    model: IModelSpec;
    lookup: TTableLookup;
    /** Source model file basename for the generated `.sql` header (deterministic). */
    sourceName?: string;
}

/** The private procedure name for a model (`@@D-1345`). */
export function multiCrudProcedureName(subject: string, object: string): string {
    return `_${subject}_${object}MultiCrud`;
}

function branchOf(prop: IColumnProp): IColumnProp {
    if (!prop || typeof prop !== 'object') return {};
    if (prop.type || prop.format || prop.default !== undefined) return prop;
    if (Array.isArray(prop.anyOf)) {
        return (
            (prop.anyOf as IColumnProp[]).find(branch => branch && branch.type && branch.type !== 'null') ??
            prop
        );
    }
    return prop;
}

function columnLayout(name: string, rawProp: IColumnProp): IColumnLayout {
    const branch = branchOf(rawProp);
    const type = propType(branch as never);
    const propDefaultValue = propDefault(branch as never);
    const marker =
        typeof propDefaultValue === 'string' ? propDefaultValue : undefined;
    const binary =
        type === 'uuid' ||
        type === 'uid' ||
        branch.format === 'uid' ||
        branch.format === 'uuid' ||
        marker === 'ulid' ||
        marker === 'uuid';
    const dateKind =
        type === 'date' ? 'date' : type === 'datetime' ? 'datetime' : type === 'time' ? 'time' : undefined;
    const declared = propBranch(branch as never) as IColumnProp;
    const maxLength = typeof declared.maxLength === 'number' ? declared.maxLength : undefined;
    let jsonType: string;
    if (binary) jsonType = 'VARCHAR(64)';
    else if (dateKind) jsonType = 'VARCHAR(40)';
    else if (type === 'integer' || type === 'bigint') jsonType = 'BIGINT';
    else if (type === 'number') jsonType = 'DOUBLE';
    else if (type === 'boolean') jsonType = 'TINYINT';
    else if (type === 'array' || type === 'object') jsonType = 'JSON';
    else if (maxLength != null && maxLength > 65535) jsonType = 'LONGTEXT';
    else if (maxLength != null && maxLength > 255) jsonType = 'TEXT';
    else jsonType = `VARCHAR(${maxLength ?? 255})`;
    return {
        name,
        prop: rawProp,
        branch,
        type,
        binary,
        dateKind,
        marker,
        jsonType,
    };
}

function tableLayout(
    subject: string,
    object: string,
    entry: IMultiCrudTableEntry,
    keyField: string,
): ITableLayout {
    const key = `${subject}.${object}`;
    const properties = (entry.definition as unknown as {properties?: Record<string, IColumnProp>})
        .properties;
    if (!properties || typeof properties !== 'object') {
        throw new Error(`multi-crud model ${subject}.${object}: table ${key} has no properties`);
    }
    if (!(keyField in properties)) {
        throw new Error(
            `multi-crud model ${subject}.${object}: table ${key} has no key property ${keyField}`,
        );
    }
    const columns = Object.entries(properties).map(([name, prop]) =>
        columnLayout(name, prop as IColumnProp),
    );
    const keyColumn = columns.find(column => column.name === keyField)!;
    return {
        key,
        subject,
        object,
        tableName: `${subject}_${object}`,
        keyField,
        keyColumn,
        columns,
        definition: entry.definition,
        spec: entry.spec,
    };
}

function tableKeyForDetail(model: IModelSpec, detail: IModelDetail): {
    subject: string;
    object: string;
    keyField: string;
    foreignKey: string;
} {
    const parts = detail.object.split('.');
    const object = parts[parts.length - 1]!;
    const subject =
        (detail as {subject?: string}).subject ?? (parts.length === 2 ? parts[0]! : model.subject);
    const keyField = detail.keyField ?? `${object}Id`;
    const foreignKey = detail.foreignKey ?? `${model.object}Id`;
    return {subject, object, keyField, foreignKey};
}

/**
 * Resolve a model and its details against the collected table schemas. Throws a
 * clear migration error when an opted-in model's table or single-FK relation is
 * missing or mismatched (`@@D-1334`).
 */
export function resolveMultiCrudLayout(
    model: IModelSpec,
    lookup: TTableLookup,
): IMultiCrudLayout {
    const mainKeyField = model.keyField ?? `${model.object}Id`;
    const mainEntry = lookup(`${model.subject}.${model.object}`);
    if (!mainEntry) {
        throw new Error(
            `multi-crud model ${model.subject}.${model.object}: main table schema not found`,
        );
    }
    const main = tableLayout(model.subject, model.object, mainEntry, mainKeyField);
    const details: IDetailLayout[] = [];
    const seen = new Set<string>();
    for (const detail of model.details ?? []) {
        const {subject, object, keyField, foreignKey} = tableKeyForDetail(model, detail);
        if (seen.has(object)) {
            throw new Error(`multi-crud model ${model.subject}.${model.object}: duplicate detail ${object}`);
        }
        seen.add(object);
        const entry = lookup(`${subject}.${object}`);
        if (!entry) {
            throw new Error(
                `multi-crud model ${model.subject}.${model.object}: related table schema not found: ${subject}.${object}`,
            );
        }
        const table = tableLayout(subject, object, entry, keyField);
        if (!(foreignKey in (entry.definition as unknown as {properties?: object}).properties!)) {
            throw new Error(
                `multi-crud model ${model.subject}.${model.object}: related table ${subject}.${object} has no foreign key property ${foreignKey}`,
            );
        }
        const constraints = (entry.definition as unknown as {
            constraints?: {foreign?: Record<string, string | {references?: string}>};
        }).constraints;
        const foreign = constraints?.foreign?.[foreignKey];
        const target =
            typeof foreign === 'string'
                ? foreign
                : foreign && typeof foreign === 'object'
                  ? foreign.references
                  : undefined;
        const expected = `${model.subject}.${model.object}.${mainKeyField}`;
        if (target !== expected) {
            throw new Error(
                `multi-crud model ${model.subject}.${model.object}: related table ${subject}.${object} ${foreignKey} references ${target ?? 'nothing'}, expected ${expected}`,
            );
        }
        const foreignColumn = table.columns.find(column => column.name === foreignKey)!;
        details.push({
            object,
            table,
            keyField,
            keyColumn: table.keyColumn,
            foreignKey,
            foreignColumn,
            detail,
        });
    }
    return {
        procedureName: multiCrudProcedureName(model.subject, model.object),
        model,
        main,
        details,
    };
}

// ── SQL expression helpers ───────────────────────────────────────────────────

const member = (name: string) => `."${name.replaceAll('"', '\\"')}"`;
const jsonPath = (parts: Array<string | number>, wildcard = false): string =>
    `$${parts.map(part => (typeof part === 'number' ? `[${part}]` : member(part))).join('')}${
        wildcard ? '[*]' : ''
    }`;

function jsonExtract(path: string): string {
    return `JSON_UNQUOTE(JSON_EXTRACT(pPayload, ${sqlLiteral(path)}))`;
}

function jsonExists(path: string): string {
    return `JSON_CONTAINS_PATH(pPayload, 'one', ${sqlLiteral(path)})`;
}

function keyValueExpression(expr: string, column: IColumnLayout): string {
    if (column.binary) return `FROM_BASE64(${expr})`;
    if (column.type === 'integer' || column.type === 'bigint')
        return `CAST(${expr} AS SIGNED)`;
    if (column.type === 'number') return `CAST(${expr} AS DECIMAL(38, 10))`;
    return expr;
}

function valueExpression(rowAlias: string, column: IColumnLayout): string {
    const ref = `${q(rowAlias)}.${q(column.name)}`;
    return column.binary ? `FROM_BASE64(${ref})` : ref;
}

function sourceColumns(table: ITableLayout) {
    return table.columns.flatMap(column => [
        {
            name: column.name,
            type: column.jsonType,
            path: `$."${column.name}"`,
        },
        presenceColumn(column.name.replaceAll('`', '')),
    ]);
}

function keyColumnDefinition(name = 'keyValue') {
    return [{name, type: 'VARCHAR(64)', path: '$'}];
}

function jsonTableSource(alias: string, path: string, columns: ReturnType<typeof sourceColumns> | ReturnType<typeof keyColumnDefinition>[]) {
    return {
        alias,
        path,
        columns: columns as never,
    };
}

function staticDefault(column: IColumnLayout): unknown {
    const value = propDefault(column.branch as never);
    if (value === undefined) return undefined;
    if (value === 'auto-increment' || value === 'ulid' || value === 'uuid') return undefined;
    return value;
}

function insertExpr(
    rowAlias: string,
    column: IColumnLayout,
    foreignKey?: string,
    foreignKeyExpr?: string,
    auditRole?: TAuditRole,
    actorExpr?: string,
): string {
    if (foreignKey && column.name === foreignKey) return foreignKeyExpr!;
    if (auditRole === 'createdAt' || auditRole === 'updatedAt') return 'CURRENT_TIMESTAMP';
    if (auditRole === 'createdBy' || auditRole === 'updatedBy') return actorExpr ?? 'NULL';
    const ref = valueExpression(rowAlias, column);
    const present = `${q(rowAlias)}.${q(`has_${column.name}`)}`;
    const def = staticDefault(column);
    if (column.marker === 'auto-increment') return `IF(${present} = 1, ${ref}, NULL)`;
    return `IF(${present} = 1, ${ref}, ${def !== undefined ? sqlLiteral(def) : 'NULL'})`;
}

function columnList(columns: IColumnLayout[]): string {
    return columns.map(column => q(column.name)).join(', ');
}

function selectList(table: ITableLayout, alias = 't'): string {
    return table.columns
        .map(column => `${q(alias)}.${q(column.name)} AS ${q(column.name)}`)
        .join(', ');
}

function jsonTableAliasSql(builder: ProcedureBuilder, alias: string): string {
    return builder.jsonTableSql(alias);
}

function hostKeySource(alias: string, layout: IMultiCrudLayout) {
    return jsonTableSource(
        alias,
        jsonPath([layout.model.object, layout.main.keyField]),
        keyColumnDefinition('keyValue'),
    );
}

function hostKeyFromPayload(layout: IMultiCrudLayout): string {
    const path = jsonPath([layout.model.object, layout.main.keyField]);
    return keyValueExpression(jsonExtract(path), layout.main.keyColumn);
}

/**
 * Generate the deterministic `CREATE PROCEDURE` SQL for one opted-in model.
 */
export async function generateMultiCrudProcedure(
    options: IGenerateMultiCrudOptions,
): Promise<{name: string; sql: string; layout: IMultiCrudLayout}> {
    const layout = resolveMultiCrudLayout(options.model, options.lookup);
    const {model, main, details, procedureName} = layout;
    const builder = new ProcedureBuilder(procedureName);
    builder.param('pOperation', 'VARCHAR(16)').param('pPayload', 'JSON');
    const mainAudit = auditRolesOf(main.columns);
    const actorPayload = jsonExtract(jsonPath(['$audit', 'actorId']));
    const actorExpr = `IF(${actorPayload} IS NULL OR ${actorPayload} IN ('', 'null'), NULL, FROM_BASE64(${actorPayload}))`;
    const isCreatedRole = (role: TAuditRole | undefined): boolean =>
        role === 'createdAt' || role === 'createdBy';

    const mainRowPath = jsonPath([model.object]);
    const mainKeyPath = jsonPath([model.object, main.keyField]);
    const autoIncrementKey = main.keyColumn.marker === 'auto-increment';
    const hostKeyExpression = (): string =>
        autoIncrementKey ? '@_blongHostKey' : hostKeyFromPayload(layout);
    const hostKeyJoin = (b: ProcedureBuilder): string =>
        autoIncrementKey ? '' : ` JOIN ${jsonTableAliasSql(b, 'hostKey')} ON 1 = 1`;
    const mainKeyAssignment = (): string =>
        `SET @_blongHostKey = IF(${jsonExtract(mainKeyPath)} IS NULL OR ${jsonExtract(mainKeyPath)} = '', LAST_INSERT_ID(), ${keyValueExpression(jsonExtract(mainKeyPath), main.keyColumn)})`;
    builder.jsonTable(jsonTableSource('mainRow', mainRowPath, sourceColumns(main)));
    if (!autoIncrementKey) builder.jsonTable(hostKeySource('hostKey', layout));

    for (const detail of details) {
        builder.jsonTable(
            jsonTableSource(
                `${detail.object}Added`,
                jsonPath([detail.object, 'added'], true),
                sourceColumns(detail.table),
            ),
        );
        builder.jsonTable(
            jsonTableSource(
                `${detail.object}Edited`,
                jsonPath([detail.object, 'edited'], true),
                sourceColumns(detail.table),
            ),
        );
        builder.jsonTable(
            jsonTableSource(
                `${detail.object}Deleted`,
                jsonPath([detail.object, 'deleted'], true),
                keyColumnDefinition(detail.keyField),
            ),
        );
    }

    const addDetailStatements = (b: ProcedureBuilder): string[] => {
        const statements: string[] = [];
        for (const detail of details) {
            const addedPath = jsonPath([detail.object, 'added'], true);
            const addedAlias = `${detail.object}Added`;
            const editedPath = jsonPath([detail.object, 'edited'], true);
            const editedAlias = `${detail.object}Edited`;
            const deletedAlias = `${detail.object}Deleted`;
            const detailAudit = auditRolesOf(detail.table.columns);

            statements.push(
                `IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, ${sqlLiteral(addedPath)} COLUMNS (${q(detail.keyField)} VARCHAR(64) PATH ${sqlLiteral(`$."${detail.keyField}"`)})) AS chk WHERE chk.${q(detail.keyField)} IS NULL OR chk.${q(detail.keyField)} = '') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = ${sqlLiteral(`added ${detail.object} row needs ${detail.keyField}`)}; END IF`,
            );
            statements.push(
                `INSERT INTO ${q(detail.table.tableName)} (${columnList(detail.table.columns)}) SELECT ${detail.table.columns
                    .map(column =>
                        insertExpr(
                            addedAlias,
                            column,
                            detail.foreignKey,
                            hostKeyExpression(),
                            detailAudit.get(column.name),
                            actorExpr,
                        ),
                    )
                    .join(', ')} FROM ${jsonTableAliasSql(b, addedAlias)}${hostKeyJoin(b)}`,
            );

            statements.push(
                `IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, ${sqlLiteral(editedPath)} COLUMNS (${q(detail.keyField)} VARCHAR(64) PATH ${sqlLiteral(`$."${detail.keyField}"`)})) AS chk LEFT JOIN ${q(detail.table.tableName)} AS d ON d.${q(detail.keyField)} = ${keyValueExpression(`chk.${q(detail.keyField)}`, detail.keyColumn)} AND d.${q(detail.foreignKey)} = ${hostKeyExpression()} WHERE chk.${q(detail.keyField)} IS NULL OR chk.${q(detail.keyField)} = '' OR d.${q(detail.keyField)} IS NULL) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = ${sqlLiteral(`edited ${detail.object} row needs ${detail.keyField} or does not belong to this ${model.object}`)}; END IF`,
            );
            const editable = detail.table.columns.filter(
                column =>
                    column.name !== detail.keyField &&
                    column.name !== detail.foreignKey &&
                    !isCreatedRole(detailAudit.get(column.name)),
            );
            statements.push(
                `UPDATE ${q(detail.table.tableName)} AS d JOIN ${jsonTableAliasSql(b, editedAlias)} ON 1 = 1 SET ${
                    editable.length
                        ? editable
                              .map(column => {
                                  const role = detailAudit.get(column.name);
                                  if (role === 'updatedAt')
                                      return `d.${q(column.name)} = CURRENT_TIMESTAMP`;
                                  if (role === 'updatedBy')
                                      return `d.${q(column.name)} = ${actorExpr}`;
                                  return `d.${q(column.name)} = IF(${q(editedAlias)}.${q(`has_${column.name}`)} = 1, ${valueExpression(editedAlias, column)}, d.${q(column.name)})`;
                              })
                              .join(', ')
                        : `d.${q(detail.keyField)} = d.${q(detail.keyField)}`
                } WHERE d.${q(detail.keyField)} = ${keyValueExpression(`${editedAlias}.${q(detail.keyField)}`, detail.keyColumn)} AND d.${q(detail.foreignKey)} = ${hostKeyExpression()}`,
            );

            // A delete scoped by both key and host FK deletes nothing for a key
            // owned by another host — the phase-2 silent-scope behaviour.
            const deletedAliasSql = b.jsonTableSql(deletedAlias);
            statements.push(
                `DELETE d FROM ${q(detail.table.tableName)} AS d JOIN ${deletedAliasSql} ON 1 = 1 WHERE d.${q(detail.keyField)} = ${keyValueExpression(`${deletedAlias}.${q(detail.keyField)}`, detail.keyColumn)} AND d.${q(detail.foreignKey)} = ${hostKeyExpression()}`,
            );
        }
        return statements;
    };

    const resourceBeforeInsert = (): string[] => {
        const spec = main.spec;
        if (!spec?.resource) return [];
        const resource = spec.resource;
        const nameColumn =
            typeof resource === 'object' && resource.nameColumn
                ? resource.nameColumn
                : main.columns.some(column => column.name === `${model.object}Name`)
                  ? `${model.object}Name`
                  : undefined;
        const nameField = nameColumn ?? `${model.object}Name`;
        const namePath = jsonPath([model.object, nameField]);
        const fallback = sqlLiteral(`${model.subject}.${model.object}.${main.keyField}`);
        const nameExpr = `COALESCE(NULLIF(${jsonExtract(namePath)}, ''), ${fallback})`;
        // The resource row must exist before a resource-backed entity row whose
        // PK is a foreign key to `core.resource` is inserted.
        return [
            `CALL _core_resourceEnsure(${hostKeyExpression()}, ${sqlLiteral(`${model.subject}.${model.object}`)}, ${nameExpr})`,
        ];
    };

    const coreStatements = (operation: 'add' | 'edit'): string[] => {
        const statements: string[] = [];
        const spec = main.spec;
        if (!spec) return statements;
        const resource = spec.resource;
        if (resource && operation === 'edit') {
            const nameColumn =
                typeof resource === 'object' && resource.nameColumn
                    ? resource.nameColumn
                    : main.columns.some(column => column.name === `${model.object}Name`)
                      ? `${model.object}Name`
                      : undefined;
            const nameField = nameColumn ?? `${model.object}Name`;
            const namePath = jsonPath([model.object, nameField]);
            statements.push(
                `IF ${jsonExists(namePath)} AND COALESCE(${jsonExtract(namePath)}, '') <> '' THEN CALL _core_resourceRename(${hostKeyExpression()}, ${jsonExtract(namePath)}); END IF`,
            );
        }
        for (const [index, binding] of (spec.edges ?? []).entries()) {
            if (!binding.table) continue;
            const detailObject =
                binding.object ?? binding.predicate.replace(/^has/, '').toLowerCase();
            const objectKey = binding.objectKey ?? `${detailObject}Id`;
            const edgePath = jsonPath([detailObject], true);
            const filter = binding.granted
                ? `WHERE LOWER(COALESCE(j.${q('grantedValue')}, 'true')) NOT IN ('false', '0')`
                : '';
            const variable = `@_coreTripleIds_${index}`;
            const columns = binding.granted
                ? `idValue VARCHAR(64) PATH '$."${objectKey}"', grantedValue VARCHAR(16) PATH '$."granted"'`
                : `idValue VARCHAR(64) PATH '$."${objectKey}"'`;
            const setAndCall = [
                `SET @_coreTripleIds_${index} = (SELECT COALESCE(JSON_ARRAYAGG(JSON_UNQUOTE(j.${q('idValue')})), JSON_ARRAY()) FROM JSON_TABLE(pPayload, ${sqlLiteral(edgePath)} COLUMNS (${columns})) AS j ${filter})`,
                `CALL _core_tripleSync(${hostKeyExpression()}, ${sqlLiteral(binding.predicate)}, ${variable})`,
            ].join('; ');
            statements.push(
                `IF ${jsonExists(jsonPath([detailObject]))} THEN ${setAndCall}; END IF`,
            );
        }
        return statements;
    };

    const addSection = [
        ...(autoIncrementKey
            ? []
            : [
                  `IF ${jsonExtract(mainKeyPath)} IS NULL OR ${jsonExtract(mainKeyPath)} = '' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = ${sqlLiteral(`add requires ${main.keyField}`)}; END IF`,
              ]),
        ...resourceBeforeInsert(),
        `INSERT INTO ${q(main.tableName)} (${columnList(main.columns)}) SELECT ${main.columns
            .map(column =>
                insertExpr(
                    'mainRow',
                    column,
                    undefined,
                    undefined,
                    mainAudit.get(column.name),
                    actorExpr,
                ),
            )
            .join(', ')} FROM ${jsonTableAliasSql(builder, 'mainRow')}`,
        ...(autoIncrementKey ? [mainKeyAssignment()] : []),
        ...coreStatements('add'),
        ...addDetailStatements(builder),
    ];
    const editSection = [
        `IF ${jsonExtract(mainKeyPath)} IS NULL OR ${jsonExtract(mainKeyPath)} = '' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = ${sqlLiteral(`edit requires ${main.keyField}`)}; END IF`,
        ...(autoIncrementKey
            ? [`SET @_blongHostKey = ${keyValueExpression(jsonExtract(mainKeyPath), main.keyColumn)}`]
            : []),
        `UPDATE ${q(main.tableName)} AS m JOIN ${jsonTableAliasSql(builder, 'mainRow')} ON 1 = 1 SET ${
            main.columns
                .filter(
                    column =>
                        column.name !== main.keyField &&
                        !isCreatedRole(mainAudit.get(column.name)),
                )
                .map(column => {
                    const role = mainAudit.get(column.name);
                    if (role === 'updatedAt') return `m.${q(column.name)} = CURRENT_TIMESTAMP`;
                    if (role === 'updatedBy') return `m.${q(column.name)} = ${actorExpr}`;
                    return `m.${q(column.name)} = IF(${q('mainRow')}.${q(`has_${column.name}`)} = 1, ${valueExpression('mainRow', column)}, m.${q(column.name)})`;
                })
                .join(', ') || `m.${q(main.keyField)} = m.${q(main.keyField)}`
        } WHERE m.${q(main.keyField)} = ${keyValueExpression(`mainRow.${q(main.keyField)}`, main.keyColumn)}`,
        ...coreStatements('edit'),
        ...addDetailStatements(builder),
    ];

    const body = [
        `IF pOperation NOT IN ('get', 'add', 'edit') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'unsupported multi-crud operation'; END IF`,
        `IF pOperation = 'add' THEN\n${addSection.join(';\n')};\nELSEIF pOperation = 'edit' THEN\n${editSection.join(';\n')};\nELSEIF pOperation = 'get' THEN\nIF ${jsonExtract(mainKeyPath)} IS NULL OR ${jsonExtract(mainKeyPath)} = '' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = ${sqlLiteral(`get requires ${main.keyField}`)}; END IF;${autoIncrementKey ? `\nSET @_blongHostKey = ${keyValueExpression(jsonExtract(mainKeyPath), main.keyColumn)};` : ''}\nEND IF`,
    ];
    builder.chain(async qb => {
        for (const sqlText of body) {
            await qb.raw(sqlText);
        }
    });

    const addResultset = (
        name: string,
        table: ITableLayout,
        selectSql: string,
    ) => {
        builder.resultset(name, {table: table.tableName, operation: sqlExpr('pOperation')}, async qb => {
            await qb.raw(selectSql);
        });
    };

    const mainSelect = autoIncrementKey
        ? `SELECT ${selectList(main, 'm')} FROM ${q(main.tableName)} AS m WHERE m.${q(main.keyField)} = @_blongHostKey`
        : `SELECT ${selectList(main, 'm')} FROM ${q(main.tableName)} AS m JOIN ${jsonTableAliasSql(builder, 'hostKey')} ON m.${q(main.keyField)} = ${keyValueExpression(`${q('hostKey')}.${q('keyValue')}`, main.keyColumn)}`;
    addResultset(model.object, main, mainSelect);
    for (const detail of details) {
        const detailSelect = autoIncrementKey
            ? `SELECT ${selectList(detail.table, 'd')} FROM ${q(detail.table.tableName)} AS d WHERE d.${q(detail.foreignKey)} = @_blongHostKey ORDER BY d.${q(detail.keyField)} ASC`
            : `SELECT ${selectList(detail.table, 'd')} FROM ${q(detail.table.tableName)} AS d JOIN ${jsonTableAliasSql(builder, 'hostKey')} ON d.${q(detail.foreignKey)} = ${keyValueExpression(`${q('hostKey')}.${q('keyValue')}`, main.keyColumn)} ORDER BY d.${q(detail.keyField)} ASC`;
        addResultset(detail.object, detail.table, detailSelect);
    }

    const compiled = await builder.compile();
    const header = `-- Generated from model ${model.subject}.${model.object}${
        options.sourceName ? ` (${options.sourceName})` : ''
    }; do not edit by hand.\n`;
    return {name: procedureName, sql: `${header}${compiled}`, layout};
}
