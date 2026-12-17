/**
 * Unit tests for the three-way semantic merge (`memoryMerge.ts`).
 */

import {test} from 'tap';

import {entryLines} from './memoryEdit.ts';
import {mergeMemoryFile} from './memoryMerge.ts';
import {splitLines} from './memoryParse.ts';

const merge = (base: string, ours: string, theirs: string) =>
    mergeMemoryFile(splitLines(base), splitLines(ours), splitLines(theirs));

function todoDoc(sections: Record<string, string[][]>): string {
    const lines = ['# Todo', '', '## Open', ''];
    for (const [heading, blocks] of Object.entries(sections)) {
        if (lines[lines.length - 1] !== '') lines.push('');
        if (heading !== 'Open') {
            lines.push(`## ${heading}`, '');
        }
        for (const block of blocks) {
            lines.push(...block, '');
        }
    }
    return lines.join('\n');
}

function todoEntry(id: string, title: string, status = 'open', body = 'Body.'): string[] {
    return entryLines(id, title, {date: '2026-01-01', area: 'cross-cutting', status}, [body]);
}

test('independent additions to the same file both survive', async t => {
    const base = todoDoc({Open: []});
    const ours = todoDoc({Open: [todoEntry('T-001', 'ours')]});
    const theirs = todoDoc({Open: [todoEntry('T-002', 'theirs')]});
    const result = merge(base, ours, theirs);
    const text = result.lines.join('\n');
    t.same(result.conflicts, [], 'no conflicts');
    t.match(text, /### T-001 — ours/, 'ours kept');
    t.match(text, /### T-002 — theirs/, 'theirs kept');
    t.ok(text.indexOf('T-001') < text.indexOf('T-002'), 'canonical numeric order');
    t.end();
});

test('identical addition on both sides appears once', async t => {
    const base = todoDoc({Open: []});
    const side = todoDoc({Open: [todoEntry('T-001', 'same')]});
    const result = merge(base, side, side);
    t.same(result.conflicts, [], 'no conflict');
    t.equal(result.lines.join('\n').match(/### T-001/g)?.length, 1, 'kept once');
    t.end();
});

test('one branch closes an entry while another adds a different entry', async t => {
    const base = todoDoc({Open: [todoEntry('T-001', 'first')]});
    const ours = todoDoc({
        Open: [todoEntry('T-001', 'first')],
        Done: [todoEntry('T-001', 'first', 'done')],
    });
    const theirs = todoDoc({Open: [todoEntry('T-001', 'first'), todoEntry('T-002', 'second')]});
    const result = merge(base, ours, theirs);
    const text = result.lines.join('\n');
    t.same(result.conflicts, [], 'no conflicts');
    t.match(text, /## Open[\s\S]*### T-002 — second/, 'new entry in Open');
    t.match(text, /## Done[\s\S]*### T-001 — first/, 'closed entry in Done');
    t.end();
});

test('divergent changes to one entry name the entry id and write conflict markers', async t => {
    const base = todoDoc({Open: [todoEntry('T-001', 'title', 'open', 'Original.')]});
    const ours = todoDoc({Open: [todoEntry('T-001', 'title', 'open', 'Ours.')]});
    const theirs = todoDoc({Open: [todoEntry('T-001', 'title', 'open', 'Theirs.')]});
    const result = merge(base, ours, theirs);
    t.equal(result.conflicts.length, 1, 'one conflict');
    t.match(result.conflicts[0]!, /T-001/, 'names the entry id');
    t.same(result.conflictIds, ['T-001'], 'conflict id list');
    const text = result.lines.join('\n');
    t.match(text, /<<<<<<< ours/, 'conflict opener');
    t.match(text, /=======/, 'separator');
    t.match(text, />>>>>>> theirs/, 'closer');
    t.end();
});

test('ledger lines merge by id and flag different fates for one id', async t => {
    const ledger = (lines: string[]) =>
        ['# Todo', '', '## Open', '', '## Retired', '', ...lines].join('\n');
    const base = ledger(['- T-001 — retired 2026-01-01 — old']);
    const ours = ledger([
        '- T-001 — retired 2026-01-01 — old',
        '- T-002 — retired 2026-01-02 — ours',
    ]);
    const theirs = ledger([
        '- T-001 — retired 2026-01-01 — old',
        '- T-003 — retired 2026-01-03 — theirs',
    ]);
    const result = merge(base, ours, theirs);
    t.same(result.conflicts, [], 'independent ledger additions combine');
    const text = result.lines.join('\n');
    t.match(text, /- T-002 —/, 'ours kept');
    t.match(text, /- T-003 —/, 'theirs kept');
    t.end();
});

test('manual items union independent additions and conflict on different edits', async t => {
    const manual = (items: string[]) =>
        ['# Todo', '', '## Manual', '', ...items.flatMap(item => [item, '']), '## Open', ''].join(
            '\n',
        );
    const base = manual(['- [ ] one']);
    const ours = manual(['- [ ] one', '- [ ] ours']);
    const theirs = manual(['- [ ] one', '- [ ] theirs']);
    const result = merge(base, ours, theirs);
    t.same(result.conflicts, [], 'independent manual additions');
    t.match(result.lines.join('\n'), /- \[ \] ours/, 'ours kept');
    t.match(result.lines.join('\n'), /- \[ \] theirs/, 'theirs kept');

    const editBase = manual(['- [ ] original']);
    const editOurs = manual(['- [ ] ours edit']);
    const editTheirs = manual(['- [ ] theirs edit']);
    const conflict = merge(editBase, editOurs, editTheirs);
    t.equal(conflict.conflicts.length, 1, 'different edits conflict');
    t.match(conflict.conflicts[0]!, /manual item/, 'names the manual item');
    t.end();
});

test('unparsed section content falls back to a textual conflict rather than being dropped', async t => {
    const doc = (paragraph: string) =>
        [
            '# Todo',
            '',
            '## Open',
            '',
            '### T-001 — a task',
            '',
            '> _2026-01-01 · cross-cutting · open_',
            '',
            'Body.',
            '',
            'Unparsed paragraph',
            paragraph,
            '',
        ].join('\n');
    const base = doc('original');
    const ours = doc('ours');
    const theirs = doc('theirs');
    const result = merge(base, ours, theirs);
    t.ok(result.conflicts.length > 0, 'textual conflict reported');
    const text = result.lines.join('\n');
    t.match(text, /<<<<<<< ours/, 'ours side marked');
    t.match(text, /theirs/, 'theirs side marked');
    t.end();
});

test('merged output strips a legacy generated index block', async t => {
    const withIndex = `# Todo

<!-- memory:index -->
open (1)
<!-- /memory:index -->

## Open

${todoEntry('T-001', 'a task').join('\n')}
`;
    const result = merge(withIndex, withIndex, withIndex);
    t.equal(result.lines.join('\n').includes('memory:index'), false, 'index stripped');
    t.end();
});
