import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

type KnexQb = any;

/**
 * `core.config.read` — private in-process read of one realm's configuration, or one dotted path.
 *
 * No validation publishes this handler, so it has no gateway route; a realm calls it locally
 * through the shared `srv.db` handler group.
 */
export default handler(
    ({lib: {assembleConfig}}) => ({
        async coreConfigRead(
            params: {realmName?: string; path?: string},
            _$meta: IMeta,
        ): Promise<unknown> {
            const qb: KnexQb = this.config?.context?.queryBuilder;
            if (!qb) throw new Error('Database not available');
            const realmName = String(params?.realmName ?? '').trim();
            if (!realmName) return null;

            if (params?.path) {
                const row = (await qb('core_config as c')
                    .join('core_configProperty as p', 'p.configId', 'c.configId')
                    .where('c.realmName', realmName)
                    .where('p.propertyPath', params.path)
                    .select('p.propertyValue')
                    .first()) as {propertyValue?: string | null} | undefined;
                if (!row) return null;
                if (row.propertyValue === null || row.propertyValue === undefined) return null;
                try {
                    return JSON.parse(row.propertyValue);
                } catch {
                    return row.propertyValue;
                }
            }

            const rows = (await qb('core_config as c')
                .join('core_configProperty as p', 'p.configId', 'c.configId')
                .where('c.realmName', realmName)
                .select('p.propertyPath', 'p.propertyValue')) as Array<{
                propertyPath: string;
                propertyValue: string | null;
            }>;
            return assembleConfig(rows);
        },
    }),
);
