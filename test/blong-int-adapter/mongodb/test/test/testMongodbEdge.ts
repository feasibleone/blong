import {handler, type IAssert} from '@feasibleone/blong';

import {errorOf} from '../../../testHelpers.ts';

type StepMeta = {$meta: Record<string, unknown>};

export default handler(
    ({
        lib: {group},
        handler: {
            mongoCollectionAdd,
            mongoCollectionFind,
            mongoCollectionGet,
            mongoCollectionEdit,
            mongoCollectionMerge,
            mongoCollectionUpdate,
            mongoCollectionDelete,
            mongoCollectionList,
            mongoDatabaseList,
            mongoDocumentFind,
            mongoDocumentRemove,
            mongoDocumentBogus,
        },
    }) => ({
        testMongodbEdge: ({name = 'mongodb edge paths'}: {name?: string}) =>
            group(name)([
                async function collectionRouting(
                    assert: IAssert,
                    {$meta}: StepMeta,
                ) {
                    const database = 'blong-integration';
                    const collection = `blong_edge_${Date.now()}`;
                    const tag = `edge-${Date.now()}`;
                    try {
                        const added = (await mongoCollectionAdd(
                            {
                                collection,
                                database,
                                edgeTag: tag,
                                docTitle: 'Alpha',
                                docVersion: 1,
                                docContent: 'alpha content',
                            },
                            $meta,
                        )) as {insertedId?: unknown};
                        assert.ok(added.insertedId, 'collection.add inserts into the named collection');
                        await mongoCollectionAdd(
                            {
                                collection,
                                database,
                                edgeTag: tag,
                                docTitle: 'Beta',
                                docVersion: 2,
                                docContent: 'beta content',
                            },
                            $meta,
                        );
                        const projected = (await mongoCollectionFind(
                            {
                                collection,
                                database,
                                edgeTag: tag,
                                select: 'docTitle,docVersion',
                                order: '-docVersion,docTitle',
                                limit: 1,
                                offset: 0,
                            },
                            $meta,
                        )) as Array<{docTitle?: string; docContent?: string; id?: string}>;
                        assert.equal(projected.length, 1, 'limit keeps one document');
                        assert.equal(projected[0]?.docTitle, 'Beta', 'order sorts descending');
                        assert.equal(projected[0]?.docContent, undefined, 'select projects fields');
                        assert.ok(projected[0]?.id, 'id is surfaced as a string');
                        const offset = (await mongoCollectionFind(
                            {
                                collection,
                                database,
                                edgeTag: tag,
                                order: 'docVersion',
                                offset: 1,
                                limit: 1,
                            },
                            $meta,
                        )) as Array<{docTitle?: string}>;
                        assert.equal(offset[0]?.docTitle, 'Beta', 'offset skips the first document');
                        const one = (await mongoCollectionGet(
                            {collection, database, edgeTag: tag, docTitle: 'Alpha'},
                            $meta,
                        )) as {docTitle?: string; docContent?: string};
                        assert.equal(one.docTitle, 'Alpha', 'collection.get filters by where fields');
                        const edited = await mongoCollectionEdit(
                            {
                                collection,
                                database,
                                where: {edgeTag: tag, docTitle: 'Alpha'},
                                docContent: 'updated alpha',
                            },
                            $meta,
                        );
                        assert.equal(
                            (edited as {modifiedCount?: number}).modifiedCount,
                            1,
                            'collection.edit updates the matched document',
                        );
                        const merged = await mongoCollectionMerge(
                            {
                                collection,
                                database,
                                edgeTag: tag,
                                docTitle: 'Merged',
                                docVersion: 3,
                            },
                            $meta,
                        );
                        assert.ok(merged !== undefined, 'collection.merge upserts');
                        const updated = await mongoCollectionUpdate(
                            {
                                collection,
                                database,
                                edgeTag: tag,
                                docTitle: 'Merged',
                                update: {$inc: {docVersion: 1}},
                            },
                            $meta,
                        );
                        assert.ok(
                            ((updated as {modifiedCount?: number}).modifiedCount ?? 0) >= 1,
                            'collection.update applies an update filter',
                        );
                        const collections = (await mongoCollectionList(
                            {database},
                            $meta,
                        )) as {items?: Array<{collection?: string}>};
                        assert.ok(
                            collections.items?.some(item => item.collection === collection),
                            'collection.list enumerates the database',
                        );
                        const databases = (await mongoDatabaseList({}, $meta)) as {
                            items?: Array<{database?: string}>;
                        };
                        assert.ok(
                            databases.items?.some(item => item.database === database),
                            'database.list includes the configured database',
                        );
                        const deleted = await mongoCollectionDelete(
                            {collection, database, edgeTag: tag},
                            $meta,
                        );
                        assert.ok(
                            ((deleted as {deletedCount?: number}).deletedCount ?? 0) >= 2,
                            'collection.delete removes all tagged documents',
                        );
                        return {collection};
                    } finally {
                        await errorOf(mongoCollectionDelete({collection, database}, $meta));
                    }
                },

                async function errors(assert: IAssert, {$meta}: StepMeta) {
                    const invalid = await errorOf(mongoDocumentFind([] as never, $meta));
                    assert.equal(invalid.type, 'mongodb.invalid');
                    const missingKey = await errorOf(mongoDocumentRemove({}, $meta));
                    assert.equal(missingKey.type, 'mongodb.missingKey');
                    const generic = await errorOf(mongoDocumentBogus({}, $meta));
                    assert.equal(generic.type, 'mongodb.generic');
                    const emptyList = await errorOf(mongoCollectionList([] as never, $meta));
                    assert.equal(emptyList.type, 'mongodb.invalid');
                    return {invalid, generic};
                },
            ]),
    }),
);
