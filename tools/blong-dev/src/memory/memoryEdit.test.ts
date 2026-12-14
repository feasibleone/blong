/**
 * Unit tests for the memory-file writer (`memoryEdit.ts`).
 *
 * Every edit is a line splice on the parsed document, so the cases that matter
 * are insert placement (including a section that does not exist yet), removal,
 * and id allocation across a workspace.
 */

import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {test} from 'tap';

import {
    addManualItems,
    applyEntries,
    bodyLines,
    canonicalise,
    ensureDoc,
    entryLines,
    highestId,
    insertEntry,
    nextId,
    removeEntry,
    skeleton,
    writeDoc,
} from './memoryEdit.ts';
import {setMemoryCounter} from './memoryCounter.ts';
import {parseDoc, splitLines} from './memoryParse.ts';
import type {IMemoryDoc} from './memoryTypes.ts';


/** Install an in-memory counter so writes mint ids without a gateway or a .blong_callrc. */
function installFakeCounter(): void {
    const marks = new Map<string, number>();
    setMemoryCounter(async args => {
        const payload = JSON.parse(args[1] ?? '{}') as {
            counterName?: string;
            count?: number;
            atLeast?: number;
        };
        const name = String(payload.counterName);
        const count = payload.count ?? 1;
        const atLeast = payload.atLeast ?? 0;
        const base = Math.max(marks.get(name) ?? 0, atLeast);
        const first = base + 1;
        const last = base + count;
        marks.set(name, last);
        return {first, last};
    });
}

function docFrom(text: string, kind: IMemoryDoc['kind'] = 'friction', scope = 'root'): IMemoryDoc {
    return {path: '/tmp/x.md', kind, scope, lines: splitLines(text)};
}

/** A throwaway workspace with a rush.json, so areas resolve to real projects. */
function workspace(): string {
    installFakeCounter();
    const dir = mkdtempSync(join(tmpdir(), 'blong-memory-'));
    writeFileSync(
        join(dir, 'rush.json'),
        JSON.stringify({projects: [{packageName: 'x', projectFolder: 'core/x'}]}, null, 2),
    );
    return dir;
}

test('skeleton names the scope and the other one', async t => {
    const root = skeleton('friction', 'root');
    t.equal(root[0], '# Frictions', 'root H1');
    t.match(root.join('\n'), /Cross-cutting entries only/, 'root says what belongs elsewhere');
    t.ok(root.includes('## Open') && root.includes('## Resolved'), 'sections present');

    const pkg = skeleton('todo', 'core/blong-kukum');
    t.equal(pkg[0], '# Todo — core/blong-kukum', 'package H1 carries the scope');
    t.match(pkg.join('\n'), /repository-root memory/, 'package points at the root');
    t.end();
});

test('insertEntry appends to the named section and creates a missing one', async t => {
    const doc = docFrom('# Frictions\n\n## Open\n\n## Resolved\n');
    insertEntry(
        doc,
        'Resolved',
        entryLines(
            'F-001',
            'a thing',
            {date: '2026-01-01', area: 'cross-cutting', status: 'resolved'},
            ['Body.'],
        ),
    );

    const structure = parseDoc(doc.lines);
    t.equal(structure.entries.length, 1, 'one entry');
    t.equal(structure.entries[0]?.section, 'Resolved', 'placed in the requested section');
    t.equal(structure.entries[0]?.title, 'a thing', 'title from the heading');
    t.same(structure.entries[0]?.body, ['Body.'], 'body kept');
    t.same(structure.sections[0]?.entries, [], 'the other section is untouched');

    insertEntry(
        doc,
        'Superseded',
        entryLines(
            'F-002',
            'another',
            {date: '2026-01-02', area: 'cross-cutting', status: 'superseded'},
            [],
        ),
    );
    const grown = parseDoc(doc.lines);
    t.same(
        grown.sections.map(section => section.heading),
        ['Open', 'Resolved', 'Superseded'],
        'section appended',
    );
    t.equal(grown.entries[1]?.section, 'Superseded', 'entry in the new section');
    t.end();
});

