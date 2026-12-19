import {handler, type Adapter, type AdapterContext, type Knex} from '@feasibleone/blong';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

function normalizedBody(sql: string): string {
    const upper = sql.toUpperCase();
    const begin = upper.indexOf('BEGIN');
    const end = upper.lastIndexOf('END');
    const body = begin >= 0 && end >= 0 ? sql.slice(begin, end + 3) : sql;
    return body
        .replace(/--[^\n]*/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toUpperCase();
}

/** Minimal ad-hoc knex shape recorded by `ProcedureBuilder` callbacks. */
interface IProbeRecordingKnex {
    raw(sql: string, bindings?: unknown[]): Promise<unknown>;
}

/** Minimal builder shape passed to `adhocProcedure`. */
interface IProbeProcedureBuilder {
    param(name: string, type: string, direction?: string): IProbeProcedureBuilder;
    resultset(
        name: string,
        details: Record<string, unknown>,
        build: (qb: IProbeRecordingKnex) => Promise<void> | void,
    ): IProbeProcedureBuilder;
    chain(build: (qb: IProbeRecordingKnex) => Promise<void> | void): IProbeProcedureBuilder;
}

interface IProbeParams {
    action?: string;
    names?: string[];
    file?: string;
    name?: string;
    docId?: string | Buffer;
    assignId?: string | Buffer;
}

/** Probe helpers for the stored-procedure integration test. */
export default handler(
    () =>
        async function sqlMultiCrudProbe(
            this: Adapter<Record<string, unknown>, AdapterContext>,
            params: IProbeParams,
        ): Promise<unknown> {
            const qb: Knex | undefined = this.config?.context?.queryBuilder;
            if (!qb) return undefined;
            switch (params.action) {
                case 'clean': {
                    await qb('sql_crudLine').del();
                    await qb('sql_crud').del();
                    await qb('core_triple').where('predicateName', 'hasTarget').del();
                    for (const table of ['sql_assign', 'sql_doc']) await qb(table).del();
                    const types = await qb('core_type')
                        .whereIn('typeAlias', ['sql.doc', 'sql.assign'])
                        .select('typeId');
                    if (types.length)
                        await qb('core_resource')
                            .whereIn(
                                'typeId',
                                types.map((row: {typeId: number}) => row.typeId),
                            )
                            .del();
                    return {cleaned: true};
                }
                case 'procedureInfo': {
                    const names: string[] = params.names ?? [];
                    const rows = await qb('information_schema.ROUTINES')
                        .select('ROUTINE_NAME', 'ROUTINE_DEFINITION')
                        .where('ROUTINE_TYPE', 'PROCEDURE')
                        .where('ROUTINE_SCHEMA', qb.client.database())
                        .whereIn('ROUTINE_NAME', names);
                    return Object.fromEntries(
                        rows.map((row: Record<string, unknown>) => [
                            row.ROUTINE_NAME,
                            row.ROUTINE_DEFINITION,
                        ]),
                    );
                }
                case 'compareArtifact': {
                    const file = fileURLToPath(new URL(String(params.file), import.meta.url));
                    const content = readFileSync(file, 'utf8');
                    const rows = (await qb('information_schema.ROUTINES')
                        .select('ROUTINE_DEFINITION')
                        .where('ROUTINE_TYPE', 'PROCEDURE')
                        .where('ROUTINE_SCHEMA', qb.client.database())
                        .where('ROUTINE_NAME', params.name)) as Array<{
                        ROUTINE_DEFINITION: string;
                    }>;
                    return {
                        fileExists: true,
                        bodyMatches:
                            rows.length > 0 &&
                            normalizedBody(rows[0].ROUTINE_DEFINITION ?? '') ===
                                normalizedBody(content),
                        definition: rows[0]?.ROUTINE_DEFINITION,
                    };
                }
                case 'coreState': {
                    const docIdBuf =
                        typeof params.docId === 'string'
                            ? Buffer.from(params.docId, 'base64')
                            : params.docId;
                    const assignIdBuf =
                        typeof params.assignId === 'string'
                            ? Buffer.from(params.assignId, 'base64')
                            : params.assignId;
                    const doc = docIdBuf
                        ? await qb('core_resource')
                              .join('core_type', 'core_type.typeId', 'core_resource.typeId')
                              .where('core_resource.resourceId', docIdBuf as never)
                              .select('core_resource.resourceName', 'core_type.typeAlias')
                              .first()
                        : undefined;
                    const assign = assignIdBuf
                        ? await qb('core_resource')
                              .join('core_type', 'core_type.typeId', 'core_resource.typeId')
                              .where('core_resource.resourceId', assignIdBuf as never)
                              .select('core_resource.resourceName', 'core_type.typeAlias')
                              .first()
                        : undefined;
                    const triples = assignIdBuf
                        ? await qb('core_triple')
                              .where('subjectId', assignIdBuf as never)
                              .where('predicateName', 'hasTarget')
                              .select('objectId')
                        : [];
                    const counter = await qb('core_counter')
                        .where('counterName', 'access_pathRefresh.generation')
                        .first('counterValue');
                    return {
                        doc,
                        assign,
                        triples: triples.map((row: {objectId: Buffer}) =>
                            row.objectId.toString('base64'),
                        ),
                        generation: Number(counter?.counterValue ?? 0),
                    };
                }
                case 'resync': {
                    const file = fileURLToPath(new URL(String(params.file), import.meta.url));
                    const sql = readFileSync(file, 'utf8');
                    return await (
                        this as unknown as {
                            schemaProcedureSync: (
                                definitions: Array<{name: string; sql: string}>,
                            ) => Promise<{created: string[]; skipped: string[]}>;
                        }
                    ).schemaProcedureSync([{name: String(params.name), sql}]);
                }
                case 'adHoc': {
                    const wrapped = qb as unknown as {
                        adhocProcedure: (
                            build: (builder: IProbeProcedureBuilder) => void | Promise<void>,
                            params?: unknown[],
                            options?: {name?: string},
                        ) => Promise<{
                            resultSets: Array<{metadata: Record<string, unknown>; data: unknown[]}>;
                            error?: {errorName: string; errorMessage: string};
                        }>;
                    };
                    const success = await wrapped.adhocProcedure(
                        builder => {
                            builder
                                .param('pValue', 'VARCHAR(16)')
                                .resultset('echo', {table: 'probe'}, async q => {
                                    await q.raw("SELECT 'ok' AS value");
                                });
                        },
                        ['x'],
                        {name: '_sql_adhoc_probe_ok'},
                    );
                    const failure = await wrapped.adhocProcedure(
                        builder => {
                            builder.chain(async q => {
                                await q.raw(
                                    "SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'probe failure'",
                                );
                            });
                        },
                        [],
                        {name: '_sql_adhoc_probe_fail'},
                    );
                    const remaining = await qb('information_schema.ROUTINES')
                        .select('ROUTINE_NAME')
                        .where('ROUTINE_TYPE', 'PROCEDURE')
                        .where('ROUTINE_SCHEMA', qb.client.database())
                        .whereIn('ROUTINE_NAME', [
                            '_sql_adhoc_probe_ok',
                            '_sql_adhoc_probe_fail',
                        ]);
                    return {success, failure, remaining};
                }
                default:
                    return undefined;
            }
        },
);
