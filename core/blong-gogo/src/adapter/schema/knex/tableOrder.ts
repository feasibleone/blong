import type {TObject} from 'typebox';

import type {ISchemaTable, ITableConstraints} from './types.ts';

/** A `schema.tables` value: the number, an `ISchemaTable` spec, or a bare TypeBox object. */
export type SchemaTableConfig = number | ISchemaTable | TObject;

/** One table key with the provenance and sort keys the schema sync needs. */
export interface IOrderedSchemaTable {
    /** `<subject>.<object>` key in the merged `schema.tables` map. */
    table: string;
    /** Realm that declared the key; absent when no contribution names it (`@@D-1179`). */
    realm?: string;
    /** Position of the declaring realm in the adapter's attach order; `Infinity` when unclaimed. */
    realmRank: number;
    /** The declaration's own number, defaulting to `0`. */
    order: number;
    /** The key's position in the merged map, the tie-break a repeated number relies on. */
    declarationIndex: number;
    /** The declaration itself, resolved by the caller. */
    config: SchemaTableConfig;
}

/** An ordered table whose declaration has been resolved into a definition. */
export interface IResolvedSchemaTable {
    /** `<subject>.<object>` key. */
    table: string;
    /** SQL table name, the key with its dots replaced. */
    tableName: string;
    /** Declaring realm; absent when no contribution names the key. */
    realm?: string;
    /** Position of the declaring realm in the adapter's attach order. */
    realmRank: number;
    definition: TObject;
}

/** A foreign key whose target is declared by a realm that loads later. */
export interface IMisorderedForeignKey {
    /** Source table key. */
    table: string;
    /** Source realm. */
    realm: string;
    /** Target table key. */
    target: string;
    /** Realm the target belongs to. */
    targetRealm: string;
}

const orderOf = (config: SchemaTableConfig | undefined): number =>
    typeof config === 'number'
        ? config
        : typeof config === 'object' && config !== null
          ? ((config as ISchemaTable).order ?? 0)
          : 0;

/**
 * Rank each realm by where its first config contribution attached, and attribute each table key to
 * the last contribution that declares it (`@@D-1176` `@@D-1177`).
 *
 * The rank is the realm's position in the adapter's attach order, which the loader makes the suite's
 * children order with the framework realms first (`@@D-1178`). A key no contribution names keeps
 * `Infinity` and sorts after every realm by its own number and declaration position (`@@D-1179`).
 */
export function orderSchemaTables(
    tables: Record<string, SchemaTableConfig> | undefined,
    contributions: Map<string, object> | undefined,
): IOrderedSchemaTable[] {
    const realmRank = new Map<string, number>();
    const keyRealm = new Map<string, string>();
    let nextRank = 0;
    for (const [group, config] of contributions ?? []) {
        const realm = group.split('.')[0];
        if (!realmRank.has(realm)) realmRank.set(realm, nextRank++);
        const declared = (config as {schema?: {tables?: Record<string, unknown>}} | undefined)
            ?.schema?.tables;
        if (declared && typeof declared === 'object') {
            for (const key of Object.keys(declared)) keyRealm.set(key, realm);
        }
    }
    const ordered = Object.entries(tables ?? {}).map(([table, config], declarationIndex) => {
        const realm = keyRealm.get(table);
        return {
            table,
            realm,
            realmRank: realm === undefined ? Infinity : (realmRank.get(realm) ?? Infinity),
            order: orderOf(config),
            declarationIndex,
            config,
        };
    });
    return ordered.sort((a, b) => {
        if (a.realmRank !== b.realmRank) return a.realmRank < b.realmRank ? -1 : 1;
        if (a.order !== b.order) return a.order - b.order;
        return a.declarationIndex - b.declarationIndex;
    });
}

/**
 * Every foreign key that points at a table of a realm that loads later.
 *
 * Reported as a warning rather than a failure: the sync is idempotent, so an existing database
 * converges anyway and the message names the suite order that would fix it (`@@D-1180`). A
 * same-realm target is the author's own local order and is not reported, and a target no
 * contribution claims has no realm to compare.
 */
export function misorderedForeignKeys(
    tables: readonly IResolvedSchemaTable[],
): IMisorderedForeignKey[] {
    const byTable = new Map(tables.map(entry => [entry.table, entry]));
    const result: IMisorderedForeignKey[] = [];
    for (const {table, realm, realmRank, definition} of tables) {
        if (!realm) continue;
        const constraints = (definition as {constraints?: ITableConstraints}).constraints;
        for (const foreign of Object.values(constraints?.foreign ?? {})) {
            const reference = typeof foreign === 'string' ? foreign : foreign?.references;
            if (!reference) continue;
            const [subject, object] = reference.split('.');
            if (!subject || !object) continue;
            const target = `${subject}.${object}`;
            const targetEntry = byTable.get(target);
            if (!targetEntry?.realm || targetEntry.realm === realm) continue;
            if (targetEntry.realmRank <= realmRank) continue;
            result.push({table, realm, target, targetRealm: targetEntry.realm});
        }
    }
    return result;
}
