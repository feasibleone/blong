/**
 * Tests for `blong-dev memory group` and the multi-kind/budgeted search forms.
 *
 * memory-refs: ignore — fixtures name ids that exist only in the throwaway repository.
 */

import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'tap';

import type {IHindsightDocument} from '../memory/hindsight/hindsightDocument.ts';
import {setHindsightStoreFactory} from '../memory/hindsight/hindsightRuntime.ts';
import type {
    IHindsightHit,
    IHindsightObservation,
    IHindsightObservationScope,
    IHindsightStore,
    IRecallOptions,
} from '../memory/hindsight/hindsightStore.ts';
import {setMemoryCounter} from '../memory/memoryCounter.ts';
import {memory} from './memory.ts';

function installFakeCounter(): void {
    const marks = new Map<string, number>();
    setMemoryCounter(async args => {
        const payload = JSON.parse(args[1] ?? '{}') as {counterName?: string; atLeast?: number};
        const name = String(payload.counterName);
        const base = Math.max(marks.get(name) ?? 0, payload.atLeast ?? 0);
        marks.set(name, base + 1);
        return {first: base + 1, last: base + 1};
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
    const dir = mkdtempSync(join(tmpdir(), 'blong-memory-group-'));
    mkdirSync(join(dir, 'core/x'), {recursive: true});
    writeFileSync(
        join(dir, 'rush.json'),
        JSON.stringify({projects: [{packageName: '@feasibleone/x', projectFolder: 'core/x'}]}),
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

interface ICalls {
    recalled: Array<{query: string; options: IRecallOptions | undefined}>;
    scopes: number;
}

function fakeStore(
    calls: ICalls,
    behaviour: {
        hits?: IHindsightHit[];
        scopes?: IHindsightObservationScope[];
        observations?: IHindsightObservation[];
    } = {},
): IHindsightStore {
    return {
        url: 'http://hindsight.test:8888',
        bank: 'blong',
        retain: async (_documents: readonly IHindsightDocument[]) => ({ok: true}),
        recall: async (query, options) => {
            calls.recalled.push({query, options});
            return {ok: true, hits: behaviour.hits ?? []};
        },
        list: async () => ({ok: true, documents: [], total: 0}),
        remove: async () => ({ok: true}),
        listObservationScopes: async () => {
            calls.scopes += 1;
            return {ok: true, scopes: behaviour.scopes ?? []};
        },
        listObservations: async () => ({ok: true, observations: behaviour.observations ?? []}),
    };
}

const hit = (id: string, kind: string): IHindsightHit => ({
    text: `entry ${id}`,
    score: 0.9,
    similarity: 0.8,
    documentId: id,
    tags: ['memory', `id:${id}`, `kind:${kind}`, 'status:open'],
    context: null,
    type: null,
});

test('search combines multiple kinds and statuses with OR groups and a budget', async t => {
    const calls: ICalls = {recalled: [], scopes: 0};
    const repo = tempRepo();
    t.teardown(repo.restore);
    setHindsightStoreFactory(() => fakeStore(calls));
    t.teardown(() => setHindsightStoreFactory(null));

    const result = await capture(() =>
        memory([
            'search',
            'open work',
            '--kind',
            'todo',
            '--kind',
            'friction',
            '--status',
            'open,planned',
            '--max-tokens',
            '1500',
            '--no-record',
        ]),
    );
    t.equal(result.code, undefined, result.err);
    const options = calls.recalled[0]?.options;
    t.same(
        options?.tagGroups,
        [
            {tags: ['memory']},
            {or: [{tags: ['kind:todo']}, {tags: ['kind:friction']}]},
            {or: [{tags: ['status:open']}, {tags: ['status:planned']}]},
        ],
        'kinds and statuses become OR tag groups',
    );
    t.equal(options?.maxTokens, 1500, '--max-tokens reaches the store');
    t.end();
});

test('group with a query returns related entries from budgeted recall without recording an FAQ', async t => {
    const calls: ICalls = {recalled: [], scopes: 0};
    const repo = tempRepo();
    t.teardown(repo.restore);
    setHindsightStoreFactory(() =>
        fakeStore(calls, {hits: [hit('T-001', 'todo'), hit('F-001', 'friction')]}),
    );
    t.teardown(() => setHindsightStoreFactory(null));

    await capture(() =>
        memory(['add', 'todo', '--title', 'First open task', '--area', 'core/x', '--no-plan']),
    );
    await capture(() =>
        memory(['add', 'friction', '--title', 'A friction', '--area', 'core/x', '--no-plan']),
    );
    calls.recalled.length = 0;

    const result = await capture(() => memory(['group', 'shared cause', '--json']));
    t.equal(result.code, undefined, result.err);
    t.equal(calls.recalled.length, 1, 'one budgeted recall, and no question recording');
    t.same(
        calls.recalled[0]?.options?.tagGroups,
        [
            {tags: ['memory']},
            {or: [{tags: ['kind:todo']}, {tags: ['kind:friction']}]},
            {tags: ['status:open']},
        ],
        'defaults to open todo and friction',
    );
    const parsed = JSON.parse(result.out) as {
        groups: Array<{query: string; entries: Array<{id: string; title: string; status: string}>}>;
    };
    t.same(
        parsed.groups[0]?.entries.map(entry => [entry.id, entry.title, entry.status]),
        [
            ['T-001', 'First open task', 'open'],
            ['F-001', 'A friction', 'open'],
        ],
    );
    t.equal(
        existsSync(join(repo.dir, '.github/memory/faq.md')),
        false,
        'grouping creates no FAQ entry',
    );
    t.end();
});

test('group reads observation themes and their supporting entries', async t => {
    const calls: ICalls = {recalled: [], scopes: 0};
    const repo = tempRepo();
    t.teardown(repo.restore);
    setHindsightStoreFactory(() =>
        fakeStore(calls, {
            scopes: [{tags: ['memory', 'work:open'], count: 1}],
            observations: [
                {
                    id: 'obs-1',
                    text: 'Both entries share the cache problem',
                    tags: ['memory', 'work:open'],
                    entryIds: ['T-001', 'F-001'],
                },
            ],
        }),
    );
    t.teardown(() => setHindsightStoreFactory(null));

    await capture(() =>
        memory(['add', 'todo', '--title', 'First open task', '--area', 'core/x', '--no-plan']),
    );
    await capture(() =>
        memory(['add', 'friction', '--title', 'A friction', '--area', 'core/x', '--no-plan']),
    );

    const result = await capture(() => memory(['group', '--from-observations']));
    t.equal(result.code, undefined, result.err);
    t.match(result.out, /# group 1: Both entries share the cache problem/);
    t.match(result.out, /# {3}T-001 open — First open task/);
    t.match(result.out, /# {3}F-001 open — A friction/);
    t.equal(calls.scopes, 1, 'the observation scopes were read');

    const json = await capture(() => memory(['group', '--from-observations', '--json']));
    const parsed = JSON.parse(json.out) as {
        groups: Array<{theme: string; entries: Array<{id: string}>}>;
    };
    t.equal(parsed.groups[0]?.theme, 'Both entries share the cache problem');
    t.same(parsed.groups[0]?.entries.map(entry => entry.id), ['T-001', 'F-001']);
    t.end();
});

test('group falls back to the query form when the bank has no observations', async t => {
    const calls: ICalls = {recalled: [], scopes: 0};
    const repo = tempRepo();
    t.teardown(repo.restore);
    setHindsightStoreFactory(() => fakeStore(calls, {scopes: []}));
    t.teardown(() => setHindsightStoreFactory(null));

    const result = await capture(() => memory(['group']));
    t.equal(result.code, undefined, result.err);
    t.match(result.out, /the bank holds no observations/);
    t.match(result.out, /memory group "<query>"/);

    const json = await capture(() => memory(['group', '--json']));
    const parsed = JSON.parse(json.out) as {groups: unknown[]; fallback: string};
    t.same(parsed.groups, []);
    t.match(parsed.fallback, /no observations/);
    t.end();
});

test('group validates size and accepts seed ids as a query', async t => {
    const calls: ICalls = {recalled: [], scopes: 0};
    const repo = tempRepo();
    t.teardown(repo.restore);
    setHindsightStoreFactory(() => fakeStore(calls, {hits: [hit('T-001', 'todo')]}));
    t.teardown(() => setHindsightStoreFactory(null));

    await capture(() =>
        memory(['add', 'todo', '--title', 'Seeded task', '--area', 'core/x', '--no-plan']),
    );
    const tooSmall = await capture(() => memory(['group', '--size', '5']));
    t.equal(tooSmall.code, 1, '--size outside 10-20 fails');
    t.match(tooSmall.err, /between 10 and 20/);

    const seeded = await capture(() => memory(['group', 'T-001']));
    t.equal(seeded.code, undefined, seeded.err);
    t.equal(calls.recalled[0]?.query, 'Seeded task', 'seed ids become a query from titles');
    t.end();
});
