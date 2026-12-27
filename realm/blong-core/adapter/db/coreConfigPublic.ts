import {type IMeta} from '@feasibleone/blong';

import {handler} from './handlerGroup.ts';

type KnexQb = any;

/**
 * `core.config.public` — private realm-filtered read of the stored configuration (`@@D-1564`).
 *
 * Like `core.config.read`, no validation publishes this handler, so it has no gateway route; the
 * browser configuration channel calls it through the handler proxy with the realms the deployment
 * names (`@@D-1227`). An absent, empty or non-list `realms` answers `{}`; a realm not named is
 * never read.
 */
export default handler(
    ({lib: {readConfigDocument}}) => ({
        async coreConfigPublic(
            params: {realms?: unknown},
            _$meta: IMeta,
        ): Promise<Record<string, Record<string, unknown>>> {
            const qb: KnexQb = this.config?.context?.queryBuilder;
            if (!qb) throw new Error('Database not available');
            const requested = params?.realms;
            if (!Array.isArray(requested)) return {};
            const realms = [
                ...new Set(
                    requested
                        .filter((name): name is string => typeof name === 'string')
                        .map(name => name.trim())
                        .filter(Boolean),
                ),
            ];
            if (!realms.length) return {};
            const document = await readConfigDocument(qb, realms);
            const answer: Record<string, Record<string, unknown>> = {};
            for (const realm of realms) {
                if (Object.prototype.hasOwnProperty.call(document, realm)) {
                    answer[realm] = document[realm];
                }
            }
            return answer;
        },
    }),
);
