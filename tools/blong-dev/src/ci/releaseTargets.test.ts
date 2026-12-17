/**
 * Tests for the release gate's workspace selection.
 *
 * The image filter must see every package in the deploy closure; missing one would let a framework
 * image change skip the PR scan. The publish target list must carry every package declaring
 * `ci-publish` or `ci-chromatic`.
 */
import {fileURLToPath} from 'node:url';
import {test} from 'tap';

import {deployClosure, imagePathsFilter, publishTargets} from './releaseTargets.ts';

const root = fileURLToPath(new URL('../../../..', import.meta.url));

test('the framework deploy closure includes gogo and its workspace dependencies', t => {
    const closure = deployClosure(root);
    t.ok(closure.includes('core/blong-gogo'), 'the framework package is in its own closure');
    t.ok(closure.includes('core/blong'), 'and its runtime packages are included');
    t.end();
});

test('the publish targets are the packages declaring ci-publish or ci-chromatic', t => {
    const targets = publishTargets(root).map(target => target.name);
    t.ok(targets.includes('@feasibleone/blong-gogo'), 'gogo publishes');
    t.ok(targets.includes('@feasibleone/blong-browser'), 'the browser package feeds Chromatic');
    t.end();
});

test('the image filter names the Dockerfile, Rush config and every closure folder', t => {
    const filter = imagePathsFilter(root);
    t.match(filter, /core\/blong-gogo\/docker\/blong-gogo\.Dockerfile/, 'the Dockerfile');
    t.match(filter, /rush\.json/, 'the Rush manifest');
    t.match(filter, /common\/config\/rush\/\*\*/, 'the Rush configuration');
    t.match(filter, /core\/blong-gogo\/\*\*/, 'the framework closure');
    t.end();
});
