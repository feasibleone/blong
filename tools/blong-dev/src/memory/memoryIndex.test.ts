/**
 * Unit tests for legacy index stripping (`memoryIndex.ts`).
 *
 * Memory files no longer carry a generated index; the helpers only strip a block an
 * older checkout left behind and detect one so `check` and `migrate` can report it.
 */

import {test} from 'tap';

import {hasIndexBlock, stripIndexBlock} from './memoryIndex.ts';
import {splitLines} from './memoryParse.ts';

test('stripIndexBlock removes the legacy block and keeps the rest of the file', async t => {
    const lines = splitLines(
        [
            '# Todo',
            '',
            '<!-- memory:index -->',
            'stale',
            '<!-- /memory:index -->',
            '',
            '## Open',
            '',
        ].join('\n'),
    );
    const cleaned = stripIndexBlock(lines);
    t.equal(cleaned.includes('<!-- memory:index -->'), false, 'markers gone');
    t.equal(cleaned.includes('stale'), false, 'block content gone');
    t.ok(cleaned.includes('## Open'), 'sections kept');
    t.equal(hasIndexBlock(cleaned), false, 'no longer has a block');
    t.end();
});

test('stripIndexBlock is a no-op when there is no block', async t => {
    const lines = splitLines('# Frictions\n\n## Open\n');
    t.same(stripIndexBlock(lines), lines, 'unchanged');
    t.equal(hasIndexBlock(lines), false, 'no block');
    t.end();
});
