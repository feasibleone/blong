// cspell:ignore querycompiler
/**
 * Compile-only MySQL compiler/client that formats procedure text (`@@D-1482`).
 *
 * This module is internal to the schema/knex procedure path. It loads knex's
 * MySQL compiler and mysql2 client through `createRequire` because those
 * internals are not exported in knex's package map. The resulting client has no
 * connection and never initializes a driver or pool; runtime knex connections
 * keep the stock compiler.
 */
import {createRequire} from 'node:module';
import KnexLib from 'knex';
import {type Knex} from '@feasibleone/blong/types';
import {formatSqlFragment} from './sqlFormat.ts';

interface ICompiledQuery {
    sql: string;
    bindings: unknown[];
    [key: string]: unknown;
}

interface IQueryCompiler {
    toSQL(method?: string, tz?: unknown): ICompiledQuery;
}

interface IQueryCompilerConstructor {
    new (client: unknown, builder: unknown, formatter: unknown): IQueryCompiler;
}

const require = createRequire(import.meta.url);

const QueryCompiler_MySQL = require(
    'knex/lib/dialects/mysql/query/mysql-querycompiler.js',
) as IQueryCompilerConstructor;

const Client_MySQL2 = require('knex/lib/dialects/mysql2/index.js') as new (
    ...args: never[]
) => {
    queryCompiler(builder: unknown, formatter: unknown): IQueryCompiler;
};

export class PrettyQueryCompiler extends QueryCompiler_MySQL {
    toSQL(method?: string, tz?: unknown): ICompiledQuery {
        const query = super.toSQL(method, tz);
        if (typeof query.sql === 'string') {
            query.sql = formatSqlFragment(query.sql);
        }
        return query;
    }
}

export class PrettyMySQLClient extends Client_MySQL2 {
    queryCompiler(builder: unknown, formatter: unknown): PrettyQueryCompiler {
        return new PrettyQueryCompiler(this, builder, formatter);
    }
}

let compiler: Knex | undefined;

/** Compile-only knex instance rendered with the pretty MySQL compiler. */
export function prettyKnex(): Knex {
    compiler ??= KnexLib({client: PrettyMySQLClient} as never) as unknown as Knex;
    return compiler;
}
