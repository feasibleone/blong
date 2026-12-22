/**
 * Unit tests for the knex procedure chain builder, resultset protocol and
 * ad-hoc execution helper (procedure.ts).
 */
import {test} from 'tap';
import {readFileSync} from 'node:fs';

import {
    collectCallResultSets,
    ERROR_RESULTSET,
    inlineBindings,
    presenceColumn,
    ProcedureBuilder,
    readProcedureResults,
    runAdHocProcedure,
    sqlExpr,
    sqlLiteral,
} from './procedure.ts';
import {formatSqlFragment} from './sqlFormat.ts';

const sqlFixture = (name: string): string =>
    readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')
        .replace(/\r\n/g, '\n')
        .trimEnd();

test('sqlLiteral renders safe MySQL literals for every binding shape', t => {
    t.equal(sqlLiteral(null), 'NULL');
    t.equal(sqlLiteral(undefined), 'NULL');
    t.equal(sqlLiteral(42), '42');
    t.equal(sqlLiteral(true), '1');
    t.equal(sqlLiteral("O'Brien"), "'O''Brien'");
    t.equal(sqlLiteral('a\\b'), "'a\\\\b'");
    t.equal(sqlLiteral(Buffer.from([0xab, 0xcd])), "X'abcd'");
    t.equal(sqlLiteral({a: 1}), "'{\"a\":1}'");
    t.equal(sqlLiteral(sqlExpr('pOperation')), 'pOperation');
    t.end();
});

test('inlineBindings replaces placeholders outside quoted strings', t => {
    t.equal(
        inlineBindings("insert into `t` (`a`, `b`) values (?, ?)", ['x?y', 3]),
        "insert into `t` (`a`, `b`) values ('x?y', 3)",
    );
    t.equal(
        inlineBindings("select '?' as q, `c` = ?", ['value']),
        "select '?' as q, `c` = 'value'",
    );
    t.throws(() => inlineBindings('select ?', []), /more placeholders/);
    t.throws(() => inlineBindings('select 1', [1]), /used 0 of 1 bindings/);
    t.end();
});

test('ProcedureBuilder compiles a deterministic chained procedure', async t => {
    const builder = new ProcedureBuilder('_demo_itemMultiCrud');
    builder
        .param('pOperation', 'VARCHAR(16)')
        .param('pPayload', 'JSON')
        .jsonTable({
            alias: 'mainRow',
            path: '$.item',
            columns: [
                {name: 'itemId', type: 'VARCHAR(64)', path: '$."itemId"'},
                {name: 'itemName', type: 'VARCHAR(100)', path: '$."itemName"'},
                presenceColumn('itemId'),
                presenceColumn('itemName'),
            ],
        })
        .chain(async qb => {
            await qb('demo_item').insert({itemId: Buffer.from('abcd', 'hex'), itemName: "a'b"});
        })
        .resultset('item', {table: 'demo_item', operation: sqlExpr('pOperation')}, async qb => {
            await qb('demo_item')
                .select('itemId', 'itemName')
                .where(qb.raw('itemId = FROM_BASE64(?)', ['abcd']));
        });

    const sql = await builder.compile();
    t.equal(sql, sqlFixture('procedure.chained.sql'));
    t.equal(await builder.compile(), sql, 'compilation is deterministic');
    t.match(
        sql,
        /^CREATE PROCEDURE `_demo_itemMultiCrud`\(IN pOperation VARCHAR\(16\), IN pPayload JSON\)\nBEGIN\n    DECLARE EXIT HANDLER/,
        'procedure header and handler use the pretty layout',
    );
    t.match(sql, /\n    START TRANSACTION;\n    INSERT INTO `demo_item`/, 'body is indented under transaction');
    t.match(sql, /\n    COMMIT;\nEND$/, 'wrapper closes at the outer indent');
    t.notMatch(sql, /\binsert into\b|\bselect\s+`itemId`/, 'keywords are uppercase');
    t.equal(formatSqlFragment(sql), sql, 'pretty procedure is stable');
    t.end();
});

test('ProcedureBuilder supports raw statements and transaction-less ad-hoc bodies', async t => {
    const builder = new ProcedureBuilder('_adhoc_x', {transaction: false});
    builder.chain(async qb => {
        await qb.raw('DELETE FROM t WHERE id = ?', [7]);
    });
    const sql = await builder.compile();
    t.equal(sql, sqlFixture('procedure.adhoc.sql'));
    t.match(sql, /\n    DELETE\n    FROM t\n    WHERE id = 7;/, 'raw statement is reflowed and indented');
    t.equal(formatSqlFragment(sql), sql, 'transaction-less procedure is stable');
    t.end();
});

test('collectCallResultSets and readProcedureResults normalize one pair', t => {
    const raw = [
        [
            [{resultSetName: 'item', details: '{"table":"demo_item"}'}],
            [{itemId: 'a', itemName: 'One'}],
        ],
        [[], []],
    ];
    const sets = collectCallResultSets(raw);
    t.equal(sets.length, 2);
    const parsed = readProcedureResults(raw);
    t.notOk(parsed.error, 'no error');
    t.equal(parsed.resultSets.length, 1);
    t.same(parsed.resultSets[0].metadata, {
        resultSetName: 'item',
        details: {table: 'demo_item'},
    });
    t.same(parsed.resultSets[0].data, [{itemId: 'a', itemName: 'One'}]);
    t.end();
});

