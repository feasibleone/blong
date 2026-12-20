import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

type KnexQb = any;

/**
 * Create/merge subscriptions linking an application to a bundle.
 *
 * Wire: `gateway.subscription.merge` — besides the `gateway_subscription` row,
 * creates the `application hasRole bundleRole` core.triple edge and refreshes
 * `access_pathRefresh`, so the application's effective actions (and hence its
 * token authorization) follow from the subscribed bundle.  The graph edge +
 * refresh go through the shared `core.triple.merge` helper (P3).
 */
export default handler(({lib: {newUuid, uuidBuf}}) => ({
    async gatewaySubscriptionMerge(
        params: {
            subscription?: Record<
                string,
                {
                    /** Application clientId. */
                    application?: string;
                    /** Bundle name. */
                    bundle?: string;
                    status?: string;
                    startsAt?: string;
                    endsAt?: string;
                }
            >;
        },
        $meta: IMeta,
    ): Promise<{success: boolean}> {
        const qb: KnexQb = this.config?.context?.queryBuilder;
        if (!qb) throw new Error('Database not available');

        if (!params.subscription) return {success: true};

        const triples: Array<{subjectId: string; predicateName: string; objectId: string}> = [];

        for (const [, subDef] of Object.entries(params.subscription)) {
            // Resolve the application resource (by clientId).
            const {resourceId: applicationId} = (await super.coreResourceEnsure(
                {
                    name: subDef.application ?? '',
                    typeAlias: 'gateway.application',
                    table: 'gateway_application',
                    extraColumns: {
                        ownerUserId: null,
                        applicationType: 'oauth2_client',
                        description: 'Demo API consumer',
                        isActive: 1,
                    },
                    keyName: 'applicationId',
                },
                $meta,
            )) as {resourceId: string};

            // The bundle's role IS the bundle resource (bundleId === roleId).
            // A role the seed names must exist: the bit is allocated when it
            // is new (it used to be hardcoded to 0 and silently skipped).
            // `access.role.ensure` comes from `access`, a library realm this process
            // carries itself, so `super` reaches it in the same process.
            const {role: ensuredRole} = (await super.accessRoleEnsure(
                {
                    role: {
                        roleName: subDef.bundle ?? '',
                        description: `${subDef.bundle} bundle role`,
                    },
                },
                $meta,
            )) as {role: {roleId: string}};
            const roleId = ensuredRole.roleId;

            // Subscription row — upsert on (applicationId, bundleId) so the
            // seed is idempotent across server restarts.
            const subscriptionRow = {
                subscriptionId: uuidBuf(newUuid()),
                applicationId: uuidBuf(applicationId),
                bundleId: uuidBuf(roleId),
                status: subDef.status ?? 'active',
                startsAt: new Date(subDef.startsAt ?? '2000-01-01'),
                endsAt: subDef.endsAt ? new Date(subDef.endsAt) : null,
            };
            const subscriptionAudit = qb.audit($meta);
            const subscriptionInsert = {...subscriptionRow, ...subscriptionAudit};
            const subscriptionCreated = new Set(
                Object.keys(subscriptionAudit).filter(
                    key => /Created(At|By)$/.test(key) || /^created(At|By)$/.test(key),
                ),
            );
            const subscriptionUpdateColumns = Object.keys(subscriptionInsert).filter(
                key => !subscriptionCreated.has(key),
            );
            await qb('gateway_subscription')
                .insert(subscriptionInsert)
                .onConflict(['applicationId', 'bundleId'])
                .merge(subscriptionUpdateColumns);

            // Authorization edge: application hasRole bundle role
            triples.push({
                subjectId: applicationId,
                predicateName: 'hasRole',
                objectId: roleId,
            });
        }

        await super.coreTripleMerge({triples, refreshPath: true}, $meta);

        return {success: true};
    },
}));
