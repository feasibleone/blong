import {handler} from '@feasibleone/blong';

/**
 * Browser-side subject namespace for the `browser` realm.
 *
 * The server half (`server.ts` + `adapter/config.ts`) answers `browser.config.get`; this binding is
 * what lets a portal dispatch `browser.*` calls to the backend adapter. Without it the call reads
 * as a missing namespace rather than a missing route.
 */
export default handler(() => ({
    namespace: 'browser',
}));
