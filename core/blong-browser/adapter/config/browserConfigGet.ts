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
 * (`@@D-1224`). When `databaseSource` names a method, that method is called through the handler
 * proxy with the caller's `$meta`, and its answer is merged over the static block (`@@D-1215`).
 * An empty `databaseSource` makes no call at all.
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
            let answer = browserConfigDocument(config);
            if (databaseSource) {
                const call = (proxy as Record<string, MethodCall | undefined>)[databaseSource];
                if (typeof call !== 'function') {
                    throw new Error(
                        `browser.config.databaseSource "${databaseSource}" is not registered`,
                    );
                }
                const database = await call({}, $meta);
                if (database && typeof database === 'object' && !Array.isArray(database)) {
                    answer = mergeBrowserConfig(answer, database as IBrowserConfig);
                }
            }
            return answer;
        },
);
