import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {test} from 'tap';

import {serveStatic} from './staticServer.ts';

test('serveStatic serves files under the root and refuses traversal', async t => {
    const base = mkdtempSync(join(tmpdir(), 'blong-static-'));
    const root = join(base, 'site');
    mkdirSync(join(root, 'dir'), {recursive: true});
    writeFileSync(join(root, 'index.html'), 'home');
    writeFileSync(join(root, 'page.html'), 'page');
    writeFileSync(join(root, 'dir', 'index.html'), 'dir-index');
    writeFileSync(join(base, 'secret.txt'), 'secret');
    const server = await serveStatic(root, 0);
    try {
        const get = (path: string) => fetch(`${server.origin}${path}`);

        t.equal(await (await get('/')).text(), 'home', 'the root serves index.html');
        t.equal(await (await get('/page')).text(), 'page', 'an extension falls back to .html');
        t.equal(await (await get('/dir')).text(), 'dir-index', 'a directory serves its index.html');
        t.equal((await get('/nope')).status, 404, 'a missing file is 404');
        t.equal((await get('/%2e%2e%2fsecret.txt')).status, 404, 'encoded traversal is refused');
        t.equal((await get('/%2Fetc%2Fpasswd')).status, 404, 'absolute-path injection is refused');
    } finally {
        await server.close();
        rmSync(base, {recursive: true, force: true});
    }
    t.end();
});
