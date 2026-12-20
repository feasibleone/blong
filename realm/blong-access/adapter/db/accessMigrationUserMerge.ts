import {MIGRATION_ACTOR_ID, type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

type KnexQb = any;

/**
 * `access.migration.user.merge` — the credential-less identity every seed runs as.
 *
 * The resource id is the framework constant (`@@D-1153`), there is no
 * `access_credential` row and no `hasRole` edge, so neither login nor
 * `access.credential.check` can authenticate it. Running the seed again keeps
 * the same row and changes nothing.
 */
export default handler(() => ({
    async accessMigrationUserMerge(_params: unknown, $meta: IMeta): Promise<{resourceId: string}> {
        const qb = this.config?.context?.queryBuilder as KnexQb | undefined;
        if (!qb) throw new Error('Database not available');
        const resourceId = await qb.transaction(async (trx: KnexQb) => {
            const ensured = (await super.coreResourceEnsure(
                {
                    name: 'migration',
                    typeAlias: 'access.user',
                    resourceId: MIGRATION_ACTOR_ID,
                    table: 'access_user',
                    keyName: 'userId',
                    extraColumns: {emailAddress: null, isActive: 1},
                },
                $meta,
                trx,
            )) as {resourceId: string};
            return ensured.resourceId;
        });
        return {resourceId};
    },
}));
