import {readFileSync, readdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

import {test} from 'tap';

/**
 * The authorization seed against the routes the realm serves (`@@D-797`).
 *
 * A capability lists the dotted method names a caller invokes, and a route missing from every
 * capability is one no role can reach: the page answers 403 and the feature looks broken rather than
 * unpermitted. `chat.account.identity` was added for a session's channel link and the seed had to be
 * told about it (`@@D-1252`) — this is the check that notices the next one.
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

test('every route the gateway serves is granted to the managing capability', async t => {
    const routes = readdirSync(join(root, 'gateway/chat'))
        .filter(entry => entry.endsWith('.ts'))
        .map(entry => entry.replace(/\.ts$/, ''));
    t.ok(routes.length > 0, 'the gateway has routes to check');
    const manage = methodsOf('chatManage');
    for (const route of routes)
        t.ok(
            manage.includes(route),
            `${route} is a route no caller could reach until it is granted`,
        );
    t.end();
});

test('a viewer may read the workspace a conversation belongs to', async t => {
    // The session page draws the channel link for whoever may read the session (`@@D-1252`), and a
    // route only an administrator holds would leave that link unscoped for everybody else.
    t.ok(
        methodsOf('chatView').includes('chat.account.identity'),
        'and it is a read, not a credential',
    );
    t.end();
});
