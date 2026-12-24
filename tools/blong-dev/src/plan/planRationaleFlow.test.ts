/**
 * End-to-end tests for the plan rationale flow: from-memory scaffolding, init creating the
 * rationale and primaryArea, release marking it implemented, ticket backfill, and the grouping
 * flow from memory to a draft plan.
 *
 * memory-refs: ignore — the entries below belong to throwaway repositories.
 */

import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'tap';

import {memory} from '../commands/memory.ts';
import {plan} from '../commands/plan.ts';
import type {IHindsightDocument} from '../memory/hindsight/hindsightDocument.ts';
import {setHindsightStoreFactory} from '../memory/hindsight/hindsightRuntime.ts';
import type {
    IHindsightHit,
    IHindsightObservationScope,
    IHindsightStore,
} from '../memory/hindsight/hindsightStore.ts';
import {setMemoryCounter} from '../memory/memoryCounter.ts';
import {parseDoc, readDoc} from '../memory/memoryParse.ts';
import {listMemoryFiles} from '../memory/memoryPaths.ts';
import {setTicketCall} from './planTicket.ts';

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
        marks.set(name, base + count);
        return {first: base + 1, last: base + count};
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

function tempRepo(projects = ['realm/blong-agent']): {dir: string; restore: () => void} {
    installFakeCounter();
    const dir = mkdtempSync(join(tmpdir(), 'blong-rationale-flow-'));
    for (const folder of projects) mkdirSync(join(dir, folder), {recursive: true});
    writeFileSync(
        join(dir, 'rush.json'),
        JSON.stringify({
            projects: projects.map(folder => ({packageName: `@feasibleone/${folder}`, projectFolder: folder})),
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

const read = (path: string): string => readFileSync(path, 'utf8');

const PLAN = `---
slug: demo
title: Demo plan
created: 2026-01-02
---

# Demo plan

## 1. Overview

**The problem.** The store is slow.

**What we are building.** A cached store.

**Done means.**

- It is fast.

## 3. Work breakdown

- [ ] Do the thing · area: realm/blong-agent
      The detail.
`;

function writePlan(dir: string, slug: string, text: string): string {
    const planDir = join(dir, 'plans', slug);
    mkdirSync(planDir, {recursive: true});
    const path = join(planDir, 'plan.md');
    writeFileSync(path, text);
    return path;
}

function rationaleEntries(dir: string): Array<{id: string; status: string; title: string}> {
    const found: Array<{id: string; status: string; title: string}> = [];
    for (const file of listMemoryFiles(dir)) {
        if (file.kind !== 'rationale') continue;
        for (const entry of parseDoc(readDoc(file.path, file.kind, file.scope).lines).entries) {
            found.push({id: entry.id, status: entry.meta?.status ?? '?', title: entry.title});
        }
    }
    return found;
}

test('plan init creates one rationale from the overview and is idempotent', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo();
    t.teardown(repo.restore);
    const file = writePlan(repo.dir, 'demo', PLAN);

    const first = await capture(() =>
        plan(['init', 'demo', '--no-issue', '--no-slack', '--no-claim']),
    );
    t.equal(first.code, undefined, `init succeeded: ${first.err}`);
    const text = read(file);
    t.match(text, /^primaryArea: realm\/blong-agent$/m, 'primaryArea is recorded');
    t.match(text, /\*\*Rationale\.\*\*\n\[@@R-001 Demo plan\]\(/);
    t.notMatch(text, /\*\*The problem\.\*\*/);
    t.notMatch(text, /\*\*What we are building\.\*\*/);

    const entries = rationaleEntries(repo.dir);
    t.same(entries, [{id: 'R-001', status: 'planned', title: 'Demo plan'}], 'one planned R-001');
    const rationaleFile = join(repo.dir, 'realm/blong-agent/.github/memory/rationale.md');
    const rationale = read(rationaleFile);
    t.match(rationale, /The store is slow\./);
    t.match(rationale, /A cached store\./);
    t.match(rationale, /Planned in `plans\/demo\/plan\.md`\./);
    t.match(rationale, /> _\d{4}-\d{2}-\d{2} · realm\/blong-agent · planned/);

    const checked = await capture(() => plan(['check', 'demo']));
    t.equal(checked.code, undefined, `the plan checks clean: ${checked.err}`);

    const second = await capture(() =>
        plan(['init', 'demo', '--no-issue', '--no-slack', '--no-claim']),
    );
    t.equal(second.code, undefined, `second init succeeded: ${second.err}`);
    t.same(rationaleEntries(repo.dir).length, 1, 'a second init creates no second entry');
    t.equal(read(file), text, 'the plan is unchanged on the second init');
    t.end();
});

test('plan init refuses a plan with only reserved areas', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo(['realm/blong-agent']);
    t.teardown(repo.restore);
    writePlan(
        repo.dir,
        'demo',
        `---
slug: demo
title: Docs plan
---

## 1. Overview

**The problem.** Something.

**What we are building.** Docs.

## 3. Work breakdown

- [ ] Write it · area: docs
`,
    );
    const result = await capture(() =>
        plan(['init', 'demo', '--no-issue', '--no-slack', '--no-claim', '--no-tasks', '--no-decisions']),
    );
    t.equal(result.code, 1, 'init fails without a package area');
    t.match(result.err, /no package area/);
    t.same(rationaleEntries(repo.dir), [], 'no rationale was written to the root');
    t.end();
});

test('plan release marks the rationale implemented with the release date', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo();
    t.teardown(repo.restore);
    const file = writePlan(repo.dir, 'demo', PLAN);

    await capture(() => plan(['init', 'demo', '--no-issue', '--no-slack', '--no-claim']));
    const closed = await capture(() => memory(['close', 'T-001']));
    t.equal(closed.code, undefined, closed.err);
    t.match(read(file), /\n- \[x\] \[@@T-001/, 'the task is ticked');

    const released = await capture(() =>
        plan(['release', 'demo', '--no-issue']),
    );
    t.equal(released.code, undefined, released.err);
    t.match(released.out, /rationale R-001 marked implemented/);
    const entries = rationaleEntries(repo.dir);
    t.equal(entries[0]?.status, 'implemented', 'the linked rationale is implemented');
    const rationaleFile = join(repo.dir, 'realm/blong-agent/.github/memory/rationale.md');
    t.match(read(rationaleFile), /^Implemented: \d{4}-\d{2}-\d{2}$/m);
    t.end();
});

test('plan from-memory scaffolds a check-clean draft and refuses an existing file', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo(['realm/blong-agent', 'core/x']);
    t.teardown(repo.restore);

    const addedTodo = await capture(() =>
        memory(['add', 'todo', '--title', 'Fix the thing', '--area', 'realm/blong-agent', '--no-plan']),
    );
    t.equal(addedTodo.code, undefined, addedTodo.err);
    const addedDone = await capture(() =>
        memory(['add', 'todo', '--title', 'Already done', '--area', 'realm/blong-agent', '--no-plan']),
    );
    t.equal(addedDone.code, undefined, addedDone.err);
    await capture(() => memory(['close', 'T-002', '--no-plan']));
    await capture(() =>
        memory(['add', 'decision', '--title', 'Use the cache', '--area', 'realm/blong-agent', '--no-plan']),
    );
    await capture(() =>
        memory(['add', 'friction', '--title', 'The cache got stale', '--area', 'core/x', '--no-plan']),
    );

    const created = await capture(() =>
        plan([
            'from-memory',
            'from-memory-demo',
            'T-001',
            'T-002',
            'D-001',
            'F-001',
            '--title',
            'From memory demo',
        ]),
    );
    t.equal(created.code, undefined, `from-memory succeeded: ${created.err}`);
    const file = join(repo.dir, 'plans/from-memory-demo/plan.md');
    const text = read(file);
    t.match(text, /^status: draft$/m);
    t.match(text, /^primaryArea: realm\/blong-agent$/m);
    t.match(text, /^- \[ \] \[@@T-001 Fix the thing\]\(/m);
    t.match(text, /^- \[x\] \[@@T-002 Already done\]\(/m);
    t.match(text, /^- \[@@D-001\]\([^)]*\) Use the cache · active$/m);
    t.match(text, /^- \[@@F-001\]\([^)]*\) The cache got stale · open$/m);

    const checked = await capture(() => plan(['check', 'from-memory-demo']));
    t.equal(checked.code, undefined, `the scaffolded plan checks clean: ${checked.err}`);

    const refused = await capture(() =>
        plan(['from-memory', 'from-memory-demo', 'T-001']),
    );
    t.equal(refused.code, 1, 'an existing file is refused without --force');
    t.match(refused.err, /already exists/);

    const unknown = await capture(() =>
        plan(['from-memory', 'other', 'T-999']),
    );
    t.equal(unknown.code, 1, 'unknown ids fail');
    t.match(unknown.err, /unknown memory id\(s\): T-999/);
    t.equal(existsSync(join(repo.dir, 'plans/other/plan.md')), false, 'nothing was written');
    t.end();
});

test('plan rationale --tickets backfills GitHub-mirrored plans and skips a second run', async t => {
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const repo = tempRepo(['realm/blong-agent']);
    t.teardown(repo.restore);
    await capture(() =>
        memory(['add', 'todo', '--title', 'Existing task', '--area', 'realm/blong-agent', '--no-plan']),
    );
    const localPath = writePlan(
        repo.dir,
        'backfilled',
        `---
slug: backfilled
title: Backfilled plan
status: approved
tracker: blong-ticket
ticketId: T1
created: 2026-01-05
---

# Backfilled plan

## 1. Overview

**The problem.** A problem from the ticket.

**What we are building.** The design from the ticket.

## 3. Work breakdown

- [ ] [@@T-001 Existing task](memory/todo.md) Existing task
`,
    );

    const edits: Array<Record<string, unknown>> = [];
    let ticketDescription = `## 1. Overview\n\n**The problem.** A problem from the ticket, see @@T-001.\n\n**What we are building.** The design from the ticket.\n\n**Done means.**\n\n- Works.\n`;
    setTicketCall(async args => {
        const method = args[0];
        const payload = JSON.parse(args[1]!) as Record<string, unknown>;
        if (method === 'ticket.ticket.find') {
            return [
                {
                    ticketId: 'T1',
                    ticketTitle: 'Backfilled plan',
                    ticketDescription,
                    ticketTypeId: 'plan',
                    stateId: 'inProgress',
                    mirrorId: 'M1',
                    externalId: '77',
                    externalUrl: 'https://github.com/feasibleone/blong/issues/77',
                    createdAt: '2026-01-05T10:00:00Z',
                    updatedAt: '2026-01-06T10:00:00Z',
                },
                {
                    ticketId: 'T2',
                    ticketTitle: 'Unmirrored plan',
                    ticketDescription: '## Overview\n\n**The problem.** x\n\n**What we are building.** y\n',
                    ticketTypeId: 'plan',
                    stateId: 'done',
                    mirrorId: 'M2',
                    createdAt: '2026-01-05T10:00:00Z',
                    updatedAt: '2026-01-06T10:00:00Z',
                },
            ];
        }
        if (method === 'ticket.mirror.find') {
            return {
                mirrors: [
                    {mirrorId: 'M1', mirrorKind: 'github', mirrorScope: 'feasibleone/blong'},
                    {mirrorId: 'M2', mirrorKind: 'jira', mirrorScope: 'jira-board'},
                ],
            };
        }
        if (method === 'ticket.event.find') return {events: []};
        if (method === 'ticket.ticket.edit') {
            edits.push(payload);
            const patch = payload['patch'] as Record<string, unknown> | undefined;
            if (payload['ticketId'] === 'T1' && typeof patch?.['ticketDescription'] === 'string') {
                ticketDescription = patch['ticketDescription'];
            }
            return {ticket: {ticketId: String(payload['ticketId'] ?? 'T1')}};
        }
        return {};
    });
    t.teardown(() => setTicketCall(undefined));

    const dry = await capture(() => plan(['rationale', '--tickets']));
    t.equal(dry.code, undefined, dry.err);
    t.match(dry.out, /1 would be created/, 'dry run reports one plan');
    t.match(dry.out, /realm\/blong-agent · planned · 2026-01-05/);
    t.equal(edits.length, 0, 'nothing was edited in a dry run');
    t.same(rationaleEntries(repo.dir), [], 'nothing was written in a dry run');

    const applied = await capture(() => plan(['rationale', '--tickets', '--apply']));
    t.equal(applied.code, undefined, applied.err);
    t.match(applied.out, /1 created/);
    const entries = rationaleEntries(repo.dir);
    t.same(entries, [{id: 'R-001', status: 'planned', title: 'Backfilled plan'}]);
    t.equal(edits.length, 1, 'the mirrored ticket description is rewritten');
    t.match(
        String((edits[0]?.['patch'] as Record<string, unknown>)?.['ticketDescription']),
        /\[@@R-001 Backfilled plan\]\(https:\/\/github\.com\/feasibleone\/blong\/blob\/HEAD\/realm\/blong-agent\/\.github\/memory\/rationale\.md#r-001--backfilled-plan\)/,
    );
    const local = read(localPath);
    t.match(local, /^primaryArea: realm\/blong-agent$/m, 'the local plan gets its primaryArea');
    t.match(local, /\[@@R-001 Backfilled plan\]\(\.\.\/\.\.\/realm\/blong-agent\/\.github\/memory\/rationale\.md#/);

    const second = await capture(() => plan(['rationale', '--tickets', '--apply']));
    t.equal(second.code, undefined, second.err);
    t.match(second.out, /0 created/, 'a second run creates nothing');
    t.same(rationaleEntries(repo.dir).length, 1, 'still one entry');
    t.end();
});

test('memory group, plan from-memory and plan init work end to end', async t => {
    const repo = tempRepo(['realm/blong-agent', 'core/x']);
    t.teardown(repo.restore);
    const hits: IHindsightHit[] = [];
    const scopes: IHindsightObservationScope[] = [];
    const store: IHindsightStore = {
        url: 'http://hindsight.test:8888',
        bank: 'blong',
        retain: async (documents: readonly IHindsightDocument[]) => {
            for (const document of documents) void document;
            return {ok: true};
        },
        recall: async () => ({ok: true, hits}),
        list: async () => ({ok: true, documents: [], total: 0}),
        remove: async () => ({ok: true}),
        listObservationScopes: async () => ({ok: true, scopes}),
        listObservations: async () => ({ok: true, observations: []}),
    };
    setHindsightStoreFactory(() => store);
    t.teardown(() => setHindsightStoreFactory(null));

    await capture(() =>
        memory(['add', 'todo', '--title', 'First open task', '--area', 'realm/blong-agent', '--no-plan']),
    );
    await capture(() =>
        memory(['add', 'friction', '--title', 'A friction in core', '--area', 'core/x', '--no-plan']),
    );
    hits.push(
        {
            text: 'First open task',
            score: 0.9,
            similarity: 0.8,
            documentId: 'T-001',
            tags: ['memory', 'id:T-001', 'kind:todo', 'status:open'],
            context: null,
            type: null,
        },
        {
            text: 'A friction in core',
            score: 0.8,
            similarity: 0.7,
            documentId: 'F-001',
            tags: ['memory', 'id:F-001', 'kind:friction', 'status:open'],
            context: null,
            type: null,
        },
    );

    const grouped = await capture(() => memory(['group', 'open work', '--json']));
    t.equal(grouped.code, undefined, grouped.err);
    const json = JSON.parse(grouped.out) as {
        groups: Array<{entries: Array<{id: string; title: string; status: string}>}>;
    };
    t.same(
        json.groups[0]?.entries.map(entry => [entry.id, entry.status]),
        [
            ['T-001', 'open'],
            ['F-001', 'open'],
        ],
        'group returns the related entries with statuses',
    );

    const scaffolded = await capture(() =>
        plan([
            'from-memory',
            'grouped',
            'T-001',
            'F-001',
            '--title',
            'Grouped work',
            '--primary-area',
            'realm/blong-agent',
        ]),
    );
    t.equal(scaffolded.code, undefined, scaffolded.err);
    const file = join(repo.dir, 'plans/grouped/plan.md');
    writeFileSync(
        file,
        read(file)
            .replace('**The problem.**', '**The problem.** The tasks share one cause.')
            .replace(
                '**What we are building.**',
                '**What we are building.** One fix for both entries.',
            ),
    );
    await capture(() =>
        memory(['add', 'rationale', '--title', 'Seeded rationale', '--area', 'core/x', '--no-plan']),
    );

    const initialized = await capture(() =>
        plan(['init', 'grouped', '--no-issue', '--no-slack', '--no-claim']),
    );
    t.equal(initialized.code, undefined, `init succeeded: ${initialized.err}`);
    const entries = rationaleEntries(repo.dir);
    const created = entries.find(entry => entry.title === 'Grouped work');
    t.ok(created, 'plan init created the rationale');
    t.equal(created?.status, 'planned', 'with planned status');
    t.match(read(file), /\[@@R-\d+ Grouped work\]\(/, 'the plan carries the overview link');

    const checked = await capture(() => plan(['check', 'grouped']));
    t.equal(checked.code, undefined, `the plan and file check clean: ${checked.err}`);
    const memoryCheck = await capture(() => memory(['check']));
    t.equal(memoryCheck.code, undefined, `memory check is green: ${memoryCheck.err}`);
    t.end();
});
