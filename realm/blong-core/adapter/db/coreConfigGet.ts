import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

type KnexQb = any;

/** `core.config.get` — the whole realm-keyed configuration document. */
export default handler(
    ({lib: {readConfigDocument}}) => ({
        async coreConfigGet(
            _params: Record<string, unknown>,
            _$meta: IMeta,
        ): Promise<Record<string, Record<string, unknown>>> {
            const qb: KnexQb = this.config?.context?.queryBuilder;
            if (!qb) throw new Error('Database not available');
            return readConfigDocument(qb);
        },
    }),
);
