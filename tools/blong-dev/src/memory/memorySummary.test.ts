/**
 * Unit tests for the derived summary and list views (`memorySummary.ts`).
 */

import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {test} from 'tap';

import {parseDoc, splitLines} from './memoryParse.ts';
import {
    aggregateSummaryLines,
    buildIndexLines,
    memoryScopeCounts,
    summaryLines,
    summaryRows,
} from './memorySummary.ts';
import type {MemoryKind} from './memoryTypes.ts';

const FIXTURE = `# Todo — core/x

## Open

### T-002 — second open

> _2026-01-01 · core/x · open_

Body.

### T-001 — first open

> _2026-01-01 · core/x · open_

Body.

### T-009 — no meta

Prose without a meta line.

## Done

### T-003 — finished

> _2026-01-02 · core/x · done_

Body.
`;

test('summaryRows groups entries by status and surfaces unparsed entries', async t => {
    const structure = parseDoc(splitLines(FIXTURE));
    const rows = summaryRows('todo', structure.entries);
    t.same(
        rows.map(row => [row.status, row.count]),
        [
            ['open', 2],
            ['done', 1],
            ['unparsed', 1],
        ],
        'rows match the entries',
    );
    t.same(
        summaryLines('todo', structure.entries),
        ['open (2)', 'done (1)', 'unparsed (1) — no valid meta line, see `check`'],
        'status rows are derived, not stored',
    );
    t.end();
});

test('buildIndexLines prints grouped bullets matching the entries', async t => {
    const structure = parseDoc(splitLines(FIXTURE));
    const lines = buildIndexLines('todo', structure.entries);
    const text = lines.join('\n');
    t.match(text, /open \(2\)/, 'open total');
    t.match(text, /- `T-002` · core\/x — second open/, 'first open bullet');
    t.match(text, /- `T-001` · core\/x — first open/, 'second open bullet');
    t.match(text, /done \(1\)/, 'done total');
    t.match(text, /- `T-003` · core\/x — finished/, 'done bullet');
    t.match(text, /unparsed \(1\)/, 'unparsed group');
    t.equal(
        lines.some(line => line.includes('memory:index')),
        false,
        'no generated markers',
    );
    t.end();
});

test('aggregateSummaryLines combines several kinds', async t => {
    const a = parseDoc(splitLines(FIXTURE)).entries;
    const b = parseDoc(
        splitLines(
            '# Frictions\n\n## Open\n\n### F-001 — one\n\n> _2026-01-01 · cross-cutting · open_\n',
        ),
    ).entries;
    t.same(
        aggregateSummaryLines([
            {kind: 'todo', entries: a},
            {kind: 'friction', entries: b},
        ]),
        ['open (3)', 'done (1)', 'unparsed (1) — no valid meta line, see `check`'],
        'totals across kinds',
    );
    t.end();
});

test('manual items are counted only for todo', async t => {
    const structure = parseDoc(
        splitLines(
            '# Todo\n\n## Manual\n\n- [ ] mine\n- [ ] also mine\n\n## Open\n\n### T-001 — t\n\n> _2026-01-01 · cross-cutting · open_\n',
        ),
    );
    const lines = buildIndexLines('todo', structure.entries, 2);
    t.match(lines.join('\n'), /manual \(2\)/, 'manual count appears');
    t.end();
});

test('memoryScopeCounts counts entries per scope and kind', async t => {
    const root = mkdtempSync(join(tmpdir(), 'blong-memory-counts-'));
    try {
        mkdirSync(join(root, '.github/memory'), {recursive: true});
        writeFileSync(join(root, '.github/memory/todo.md'), FIXTURE);
        writeFileSync(join(root, '.github/memory/friction.md'), '');
        mkdirSync(join(root, 'core/x/.github/memory'), {recursive: true});
        writeFileSync(
            join(root, 'core/x/.github/memory/decision.md'),
            [
                '# Decisions — core/x',
                '',
                '## Active',
                '',
                '### D-001 — one',
                '',
                '> _2026-01-01 · core/x · active_',
                '',
                'Body.',
                '',
            ].join('\n'),
        );

        const counts = memoryScopeCounts(root);
        t.same(
            counts['root']?.todo,
            {status: {open: 2, done: 1, unparsed: 1}, total: 4},
            'root scope counts statuses and total entries, unparsed included',
        );
        t.same(
            counts['root']?.friction,
            {status: {}, total: 0},
            'an empty file contributes no status counts',
        );
        t.same(
            counts['core/x']?.decision,
            {status: {active: 1}, total: 1},
            'a package scope is keyed by its project folder',
        );
        t.equal(counts['root']?.decision, undefined, 'a kind with no file is absent');
    } finally {
        rmSync(root, {recursive: true, force: true});
    }
    t.end();
});
