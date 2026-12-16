import {type IAssert, type IMeta, handler} from '@feasibleone/blong';

type ConfigDocument = Record<string, Record<string, unknown>>;
type ConfigHandler = (params: Record<string, unknown>, $meta: IMeta) => Promise<unknown>;

/**
 * `test.config.flow` — the realm-keyed configuration store against a real database.
 *
 * Proves the whole document round-trips nested objects and arrays, a property is read by realm
 * and path through the join, an edit bumps the version once per write, a removed property is gone,
 * and the rows this run wrote are removed so a re-run starts clean.
 */
export default handler(({lib: {group}, handler}) => ({
    testConfigFlow: ({name = 'config flow'}: {name?: string} = {}) =>
        group(name)([
            async function resetRows(assert: IAssert, {$meta}: {$meta: IMeta}) {
                const realms = ['core', 'sport'];
                for (const realmName of realms) {
                    const rows = (await (handler.coreConfigFind as ConfigHandler)(
                        {
                            filterBy: {realmName},
                            paging: {pageNumber: 1, pageSize: 10},
                        },
                        $meta,
                    )) as Array<{configId: number}>;
                    for (const row of rows) {
                        await (
                            handler as unknown as Record<string, ConfigHandler>
                        )['core.configProperty.delete']({configId: row.configId}, $meta);
                        await (
                            handler as unknown as Record<string, ConfigHandler>
                        )['core.config.delete']({configId: row.configId}, $meta);
                    }
                }
                const left = (await (handler.coreConfigFind as ConfigHandler)(
                    {paging: {pageNumber: 1, pageSize: 10}},
                    $meta,
                )) as Array<unknown>;
                assert.equal(left.length, 0, 'the store starts with no configuration rows');
                return {clean: true};
            },

            async function writeInitialDocument(assert: IAssert, {$meta}: {$meta: IMeta}) {
                const written = (await (handler.coreConfigEdit as ConfigHandler)(
                    {
                        core: {general: {enabled: true, label: 'Core'}},
                        sport: {
                            competition: {defaultRoundCount: 3, maxEntries: 50},
                            flags: [true, false],
                        },
                    },
                    $meta,
                )) as ConfigDocument;
                assert.deepStrictEqual(
                    written.sport,
                    {
                        competition: {defaultRoundCount: 3, maxEntries: 50},
                        flags: [true, false],
                    },
                    'the write answers the re-read sport document',
                );
                assert.deepStrictEqual(
                    written.core,
                    {general: {enabled: true, label: 'Core'}},
                    'nested objects round-trip',
                );
                return written;
            },

            async function readWholeAndProperty(assert: IAssert, {$meta}: {$meta: IMeta}) {
                const document = (await (handler.coreConfigGet as ConfigHandler)(
                    {},
                    $meta,
                )) as ConfigDocument;
                assert.deepStrictEqual(
                    document.sport,
                    {
                        competition: {defaultRoundCount: 3, maxEntries: 50},
                        flags: [true, false],
                    },
                    'the whole read returns the stored document',
                );
                assert.deepStrictEqual(
                    document.sport.flags,
                    [true, false],
                    'an array comes back an array',
                );
                const rounds = (await (handler.coreConfigRead as ConfigHandler)(
                    {realmName: 'sport', path: 'competition.defaultRoundCount'},
                    $meta,
                )) as unknown;
                assert.equal(rounds, 3, 'a property is read by realm and path');
                const sport = (await (handler.coreConfigRead as ConfigHandler)(
                    {realmName: 'sport'},
                    $meta,
                )) as Record<string, unknown>;
                assert.deepStrictEqual(
                    sport,
                    {
                        competition: {defaultRoundCount: 3, maxEntries: 50},
                        flags: [true, false],
                    },
                    'a realm read without a path returns its object',
                );
                return document;
            },

            async function editAndRemoveProperty(assert: IAssert, {$meta}: {$meta: IMeta}) {
                const written = (await (handler.coreConfigEdit as ConfigHandler)(
                    {
                        sport: {
                            competition: {defaultRoundCount: 5},
                            flags: [true, false],
                        },
                    },
                    $meta,
                )) as ConfigDocument;
                const removed = (await (handler.coreConfigRead as ConfigHandler)(
                    {realmName: 'sport', path: 'competition.maxEntries'},
                    $meta,
                )) as unknown;
                assert.equal(removed, null, 'a removed property is absent');
                assert.deepStrictEqual(
                    written.sport,
                    {competition: {defaultRoundCount: 5}, flags: [true, false]},
                    'the edited document answers the replacement',
                );
                assert.deepStrictEqual(
                    written.core,
                    {general: {enabled: true, label: 'Core'}},
                    'a realm the document does not name is untouched',
                );
                const rounds = (await (handler.coreConfigRead as ConfigHandler)(
                    {realmName: 'sport', path: 'competition.defaultRoundCount'},
                    $meta,
                )) as unknown;
                assert.equal(rounds, 5, 'the changed property is stored');
                return written;
            },

            async function versionMovedOnce(assert: IAssert, {$meta}: {$meta: IMeta}) {
                const rows = (await (handler.coreConfigFind as ConfigHandler)(
                    {paging: {pageNumber: 1, pageSize: 10}},
                    $meta,
                )) as Array<{realmName: string; configVersion: number}>;
                const byRealm = Object.fromEntries(rows.map(row => [row.realmName, row]));
                assert.equal(
                    byRealm.sport.configVersion,
                    2,
                    'the edited realm is at version two after two writes',
                );
                assert.equal(
                    byRealm.core.configVersion,
                    1,
                    'the untouched realm stayed at version one',
                );
                return {versions: {sport: 2, core: 1}};
            },

            async function cleanup(assert: IAssert, {$meta}: {$meta: IMeta}) {
                for (const realmName of ['core', 'sport']) {
                    const rows = (await (handler.coreConfigFind as ConfigHandler)(
                        {
                            filterBy: {realmName},
                            paging: {pageNumber: 1, pageSize: 10},
                        },
                        $meta,
                    )) as Array<{configId: number}>;
                    for (const row of rows) {
                        await (
                            handler as unknown as Record<string, ConfigHandler>
                        )['core.configProperty.delete']({configId: row.configId}, $meta);
                        await (
                            handler as unknown as Record<string, ConfigHandler>
                        )['core.config.delete']({configId: row.configId}, $meta);
                    }
                }
                const left = (await (handler.coreConfigFind as ConfigHandler)(
                    {paging: {pageNumber: 1, pageSize: 10}},
                    $meta,
                )) as Array<unknown>;
                assert.equal(left.length, 0, 'the rows written by this run are removed');
                return {removed: 2};
            },
        ]),
}));
