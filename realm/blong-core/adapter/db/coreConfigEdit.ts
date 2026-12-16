import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

type KnexQb = any;

/**
 * `core.config.edit` — write a realm-keyed configuration document in one transaction.
 *
 * Each named realm is upserted with its version incremented (or inserted at version 1), its
 * property rows replaced, and the new leaves inserted. A realm the document does not name is left
 * untouched.
 */
export default handler(
    ({lib: {flattenConfig, editorStamp, toBinary16, crockfordDecode, readConfigDocument}}) => ({
        async coreConfigEdit(
            params: Record<string, unknown>,
            $meta: IMeta,
        ): Promise<Record<string, Record<string, unknown>>> {
            const qb: KnexQb = this.config?.context?.queryBuilder;
            if (!qb) throw new Error('Database not available');
            const document = params ?? {};
            const stamp = editorStamp($meta);
            const stampColumns = {
                ...(stamp.editorId
                    ? {
                          editorId:
                              stamp.editorId.length === 26
                                  ? Buffer.from(crockfordDecode(stamp.editorId))
                                  : toBinary16(stamp.editorId),
                      }
                    : {}),
                editedAt: stamp.editedAt,
            };

            await qb.transaction(async (trx: KnexQb) => {
                for (const [realmName, value] of Object.entries(document)) {
                    if (!realmName) continue;
                    const existing = (await trx('core_config')
                        .where({realmName})
                        .first('configId', 'configVersion')) as
                        | {configId: number; configVersion: number | string}
                        | undefined;
                    let configId: number;
                    if (existing) {
                        configId = existing.configId;
                        await trx('core_config')
                            .where({configId})
                            .update({
                                configVersion: Number(existing.configVersion) + 1,
                                ...stampColumns,
                            });
                    } else {
                        const inserted = await trx('core_config').insert({
                            realmName,
                            configVersion: 1,
                            ...stampColumns,
                        });
                        configId = Number(Array.isArray(inserted) ? inserted[0] : inserted);
                    }
                    await trx('core_configProperty').where({configId}).del();
                    const leaves = flattenConfig((value ?? {}) as Record<string, unknown>);
                    if (leaves.length) {
                        await trx('core_configProperty').insert(
                            leaves.map(leaf => ({configId, ...leaf})),
                        );
                    }
                }
            });

            return readConfigDocument(qb);
        },
    }),
);
