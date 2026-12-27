import {adapter, type Adapter} from '@feasibleone/blong';

/**
 * adapter/config.ts — the `browser` port of the browser realm's server half.
 *
 * Its config slice is `browser.config`: the realm-keyed document a deployment writes, plus the
 * loader's own keys (`namespace`, `imports`, `databaseSource`, `publicRealms`) that
 * `browser.config.get` strips from the public answer (`@@D-1224` `@@D-1330`).
 */
export interface IBrowserConfigAdapterConfig {
    namespace?: string;
    imports?: (string | RegExp)[];
    /** Method name of the database half, such as `core.config.public` (`@@D-1215`). */
    databaseSource?: string;
    /** Realm slices the public document may take from the database; empty serves none (`@@D-1564`). */
    publicRealms?: string[];
    [realmName: string]: unknown;
}

export default adapter<IBrowserConfigAdapterConfig>(() => ({
    activation: {
        default: {
            namespace: 'browser',
            imports: ['browser.config'],
            databaseSource: '',
            publicRealms: [],
        },
    },
    start(this: Adapter<IBrowserConfigAdapterConfig>) {
        super.connect();
        return super.start();
    },
}));
