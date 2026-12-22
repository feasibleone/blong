import {handler, type IAssert} from '@feasibleone/blong';

type StepMeta = {$meta: Record<string, unknown>};

export default handler(
    ({
        lib: {group},
        handler: {
            sqlSchemaProbe,
            sqlParentAdd,
            sqlParentRemove,
            sqlChildAdd,
            sqlChildGet,
            sqlChildFind,
        },
    }) => ({
        testMysqlSchemaLifecycle: ({name = 'mysql schema lifecycle'}: {name?: string} = {}) =>
            group(name)([
                async function syncAndDrop(assert: IAssert, {$meta}: StepMeta) {
                    const first = (await sqlSchemaProbe({action: 'sync'}, $meta)) as {
                        created: boolean;
                    };
                    const second = (await sqlSchemaProbe({action: 'sync'}, $meta)) as {
                        created: boolean;
                        added: string[];
                    };
                    assert.equal(first.created, true, 'temp table created by schema sync');
                    assert.equal(second.created, false, 'second sync is idempotent');
                    assert.deepEqual(second.added, [], 'no columns added on second sync');
                    await sqlSchemaProbe({action: 'drop'}, $meta);
                    const relations = (await sqlSchemaProbe({action: 'relations'}, $meta)) as {
                        hasChild: boolean;
                        tables: string[];
                    };
                    assert.equal(relations.hasChild, true, 'relation discovery indexes the child FK');
                    assert.ok(
                        relations.tables.includes('sql_parent'),
                        'parent table is in the relation index',
                    );
                    return {synced: true};
                },
                async function seed(assert: IAssert, {$meta, syncAndDrop}: StepMeta & {syncAndDrop: Promise<unknown>}) {
                    await syncAndDrop;
                    const parentIdHex = '11'.repeat(16);
                    const childIdHex = '22'.repeat(16);
                    const parent = (await sqlParentAdd(
                        {parent: {parentId: parentIdHex, parentName: 'Lifecycle Parent'}},
                        $meta,
                    )) as {parent: {parentId: string}};
                    assert.ok(parent.parent.parentId, 'parent inserted');
                    const child = (await sqlChildAdd(
                        {
                            child: {
                                childId: childIdHex,
                                parentId: parent.parent.parentId,
                                childDate: '2031-02-03',
                                childPayloadJSON: '{"ok":true}',
                            },
                        },
                        $meta,
                    )) as {child: {childId: string}};
                    assert.ok(child.child.childId, 'child inserted with an explicit uid');
                    return {parentId: parent.parent.parentId, childId: child.child.childId};
                },
                async function readBack(
                    assert: IAssert,
                    {$meta, seed}: StepMeta & {seed: Promise<{parentId: number; childId: string}>},
                ) {
                    const {parentId, childId} = await seed;
                    const got = (await sqlChildGet({childId}, $meta)) as {
                        child: {childDate: unknown; childPayloadJSON: unknown};
                    };
                    const due = got.child.childDate as Date | string;
                    const day =
                        due instanceof Date ? due.toISOString().slice(0, 10) : String(due).slice(0, 10);
                    assert.equal(day, '2031-02-03', 'date codec round-trips');
                    assert.deepEqual(
                        got.child.childPayloadJSON,
                        {ok: true},
                        'JSON codec parses on read',
                    );
                    const found = (await sqlChildFind({parentId}, $meta)) as unknown[];
                    assert.equal(found.length, 1, 'find returns the child by FK filter');
                    return {parentId};
                },
                async function referencedAndCascade(
                    assert: IAssert,
                    {$meta, readBack}: StepMeta & {readBack: Promise<{parentId: number}>},
                ) {
                    const {parentId} = await readBack;
                    await assert.rejects(
                        async () => sqlParentRemove({parentId}, $meta),
                        /refer|depend|sql/i,
                        'parent delete is refused while a child references it',
                    );
                    const removed = (await sqlParentRemove(
                        {parentId, cascade: true},
                        $meta,
                    )) as {removed?: boolean};
                    assert.ok(removed !== undefined, 'cascade delete returned a result');
                    const children = (await sqlChildFind({parentId}, $meta)) as unknown[];
                    assert.deepEqual(children, [], 'cascade removed the dependant child');
                },
            ]),
    }),
);