test('readProcedureResults keeps empty data rows and several pairs in order', t => {
    const raw = [
        [
            [{resultSetName: 'main', details: '{"table":"t_main"}'}],
            [{mainId: 'm'}],
            [{resultSetName: 'detail', details: '{"table":"t_detail"}'}],
            [],
        ],
        [],
    ];
    const parsed = readProcedureResults(raw);
    t.equal(parsed.resultSets.length, 2);
    t.equal(parsed.resultSets[1].metadata.resultSetName, 'detail');
    t.same(parsed.resultSets[1].data, [], 'an empty data resultset is preserved');
    t.end();
});

test('readProcedureResults discards partial pairs on the reserved error pair', t => {
    const raw = [
        [
            [{resultSetName: 'main', details: {}}],
            [{mainId: 'm'}],
            [{resultSetName: ERROR_RESULTSET, details: {operation: 'edit'}}],
            [
                {
                    errorName: 'multiCrud.database',
                    errorMessage: 'row does not belong to host',
                    errorDetails: '{"sqlState":"45000","mysqlErrno":1644}',
                },
            ],
        ],
        [],
    ];
    const parsed = readProcedureResults(raw);
    t.same(parsed.resultSets, [], 'partial pairs are discarded');
    t.ok(parsed.error, 'error pair is surfaced');
    t.equal(parsed.error?.errorName, 'multiCrud.database');
    t.equal(parsed.error?.errorMessage, 'row does not belong to host');
    t.same(parsed.error?.errorDetails, {sqlState: '45000', mysqlErrno: 1644});
    t.end();
});

test('readProcedureResults handles nested mysql2 result sets with headers', t => {
    const header = {fieldCount: 0, affectedRows: 1, insertId: 0};
    const raw = [
        [
            [
                [{resultSetName: 'a', details: {}}],
                [{x: 1}],
                [
                    [{resultSetName: 'b', details: {}}],
                    [{y: 2}],
                ],
                header,
            ],
        ],
        [],
    ];
    const parsed = readProcedureResults(raw);
    t.equal(parsed.resultSets.length, 2);
    t.same(parsed.resultSets[0].data, [{x: 1}]);
    t.same(parsed.resultSets[1].data, [{y: 2}]);
    t.end();
});

test('runAdHocProcedure creates, calls and drops on success and failure', async t => {
    const calls: Array<{sql: string; bindings: unknown[]}> = [];
    const fakeKnex = {
        async raw(sql: string, bindings: unknown[] = []) {
            calls.push({sql, bindings});
            if (/^CALL/.test(sql)) {
                return [
                    [
                        [{resultSetName: 'r', details: {}}],
                        [{value: 1}],
                    ],
                    [],
                ];
            }
            return [undefined, []];
        },
    };
    const result = await runAdHocProcedure(
        fakeKnex as never,
        builder => {
            builder
                .param('pId', 'VARCHAR(10)')
                .chain(async qb => {
                    await qb('t').where('id', 'x').del();
                })
                .resultset('r', {table: 't'}, async qb => {
                    await qb('t').select('id');
                });
        },
        {pId: 'x'},
        {name: '_adhoc_test_success'},
    );
    t.equal(result.resultSets.length, 1);
    t.equal(calls[0].sql, sqlFixture('procedure.adhoc-run.create.sql'));
    t.equal(calls[1].sql, sqlFixture('procedure.adhoc-run.call.sql'));
    t.same(calls[1].bindings, ['x']);
    t.equal(calls[2].sql, sqlFixture('procedure.adhoc-run.drop.sql'));

    calls.length = 0;
    const failingKnex = {
        async raw(sql: string, bindings: unknown[] = []) {
            calls.push({sql, bindings});
            if (/^CALL/.test(sql)) throw new Error('call exploded');
            return [undefined, []];
        },
    };
    await t.rejects(
        runAdHocProcedure(
            failingKnex as never,
            builder => {
                builder.chain(async qb => {
                    await qb('t').where('id', 'x').del();
                });
            },
            [],
            {name: '_adhoc_test_fail'},
        ),
        /call exploded/,
    );
    t.equal(calls[0].sql, sqlFixture('procedure.adhoc-run-fail.create.sql'));
    t.equal(calls.at(-1)?.sql ?? '', sqlFixture('procedure.adhoc-run-fail.drop.sql'));
    t.end();
});

test('collectCallResultSets ignores mysql2 field packets with a trailing null', t => {
    const header = {fieldCount: 0, affectedRows: 0, insertId: 0};
    const raw = [
        [
            [{resultSetName: 'main', details: {}}],
            [],
            [{resultSetName: 'detail', details: {}}],
            [],
            header,
        ],
        [
            [{_buf: 'field'}, {_buf: 'field'}],
            [{_buf: 'field'}, {_buf: 'field'}],
            [{_buf: 'field'}, {_buf: 'field'}],
            [{_buf: 'field'}, {_buf: 'field'}],
            null,
        ],
    ];
    const parsed = readProcedureResults(raw);
    t.equal(parsed.resultSets.length, 2);
    t.equal(parsed.resultSets[0].metadata.resultSetName, 'main');
    t.same(parsed.resultSets[1].data, []);
    t.end();
});
