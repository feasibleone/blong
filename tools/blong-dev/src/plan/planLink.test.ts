// memory-refs: ignore — the plans below are written by the test itself, and the task ids in them
// (`T-101`, `T-102`, …) name a plan file that exists only inside this run.
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';

import {planTaskSites, setPlanTaskChecked} from './planLink.ts';

/**
 * The tick a memory close leaves on the plan (`@@F-891`).
 *
 * The plan is written by tooling and read by two readers — this one, which flips the box, and
 * `plan status`, which counts the boxes from the parsed document. They have to agree on what a task
 * *is*: a link is long enough that a formatter wrapped one onto a second line, and a ticker that read
 * a single line found no task to tick while the board counted it.
 */
const plan = (taskLines: string[]): string =>
    [
        '---',
        'slug: probe',
        'title: probe — a plan to tick',
        'status: approved',
        'created: 2026-01-01',
        '---',
        '',
        '# probe',
        '',
        '<!-- prettier-ignore -->',
        ...taskLines,
        '',
    ].join('\n');

const withPlan = (text: string): {root: string; file: string} => {
    const root = mkdtempSync(join(tmpdir(), 'planlink-'));
    const dir = join(root, 'plans', 'probe');
    mkdirSync(dir, {recursive: true});
    const file = join(dir, 'plan.md');
    writeFileSync(file, text, 'utf8');
    return {root, file};
};

test('a task is ticked on the line its bullet opens, whatever wrapped', () => {
    const {root, file} = withPlan(
        plan([
            '- [ ] [@@T-101 A task whose link wrapped at the anchor](../../pkg/.github/memory/todo.md#t-101--a-task-whose-link-wrapped-at-the-',
            'anchor)',
            '- [ ] [@@T-102 A task on one line](../../pkg/.github/memory/todo.md#t-102)',
        ]),
    );
    const {changed, seen} = setPlanTaskChecked(root, 'T-101', true);
    assert.equal(seen.length, 1, 'the wrapped task is one task');
    assert.equal(changed.length, 1, 'and it is the one that changed');
    const lines = readFileSync(file, 'utf8').split('\n');
    assert.ok(
        lines.some(line => line.startsWith('- [x] [@@T-101')),
        'the box beside the bullet is the one that flipped',
    );
    assert.ok(
        lines.some(line => line === 'anchor)'),
        'and the wrapped rest of the link is untouched',
    );
    assert.ok(
        lines.some(line => line.startsWith('- [ ] [@@T-102')),
        'while the other task keeps its own state',
    );
});

test('ticking twice is not a change the second time', () => {
    const {root, file} = withPlan(
        plan(['- [ ] [@@T-201 One task](../../pkg/.github/memory/todo.md#t-201)']),
    );
    setPlanTaskChecked(root, 'T-201', true);
    const once = readFileSync(file, 'utf8');
    const second = setPlanTaskChecked(root, 'T-201', true);
    assert.equal(second.changed.length, 0, 'the box is already ticked');
    assert.equal(readFileSync(file, 'utf8'), once, 'and the file is not rewritten');
});

test('the sites a plan names are read through the parser', () => {
    const {root, file} = withPlan(
        plan([
            '- [ ] [@@T-301 A wrapped one](../../pkg/.github/memory/todo.md#t-301--a-',
            'wrapped-one)',
        ]),
    );
    const sites = planTaskSites(root, 'T-301');
    assert.equal(sites.length, 1, 'one site for the wrapped task');
    assert.equal(sites[0]?.checked, false, 'with the state the box holds');
    // The line is the bullet's, not a count this test could get wrong: that is what a reader opens.
    assert.match(
        readFileSync(file, 'utf8').split('\n')[sites[0]!.line - 1] ?? '',
        /^- \[ \] \[@@T-301/,
    );
});

test('a plan the parser refuses is still ticked where the line carries the id', () => {
    // No front matter: `readPlan` throws and the fallback reads the bullet.
    const {root, file} = withPlan(
        [
            '# probe',
            '',
            '- [ ] [@@T-401 A plain one](../../pkg/.github/memory/todo.md#t-401)',
            '',
        ].join('\n'),
    );
    const {changed} = setPlanTaskChecked(root, 'T-401', true);
    assert.equal(changed.length, 1, 'the fallback found the task');
    assert.match(readFileSync(file, 'utf8'), /- \[x\] \[@@T-401/);
});

