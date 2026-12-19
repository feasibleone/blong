import { handler } from '@feasibleone/blong';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const _schemaDir = join(dirname(fileURLToPath(import.meta.url)), 'schema');

/**
 * `meta/db/db.ts` — the `core` schema configuration.
 *
 * The numbers are local to this realm: `350`–`359` for a table with no foreign key, `360`–`369` for
 * one, `370`–`379` for more, and a number may repeat between tables that do not relate (`@@D-1181`).
 * The suite's children decide the order between realms, and `core` loads before every realm that
 * references it, so a `core.*` target always exists first (`@@D-1176`).
 */
export default handler(() => ({
    config: {
        schema: {
            tables: {
                // No foreign key.
                'core.type': 350,
                'core.counter': 350,
                'core.schedule': 350,
                // One, to `core.type`.
                'core.resource': 360,
                // One each, above `core.resource` which they point at.
                'core.property': 361,
                'core.label': 361,
                'core.config': 361,
                // One, above `core.config` which it points at.
                'core.configProperty': 362,
                // Two each, to `core.resource`.
                'core.triple': 370,
                'core.translation': 370,
                'core.path': 370,
            },
            // Private helper procedures called by generated model procedures (`@@D-1348`).
            procedurePaths: [_schemaDir],
        },
    },
}));
