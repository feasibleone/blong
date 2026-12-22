import {handler, type Adapter} from '@feasibleone/blong';

interface IProbeQueryChain {
    where(column: string, value: unknown): IProbeQueryChain;
    orWhereIn(column: string, values: unknown[]): IProbeQueryChain;
    whereIn(column: string, values: unknown[]): IProbeQueryChain;
    del(): Promise<unknown>;
    first(column: string): Promise<unknown>;
    insert(data: unknown): Promise<unknown[]>;
    select(column: string): IProbeQueryChain;
    whereRaw(sql: string, bindings: unknown[]): Promise<unknown>;
}

type ProbeQueryBuilder = ((table: string) => IProbeQueryChain) & {
    raw: (sql: string) => Promise<unknown>;
};

const hex = (byte: string) => byte.repeat(16);
const actorHex = hex('11');
const actionHex = hex('22');
const targetOneHex = hex('33');
const targetTwoHex = hex('44');

/**
 * Real-MySQL probe for the record-level ACL SQL predicates:
 * sets up `access_action` / `access_acl` and a guarded row, then calls
 * `aclCheck` and `aclFilter` on the adapter itself.
 */
export default handler(
    () =>
        async function sqlAclProbe(
            this: Adapter<Record<string, unknown>>,
            params: {action: string},
            _$meta: Record<string, unknown>,
        ): Promise<unknown> {
            const qb = (
                this.config?.context as unknown as {queryBuilder?: ProbeQueryBuilder} | undefined
            )?.queryBuilder;
            if (!qb) return undefined;
            const toBuffer = (value: string) => Buffer.from(value, 'hex');
            if (params.action === 'setup') {
                await qb.raw(
                    'CREATE TABLE IF NOT EXISTS access_action (' +
                        'actionId VARBINARY(16) PRIMARY KEY, description VARCHAR(255) NULL)',
                );
                await qb.raw(
                    'CREATE TABLE IF NOT EXISTS access_acl (' +
                        'aclId VARBINARY(16) PRIMARY KEY, principalId VARBINARY(16) NOT NULL, ' +
                        'actionId VARBINARY(16) NOT NULL, targetId VARBINARY(16) NOT NULL, ' +
                        'targetKind VARCHAR(8) NOT NULL, effect VARCHAR(8) NOT NULL, ' +
                        'isActive TINYINT(1) NOT NULL)',
                );
                const ids = [actorHex, actionHex, targetOneHex, targetTwoHex].map(toBuffer);
                await qb('access_acl')
                    .where('principalId', ids[0])
                    .orWhereIn('targetId', [ids[2], ids[3]])
                    .del();
                await qb('access_action').where('actionId', ids[1]).del();
                await qb('sql_guarded').del();
                const existingType = (await qb('core_type')
                    .where('typeAlias', 'test.acl')
                    .first('typeId')) as {typeId: number} | undefined;
                const typeId =
                    existingType?.typeId ??
                    Number(
                        (await qb('core_type').insert({typeAlias: 'test.acl'}))[0],
                    );
                await qb('core_resource').whereIn('resourceId', ids).del();
                await qb('core_resource').insert([
                    {resourceId: ids[0], resourceName: 'lockAclActor', typeId},
                    {resourceId: ids[1], resourceName: 'sqlGuardedFind', typeId},
                    {resourceId: ids[2], resourceName: 'lockAclAllowed', typeId},
                    {resourceId: ids[3], resourceName: 'lockAclDenied', typeId},
                ]);
                await qb('access_action').insert({
                    actionId: ids[1],
                    description: 'sql.guarded.find',
                });
                await qb('access_acl').insert({
                    aclId: toBuffer(hex('55')),
                    principalId: toBuffer(actorHex),
                    actionId: toBuffer(actionHex),
                    targetId: toBuffer(targetOneHex),
                    targetKind: 'record',
                    effect: 'allow',
                    isActive: 1,
                });
                await qb('access_acl').insert({
                    aclId: toBuffer(hex('66')),
                    principalId: toBuffer(actorHex),
                    actionId: toBuffer(actionHex),
                    targetId: toBuffer(targetTwoHex),
                    targetKind: 'record',
                    effect: 'deny',
                    isActive: 1,
                });
                await qb('sql_guarded').insert([
                    {guardedId: toBuffer(targetOneHex), guardedName: 'allowed'},
                    {guardedId: toBuffer(targetTwoHex), guardedName: 'denied'},
                ]);
                return {
                    actorId: actorHex,
                    actionId: actionHex,
                    targetOneId: targetOneHex,
                    targetTwoId: targetTwoHex,
                };
            }
            if (params.action === 'check') {
                const adapter = this as unknown as {
                    aclCheck: (p: Record<string, unknown>) => Promise<unknown>;
                };
                return {
                    allowed: await adapter.aclCheck({
                        entity: 'sql.guarded',
                        method: 'sql.guarded.find',
                        actorId: actorHex,
                        recordId: targetOneHex,
                    }),
                    denied: await adapter.aclCheck({
                        entity: 'sql.guarded',
                        method: 'sql.guarded.find',
                        actorId: actorHex,
                        recordId: targetTwoHex,
                    }),
                    unknown: await adapter.aclCheck({
                        entity: 'sql.guarded',
                        method: 'sql.guarded.find',
                        actorId: hex('99'),
                        recordId: targetOneHex,
                    }),
                };
            }
            if (params.action === 'filter') {
                const adapter = this as unknown as {
                    aclFilter: (p: Record<string, unknown>) => Promise<
                        {sql: string; bindings: unknown[]} | undefined
                    >;
                };
                const filter = await adapter.aclFilter({
                    entity: 'sql.guarded',
                    method: 'sql.guarded.find',
                    actorId: actorHex,
                });
                const rows = filter
                    ? ((await qb('sql_guarded')
                          .select('guardedName')
                          .whereRaw(filter.sql, filter.bindings as never[])) as Array<{
                          guardedName: string;
                      }>)
                    : [];
                return {rows: rows.map(row => row.guardedName).sort(), sql: filter?.sql};
            }
            return undefined;
        },
);
