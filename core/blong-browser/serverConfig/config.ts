/**
 * Server-half adapter layer entry.
 *
 * The browser realm's root `adapter/` folder belongs to the browser platform, so the server
 * platform loads this companion folder and the adapter itself lives at `adapter/config.ts`.
 */
export {default} from '../adapter/config.ts';
