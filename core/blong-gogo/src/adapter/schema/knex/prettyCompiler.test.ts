/**
 * Unit tests for the compile-only pretty MySQL compiler (`prettyCompiler.ts`).
 */
import {test} from 'tap';
import KnexLib from 'knex';

import {
    PrettyMySQLClient,
    PrettyQueryCompiler,
    prettyKnex,
} from './prettyCompiler.ts';

test('prettyKnex constructs the compile-only client without a pool', t => {
    const knex = prettyKnex();
    t.ok(knex.client instanceof PrettyMySQLClient, 'uses PrettyMySQLClient');
    t.equal(
        (knex.client as unknown as {pool?: unknown}).pool,
        undefined,
        'no driver pool is initialized',
    );
    t.equal(
        (knex.client as unknown as {config?: {connection?: unknown}}).config?.connection,
        undefined,
        'no connection is configured',
    );
    t.end();
});

test('select, insert, update and delete builders compile to pretty SQL with bindings intact', t => {
    const knex = prettyKnex();
    const buffer = Buffer.from('abcd', 'hex');

    const select = knex('demo_item')
        .select('itemId', 'itemName')
        .where('itemId', 7)
        .toSQL();
    t.equal(
        select.sql,
        'SELECT\n    `itemId`,\n    `itemName`\nFROM `demo_item`\nWHERE `itemId` = ?',
    );
    t.same(select.bindings, [7]);

    const insert = knex('demo_item').insert({itemId: buffer, itemName: "a'b"}).toSQL();
    t.equal(
        insert.sql,
        "INSERT INTO `demo_item` (`itemId`,\n    `itemName`)\nVALUES (?,\n    ?)",
    );
    t.same(insert.bindings, [buffer, "a'b"]);

    const update = knex('demo_item').where('itemId', 7).update({itemName: 'new'}).toSQL();
    t.equal(
        update.sql,
        'UPDATE `demo_item`\nSET\n    `itemName` = ?\nWHERE `itemId` = ?',
    );
    t.same(update.bindings, ['new', 7]);

    const del = knex('demo_item').where('itemId', 7).del().toSQL();
    t.equal(del.sql, 'DELETE\nFROM `demo_item`\nWHERE `itemId` = ?');
    t.same(del.bindings, [7]);
    t.end();
});

test('the runtime mysql2 client keeps the stock lowercase query compiler', t => {
    const stock = KnexLib({client: 'mysql2'});
    const builder = stock('demo_item').select('itemId', 'itemName').where('itemId', 7);
    const compiled = builder.toSQL();
    t.equal(
        compiled.sql,
        'select `itemId`, `itemName` from `demo_item` where `itemId` = ?',
        'stock SQL stays lowercase and single-line',
    );
    const compiler = stock.client.queryCompiler(
        builder,
        stock.client.formatter(builder),
    ) as unknown;
    t.notOk(compiler instanceof PrettyQueryCompiler, 'stock client is not pretty');
    t.equal(
        (compiler as {constructor: {name: string}}).constructor.name,
        'QueryCompiler_MySQL',
        'stock client pins QueryCompiler_MySQL',
    );
    t.end();
});
