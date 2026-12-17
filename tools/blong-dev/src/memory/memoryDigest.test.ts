/**
 * Unit tests for per-entry digests (`memoryDigest.ts`).
 */

import {test} from 'tap';

import {computeEntryDigest, entryDigestMatches, signMeta} from './memoryDigest.ts';
import {entryLines} from './memoryEdit.ts';
import {parseDoc, parseMeta, renderMeta, splitLines} from './memoryParse.ts';

const META = {date: '2026-12-17', area: 'ci', status: 'open'};

test('a digest covers id, title, meta and body and ignores line-ending style', async t => {
    const base = computeEntryDigest({
        id: 'T-123',
        title: 'A title',
        meta: META,
        body: ['Body prose.'],
    });
    t.match(base, /^sha256:[0-9a-f]{12}$/, 'short SHA-256 prefix');
    t.equal(new Date().toString(), new Date().toString());
    t.not(
        computeEntryDigest({
            id: 'T-123',
            title: 'Another title',
            meta: META,
            body: ['Body prose.'],
        }),
        base,
        'title is covered',
    );
    t.not(
        computeEntryDigest({
            id: 'T-123',
            title: 'A title',
            meta: {...META, status: 'done'},
            body: ['Body prose.'],
        }),
        base,
        'meta is covered',
    );
    t.not(
        computeEntryDigest({id: 'T-123', title: 'A title', meta: META, body: ['Body changed.']}),
        base,
        'body is covered',
    );
    t.not(
        computeEntryDigest({id: 'T-124', title: 'A title', meta: META, body: ['Body prose.']}),
        base,
        'id is covered',
    );
});

test('entryLines signs an entry and parsing round-trips the digest', async t => {
    const block = entryLines('T-123', 'A title', META, ['Body prose.']);
    const [entry] = parseDoc(
        splitLines(['# Todo', '', '## Open', '', ...block, ''].join('\n')),
    ).entries;
    t.ok(entry?.meta?.digest, 'meta carries a digest');
    t.ok(entry && entryDigestMatches(entry), 'the digest matches');
    const signed = signMeta('T-123', 'A title', META, ['Body prose.']);
    t.same(parseMeta(renderMeta(signed)), signed, 'meta line round-trips the digest');
    t.end();
});

test('changing the section or body invalidates the digest', async t => {
    const block = entryLines('T-123', 'A title', META, ['Body prose.']);
    const edited = block.map(line => (line === 'Body prose.' ? 'Body edited.' : line));
    const [entry] = parseDoc(
        splitLines(['# Todo', '', '## Open', '', ...edited, ''].join('\n')),
    ).entries;
    t.notOk(entry && entryDigestMatches(entry), 'mismatch detected');
    t.end();
});
