import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

import {test} from 'tap';

/**
 * Chat's seed assertions (`@@D-797`).
 *
 * The realm-wide rule — every RBAC-guarded public gateway method is named by a
 * capability in the owning realm's seed — is checked by kukum's capability
 * coverage gate (`core/blong-kukum/capabilityCoverage.repo.test.ts`, run by
 * `kukum gateway check`). What stays here is the viewer-specific exception
 * `@@D-1252`: the session link a viewer may see needs `chat.account.identity`.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const seed = readFileSync(join(root, 'meta/db/accessAuthorizationMerge.yaml'), 'utf8');

/** The method names one capability grants, read from the seed's own `capability:` block. */
const methodsOf = (capability: string): string[] => {
    const line = seed
        .split('\n')
        .map(row => row.trim())
        .find(row => row.startsWith(`${capability}:`));
    return (line ?? '')
        .slice(capability.length + 1)
        .split(',')
        .map(name => name.trim())
        .filter(name => name !== '');
};

test('a viewer may read the workspace a conversation belongs to', async t => {
    // The session page draws the channel link for whoever may read the session (`@@D-1252`), and a
    // route only an administrator holds would leave that link unscoped for everybody else.
    t.ok(
        methodsOf('chatView').includes('chat.account.identity'),
        'and it is a read, not a credential',
    );
    t.end();
});
