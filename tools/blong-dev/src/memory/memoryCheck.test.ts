/**
 * Unit tests for the memory-file checker (`memoryCheck.ts`).
 *
 * These rules are the gate: a clean file must produce nothing, and each way of
 * drifting from the format must be named. Spelling is a separate step (cspell,
 * from the command), so it is not covered here.
 */

import {test} from 'tap';

import {checkDoc, type ICheckContext} from './memoryCheck.ts';
import {computeEntryDigest} from './memoryDigest.ts';
import {parseDoc, parseMeta, renderMeta, splitLines} from './memoryParse.ts';
import type {IMemoryDoc, MemoryKind} from './memoryTypes.ts';

const CONTEXT: ICheckContext = {ids: new Map(), packages: new Set(['core/x'])};

/** Sign every parsable entry in place without reformatting its body. */
function signInPlace(doc: IMemoryDoc): void {
    const structure = parseDoc(doc.lines);
    for (const entry of [...structure.entries].reverse()) {
        if (!entry.meta) continue;
        const meta = {
            ...entry.meta,
            digest: computeEntryDigest({
                id: entry.id,
                title: entry.title,
                meta: entry.meta,
                body: entry.body,
            }),
        };
        for (let line = entry.start + 1; line <= entry.end; line += 1) {
            if (parseMeta(doc.lines[line] ?? '') !== null) {
                doc.lines[line] = renderMeta(meta);
                break;
            }
        }
    }
}

function docFrom(text: string, kind: MemoryKind = 'friction', scope = 'root'): IMemoryDoc {
    const doc: IMemoryDoc = {
        path: 'x/.github/memory/friction.md',
        kind,
        scope,
        lines: splitLines(text),
    };
    signInPlace(doc);
    return doc;
}

/** Messages of every problem found, for terser assertions. */
function messages(doc: IMemoryDoc, context: ICheckContext = CONTEXT): string[] {
    return checkDoc(doc, context).map(problem => problem.message);
}

test('a well-formed file has no problems', async t => {
    const doc = docFrom(`# Frictions

## Open

### F-001 — a real thing

> _2026-01-01 · cross-cutting · open_

A body.
`);
    t.same(messages(doc), [], 'clean');
    t.end();
});

test('checkDoc names a wrong title and a legacy index block', async t => {
    const doc: IMemoryDoc = {
        path: 'x.md',
        kind: 'friction',
        scope: 'root',
        lines: splitLines('# Wrong\n\n## Open\n'),
    };
    const found = messages(doc);
    t.ok(
        found.some(message => message.includes('title should be "# Frictions"')),
        'title reported',
    );

    const legacy: IMemoryDoc = {
        path: 'x.md',
        kind: 'friction',
        scope: 'root',
        lines: splitLines(
            [
                '# Frictions',
                '',
                '<!-- memory:index -->',
                'open (1)',
                '<!-- /memory:index -->',
                '',
                '## Open',
                '',
            ].join('\n'),
        ),
    };
    t.ok(
        messages(legacy).some(message => message.includes('legacy generated index block')),
        'legacy index reported',
    );
    t.end();
});

test('checkDoc reports the shapes a wrapped body used to produce (T-175)', async t => {
    // Each of these was in a committed memory file and neither this checker nor a
    // package lint reported it: MD049 from a body's asterisk emphasis, MD018 from a
    // wrap that left a colour literal at the start of a line, MD038 from a code span
    // written with its own trailing space.
    const doc = docFrom(`# Frictions

## Open

### F-001 — a body that trips the markdown gate

> _2026-01-01 · cross-cutting · open_

The goal is met in *identity* and the text to the dark theme's
#ccc measured 1.44:1 for a reader. A span says \`- \` and stays.
`);
    const found = messages(doc);
    t.ok(
        found.some(message => message.includes('MD049')),
        'asterisk emphasis reported',
    );
    t.ok(
        found.some(message => message.includes('MD018')),
        'a hash-prefixed token at the start of a line reported',
    );
    t.ok(
        found.some(message => message.includes('MD038')),
        'a code span with a space inside reported',
    );
    t.end();
});

test('checkDoc reports an entry in the wrong section and a malformed meta line', async t => {
    const wrongSection = docFrom(`# Frictions

## Open

### F-001 — already done
_2026-01-01 · cross-cutting · resolved_

Body.
`);
    t.ok(
        messages(wrongSection).some(message => message.includes('belongs in "## Resolved"')),
        'section mismatch reported',
    );

    const noMeta = docFrom(`# Frictions

## Open

### F-001 — no meta
Just prose straight after the heading.
`);
    t.ok(
        messages(noMeta).some(message => message.includes('missing or malformed meta line')),
        'meta reported',
    );
    t.end();
});

