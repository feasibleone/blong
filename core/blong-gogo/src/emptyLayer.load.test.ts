import {mkdirSync, rmdirSync} from 'node:fs';
import {join} from 'node:path';

import {test} from 'tap';

import emptyLayerSuite from '../test/fixture/empty-layer-realm/index.ts';
import load from './loadServer.ts';

/**
 * An empty layer folder is not a layer.
 *
 * Git cannot store an empty directory, so one exists only in a working copy where something was
 * written and removed. Counting it as a loaded layer put a `<realm>.<layer>` selector into a plan,
 * and the tree that plan wrote named a layer that loads nothing — a committed tree only the machine
 * holding the folder could reproduce, which is how a suite's base tree went stale in CI while the
 * checkout that produced it regenerated it clean (`@@D-1508` `@@F-1050`).
 *
 * The folder is made here rather than committed, for the reason the rule exists.
 */
test('an empty layer folder is not a loaded layer', async t => {
    const folder = join(import.meta.dirname, '../test/fixture/empty-layer-realm/adapter');
    mkdirSync(folder, {recursive: true});
    try {
        const registry = await load(
            emptyLayerSuite as never,
            'empty-layer-realm',
            'empty-layer-realm',
            ['microservice', 'integration', 'k8s'],
            {},
        );
        const discovery = registry.describe?.()?.discovery;
        t.ok(discovery, 'the registry carries the discovery ledger');
        const adapter = discovery!.layers.find(
            layer => layer.realm === 'emptyLayerRealm' && layer.layer === 'adapter',
        );
        t.ok(adapter, 'the folder the checkout holds is in the ledger');
        t.equal(adapter?.loaded, false, 'and is not counted as a loaded layer');
        t.match(adapter?.reason ?? '', /empty folder/, 'the reason says what it was');
        t.same(
            adapter?.declared,
            ['microservice', 'k8s', 'upgrade'],
            'while the intents the layer would declare are still reported',
        );
        await registry.stop!();
    } finally {
        // Only removes a folder nothing was written to; a leftover would be the very fault this
        // test guards against.
        rmdirSync(folder);
    }
    t.end();
});
