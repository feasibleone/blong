/**
 * Tests for the rationale (`R-`) kind: its skeleton, dated state transitions, checks, merge and
 * import inference, summary counts and reference resolution.
 */

import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'tap';

import {memory} from '../commands/memory.ts';
import {setHindsightStoreFactory} from './hindsight/hindsightRuntime.ts';
import {checkDoc, type ICheckContext} from './memoryCheck.ts';
import {entryLines} from './memoryEdit.ts';
import {parseImport} from './memoryImport.ts';
import {mergeMemoryFile} from './memoryMerge.ts';
import {parseDoc, splitLines} from './memoryParse.ts';
import {buildReferenceIndex, resolveReference} from './memoryReference.ts';
import {memoryScopeCounts, summaryRows} from './memorySummary.ts';
import {setMemoryCounter} from './memoryCounter.ts';
import {computeEntryDigest} from './memoryDigest.ts';
import {parseMeta, renderMeta} from './memoryParse.ts';
import type {IMemoryDoc, MemoryKind} from './memoryTypes.ts';

function installFakeCounter(): void {
    setMemoryCounter(async args => {
        const payload = JSON.parse(args[1] ?? '{}') as {counterName?: string};
        const count = 1;
        const base = payload.counterName === 'core.memory.rationale' ? 0 : 0;
        const first = base + 1;
        return {first, last: first + count - 1};
    });
}

interface ICaptured {
    out: string;
    err: string;
    code: number | undefined;
}

async function capture(run: () => Promise<void>): Promise<ICaptured> {
    const out: string[] = [];
    const err: string[] = [];
    const originalOut = process.stdout.write;
    const originalErr = process.stderr.write;
    const previousCode = process.exitCode;
    process.exitCode = undefined;
    process.stdout.write = ((chunk: unknown): boolean => {
        out.push(String(chunk));
        return true;
    }) as typeof process.stdout.write;
    process.stderr.write = ((chunk: unknown): boolean => {
        err.push(String(chunk));
        return true;
    }) as typeof process.stderr.write;
    try {
        await run();
        return {out: out.join(''), err: err.join(''), code: process.exitCode};
    } finally {
        process.stdout.write = originalOut;
        process.stderr.write = originalErr;
        process.exitCode = previousCode;
    }
}

function tempRepo(): {dir: string; restore: () => void} {
    installFakeCounter();
    const dir = mkdtempSync(join(tmpdir(), 'blong-rationale-'));
    mkdirSync(join(dir, 'core/x'), {recursive: true});
    writeFileSync(
        join(dir, 'rush.json'),
        JSON.stringify({
            projects: [{packageName: '@feasibleone/blong-x', projectFolder: 'core/x'}],
        }),
    );
    const previous = process.cwd();
    process.chdir(dir);
    return {
        dir,
        restore: () => {
            process.chdir(previous);
            rmSync(dir, {recursive: true, force: true});
        },
    };
}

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

function docFrom(text: string): IMemoryDoc {
    const doc: IMemoryDoc = {
        path: 'core/x/.github/memory/rationale.md',
        kind: 'rationale' as MemoryKind,
        scope: 'core/x',
        lines: splitLines(text),
    };
    signInPlace(doc);
    return doc;
}

const CONTEXT: ICheckContext = {ids: new Map(), packages: new Set(['core/x'])};

