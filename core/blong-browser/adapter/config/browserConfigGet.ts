import {handler, type IMeta} from '@feasibleone/blong';
import {
    browserConfigDocument,
    mergeBrowserConfig,
    type IBrowserConfig,
} from '../../src/browserConfig.ts';

type MethodCall = (params: object, $meta?: IMeta) => Promise<unknown>;

interface IBrowserConfigPort {
    config?: Record<string, unknown>;
}

/**
 * `browser.config.get` — the public configuration document (`@@D-1216`).
 *
 * Answers exactly the deployment's `browser.config` block: the loader's own keys are dropped
 * (`@@D-1224` `@@D-1330`). When `databaseSource` names a method and `publicRealms` is non-empty,
 * that method is called through the handler proxy with `{realms: publicRealms}` and the caller's
 * `$meta`, and its answer — restricted to the allowlist — is merged over the static block
 * (`@@D-1215` `@@D-1564`). Either key missing or an empty allowlist makes no call at all.
 */
export default handler(
    ({handler: proxy}) =>
        async function browserConfigGet(
            _params: Record<string, never>,
            $meta: IMeta,
        ): Promise<IBrowserConfig> {
            const config = ((this as IBrowserConfigPort).config ?? {}) as Record<string, unknown>;
            const databaseSource =
                typeof config.databaseSource === 'string' ? config.databaseSource.trim() : '';
            const publicRealms = Array.isArray(config.publicRealms)
                ? config.publicRealms
                      .filter((realm): realm is string => typeof realm === 'string')
                      .map(realm => realm.trim())
                      .filter(Boolean)
                : [];
            let answer = browserConfigDocument(config);
            if (databaseSource && publicRealms.length) {
                const call = (proxy as Record<string, MethodCall | undefined>)[databaseSource];
                if (typeof call !== 'function') {
                    throw new Error(
                        `browser.config.databaseSource "${databaseSource}" is not registered`,
                    );
                }
                const database = await call({realms: publicRealms}, $meta);
                if (database && typeof database === 'object' && !Array.isArray(database)) {
                    const allowed: Record<string, unknown> = {};
                    for (const realm of publicRealms) {
                        if (Object.prototype.hasOwnProperty.call(database, realm)) {
                            allowed[realm] = (database as Record<string, unknown>)[realm];
                        }
                    }
                    answer = mergeBrowserConfig(answer, allowed as IBrowserConfig);
                }
            }
            return answer;
        },
);