test('insertEntry creates a missing section where the kind puts it', async t => {
    // `Done` belongs above `Retired` in a todo file, so creating it is not an append.
    // The first restored entry wrote it below the ledger, which is the defect.
    const doc = docFrom(
        '# Todo\n\n## Open\n\n## Retired\n\n- T-001 — done 2026-01-01\n',
        'todo',
    );
    insertEntry(
        doc,
        'Done',
        entryLines('T-002', 'finished', {date: '2026-01-02', area: 'x', status: 'done'}, [
            'The body.',
        ]),
    );

    const structure = parseDoc(doc.lines);
    t.same(
        structure.sections.map(section => section.heading),
        ['Open', 'Done', 'Retired'],
        'in the order the kind declares',
    );
    t.equal(structure.entries[0]?.title, 'finished', 'and the entry lands in it');
    t.match(doc.lines.join('\n'), /## Done\n\n### T-002/, 'with the blank line the format wants');
    t.end();
});

test('canonicalise repairs a file whose sections are out of order', async t => {
    // An older version appended a section it created, so a file in the tree can carry
    // the ledger above `Done`; `format` is the repair path and has to move it.
    const doc = docFrom(
        '# Todo\n\n## Open\n\n## Retired\n\n- T-001 — done 2026-01-01\n\n## Done\n\n' +
            '### T-002 — finished\n_2026-01-02 · x · done_\n\nThe body.\n',
        'todo',
    );
    canonicalise(doc);

    const structure = parseDoc(doc.lines);
    t.same(
        structure.sections.map(section => section.heading),
        ['Open', 'Done', 'Retired'],
        'the sections are in the order the kind declares',
    );
    t.equal(structure.entries[0]?.title, 'finished', 'the entry survives the move');
    t.same(structure.entries[0]?.body, ['The body.'], 'with its body');
    t.match(doc.lines.join('\n'), /- T-001 — done 2026-01-01/, 'and the ledger line too');
    t.end();
});

test('removeEntry takes the whole entry out', async t => {
    const doc = docFrom(
        '# Frictions\n\n## Open\n\n### F-001 — a thing\n_2026-01-01 · cross-cutting · open_\n\nBody.\n',
    );
    const [entry] = parseDoc(doc.lines).entries;
    removeEntry(doc, entry!);
    t.equal(parseDoc(doc.lines).entries.length, 0, 'gone');
    t.equal(doc.lines.join('\n').includes('Body.'), false, 'body gone with it');
    t.end();
});

test('bodyLines wraps text and preserves a fenced block', async t => {
    const lines =
        bodyLines(`A paragraph long enough that it has to be wrapped somewhere sensible for review.

\`\`\`bash
blong-dev memory check --files a.md,b.md
\`\`\``);
    for (const line of lines) t.ok(line.length <= 100, 'within 100 columns');
    t.ok(lines.includes('```bash'), 'fence kept');
    t.end();
});

test('ensureDoc writes the skeleton with a current index, and nextId scans the workspace', async t => {
    const dir = workspace();
    t.teardown(() => rmSync(dir, {recursive: true, force: true}));

    const doc = ensureDoc(dir, 'core/x', 'friction');
    const text = readFileSync(doc.path, 'utf8');
    t.ok(existsSync(doc.path), 'file created');
    t.match(text, /^# Frictions — core\/x/, 'package title');
    t.match(text, /<!-- memory:index -->/, 'index block present');
    t.equal(nextId(dir, 'friction'), 'F-001', 'first id');

    insertEntry(
        doc,
        'Open',
        entryLines('F-001', 'first', {date: '2026-01-01', area: 'core/x', status: 'open'}, []),
    );
    writeDoc(doc);
    t.equal(nextId(dir, 'friction'), 'F-002', 'ids advance with the file');
    t.equal(nextId(dir, 'todo'), 'T-001', 'ids are per kind');
    t.end();
});

test('ids are allocated by value, not by width or by first match', async t => {
    // The id pattern was written for three digits, so `F-1000` was read as `F-100` and the next
    // allocation handed out a number already in use (`@@T-807`). What the allocator has to do is
    // read every number it finds as a number and keep the largest.
    const dir = workspace();
    t.teardown(() => rmSync(dir, {recursive: true, force: true}));
    mkdirSync(join(dir, '.github', 'memory'), {recursive: true});
    writeFileSync(
        join(dir, '.github', 'memory', 'friction.md'),
        [
            '# Frictions',
            '',
            '## Open',
            '',
            '### F-999 — nine hundred and ninety-nine',
            '',
            '> _2026-01-01 · cross-cutting · open_',
            '',
            'Body.',
            '',
            '### F-1000 — one thousand',
            '',
            '> _2026-01-01 · cross-cutting · open_',
            '',
            'Body.',
            '',
            '## Retired',
            '',
            '- F-1002 — superseded by F-090 (2026-08-01)',
            '',
        ].join('\n'),
    );
    t.equal(highestId(dir, 'friction'), 1002, 'the largest is numeric, not the first match');
    t.equal(nextId(dir, 'friction'), 'F-1003', 'and a retired number stays allocated');
    t.end();
});

test('addManualItems puts the items in `## Manual`, above the entries', async t => {
    const doc = docFrom('', 'todo');
    doc.lines = skeleton('todo', 'root');
    insertEntry(
        doc,
        'Open',
        entryLines(
            'T-001',
            'a thing',
            {date: '2026-01-01', area: 'cross-cutting', status: 'open'},
            [],
        ),
    );

    addManualItems(doc, ['first item', 'second item']);
    writeDoc(doc);
    const text = readFileSync(doc.path, 'utf8');

    const manual = text.indexOf('## Manual');
    const first = text.indexOf('- [ ] first item');
    const second = text.indexOf('- [ ] second item');
    const open = text.indexOf('## Open');
    const index = text.indexOf('<!-- /memory:index -->');
    t.ok(index > 0 && manual > index, 'the manual section sits below the index');
    t.ok(first > manual && second > first, 'items follow their heading, in order');
    t.ok(open > second, 'and before the entries');
    t.match(text, /<!\-\- memory:index \-\->/, 'the index block is still intact');
    t.end();
});

test('addManualItems appends and survives a second call', async t => {
    const doc = docFrom('', 'todo');
    doc.lines = skeleton('todo', 'root');
    addManualItems(doc, ['one']);
    addManualItems(doc, ['two']);
    writeDoc(doc);

    const structure = parseDoc(readFileSync(doc.path, 'utf8').split('\n'));
    const manual = structure.sections.find(section => section.heading === 'Manual');
    t.ok(manual, 'section present');
    t.same(
        manual?.other.filter(line => line.startsWith('- [ ]')),
        ['- [ ] one', '- [ ] two'],
        'both items, in order, nothing lost',
    );
    t.end();
});

test('applyEntries groups a batch by file and numbers it in author order', async t => {
    const dir = workspace();
    t.teardown(() => rmSync(dir, {recursive: true, force: true}));

    const applied = await applyEntries(dir, 'friction', [
        {
            title: 'root one',
            body: 'First.',
            area: 'cross-cutting',
            status: 'open',
            date: '2026-09-15',
        },
        {
            title: 'package one',
            body: 'Second.',
            area: 'core/x',
            status: 'resolved',
            date: '2026-09-15',
        },
        {title: 'root two', body: 'Third.', area: 'ci', status: 'open', date: '2026-09-15'},
    ]);

    t.equal(applied.length, 3, 'all three written');
    t.same(
        applied.map(entry => entry.id),
        ['F-001', 'F-002', 'F-003'],
        'ids in author order',
    );
    t.equal(applied[1]?.path, applied[0]?.path, 'both root areas share one file');
    t.not(applied[2]?.path, applied[0]?.path, 'the package entry has its own');

    const root = parseDoc(splitLines(readFileSync(applied[0]!.path, 'utf8')));
    t.equal(root.entries.length, 2, 'and the root file kept both of its entries');
    t.same(
        root.entries.map(entry => entry.title),
        ['root one', 'root two'],
        'in order',
    );

    const more = await applyEntries(dir, 'friction', [
        {title: 'next', body: '', area: 'core/x', status: 'open', date: '2026-09-15'},
    ]);
    t.equal(more[0]?.id, 'F-004', 'a second batch continues the numbering');
    t.end();
});

test('applyEntries writes the manual list to the root document only', async t => {
    const dir = workspace();
    t.teardown(() => rmSync(dir, {recursive: true, force: true}));

    await applyEntries(
        dir,
        'todo',
        [{title: 'a deferred thing', body: '', area: 'core/x', status: 'open', date: '2026-09-15'}],
        ['the user asked for this'],
    );

    const root = parseDoc(splitLines(readFileSync(join(dir, '.github/memory/todo.md'), 'utf8')));
    const manual = root.sections.find(section => section.heading === 'Manual');
    t.same(
        manual?.other.filter(line => line.startsWith('- [ ]')),
        ['- [ ] the user asked for this'],
        'root',
    );
    t.notMatch(
        readFileSync(join(dir, 'core/x/.github/memory/todo.md'), 'utf8'),
        /the user asked for this/,
        'not the package file',
    );

    const manualOnly = await applyEntries(dir, 'todo', [], ['a second item']);
    t.equal(manualOnly.length, 0, 'a manual-only batch writes no entries');
    const after = readFileSync(join(dir, '.github/memory/todo.md'), 'utf8');
    t.match(after, /- \[ \] a second item/, 'but still writes the item');
    t.end();
});