test('checkDoc validates status and area', async t => {
    const doc = docFrom(`# Frictions

## Open

### F-001 — odd status
_2026-01-01 · nowhere · pending_

Body.
`);
    const found = messages(doc);
    t.ok(
        found.some(message => message.includes('status "pending" is not one of')),
        'status reported',
    );
    t.ok(
        found.some(message => message.includes('unknown area "nowhere"')),
        'area reported',
    );
    t.end();
});

test('checkDoc warns when the root file holds a package entry', async t => {
    const doc = docFrom(`# Frictions

## Open

### F-001 — package business
_2026-01-01 · core/x · open_

Body.
`);
    const problem = checkDoc(doc, CONTEXT).find(candidate =>
        candidate.message.includes('belongs in that package'),
    );
    t.equal(problem?.severity, 'warning', 'a warning, not an error');
    t.end();
});

test('checkDoc catches an over-long line, a line reference and a duplicate id', async t => {
    const long = docFrom(`# Frictions

## Open

### F-001 — long prose
_2026-01-01 · cross-cutting · open_

${'word '.repeat(30).trim()}
`);
    t.ok(
        messages(long).some(message => message.includes('could be wrapped')),
        'long line reported',
    );

    const reference = docFrom(`# Frictions

## Open

### F-001 — see elsewhere
_2026-01-01 · cross-cutting · open_

See decision.md L1153 for the reasoning.
`);
    t.ok(
        messages(reference).some(message => message.includes('rots — use the entry id')),
        'line reference reported',
    );

    const duplicate = docFrom(`# Frictions

## Open

### F-001 — clashes
_2026-01-01 · cross-cutting · open_

Body.
`);
    const context: ICheckContext = {
        ids: new Map([['F-001', 'other/.github/memory/friction.md']]),
        packages: new Set(['core/x']),
    };
    t.ok(
        messages(duplicate, context).some(message => message.includes('is also used in other/')),
        'duplicate id reported',
    );
    t.end();
});

test('a four-digit id is one id, and is not the three-digit one it starts with', async t => {
    // The repository passed 999 in every kind, and the pattern that read a heading was written for
    // three digits: `D-1000` came back as `D-100`, so three unrelated entries collided on one id and
    // the check called them duplicates (`@@T-807`). The number is any length; the id is whole.
    const long = docFrom(`# Frictions

## Open

### F-1000 — the thousandth

> _2026-01-01 · cross-cutting · open_

Body.
`);
    t.same(
        parseDoc(long.lines).entries.map(entry => entry.id),
        ['F-1000'],
        'the parser keeps four digits',
    );

    // `F-1000` belongs to this file and `F-100` to another: two ids, neither a duplicate.
    const context: ICheckContext = {
        ids: new Map([
            ['F-100', 'a.md'],
            ['F-1000', long.path],
        ]),
        packages: new Set(['core/x']),
    };
    t.same(messages(long, context), [], 'a three-digit neighbour is a different id');

    // And a duplicate four-digit id is reported with the whole id, so the reader can act on it.
    const clash: ICheckContext = {
        ids: new Map([
            ['F-100', 'a.md'],
            ['F-1000', 'c.md'],
        ]),
        packages: new Set(['core/x']),
    };
    t.ok(
        messages(long, clash).some(message => message.includes('id F-1000 is also used in')),
        'the report names F-1000, not F-100',
    );
    t.end();
});

test('checkDoc reports a legacy index block as an error', async t => {
    const lines = splitLines(
        [
            '# Frictions',
            '',
            '<!-- memory:index -->',
            '<!-- /memory:index -->',
            '',
            '## Open',
            '',
            '### F-001 — a thing',
            '_2026-01-01 · cross-cutting · open_',
        ].join('\n'),
    );
    const doc: IMemoryDoc = {path: 'x.md', kind: 'friction', scope: 'root', lines};
    const found = checkDoc(doc, CONTEXT).find(problem =>
        problem.message.includes('legacy generated index block'),
    );
    t.equal(found?.severity, 'error', 'reported as an error');
    t.end();
});

test('checkDoc reports a missing or mismatched digest naming the entry and the sign command', async t => {
    const missing = docFrom(`# Frictions

## Open

### F-001 — missing digest

> _2026-01-01 · cross-cutting · open_

Body.
`);
    // docFrom signs, so strip the digest to make a missing one.
    missing.lines = missing.lines.map(line => line.replace(/ · sha256:[0-9a-f]+_$/, '_'));
    t.ok(
        messages(missing).some(
            message =>
                message.includes('entry F-001 has no digest') &&
                message.includes('memory sign F-001'),
        ),
        'missing digest reported with its id and command',
    );

    const changed = docFrom(`# Frictions

## Open

### F-001 — a title

> _2026-01-01 · cross-cutting · open_

Body.
`);
    changed.lines = changed.lines.map(line => (line === 'Body.' ? 'Body edited by hand.' : line));
    t.ok(
        messages(changed).some(
            message =>
                message.includes('entry F-001 digest does not match') &&
                message.includes('memory sign F-001'),
        ),
        'mismatched digest reported with its id and command',
    );
    t.end();
});