test('a rationale entry is added as planned and closes and reopens with dated states', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo();
    t.teardown(repo.restore);

    const added = await capture(() =>
        memory([
            'add',
            'rationale',
            '--title',
            'A design rationale',
            '--area',
            'core/x',
            '--body',
            '**The problem.** Something was wrong.',
            '--no-plan',
        ]),
    );
    t.equal(added.code, undefined, added.err);
    t.match(added.out, /# R-001 planned · core\/x/, 'R-001 allocated and planned');
    const file = join(repo.dir, 'core/x/.github/memory/rationale.md');
    const planned = readFileSync(file, 'utf8');
    t.match(planned, /^# Rationale — core\/x$/m, 'the skeleton names the kind and scope');
    t.match(planned, /^## Planned$/m, 'planned section');
    t.match(planned, /^## Implemented$/m, 'implemented section');
    t.match(planned, /### R-001 — A design rationale/);
    t.match(planned, /> _\d{4}-\d{2}-\d{2} · core\/x · planned/);

    const closed = await capture(() => memory(['close', 'R-001', '--no-plan']));
    t.equal(closed.code, undefined, closed.err);
    t.match(closed.out, /# R-001 implemented/);
    const implemented = readFileSync(file, 'utf8');
    t.match(implemented, /\n## Implemented\n\n### R-001/);
    t.match(implemented, /Implemented: \d{4}-\d{2}-\d{2}/, 'dated implemented line');
    t.match(implemented, /· implemented/, 'status moved');

    const reopened = await capture(() => memory(['reopen', 'R-001']));
    t.equal(reopened.code, undefined, reopened.err);
    t.match(reopened.out, /# R-001 planned/);
    const back = readFileSync(file, 'utf8');
    t.notMatch(back, /Implemented:/, 'the date line is removed on reopen');
    t.match(back, /\n## Planned\n\n### R-001/);

    const edited = await capture(() => memory(['edit', 'R-001', '--status', 'implemented']));
    t.equal(edited.code, undefined, edited.err);
    t.match(readFileSync(file, 'utf8'), /Implemented: \d{4}-\d{2}-\d{2}/);
    t.end();
});

test('memory check enforces the implemented date line rules', async t => {
    const base = (status: string, body: string) => `# Rationale — core/x

## ${status === 'implemented' ? 'Implemented' : 'Planned'}

### R-001 — A rationale

> _2026-01-10 · core/x · ${status}_

${body}
`;
    const messages = (doc: IMemoryDoc): string[] =>
        checkDoc(doc, CONTEXT).map(problem => problem.message);

    t.same(
        messages(docFrom(base('planned', '**The problem.** Planned.'))),
        [],
        'a planned rationale is clean',
    );
    t.ok(
        messages(docFrom(base('planned', 'Implemented: 2026-01-11\n\nBody.'))).some(message =>
            message.includes('planned rationale'),
        ),
        'a date line on a planned rationale is refused',
    );
    t.ok(
        messages(docFrom(base('implemented', '**The problem.** No date.'))).some(message =>
            message.includes('needs an `Implemented: YYYY-MM-DD` line'),
        ),
        'a missing date line is reported',
    );
    t.ok(
        messages(docFrom(base('implemented', 'Implemented: soon\n\nBody.'))).some(message =>
            message.includes('malformed implemented date'),
        ),
        'a malformed date is reported',
    );
    t.ok(
        messages(
            docFrom(base('implemented', 'Implemented: 2025-12-01\n\nBody.')),
        ).some(message => message.includes('before the planned date')),
        'a date before the meta date is reported',
    );
    const cleanImplemented = docFrom(base('implemented', 'Implemented: 2026-01-11\n\nBody.'));
    t.same(messages(cleanImplemented), [], 'a correctly dated implemented rationale is clean');
    t.end();
});

test('merge and import infer the rationale kind and its statuses', async t => {
    const doc = (sections: Record<string, string[][]>) =>
        [
            '# Rationale — core/x',
            '',
            ...Object.entries(sections).flatMap(([h, lines]) => [`## ${h}`, '', ...lines.flat(), '']),
        ] as string[];
    const entry = (status: string, body: string) =>
        entryLines('R-001', 'A rationale', {date: '2026-01-01', area: 'core/x', status}, [body]);
    const base = doc({Planned: [entry('planned', 'Original.')]});
    const ours = doc({Planned: [entry('planned', 'Original.')], Implemented: []});
    const theirs = doc({Planned: [entry('planned', 'Original.')]});
    const merged = mergeMemoryFile(base, ours, theirs);
    t.same(merged.conflicts, [], 'rationale merge has no conflicts');
    t.equal(merged.lines.join('\n').includes('### R-001'), true, 'the entry survives');

    const plan = parseImport(
        'batch.json',
        JSON.stringify({
            kind: 'rationale',
            entries: [
                {title: 'Planned one', body: 'Body.', area: 'core/x', status: 'planned'},
                {title: 'Implemented one', body: 'Implemented: 2026-01-02\n\nBody.', area: 'core/x', status: 'implemented'},
            ],
        }),
        {today: '2026-01-03', source: 'batch.json'},
    );
    t.equal(plan.problems.length, 0, 'rationale import is valid');
    t.equal(plan.kind, 'rationale');
    t.equal(plan.entries[0]?.status, 'planned');
    t.equal(plan.entries[1]?.status, 'implemented');
    const bad = parseImport(
        'bad.json',
        JSON.stringify({kind: 'rationale', entries: [{title: 'x', body: '', status: 'open'}]}),
        {today: '2026-01-03', source: 'bad.json'},
    );
    t.match(bad.problems.join(), /not one of planned, implemented/);
    t.end();
});

test('summary counts and @@R references resolve', async t => {
    const repo = tempRepo();
    t.teardown(repo.restore);
    const file = join(repo.dir, 'core/x/.github/memory/rationale.md');
    const dir = join(repo.dir, 'core/x/.github/memory');
    mkdirSync(dir, {recursive: true});
    writeFileSync(
        file,
        `# Rationale — core/x

## Planned

### R-001 — Planned one

> _2026-01-01 · core/x · planned_

Body.

## Implemented

### R-002 — Implemented one

> _2026-01-01 · core/x · implemented_

Implemented: 2026-01-02

Body.
`,
    );
    const counts = memoryScopeCounts(repo.dir);
    t.same(counts['core/x']?.rationale, {status: {planned: 1, implemented: 1}, total: 2});

    const entries = parseDoc(splitLines(readFileSync(file, 'utf8'))).entries;
    t.same(
        summaryRows('rationale', entries).map(row => [row.status, row.count]),
        [
            ['planned', 1],
            ['implemented', 1],
        ],
    );

    const index = buildReferenceIndex(repo.dir);
    const resolved = resolveReference({kind: 'entry', id: 'R-001'}, index);
    t.equal(resolved.code, 'ok', '@@R-001 resolves');
    t.end();
});
