import {handler, type IAssert} from '@feasibleone/blong';

type StepMeta = {$meta: Record<string, unknown>};

/**
 * testMysqlMultiCrud — real-MySQL round trip for generated stored-procedure
 * multi-crud: schema sync creates the procedures, generic add/edit/get route
 * through them, aggregate/envelope shapes, generated keys, binary/date columns,
 * host-scoped refusals and rollback, core helper procedures, ad-hoc execution
 * and idempotent re-sync.
 */
export default handler(
    ({
        lib: {group},
        handler: {
            sqlMultiCrudProbe,
            sqlCrudAdd,
            sqlCrudGet,
            sqlCrudEdit,
            sqlDocAdd,
            sqlDocEdit,
            sqlAssignAdd,
            sqlAssignEdit,
        },
    }) => ({
        testMysqlMultiCrud: ({name = 'mysql generated procedure multi-crud'}: {name?: string} = {}) =>
            group(name)([
                async function clean(assert: IAssert, {$meta}: StepMeta) {
                    const cleaned = await sqlMultiCrudProbe<{cleaned: boolean}>(
                        {action: 'clean'},
                        $meta,
                    );
                    assert.ok(cleaned.cleaned, 'test tables cleaned');
                    return cleaned;
                },

                async function procedures(assert: IAssert, {$meta, clean}: StepMeta & {clean: Promise<unknown>}) {
                    await clean;
                    const info = await sqlMultiCrudProbe<Record<string, string>>(
                        {
                            action: 'procedureInfo',
                            names: [
                                '_core_typeEnsure',
                                '_core_resourceEnsure',
                                '_core_resourceRename',
                                '_core_tripleSync',
                                '_sql_crudMultiCrud',
                                '_sql_docMultiCrud',
                                '_sql_assignMultiCrud',
                            ],
                        },
                        $meta,
                    );
                    for (const routine of [
                        '_core_typeEnsure',
                        '_core_resourceEnsure',
                        '_core_resourceRename',
                        '_core_tripleSync',
                        '_sql_crudMultiCrud',
                        '_sql_docMultiCrud',
                        '_sql_assignMultiCrud',
                    ]) {
                        assert.ok(info[routine], `procedure ${routine} exists`);
                    }
                    const artifact = await sqlMultiCrudProbe<{bodyMatches: boolean}>(
                        {
                            action: 'compareArtifact',
                            name: '_sql_crudMultiCrud',
                            file: '../../meta/model/_sql_crudMultiCrud.sql',
                        },
                        $meta,
                    );
                    assert.ok(artifact.bodyMatches, 'generated .sql matches the synced routine body');
                    const resync = await sqlMultiCrudProbe<{created: string[]; skipped: string[]}>(
                        {
                            action: 'resync',
                            name: '_sql_crudMultiCrud',
                            file: '../../meta/model/_sql_crudMultiCrud.sql',
                        },
                        $meta,
                    );
                    assert.deepEqual(resync.created, [], 'second sync creates nothing');
                    assert.ok(
                        resync.skipped.includes('_sql_crudMultiCrud'),
                        'second sync skips the unchanged procedure',
                    );
                    return {ready: true};
                },

                async function addAggregate(
                    assert: IAssert,
                    {$meta, procedures}: StepMeta & {procedures: Promise<unknown>},
                ) {
                    await procedures;
                    const result = await sqlCrudAdd<{
                        crud: {crudId: string; crudName: string; dueDate: unknown; active: unknown};
                        crudLine: Array<{crudLineId: string; crudId: string; lineName: string}>;
                    }>(
                        {
                            crud: {
                                crudId: 'ulid',
                                crudName: 'Procedure Crud One',
                                crudNote: 'note one',
                                dueDate: '2030-01-15',
                                active: true,
                            },
                            crudLine: {
                                added: [{lineName: 'Line A', lineQty: 2, crudId: 'forged'}],
                            },
                        },
                        $meta,
                    );
                    assert.ok(result.crud.crudId, 'add generates the main ULID key');
                    assert.equal(result.crud.crudName, 'Procedure Crud One', 'main row inserted');
                    const dueDate = result.crud.dueDate as Date | string;
                    const dueDay =
                        dueDate instanceof Date
                            ? dueDate.toISOString().slice(0, 10)
                            : String(dueDate).slice(0, 10);
                    assert.equal(dueDay, '2030-01-15', 'date column round-trips');
                    assert.ok(
                        result.crud.active === true || result.crud.active === 1,
                        'boolean column round-trips',
                    );
                    assert.equal(result.crudLine.length, 1, 'detail row returned');
                    const line = result.crudLine[0];
                    assert.ok(line.crudLineId, 'add generates the detail ULID key');
                    assert.equal(line.crudId, result.crud.crudId, 'detail FK is host key');
                    return {...result, line};
                },

                async function getAggregate(
                    assert: IAssert,
                    {$meta, addAggregate}: StepMeta & {addAggregate: Promise<{crud: {crudId: string}; crudLine: Array<{crudLineId: string; lineName: string}>}>},
                ) {
                    const created = await addAggregate;
                    const got = await sqlCrudGet<{
                        crud: {crudId: string; crudName: string};
                        crudLine: Array<{crudLineId: string; lineName: string}>;
                    }>({crudId: created.crud.crudId}, $meta);
                    assert.equal(got.crud.crudId, created.crud.crudId, 'get returns the main row');
                    assert.equal(got.crudLine.length, 1, 'get returns the detail rows');
                    assert.equal(got.crudLine[0].lineName, 'Line A', 'detail row content');
                    const empty = await sqlCrudAdd<{crud: {crudId: string}}>(
                        {crud: {crudId: 'ulid', crudName: 'Empty Details'}},
                        $meta,
                    );
                    const emptyGot = await sqlCrudGet<{crudLine: unknown[]}>(
                        {crudId: empty.crud.crudId},
                        $meta,
                    );
                    assert.deepEqual(emptyGot.crudLine, [], 'empty detail resultset is returned as []');
                    return created;
                },

                async function editEnvelopes(
                    assert: IAssert,
                    {$meta, getAggregate}: StepMeta & {getAggregate: Promise<{crud:{crudId:string}; crudLine: Array<{crudLineId:string; lineName:string}>}>},
                ) {
                    const created = await getAggregate;
                    const crudId = created.crud.crudId;
                    const lineId = created.crudLine[0].crudLineId;
                    const edited = await sqlCrudEdit<{
                        crud: {crudName: string};
                        crudLine: Array<{crudLineId: string; lineName: string; lineQty: number}>;
                    }>(
                        {
                            crud: {crudId, crudName: 'Procedure Crud Edited'},
                            crudLine: {
                                added: [{lineName: 'Line B', lineQty: 3}],
                                edited: [{crudLineId: lineId, lineName: 'Line A Edited'}],
                            },
                        },
                        $meta,
                    );
                    assert.equal(edited.crud.crudName, 'Procedure Crud Edited', 'main edited');
                    assert.equal(edited.crudLine.length, 2, 'two detail rows after edit');
                    const lineA = edited.crudLine.find(row => row.crudLineId === lineId);
                    assert.equal(lineA?.lineName, 'Line A Edited', 'edited detail applied');
                    const lineB = edited.crudLine.find(row => row.lineName === 'Line B');
                    assert.ok(lineB?.crudLineId, 'added detail received a generated key');
                    const afterDelete = await sqlCrudEdit<{
                        crudLine: Array<{crudLineId: string}>;
                    }>(
                        {
                            crud: {crudId},
                            crudLine: {deleted: [lineB!.crudLineId]},
                        },
                        $meta,
                    );
                    assert.equal(afterDelete.crudLine.length, 1, 'deleted detail removed');
                    assert.equal(
                        afterDelete.crudLine[0].crudLineId,
                        lineId,
                        'remaining row is the edited one',
                    );
                    return {crudId, lineId};
                },

                async function scopeRollback(
                    assert: IAssert,
                    {$meta, editEnvelopes}: StepMeta & {editEnvelopes: Promise<{crudId: string; lineId: string}>},
                ) {
                    const {crudId} = await editEnvelopes;
                    const other = await sqlCrudAdd<{
                        crud: {crudId: string};
                        crudLine: Array<{crudLineId: string}>;
                    }>(
                        {
                            crud: {crudId: 'ulid', crudName: 'Other Crud'},
                            crudLine: {added: [{lineName: 'Other Line', lineQty: 1}]},
                        },
                        $meta,
                    );
                    const otherLineId = other.crudLine[0].crudLineId;
                    const before = await sqlCrudGet<{crud: {crudNote: string}}>(
                        {crudId},
                        $meta,
                    );
                    await assert.rejects(
                        async () =>
                            sqlCrudEdit(
                                {
                                    crud: {crudId, crudNote: 'rolled back'},
                                    crudLine: {edited: [{crudLineId: otherLineId, lineName: 'stolen'}]},
                                },
                                $meta,
                            ),
                        /does not belong/,
                        'host-scoped edit refusal maps the procedure error',
                    );
                    const after = await sqlCrudGet<{crud: {crudNote: string}}>({crudId}, $meta);
                    assert.equal(
                        after.crud.crudNote,
                        before.crud.crudNote,
                        'failed edit rolled the main update back',
                    );
                    await sqlCrudEdit(
                        {crud: {crudId}, crudLine: {deleted: [otherLineId]}},
                        $meta,
                    );
                    const otherAfter = await sqlCrudGet<{
                        crudLine: Array<{crudLineId: string}>;
                    }>({crudId: other.crud.crudId}, $meta);
                    assert.ok(
                        otherAfter.crudLine.some(row => row.crudLineId === otherLineId),
                        'host-scoped delete leaves another host row intact',
                    );
                    return {crudId, otherCrudId: other.crud.crudId};
                },

                async function resourceModel(
                    assert: IAssert,
                    {$meta, scopeRollback}: StepMeta & {scopeRollback: Promise<{crudId: string}>},
                ) {
                    await scopeRollback;
                    const added = await sqlDocAdd<{doc: {docId: string; docName: string}}>(
                        {doc: {docName: 'Doc One', docNote: 'note'}},
                        $meta,
                    );
                    assert.ok(added.doc.docId, 'resource-backed procedure model generates a key');
                    assert.equal(added.doc.docName, 'Doc One', 'resource-backed row inserted');
                    const createdState = await sqlMultiCrudProbe<{
                        doc: {resourceName: string; typeAlias: string};
                    }>({action: 'coreState', docId: added.doc.docId}, $meta);
                    assert.equal(createdState.doc?.resourceName, 'Doc One', 'resource ensured via helper');
                    assert.equal(createdState.doc?.typeAlias, 'sql.doc', 'type ensured via helper');
                    await sqlDocEdit(
                        {doc: {docId: added.doc.docId, docName: 'Doc Two'}},
                        $meta,
                    );
                    const renamed = await sqlMultiCrudProbe<{
                        doc: {resourceName: string};
                    }>({action: 'coreState', docId: added.doc.docId}, $meta);
                    assert.equal(renamed.doc?.resourceName, 'Doc Two', 'edit renames via helper');
                    return {docId: added.doc.docId};
                },

                async function edgeModel(
                    assert: IAssert,
                    {$meta, resourceModel}: StepMeta & {resourceModel: Promise<{docId: string}>},
                ) {
                    const {docId} = await resourceModel;
                    const before = await sqlMultiCrudProbe<{generation: number}>(
                        {action: 'coreState'},
                        $meta,
                    );
                    const added = await sqlAssignAdd<{assign: {assignId: string; assignName: string}}>(
                        {
                            assign: {assignName: 'Assign One'},
                            target: [{docId}],
                        },
                        $meta,
                    );
                    assert.ok(added.assign.assignId, 'edge-bearing procedure model generates a key');
                    const created = await sqlMultiCrudProbe<{
                        assign: {resourceName: string; typeAlias: string};
                        triples: string[];
                        generation: number;
                    }>({action: 'coreState', assignId: added.assign.assignId}, $meta);
                    assert.equal(created.assign?.resourceName, 'Assign One', 'assign resource ensured');
                    assert.deepEqual(created.triples, [docId], 'edge reconciled');
                    assert.ok(
                        created.generation > before.generation,
                        'path generation counter bumped',
                    );
                    await sqlAssignEdit(
                        {
                            assign: {assignId: added.assign.assignId, assignName: 'Assign Edited'},
                            target: [],
                        },
                        $meta,
                    );
                    const after = await sqlMultiCrudProbe<{triples: string[]; generation: number}>(
                        {action: 'coreState', assignId: added.assign.assignId},
                        $meta,
                    );
                    assert.deepEqual(after.triples, [], 'edit reconciles edges to empty');
                    assert.ok(after.generation > created.generation, 'edit bumps generation again');
                    return {assignId: added.assign.assignId};
                },

                async function adHoc(
                    assert: IAssert,
                    {
                        $meta,
                        edgeModel,
                    }: StepMeta & {edgeModel: Promise<{assignId: string}>},
                ) {
                    await edgeModel;
                    const result = await sqlMultiCrudProbe<{
                        success: {resultSets: Array<{data: Array<{value: string}>}>; error?: unknown};
                        failure: {error?: {errorMessage: string}};
                        remaining: unknown[];
                    }>({action: 'adHoc'}, $meta);
                    assert.equal(result.success.resultSets.length, 1, 'ad-hoc success resultset read');
                    assert.equal(
                        result.success.resultSets[0].data[0].value,
                        'ok',
                        'ad-hoc data returned',
                    );
                    assert.ok(!result.success.error, 'ad-hoc success has no error pair');
                    assert.match(
                        result.failure.error?.errorMessage ?? '',
                        /probe failure/,
                        'ad-hoc failure error pair surfaced',
                    );
                    assert.deepEqual(result.remaining, [], 'ad-hoc procedures dropped on both paths');
                    return {ok: true};
                },
            ]),
    }),
);
