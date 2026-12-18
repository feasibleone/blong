import {adapter, type Adapter} from '@feasibleone/blong';

/**
 * adapter/config.ts — the `browser` port of the browser realm's server half.
 *
 * Its config slice is `browser.config`: the realm-keyed document a deployment writes, plus the
 * loader's own keys (`namespace`, `imports`, `databaseSource`) that `browser.config.get` strips
 * from the public answer (`@@D-1224`).
 */
export interface IBrowserConfigAdapterConfig {
    namespace?: string;
    imports?: (string | RegExp)[];
    /** Method name of the database half; empty until `blong-core` provides one (`@@D-1215`). */
    databaseSource?: string;
    [realmName: string]: unknown;
}

export default adapter<IBrowserConfigAdapterConfig>(() => ({
    activation: {
        default: {
            namespace: 'browser',
            imports: ['browser.config'],
            databaseSource: '',
        },
    },
    start(this: Adapter<IBrowserConfigAdapterConfig>) {
        super.connect();
        return super.start();
    },
}));
