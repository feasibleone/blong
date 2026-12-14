/**
 * memory-refs: ignore — the fixtures name ids that exist only in the throwaway repository a case
 * builds, so this file is not a place a reference can resolve.
 *
 * Unit tests for the `blong-dev memory` command layer (commands/memory.ts).
 *
 * The store is injected through `setHindsightStoreFactory`, so nothing here
 * touches a network, and each case runs the command end to end against a
 * throwaway repository whose `rush.json` makes the temp directory the repo root.
 * These are exactly the seams a hand-run used to be the only coverage for: the
 * write hook surviving an unreachable index, the search filters, the search
 * failure, the prune that also forgets the document, and the rewrite a citation
 * of a superseded decision gets.
 *
 * memory-refs: ignore — the fixtures name ids that exist only in the throwaway
 * repository a case builds, so the file is not a place a reference can resolve.
 */

import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {hostname, tmpdir} from 'node:os';
import {join} from 'node:path';
import t from 'tap';

import type {IHindsightDocument} from '../memory/hindsight/hindsightDocument.ts';
import {setHindsightStoreFactory} from '../memory/hindsight/hindsightRuntime.ts';
import {setMemoryCounter} from '../memory/memoryCounter.ts';
import type {
    IHindsightDocumentRef,
    IHindsightHit,
    IHindsightStore,
    IRecallOptions,
} from '../memory/hindsight/hindsightStore.ts';
import {
    ensureDoc,
    entryLines,
    insertEntry,
    refreshIndex,
    writeDoc,
} from '../memory/memoryEdit.ts';
import {memory} from './memory.ts';

/** What the injected store was asked to do. */
interface IStoreCalls {
    retained: IHindsightDocument[][];
    recalled: Array<{query: string; options: IRecallOptions | undefined}>;
    removed: string[][];
}

interface IFakeBehaviour {
    /** Fail every call — an unreachable server. */
    fail?: string;
    /** Fail only the listing, so a backfill can still succeed. */
    listFail?: string;
    /** What the bank holds. */
    documents?: IHindsightDocumentRef[];
    /** What a search answers with. */
    hits?: IHindsightHit[];
    /** What the questions-only search answers with, when it differs. */
    questionHits?: IHindsightHit[];
}

/** A store that records instead of talking, and fails on demand. */
function fakeStore(calls: IStoreCalls, behaviour: IFakeBehaviour = {}): IHindsightStore {
    return {
        url: 'http://hindsight.test:8888',
        bank: 'blong',
        retain: async documents => {
            calls.retained.push([...documents]);
            return behaviour.fail ? {ok: false, reason: behaviour.fail} : {ok: true};
        },
        recall: async (query, options) => {
            calls.recalled.push({query, options});
            if (behaviour.fail) return {ok: false, reason: behaviour.fail};
            const questions = options?.tags?.includes('kind:faq') === true;
            return {
                ok: true,
                hits:
                    (questions ? (behaviour.questionHits ?? behaviour.hits) : behaviour.hits) ?? [],
            };
        },
        list: async () => {
            const reason = behaviour.listFail ?? behaviour.fail;
            if (reason) return {ok: false, reason};
            const documents = behaviour.documents ?? [];
            return {ok: true, documents, total: documents.length};
        },
        remove: async ids => {
            calls.removed.push([...ids]);
            return behaviour.fail ? {ok: false, reason: behaviour.fail} : {ok: true};
        },
    };
}

/** One document, as a bank listing reports it. */
function bankDocument(
    id: string,
    tags: string[],
    updatedAt = '2026-09-15T00:00:00Z',
): IHindsightDocumentRef {
    return {id, tags, updatedAt, metadata: null};
}

/** One search hit, as the bank reports it. */
function searchHit(tags: string[], similarity: number | null): IHindsightHit {
    return {
        text: 'A memory entry.',
        score: null,
        similarity,
        documentId: null,
        tags,
        context: null,
        type: null,
    };
}

/** A throwaway repository: `rush.json` is what makes the temp directory the root. */
function tempRepo(projects: string[] = []): {dir: string; restore: () => void} {
    installFakeCounter();
    const dir = mkdtempSync(join(tmpdir(), 'blong-dev-memory-'));
    writeFileSync(
        join(dir, 'rush.json'),
        JSON.stringify({
            projects: projects.map(folder => ({packageName: folder, projectFolder: folder})),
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

/** Write one todo entry directly, for a fixture that a pinned id can no longer create. */
function seedRawTodo(root: string, area: string, id: string, title: string): void {
    const doc = ensureDoc(root, area, 'todo');
    insertEntry(
        doc,
        'Open',
        entryLines(id, title, {date: '2026-01-01', area, status: 'open'}, []),
    );
    refreshIndex(doc);
    writeDoc(doc);
}

/** A minimal documentation tree and skills tree, for the page sources. */
function seedPages(dir: string): void {
    const docs = join(dir, 'docs/blong/docs/patterns');
    const skills = join(dir, '.github/skills/blong-handler');
    mkdirSync(docs, {recursive: true});
    mkdirSync(skills, {recursive: true});
    writeFileSync(join(docs, 'memory.md'), '# Memory files\n\nHow the notes work.\n');
    writeFileSync(
        join(skills, 'SKILL.md'),
        '---\nname: blong-handler\ndescription: Handlers.\n---\n\n# Handlers\n',
    );
}

/** Run git in a throwaway repository, so a case can give `comply` a `HEAD` to compare with. */
function git(dir: string, args: string[]): void {
    execFileSync('git', args, {cwd: dir, stdio: 'pipe'});
}

interface ICaptured {
    out: string;
    err: string;
    /** The exit code the command set, or `undefined` when it set none. */
    code: number | undefined;
}

/**
 * Run a command with its streams captured.
 *
 * The runner's own stdout must not be reached while the patch is installed, so
 * every case that captures is an awaited subtest of one top-level test.
 */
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

t.test('the memory command layer', async t => {
    t.beforeEach(() => {
        // Offline by default, and this is the point of the hook: a case that writes without
        // installing a store of its own used to reach the developer's real bank and leave its
        // fixtures there, where a later `memory search` returned them as answers (`@@F-841`). A
        // case that wants a bank installs a fake, which wins because it runs after this.
        setHindsightStoreFactory(() => null);
    });
    t.afterEach(() => setHindsightStoreFactory(null));

    await t.test('a write survives an index that cannot be reached', async t => {
        const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
        const repo = tempRepo();
        t.teardown(repo.restore);
        setHindsightStoreFactory(() => fakeStore(calls, {fail: 'connect ECONNREFUSED'}));

        const {err, code} = await capture(() =>
            memory([
                'add',
                'friction',
                '--title',
                'A write with no server',
                '--area',
                'cross-cutting',
            ]),
        );

        t.equal(code, undefined, 'the exit code is untouched — the file is what matters');
        t.match(err, /hindsight index skipped/, 'the skipped update is reported once');
        t.match(err, /ECONNREFUSED/, 'and the reason names the cause');
        const written = readFileSync(join(repo.dir, '.github/memory/friction.md'), 'utf8');
        t.match(written, /### F-001 — A write with no server/, 'the entry is written anyway');
        t.equal(calls.retained.length, 1, 'the write still tried to queue the entry');
    });

    await t.test('a write queues the entry it touched, keyed by its id', async t => {
        const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
        const repo = tempRepo();
        t.teardown(repo.restore);
        setHindsightStoreFactory(() => fakeStore(calls));

        await capture(() =>
            memory(['add', 'todo', '--title', 'A queued task', '--area', 'cross-cutting']),
        );

        t.equal(calls.retained.length, 1, 'one retain call for the write');
        t.equal(calls.retained[0]!.length, 1, 'carrying the one entry that changed');
        const document = calls.retained[0]![0]!;
        t.equal(document.documentId, 'T-001', 'the entry id is the upsert key');
        t.ok(document.tags.includes('memory'), 'the entry carries the memory tag');
        t.ok(document.tags.includes('kind:todo'), 'the kind is a tag');
        t.ok(document.tags.includes('status:open'), 'the status is a tag');
        t.ok(document.tags.includes('id:T-001'), 'so is the id, for a tag-only reader');
    });

    await t.test('a search that cannot reach the index fails with a start hint', async t => {
        const repo = tempRepo();
        t.teardown(repo.restore);
        setHindsightStoreFactory(() =>
            fakeStore(
                {retained: [], recalled: [], removed: []},
                {fail: 'connect ECONNREFUSED 127.0.0.1:8888'},
            ),
        );

        const {err, code} = await capture(() => memory(['search', 'connection pool']));

        t.equal(code, 1, 'a search the caller asked for fails loudly');
        t.match(err, /cannot reach the Hindsight index at/, 'the message names the failure');
        t.match(err, /hindsight\.sh/, 'and points at how to start the server');
    });

    await t.test('search filters become the tags the server can match on', async t => {
        const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
        const repo = tempRepo();
        t.teardown(repo.restore);
        setHindsightStoreFactory(() => fakeStore(calls));

        const {code} = await capture(() =>
            memory([
                'search',
                'connection pool',
                '--kind',
                'friction',
                '--area',
                'cross-cutting',
                '--status',
                'open',
                '--limit',
                '3',
            ]),
        );

        t.equal(code, undefined, 'a search that worked sets no failure');
        t.equal(calls.recalled.length, 2, 'the search, and the questions asked of their own');
        t.same(
            calls.recalled[1]!.options?.tags,
            ['memory', 'kind:faq'],
            'the second looks at questions only',
        );
        t.equal(calls.recalled[0]!.query, 'connection pool', 'the query reaches the store');
        t.same(
            calls.recalled[0]!.options?.tags,
            ['memory', 'kind:friction', 'area:cross-cutting', 'status:open'],
            'every filter is a tag, in a fixed order',
        );
        t.equal(calls.recalled[0]!.options?.limit, 3, '--limit reaches the store');
    });

    await t.test('an unknown kind is refused before the index is asked', async t => {
        const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
        const repo = tempRepo();
        t.teardown(repo.restore);
        setHindsightStoreFactory(() => fakeStore(calls));

        const {err, code} = await capture(() => memory(['search', 'anything', '--kind', 'nope']));

        t.equal(code, 1, 'the command fails');
        t.match(err, /unknown kind/, 'and says why');
        t.equal(calls.recalled.length, 0, 'nothing was sent to the server');
    });

    await t.test(
        'a question already on file is shown with its answer, and folded when it is asked again',
        async t => {
            // What a search is for: the answer, not a pointer to it. A rephrasing the bank ranks above
            // the fold floor lands on the entry; anything else is recorded and shown beside it, with the
            // one command that puts the two together (`@@D-1012`).
            const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
            const repo = tempRepo();
            t.teardown(repo.restore);
            setHindsightStoreFactory(() =>
                fakeStore(calls, {hits: [searchHit(['memory', 'kind:friction', 'id:F-001'], 0.4)]}),
            );

            const asked = await capture(() => memory(['search', 'syntax highlighting dependency']));
            t.match(asked.out, /question Q-001/, 'the first search records the question');

            await capture(() =>
                memory([
                    'answer',
                    'Q-001',
                    '--answer',
                    'The highlighter is a grammar library; see @@doc:patterns/memory.',
                    '--certainty',
                    'high',
                    '--confirmed',
                    'read the code and ran the tests',
                ]),
            );

            // The same question in other words. The prose results fill the search's limit and none of
            // them is a question — which is what happens when an entry is asked about much — so the fold
            // has to come from the questions-only recall rather than from what the search returned.
            setHindsightStoreFactory(() =>
                fakeStore(calls, {
                    hits: [searchHit(['memory', 'kind:friction', 'id:F-003'], 0.9)],
                    questionHits: [searchHit(['memory', 'kind:faq', 'id:Q-001'], 0.82)],
                }),
            );
            const folded = await capture(() =>
                memory(['search', 'which library colours the code fences']),
            );
            t.match(
                folded.out,
                /question Q-001 .* already asked 2 times/,
                'the paraphrase is the same question',
            );
            t.match(
                folded.out,
                /it is answered \(confirmed 0\.85\):/,
                'and the answer is shown, not pointed at',
            );
            t.match(
                folded.out,
                /The highlighter is a grammar library/,
                'in the words it was written in',
            );
            t.notMatch(folded.out, /question Q-002/, 'no second question was written');

            // A question the bank only puts near it: recorded, with the resemblance named.
            setHindsightStoreFactory(() =>
                fakeStore(calls, {
                    questionHits: [searchHit(['memory', 'kind:faq', 'id:Q-001'], 0.5)],
                }),
            );
            const apart = await capture(() =>
                memory(['search', 'how long does the semantic index keep a document']),
            );
            t.match(apart.out, /question Q-002/, 'below the floor it is its own question');
            t.match(apart.out, /already on file: Q-001/, 'and the question it resembles is named');
            t.match(
                apart.out,
                /it is answered \(confirmed 0\.85\):/,
                'with the answer it already has',
            );
            t.match(
                apart.out,
                /blong-dev memory merge Q-001 Q-002/,
                'and the command that folds the two together',
            );
        },
    );

    await t.test('prune takes the entry out of the bank too', async t => {
        const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
        const repo = tempRepo();
        t.teardown(repo.restore);
        setHindsightStoreFactory(() => fakeStore(calls));

        await capture(() =>
            memory(['add', 'friction', '--title', 'A duplicate', '--area', 'cross-cutting']),
        );
        const {code} = await capture(() =>
            memory(['prune', 'F-001', '--reason', 'duplicated by F-090']),
        );

        t.equal(code, undefined, 'the prune succeeded');
        t.same(calls.removed, [['F-001']], 'the document is forgotten, not just unlinked');
        const written = readFileSync(join(repo.dir, '.github/memory/friction.md'), 'utf8');
        t.notMatch(written, /### F-001/, 'and the entry leaves the file');
        t.match(
            written,
            /## Retired\n\n- F-001 — pruned \d{4}-\d{2}-\d{2} — duplicated by F-090/,
            'the ledger adds the section with the blank line the format wants below its heading',
        );
    });

    await t.test('move takes a batch of ids to the area that owns them', async t => {
        // Misfiled entries arrive as a batch: a plan imported into the root scope leaves twenty
        // there at once. One id that does not resolve must not keep the others where they are, and
        // the run still has to say it was not complete.
        const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
        const repo = tempRepo(['realm/blong-agent']);
        t.teardown(repo.restore);
        setHindsightStoreFactory(() => fakeStore(calls));

        await capture(() =>
            memory(['add', 'todo', '--title', 'A misfiled task', '--area', 'cross-cutting']),
        );
        await capture(() =>
            memory(['add', 'todo', '--title', 'Another misfiled task', '--area', 'cross-cutting']),
        );

        const {out, err, code} = await capture(() =>
            memory(['move', 'T-001,T-002,T-999', '--area', 'realm/blong-agent']),
        );

        t.equal(code, 1, 'the run reports that one id did not move');
        t.match(err, /no entry with id T-999/, 'and names the id that did not resolve');
        t.match(out, /T-001 moved to realm\/blong-agent/, 'the first entry moved anyway');
        t.match(out, /T-002 moved to realm\/blong-agent/, 'and so did the second');

        const rootFile = readFileSync(join(repo.dir, '.github/memory/todo.md'), 'utf8');
        t.notMatch(rootFile, /### T-001/, 'the entries leave the file that held them');
        const packageFile = readFileSync(
            join(repo.dir, 'realm/blong-agent/.github/memory/todo.md'),
            'utf8',
        );
        t.match(packageFile, /### T-001 — A misfiled task/, 'and arrive in the one that owns them');
        t.match(
            packageFile,
            /· realm\/blong-agent · open_/,
            'with the area rewritten to the one it was moved to',
        );
        t.equal(
            calls.retained.length,
            4,
            'each add and each move queues the entry it touched, so the index follows the move',
        );
    });

    await t.test('check --refs fails on a body that cites an id nothing holds', async t => {
        // A citation nothing resolves is a broken promise: the entry it names was renumbered,
        // pruned, or never written. Inline code is not a citation — a body showing `@@F-014` as the
        // form of a reference is illustrating it, the same exemption the source scanner makes.
        const repo = tempRepo(['realm/blong-agent']);
        t.teardown(repo.restore);

        await capture(() =>
            memory([
                'add',
                'todo',
                '--title',
                'A task whose body cites a former entry',
                '--area',
                'cross-cutting',
                '--body',
                'Found while fixing T-999, which was pruned.\nShows `T-888` as the form of an id.',
            ]),
        );

        const {err, code} = await capture(() => memory(['check', '--refs']));

        t.equal(code, 1, 'the check fails rather than warning');
        t.match(err, /T-999/, 'and names the id nothing holds');
        t.notMatch(err, /T-888/, 'while the backticked example is not a citation');
    });

    await t.test('an add with an explicit id takes the id back from the ledger', async t => {
        const repo = tempRepo();
        t.teardown(repo.restore);

        await capture(() =>
            memory(['add', 'todo', '--title', 'A task worth keeping', '--area', 'cross-cutting']),
        );
        await capture(() => memory(['retire', 'T-001', '--reason', 'never a real task']));
        const retired = readFileSync(join(repo.dir, '.github/memory/todo.md'), 'utf8');
        t.match(
            retired,
            /## Retired\n\n- T-001 — retired \d{4}-\d{2}-\d{2} — never a real task/,
            'retire leaves only a ledger line, so the body is the part that is dropped',
        );

        const body = join(repo.dir, 'recovered.md');
        writeFileSync(body, 'The detail the retire dropped.\n');
        const {out, code} = await capture(() =>
            memory([
                'add',
                'todo',
                '--id',
                'T-001',
                '--status',
                'done',
                '--title',
                'A task worth keeping',
                '--area',
                'cross-cutting',
                '--body-file',
                body,
            ]),
        );

        t.equal(code, undefined, 'the restore succeeds');
        t.match(
            out,
            /# T-001 taken back from the ledger — retired \d{4}-\d{2}-\d{2} — never a real task/,
            'the caller is told what the ledger line said',
        );
        const restored = readFileSync(join(repo.dir, '.github/memory/todo.md'), 'utf8');
        t.notMatch(restored, /^- T-001/m, 'the ledger line is gone');
        t.match(restored, /### T-001 — A task worth keeping/, 'the entry is back');
        t.match(restored, /The detail the retire dropped\./, 'with the body it was given');
        t.notMatch(
            restored,
            /T-001 is both an entry and a retired id/,
            'nothing left to complain about',
        );
    });

    await t.test(
        'a done todo is a warning, so a closed plan does not fail its citations',
        async t => {
            // The code does what the task says it does, so the citation still holds once the task is
            // done; only a citation of reasoning that moved or no longer holds is an error (`@@D-1090`).
            const repo = tempRepo(['realm/one']);
            t.teardown(repo.restore);
            git(repo.dir, ['init', '-q']);
            git(repo.dir, ['config', 'user.email', 'probe@example.com']);
            git(repo.dir, ['config', 'user.name', 'probe']);
            git(repo.dir, ['commit', '-q', '--allow-empty', '-m', 'baseline']);
            await capture(() =>
                memory(['add', 'todo', '--title', 'A task the code cites', '--area', 'realm/one']),
            );
            await capture(() =>
                memory([
                    'add',
                    'decision',
                    '--title',
                    'A choice the code cites',
                    '--area',
                    'realm/one',
                ]),
            );
            mkdirSync(join(repo.dir, 'realm/one/src'), {recursive: true});
            writeFileSync(
                join(repo.dir, 'realm/one/src/one.ts'),
                '// the task @@T-001 and the choice @@D-001\nexport const one = 1;\n',
            );
            git(repo.dir, ['add', '-A']);
            git(repo.dir, ['commit', '-q', '-m', 'cite']);

            await capture(() => memory(['close', 'T-001', '--no-plan', '--note', 'landed']));
            const done = await capture(() => memory(['comply']));
            t.equal(done.code, undefined, 'a done todo does not fail the commit');
            t.match(done.out, /⚠️ .*@@T-001 .*T-001 status \(done\)/, 'it is named as a warning');

            await capture(() => memory(['close', 'D-001', '--no-plan', '--reason', 'revisited']));
            const superseded = await capture(() => memory(['comply']));
            t.equal(superseded.code, 1, 'a superseded decision still fails it');
            t.match(
                superseded.out,
                /❌ .*@@D-001 .*D-001 status \(superseded\)/,
                'because its reasoning moved',
            );
            t.match(
                superseded.out,
                /⚠️ .*@@T-001 .*T-001 status \(done\)/,
                'while the done task stays a warning',
            );
        },
    );

    await t.test('a long retire reason is wrapped so the file passes its own check', async t => {
        const repo = tempRepo();
        t.teardown(repo.restore);

        await capture(() =>
            memory([
                'add',
                'todo',
                '--title',
                'A task that is renumbered',
                '--area',
                'cross-cutting',
            ]),
        );
        await capture(() =>
            memory([
                'retire',
                'T-001',
                '--reason',
                'renumbered to T-002 because the id was also held by another file, so no citation ' +
                    'that named it could resolve to one of the two',
            ]),
        );

        const written = readFileSync(join(repo.dir, '.github/memory/todo.md'), 'utf8');
        const lines = written.split('\n');
        const at = lines.findIndex(line => line.startsWith('- T-001'));
        t.ok(at >= 0, 'the ledger line is there');
        t.ok(lines[at]!.length <= 100, 'and it is inside the width the check enforces');
        t.match(lines[at + 1] ?? '', /^ {2}\S/, 'with its continuation indented two spaces');

        const {err, code} = await capture(() => memory(['check']));
        t.equal(code, undefined, 'the retired file passes the check the command itself runs');
        t.notMatch(err, /could be wrapped/, 'so nothing is left for `memory format` to repair');
    });

    await t.test('close keeps the entry and its body', async t => {
        const repo = tempRepo();
        t.teardown(repo.restore);

        await capture(() =>
            memory([
                'add',
                'todo',
                '--title',
                'Finished work',
                '--area',
                'cross-cutting',
                '--body',
                'What it took.',
            ]),
        );
        const {out} = await capture(() =>
            memory(['close', 'T-001', '--note', 'shipped in the release']),
        );

        t.match(out, /# T-001 done/, 'the terminal status is reported');
        const written = readFileSync(join(repo.dir, '.github/memory/todo.md'), 'utf8');
        t.match(written, /## Done/, 'the entry moves to the terminal section');
        t.match(written, /### T-001 — Finished work/, 'and stays');
        t.match(written, /What it took\./, 'with its body intact');
        t.match(written, /shipped in the release/, 'and the note');
        t.notMatch(written, /^- T-001/m, 'while the ledger stays empty');
    });

    await t.test('a section created for an entry keeps the order the kind declares', async t => {
        const repo = tempRepo();
        t.teardown(repo.restore);

        // `## Retired` exists (a retired todo put it there) and `## Done` does not, so
        // the first `done` entry is the case that wrote it below the ledger instead of
        // above it.
        await capture(() =>
            memory(['add', 'todo', '--title', 'Retire me', '--area', 'cross-cutting']),
        );
        await capture(() => memory(['retire', 'T-001']));
        await capture(() =>
            memory([
                'add',
                'todo',
                '--status',
                'done',
                '--title',
                'Done first',
                '--area',
                'cross-cutting',
            ]),
        );

        const written = readFileSync(join(repo.dir, '.github/memory/todo.md'), 'utf8');
        const doneAt = written.indexOf('## Done');
        const retiredAt = written.indexOf('## Retired');
        t.ok(doneAt !== -1, 'the section is created');
        t.ok(doneAt < retiredAt, 'and above the ledger, where the kind puts it');
        t.match(written, /## Open\n\n## Done/, 'with the blank line the format wants');
    });

    await t.test('refs --fix-superseded follows the successor an entry names', async t => {
        const repo = tempRepo();
        t.teardown(repo.restore);
        setHindsightStoreFactory(null);

        await capture(() =>
            memory([
                'add',
                'decision',
                '--title',
                'The answer that moved',
                '--area',
                'cross-cutting',
            ]),
        );
        await capture(() =>
            memory([
                'add',
                'decision',
                '--title',
                'The answer that stands',
                '--area',
                'cross-cutting',
            ]),
        );
        await capture(() => memory(['close', 'D-001', '--by', 'D-002']));
        mkdirSync(join(repo.dir, 'src'), {recursive: true});
        writeFileSync(
            join(repo.dir, 'src/one.ts'),
            '// the separator (@@D-001).\nexport const a = 1;\n',
        );
        writeFileSync(
            join(repo.dir, 'src/two.ts'),
            '// both, one of them stale (@@D-001 @@D-002).\nexport const b = 2;\n',
        );

        const {out, code} = await capture(() =>
            memory(['refs', '--fix-superseded', '--files', 'src/one.ts,src/two.ts']),
        );

        t.equal(code, undefined, 'the command did not fail');
        t.match(
            out,
            /follows src\/one\.ts:1  @@D-001 → D-002/,
            'the citation follows the successor',
        );
        t.equal(
            readFileSync(join(repo.dir, 'src/one.ts'), 'utf8'),
            '// the separator (@@D-002).\nexport const a = 1;\n',
            'and the token is rewritten in place',
        );
        t.equal(
            readFileSync(join(repo.dir, 'src/two.ts'), 'utf8'),
            '// both, one of them stale (@@D-002).\nexport const b = 2;\n',
            'a token whose successor is already cited is dropped, with the parentheses tidied',
        );
    });

    await t.test('a citation whose successor is named fails the gate', async t => {
        const repo = tempRepo();
        t.teardown(repo.restore);
        setHindsightStoreFactory(null);

        await capture(() =>
            memory([
                'add',
                'decision',
                '--title',
                'The answer that moved',
                '--area',
                'cross-cutting',
            ]),
        );
        await capture(() =>
            memory([
                'add',
                'decision',
                '--title',
                'The answer that stands',
                '--area',
                'cross-cutting',
            ]),
        );
        await capture(() => memory(['close', 'D-001', '--by', 'D-002']));
        mkdirSync(join(repo.dir, 'src'), {recursive: true});
        writeFileSync(
            join(repo.dir, 'src/one.ts'),
            '// the separator (@@D-001).\nexport const a = 1;\n',
        );

        const {err, code} = await capture(() => memory(['refs', '--files', 'src/one.ts']));

        t.equal(code, 1, 'the linter fails on it');
        t.match(err, /reasoning moved to D-002/, 'and says where the reasoning moved');
        t.match(err, /--fix-superseded/, 'and names the command that follows it');
    });

    await t.test('a superseded entry with no successor is left for a person', async t => {
        const repo = tempRepo();
        t.teardown(repo.restore);
        setHindsightStoreFactory(null);

        await capture(() =>
            memory([
                'add',
                'decision',
                '--title',
                'The question that settled',
                '--area',
                'cross-cutting',
            ]),
        );
        await capture(() => memory(['close', 'D-001', '--reason', 'answered in the entry itself']));
        mkdirSync(join(repo.dir, 'src'), {recursive: true});
        writeFileSync(join(repo.dir, 'src/one.ts'), '// settled (@@D-001).\nexport const a = 1;\n');

        const {out} = await capture(() =>
            memory(['refs', '--fix-superseded', '--files', 'src/one.ts']),
        );

        t.match(out, /D-001 names no successor/, 'the entry is named as the thing to fix');
        t.equal(
            readFileSync(join(repo.dir, 'src/one.ts'), 'utf8'),
            '// settled (@@D-001).\nexport const a = 1;\n',
            'and nothing is rewritten',
        );
    });

    await t.test('a prune that cannot reach the index still removes the entry', async t => {
        const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
        const repo = tempRepo();
        t.teardown(repo.restore);
        setHindsightStoreFactory(null);

        await capture(() =>
            memory(['add', 'friction', '--title', 'Another duplicate', '--area', 'cross-cutting']),
        );
        setHindsightStoreFactory(() => fakeStore(calls, {fail: 'no answer within 5s'}));
        const {err, code} = await capture(() =>
            memory(['prune', 'F-001', '--reason', 'superseded']),
        );

        t.equal(code, undefined, 'an unreachable index does not fail the prune');
        t.match(err, /hindsight index skipped/, 'it is reported instead');
        const written = readFileSync(join(repo.dir, '.github/memory/friction.md'), 'utf8');
        t.notMatch(written, /### F-001/, 'the entry is still gone from the file');
    });

    await t.test('a search for pages asks with the page tag, not the entry tag', async t => {
        const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
        const repo = tempRepo();
        t.teardown(repo.restore);
        setHindsightStoreFactory(() => fakeStore(calls));

        const {code} = await capture(() =>
            memory(['search', 'how do the notes work', '--source', 'docs']),
        );

        t.equal(code, undefined, 'the search succeeded');
        t.same(
            calls.recalled[0]!.options?.tags,
            ['kind:documentation'],
            'a page search never carries the entry tag, so it cannot drift back to entries',
        );
        t.end();
    });

    await t.test('a search across sources asks with a tag group', async t => {
        const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
        const repo = tempRepo();
        t.teardown(repo.restore);
        setHindsightStoreFactory(() => fakeStore(calls));

        await capture(() => memory(['search', 'anything', '--source', 'entry,docs']));

        t.same(
            calls.recalled[0]!.options?.tagGroups,
            [{or: [{tags: ['memory']}, {tags: ['kind:documentation']}]}],
            'the sources are alternatives — a flat list would be an AND and match nothing',
        );
        t.notOk(calls.recalled[0]!.options?.tags, 'the flat form is not sent beside the tree');
        t.end();
    });

    await t.test('an entry-only filter beside a page source is refused', async t => {
        const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
        const repo = tempRepo();
        t.teardown(repo.restore);
        setHindsightStoreFactory(() => fakeStore(calls));

        const {err, code} = await capture(() =>
            memory(['search', 'anything', '--source', 'docs', '--kind', 'friction']),
        );

        t.equal(code, 1, 'the combination is an error');
        t.match(err, /--kind, --area and --status describe entries/, 'and it says why');
        t.equal(
            calls.recalled.length,
            0,
            'nothing was sent — an empty answer would have hidden it',
        );
        t.end();
    });

    await t.test('a page ingest sends the pages under their own ids and tags', async t => {
        const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
        const repo = tempRepo();
        t.teardown(repo.restore);
        seedPages(repo.dir);
        setHindsightStoreFactory(() => fakeStore(calls));

        const {out, code} = await capture(() =>
            memory(['index', '--semantic', '--sources', 'docs,skill', '--dry-run']),
        );
        t.equal(code, undefined, 'the dry run succeeded');
        t.match(
            out,
            /would ingest 2 document\(s\) — 1 documentation pages, 1 skills/,
            'the count is broken down by stream',
        );
        t.equal(calls.retained.length, 0, 'a dry run touches nothing');

        await capture(() => memory(['index', '--semantic', '--sources', 'docs,skill']));
        const documents = calls.retained.flat();
        t.same(
            documents.map(document => document.documentId).sort(),
            ['doc-patterns-memory', 'skill-blong-handler'],
            'the page ids are the upsert keys',
        );
        const page = documents.find(document => document.documentId === 'doc-patterns-memory')!;
        t.ok(page.tags.includes('kind:documentation'), 'a page carries the documentation tag');
        t.notOk(page.tags.includes('memory'), 'and not the entry tag');
        t.end();
    });

    await t.test('a named file that is not a page is refused', async t => {
        const repo = tempRepo();
        t.teardown(repo.restore);
        seedPages(repo.dir);
        setHindsightStoreFactory(() => fakeStore({retained: [], recalled: [], removed: []}));

        const {err, code} = await capture(() =>
            memory(['index', '--semantic', '--sources', 'docs', '--files', 'notes.txt']),
        );

        t.equal(code, 1, 'the run is refused');
        t.match(err, /none of the named files is a documentation page or a skill/, 'and says why');
        t.end();
    });

    await t.test('reopening a decision drops the supersession line it no longer has', async t => {
        const repo = tempRepo();
        t.teardown(repo.restore);
        setHindsightStoreFactory(null);

        await capture(() =>
            memory(['add', 'decision', '--title', 'The first choice', '--area', 'cross-cutting']),
        );
        await capture(() =>
            memory(['add', 'decision', '--title', 'The second choice', '--area', 'cross-cutting']),
        );
        await capture(() =>
            memory(['close', 'D-001', '--by', 'D-002', '--reason', 'the union is gone']),
        );
        const closed = readFileSync(join(repo.dir, '.github/memory/decision.md'), 'utf8');
        t.match(closed, /Superseded by `D-002`\./, 'closing records the successor');

        const {out, code} = await capture(() => memory(['reopen', 'D-001']));

        t.equal(code, undefined, 'the reopen succeeded');
        t.match(out, /no longer claims a successor/, 'and says the line was dropped');
        const reopened = readFileSync(join(repo.dir, '.github/memory/decision.md'), 'utf8');
        t.notMatch(reopened, /Superseded by `D-002`\./, 'the active entry claims no successor');
        t.match(reopened, /### D-001/, 'the entry itself survives');
        t.match(
            reopened,
            /the union is gone/,
            'the free-text reason stays — it is prose an author wrote',
        );
        t.end();
    });

    await t.test(
        'a backfill reports the bank beside the tree, and --stats names the drift',
        async t => {
            const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
            const repo = tempRepo();
            t.teardown(repo.restore);
            setHindsightStoreFactory(null);
            await capture(() =>
                memory(['add', 'friction', '--title', 'A kept entry', '--area', 'cross-cutting']),
            );
            calls.retained.length = 0;
            setHindsightStoreFactory(() =>
                fakeStore(calls, {
                    documents: [
                        bankDocument('F-900', ['memory', 'kind:friction']),
                        bankDocument('doc-patterns-memory', ['kind:documentation']),
                    ],
                }),
            );

            const {out, code} = await capture(() => memory(['index', '--semantic', '--stats']));

            t.equal(code, undefined, 'a report is not a failure');
            t.match(
                out,
                /bank holds 1 document\(s\) of this source, tree holds 1/,
                'only the documents of this source are compared',
            );
            t.match(
                out,
                /# stale: F-900 \(2026-09-15, friction\)/,
                '--stats names the bank-only document',
            );
            t.notMatch(out, /doc-patterns-memory/, 'a document of another source is not touched');
            t.same(calls.removed, [], '--stats deletes nothing');
        },
    );

    await t.test('--prune deletes the bank documents the tree no longer holds', async t => {
        const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
        const repo = tempRepo();
        t.teardown(repo.restore);
        setHindsightStoreFactory(null);
        await capture(() =>
            memory(['add', 'friction', '--title', 'A kept entry', '--area', 'cross-cutting']),
        );
        setHindsightStoreFactory(() =>
            fakeStore(calls, {
                documents: [
                    bankDocument('F-900', ['memory', 'kind:friction']),
                    bankDocument('F-001', ['memory', 'kind:friction']),
                ],
            }),
        );

        const {out, code} = await capture(() => memory(['index', '--semantic', '--prune']));

        t.equal(code, undefined, 'the prune succeeded');
        t.same(calls.removed, [['F-900']], 'only the document the tree no longer holds is deleted');
        t.match(out, /# pruned F-900/, 'and each removal is named');
    });

    await t.test('--ids with --missing sends only the entry the bank lacks', async t => {
        const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
        const repo = tempRepo();
        t.teardown(repo.restore);
        setHindsightStoreFactory(null);
        await capture(() =>
            memory(['add', 'friction', '--title', 'The first entry', '--area', 'cross-cutting']),
        );
        await capture(() =>
            memory(['add', 'friction', '--title', 'The second entry', '--area', 'cross-cutting']),
        );
        calls.retained.length = 0;
        setHindsightStoreFactory(() =>
            fakeStore(calls, {
                documents: [bankDocument('F-001', ['memory', 'kind:friction'])],
            }),
        );

        const {out, code} = await capture(() =>
            memory(['index', '--semantic', '--ids', 'F-001,F-002', '--missing']),
        );

        t.equal(code, undefined, 'the repair succeeded');
        t.same(
            calls.retained.map(batch => batch.map(document => document.documentId)),
            [['F-002']],
            'the entry the bank already holds is not sent again',
        );
        t.match(
            out,
            /1 of 2 document\(s\) already in the bank/,
            'and the run says what it left alone',
        );
        t.same(calls.removed, [], 'a narrowed run prunes nothing');
    });

    await t.test('--plan narrows a repair to the entries the plan names', async t => {
        const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
        const repo = tempRepo();
        t.teardown(repo.restore);
        setHindsightStoreFactory(null);
        await capture(() =>
            memory(['add', 'todo', '--title', 'The task of the plan', '--area', 'cross-cutting']),
        );
        await capture(() =>
            memory([
                'add',
                'decision',
                '--title',
                'The decision of the plan',
                '--area',
                'cross-cutting',
            ]),
        );
        await capture(() =>
            memory(['add', 'friction', '--title', 'Not in the plan', '--area', 'cross-cutting']),
        );
        const planDir = join(repo.dir, 'plans/demo');
        mkdirSync(planDir, {recursive: true});
        writeFileSync(
            join(planDir, 'plan.md'),
            [
                '---',
                'slug: demo',
                'title: Demo plan',
                'status: approved',
                '---',
                '',
                '# Demo plan',
                '',
                '## 2. Technical approach',
                '',
                '### Decisions this plan takes',
                '',
                '- [@@D-001 The decision of the plan](../../x/decision.md#d-001)',
                '',
                '## 3. Work breakdown',
                '',
                '- [x] [@@T-001 The task of the plan](../../x/todo.md#t-001)',
                '',
            ].join('\n'),
        );
        setHindsightStoreFactory(() => fakeStore(calls));

        const {code} = await capture(() =>
            memory(['index', '--semantic', '--plan', 'demo', '--missing']),
        );

        t.equal(code, undefined, 'the repair succeeded');
        t.same(
            calls.retained
                .flat()
                .map(document => document.documentId)
                .sort(),
            ['D-001', 'T-001'],
            'the entries the plan names are repaired, and nothing else',
        );
    });

    await t.test('a narrowed run refuses the switch that compares the whole tree', async t => {
        const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
        const repo = tempRepo();
        t.teardown(repo.restore);
        setHindsightStoreFactory(null);
        await capture(() =>
            memory(['add', 'friction', '--title', 'A kept entry', '--area', 'cross-cutting']),
        );
        setHindsightStoreFactory(() => fakeStore(calls));

        const {err, code} = await capture(() =>
            memory(['index', '--semantic', '--ids', 'F-001', '--prune']),
        );

        t.equal(code, 1, 'the run is refused');
        t.match(err, /--prune compares the whole tree/, 'and the message names the conflict');
        t.same(calls.retained, [], 'nothing was sent');
    });

    await t.test(
        'a prune that cannot read the bank fails rather than reporting nothing',
        async t => {
            const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
            const repo = tempRepo();
            t.teardown(repo.restore);
            setHindsightStoreFactory(null);
            await capture(() =>
                memory(['add', 'friction', '--title', 'A kept entry', '--area', 'cross-cutting']),
            );
            setHindsightStoreFactory(() => fakeStore(calls, {listFail: 'no answer within 30s'}));

            const {err, code} = await capture(() => memory(['index', '--semantic', '--prune']));

            t.equal(code, 1, 'a repair that did not happen is a failure');
            t.match(err, /hindsight index skipped/, 'and the reason is reported');
            t.same(calls.removed, [], 'nothing was deleted on a partial read');
        },
    );

    await t.test('a bare id two packages hold is refused, and answered by the scope', async t => {
        const repo = tempRepo(['app/one', 'app/two']);
        t.teardown(repo.restore);
        setHindsightStoreFactory(null);
        await capture(() =>
            memory(['add', 'todo', '--title', 'The one task', '--area', 'app/one']),
        );
        // A duplicate two files hold is what a migration leaves behind — the state a
        // bare id cannot answer for.
        seedRawTodo(repo.dir, 'app/two', 'T-001', 'The other task');

        const refused = await capture(() => memory(['show', 'T-001']));

        t.equal(refused.code, 1, 'an id held by two files is not answered');
        t.match(refused.err, /T-001 names 2 entries/, 'and says how many it names');
        t.match(refused.err, /T-001@app\/one/, 'naming the first file to qualify with');
        t.match(refused.err, /T-001@app\/two/, 'and the second');

        const qualified = await capture(() => memory(['show', 'T-001@app/two']));

        t.equal(qualified.code, undefined, 'the qualified id resolves');
        t.match(qualified.out, /app\/two\/\.github\/memory\/todo\.md/, 'to the file asked for');
        t.match(qualified.out, /The other task/, 'and to that file\u2019s entry');

        process.chdir(join(repo.dir, 'app/one'));
        const local = await capture(() => memory(['show', 'T-001']));

        t.equal(local.code, undefined, 'the package the command runs from answers for its own id');
        t.match(local.out, /app\/one\/\.github\/memory\/todo\.md/, 'with its file');
        t.match(local.out, /The one task/, 'and its entry');

        process.chdir(repo.dir);
        const missed = await capture(() => memory(['show', 'T-001@app\/nope']));

        t.equal(missed.code, 1, 'an id that is not in the named scope is not found there');
        t.match(missed.err, /no entry with id T-001 in scope app\/nope/, 'and says which scope');
        t.match(missed.err, /app\/one/, 'while naming the files that do hold it');
        t.end();
    });

    await t.test('an edit through a qualified id lands in the file that was named', async t => {
        const repo = tempRepo(['app/one', 'app/two']);
        t.teardown(repo.restore);
        setHindsightStoreFactory(null);
        await capture(() =>
            memory(['add', 'todo', '--title', 'The one task', '--area', 'app/one']),
        );
        seedRawTodo(repo.dir, 'app/two', 'T-001', 'The other task');

        const {code} = await capture(() =>
            memory(['edit', 'T-001@app/one', '--title', 'The one task, renamed']),
        );

        t.equal(code, undefined, 'the edit succeeded');
        const one = readFileSync(join(repo.dir, 'app/one/.github/memory/todo.md'), 'utf8');
        const two = readFileSync(join(repo.dir, 'app/two/.github/memory/todo.md'), 'utf8');
        t.match(one, /The one task, renamed/, 'the named file changed');
        t.match(two, /The other task/, 'and the other file was left alone');
        t.notMatch(two, /renamed/, 'with no trace of the edit');
        t.end();
    });

    await t.test('audit reports an id two files hold beside the dangling ones', async t => {
        const repo = tempRepo(['app/one', 'app/two']);
        t.teardown(repo.restore);
        setHindsightStoreFactory(null);
        await capture(() =>
            memory(['add', 'todo', '--title', 'The one task', '--area', 'app/one']),
        );
        seedRawTodo(repo.dir, 'app/two', 'T-001', 'The other task');

        const {out, code} = await capture(() => memory(['audit']));

        t.equal(code, 1, 'an id two files hold is a failure, not a note');
        t.match(out, /# T-001 is held by 2 files — /, 'an id in two files is named');
        t.match(out, /app\/one\/\.github\/memory\/todo\.md/, 'with the files that hold it');
        t.match(out, /1 ambiguous id\(s\)/, 'and the summary counts it');
        t.end();
    });

    await t.test('a search records the question, and an answer may not ignore it', async t => {
        // A search is a question and the answer to it is the expensive part. The record keeps the
        // text that was asked and the identifiers the bank returned, so the answer is written
        // against the evidence rather than beside it.
        const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
        const repo = tempRepo(['core/x']);
        t.teardown(repo.restore);
        setHindsightStoreFactory(() =>
            fakeStore(calls, {
                hits: [searchHit(['memory', 'kind:friction', 'id:F-316', 'area:core/x'], 0.7)],
            }),
        );

        const searched = await capture(() =>
            memory(['search', 'why does the index go stale after a move']),
        );

        t.equal(searched.code, undefined, 'the search succeeded');
        t.match(
            searched.out,
            /# question Q-001 · core\/x — recorded in core\/x\/\.github\/memory\/faq\.md/,
            'and says what it recorded, and where',
        );
        t.match(
            searched.out,
            /memory answer Q-001 --answer/,
            'naming the command that answers the question it just wrote',
        );

        const faqPath = join(repo.dir, 'core/x/.github/memory/faq.md');
        const recorded = readFileSync(faqPath, 'utf8');
        t.match(
            recorded,
            /### Q-001 — Why does the index go stale after a move\?/,
            'the question is the title',
        );
        t.match(recorded, /· core\/x · open_/, 'and the question is open until answered');
        t.match(recorded, /Evidence: @@F-316 \(0\.700\)/, 'with the hit as its evidence');

        const refused = await capture(() =>
            memory([
                'answer',
                'Q-001',
                '--answer',
                'The index is rebuilt on every write.',
                '--certainty',
                '0.7',
            ]),
        );
        t.equal(refused.code, 1, 'an answer that cites nothing is refused');
        t.match(
            refused.err,
            /cites no @@ reference/,
            'because it would drift from what it repeats',
        );

        const answered = await capture(() =>
            memory([
                'answer',
                'Q-001',
                '--answer',
                'The index is derived from the parsed lines; see @@doc:patterns/memory.',
                '--certainty',
                'high',
                '--note',
                'the entry and the page agree',
            ]),
        );

        t.equal(answered.code, undefined, 'an answer that points at its evidence is accepted');
        t.match(
            answered.out,
            /Q-001 answered · certainty 0\.85 · not confirmed/,
            'the word becomes a score, and the answer is written as a lead',
        );
        t.match(answered.out, /memory confirm Q-001/, 'with the command that confirms it');
        const written = readFileSync(faqPath, 'utf8');
        t.match(written, /## Answered/, 'the entry moves to the section its status declares');
        t.match(written, /· core\/x · answered_/, 'and says it is answered');
        t.match(
            written,
            /Answer: The index is derived from the parsed lines; see @@doc:patterns\/memory\./,
            'with the answer as it was given',
        );
        t.match(
            written,
            /Certainty: 0\.85 — the entry and the page agree/,
            'and the score beside what it rests on',
        );
        t.match(
            written,
            /Confirmed: no — not checked yet by analysis or a run/,
            'and says in the file itself that nothing checked it',
        );

        const audited = await capture(() => memory(['audit']));
        t.match(audited.out, /Q-001 is answered but unconfirmed/, 'audit lists it as a lead');
        t.match(audited.out, /1 unconfirmed answer\(s\)/, 'and counts it');

        const confirmed = await capture(() =>
            memory(['confirm', 'Q-001', '--note', 'ran blong-dev memory index and reproduced it']),
        );

        t.equal(confirmed.code, undefined, 'confirming succeeds');
        t.match(confirmed.out, /Q-001 confirmed/, 'and says so');
        t.match(
            readFileSync(faqPath, 'utf8'),
            /Confirmed: yes — ran blong-dev memory index and reproduced it/,
            'the entry records what did the checking',
        );
        const rechecked = await capture(() => memory(['audit']));
        t.notMatch(rechecked.out, /answered but unconfirmed/, 'and the audit is quiet again');

        const checked = await capture(() => memory(['check']));
        t.equal(checked.code, undefined, 'the file the two commands wrote passes the gate');
        t.end();
    });

    await t.test('a question asked twice is one entry, and --no-record writes none', async t => {
        const calls: IStoreCalls = {retained: [], recalled: [], removed: []};
        const repo = tempRepo(['core/x']);
        t.teardown(repo.restore);
        setHindsightStoreFactory(() =>
            fakeStore(calls, {
                hits: [searchHit(['memory', 'kind:friction', 'id:F-316', 'area:core/x'], 0.7)],
            }),
        );

        await capture(() => memory(['search', 'why does the index go stale']));
        const again = await capture(() => memory(['search', 'Why does the index go stale?']));

        t.match(again.out, /already asked 2 times/, 'a repeat is reported as a repeat');
        const faqPath = join(repo.dir, 'core/x/.github/memory/faq.md');
        const written = readFileSync(faqPath, 'utf8');
        t.notMatch(written, /### Q-002/, 'and no second entry is written');
        t.match(written, /Asked: \d{4}-\d{2}-\d{2} ×2/, 'the entry counts the askings');

        const skipped = await capture(() =>
            memory(['search', 'how do handlers resolve their config', '--no-record']),
        );
        t.notMatch(skipped.out, /# question/, '--no-record records nothing');
        t.notMatch(
            readFileSync(faqPath, 'utf8'),
            /how do handlers resolve their config/,
            'so the file is untouched',
        );
        t.end();
    });

    await t.test('merge folds a duplicate question into the entry that keeps it', async t => {
        const repo = tempRepo(['core/x']);
        t.teardown(repo.restore);
        setHindsightStoreFactory(null);

        await capture(() =>
            memory([
                'add',
                'faq',
                '--title',
                'Why is the generated index out of date?',
                '--area',
                'core/x',
            ]),
        );
        await capture(() =>
            memory([
                'add',
                'faq',
                '--title',
                'Why is the generated index out of date after a move?',
                '--area',
                'core/x',
            ]),
        );
        await capture(() =>
            memory([
                'answer',
                'Q-001',
                '--answer',
                'It is derived; see @@doc:patterns/memory.',
                '--certainty',
                'medium',
            ]),
        );

        const before = await capture(() => memory(['audit']));
        t.match(
            before.out,
            /Q-00[12] and Q-00[12] ask nearly the same question/,
            'audit names the pair it suspects',
        );
        t.match(before.out, /memory merge Q-00[12] Q-00[12]/, 'with the command that settles it');

        const merged = await capture(() =>
            memory(['merge', 'Q-001', 'Q-002', '--reason', 'the same question twice']),
        );

        t.equal(merged.code, undefined, 'the merge succeeded');
        t.match(merged.out, /Q-002 merged into Q-001/, 'and says what it folded in');
        const faqPath = join(repo.dir, 'core/x/.github/memory/faq.md');
        const written = readFileSync(faqPath, 'utf8');
        t.notMatch(written, /### Q-002/, 'the duplicate is gone');
        t.match(
            written,
            /- Q-002 — merged into Q-001 \(\d{4}-\d{2}-\d{2}\) — the same question twice/,
            'its id stays in the ledger, naming the survivor as its successor',
        );
        t.match(written, /### Q-001/, 'the survivor stays');
        t.match(
            written,
            /Answer: It is derived; see @@doc:patterns\/memory\./,
            'and keeps the answer it had',
        );

        const after = await capture(() => memory(['audit']));
        t.notMatch(after.out, /ask nearly the same question/, 'the audit is quiet again');
        t.end();
    });
});

/** An approved plan under a throwaway repo's `plans/`, which is what makes it active. */
/**
 * A plan in a throwaway repository.
 *
 * An approved plan is claimed by this host unless the case says otherwise: a claim is what makes a
 * plan the one being executed (see `planOwnership.ts`), so a repository whose plan is approved but
 * claimed by nobody has nothing for a decision to belong to.
 */
function seedPlan(
    dir: string,
    slug = 'demo',
    status = 'approved',
    claimed: string | null | undefined = undefined,
): string {
    const claim = claimed === undefined ? (status === 'approved' ? hostname() : null) : claimed;
    const folder = join(dir, 'plans', slug);
    mkdirSync(folder, {recursive: true});
    const path = join(folder, 'plan.md');
    writeFileSync(
        path,
        [
            '---',
            `slug: ${slug}`,
            `title: ${slug} — a plan`,
            `status: ${status}`,
            `approved: 2026-11-19`,
            ...(claim ? [`claimed: ${claim}`, 'claimedAt: 2026-11-19'] : []),
            '---',
            '',
            `# ${slug}`,
            '',
            '## 3. Work breakdown',
            '',
            '- [ ] A task · area: cross-cutting',
            '',
        ].join('\n'),
    );
    return path;
}

t.test('a decision while a plan is active must say whether it belongs to it', async t => {
    const repo = tempRepo();
    try {
        const plan = seedPlan(repo.dir);
        const refused = await capture(() =>
            memory(['add', 'decision', '--title', 'A choice', '--area', 'cross-cutting']),
        );
        t.equal(refused.code, 1, 'the call fails rather than writing a decision the board misses');
        t.match(refused.err, /active plan "demo"/, 'and names the plan');
        t.match(refused.err, /--plan demo/, 'with the flag that lists it');
        t.match(refused.err, /--no-plan/, 'and the one that says it is not part of the plan');

        const notPart = await capture(() =>
            memory([
                'add',
                'decision',
                '--title',
                'A choice',
                '--area',
                'cross-cutting',
                '--no-plan',
            ]),
        );
        t.notOk(notPart.code, '--no-plan records it');
        t.notMatch(
            readFileSync(plan, 'utf8'),
            /@@D-/,
            'and the plan says nothing about a decision that is not its own',
        );

        const listed = await capture(() =>
            memory([
                'add',
                'decision',
                '--title',
                'Another choice',
                '--area',
                'cross-cutting',
                '--plan',
                'demo',
            ]),
        );
        t.notOk(listed.code, '--plan records it and lists it');
        t.match(readFileSync(plan, 'utf8'), /Another choice/, 'the board names it');
    } finally {
        repo.restore();
    }
});

t.test('a plan that is only a draft is not active', async t => {
    const repo = tempRepo();
    try {
        seedPlan(repo.dir, 'draft-plan', 'draft');
        const added = await capture(() =>
            memory(['add', 'friction', '--title', 'A surprise', '--area', 'cross-cutting']),
        );
        t.notOk(added.code, 'there is nothing to belong to, so no flag is demanded');
    } finally {
        repo.restore();
    }
});

t.test('an approved plan no host has claimed is not the active one', async t => {
    const repo = tempRepo();
    try {
        seedPlan(repo.dir, 'unclaimed', 'approved', null);
        const added = await capture(() =>
            memory(['add', 'decision', '--title', 'A choice', '--area', 'cross-cutting']),
        );
        t.notOk(added.code, 'nothing is being executed, so no flag is demanded');
    } finally {
        repo.restore();
    }
});

t.test("a plan another host claims is not this host's active plan either", async t => {
    const repo = tempRepo();
    try {
        seedPlan(repo.dir, 'theirs', 'approved', 'another-machine');
        const added = await capture(() =>
            memory(['add', 'friction', '--title', 'A surprise', '--area', 'cross-cutting']),
        );
        t.notOk(added.code, 'work here would collide with theirs, and the claim says so');
    } finally {
        repo.restore();
    }
});

t.test('a forgotten plan stays forgotten, however many approved ones remain', async t => {
    // `plans/active.json` holding `{}` is `writeActivePlan(root, undefined)` — somebody said nothing
    // is being executed. Reading it as "no pointer here, pick the newest approved plan" made that
    // write a no-op, and a repository whose remaining plans were finished long ago kept naming one of
    // them at every refusal (@@D-922). The absent pointer keeps the old fallback: a checkout that
    // predates the pointer still gets the protection (@@D-916).
    const repo = tempRepo();
    try {
        seedPlan(repo.dir);
        mkdirSync(join(repo.dir, 'plans'), {recursive: true});
        writeFileSync(join(repo.dir, 'plans', 'active.json'), '{}\n');

        const added = await capture(() =>
            memory(['add', 'decision', '--title', 'A choice', '--area', 'cross-cutting']),
        );
        t.notOk(added.code, 'an empty pointer means no plan is active');
    } finally {
        repo.restore();
    }
});

t.test('a todo and a question are unaffected by an active plan', async t => {
    const repo = tempRepo();
    try {
        seedPlan(repo.dir);
        const todo = await capture(() =>
            memory(['add', 'todo', '--title', 'Later work', '--area', 'cross-cutting']),
        );
        t.notOk(todo.code, 'a todo belongs in the work breakdown, not beside the decisions');
    } finally {
        repo.restore();
    }
});

// The shared counter cases, below the main group. Each uses `tempRepo`, which installs a fresh
// in-memory counter; a case that needs a different answer replaces the seam itself.
t.test('memory writes allocate their ids through the counter client', async t => {
    const repo = tempRepo();
    t.teardown(repo.restore);
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const calls: Array<Record<string, unknown>> = [];
    const marks = new Map<string, number>();
    setMemoryCounter(async args => {
        const payload = JSON.parse(args[1] ?? '{}') as {
            counterName: string;
            count?: number;
            atLeast?: number;
        };
        calls.push(payload);
        const base = Math.max(marks.get(payload.counterName) ?? 0, payload.atLeast ?? 0);
        const count = payload.count ?? 1;
        marks.set(payload.counterName, base + count);
        return {first: base + 1, last: base + count};
    });

    await capture(() =>
        memory(['add', 'friction', '--title', 'First finding', '--area', 'cross-cutting']),
    );
    await capture(() =>
        memory(['add', 'friction', '--title', 'Second finding', '--area', 'cross-cutting']),
    );

    const written = readFileSync(join(repo.dir, '.github/memory/friction.md'), 'utf8');
    t.match(written, /### F-001 — First finding/, 'the first add takes the first value');
    t.match(written, /### F-002 — Second finding/, 'the next add continues from the mark');
    t.same(
        calls.map(call => call.counterName),
        ['core.memory.friction', 'core.memory.friction'],
        'each add asks the counter for its kind',
    );
    t.equal(calls[1]?.atLeast, 1, 'the second call passes the local high-water mark as a floor');
    t.end();
});

t.test('a batch import reserves one range and writes it in order', async t => {
    const repo = tempRepo();
    t.teardown(repo.restore);
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    const calls: Array<Record<string, unknown>> = [];
    setMemoryCounter(async args => {
        calls.push(JSON.parse(args[1] ?? '{}') as Record<string, unknown>);
        return {first: 10, last: 12};
    });
    const batch = join(repo.dir, 'batch.json');
    writeFileSync(
        batch,
        JSON.stringify({
            kind: 'friction',
            entries: [
                {title: 'One', body: '', area: 'cross-cutting'},
                {title: 'Two', body: '', area: 'cross-cutting'},
                {title: 'Three', body: '', area: 'cross-cutting'},
            ],
        }),
    );

    const result = await capture(() => memory(['import', batch, '--apply']));

    t.equal(result.code, undefined, `the import succeeded: ${result.err}`);
    t.equal(calls.length, 1, 'one range for the whole batch');
    t.equal(calls[0]?.counterName, 'core.memory.friction', 'for the batch kind');
    t.equal(calls[0]?.count, 3, 'reserving one value per entry');
    const written = readFileSync(join(repo.dir, '.github/memory/friction.md'), 'utf8');
    for (const id of ['F-010', 'F-011', 'F-012']) {
        t.match(written, new RegExp(`### ${id} `), `${id} is in the reserved range`);
    }
    t.notMatch(result.out, /taken back from the ledger/, 'a reserved id is not a take-back');
    t.end();
});

t.test('migrate reserves its ids before touching the file', async t => {
    const repo = tempRepo();
    t.teardown(repo.restore);
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    setMemoryCounter(async () => ({first: 20, last: 21}));
    const legacy = join(repo.dir, 'legacy.md');
    writeFileSync(
        legacy,
        '# Frictions\n\n## Open\n\n- **First finding.** Detail.\n- **Second finding.** Detail.\n',
    );

    const result = await capture(() =>
        memory(['migrate', legacy, '--kind', 'friction', '--apply']),
    );

    t.equal(result.code, undefined, `the migration succeeded: ${result.err}`);
    const written = readFileSync(join(repo.dir, '.github/memory/friction.md'), 'utf8');
    t.match(written, /### F-020 — First finding/, 'first reserved id');
    t.match(written, /### F-021 — Second finding/, 'second reserved id');
    t.end();
});

t.test('renumber without --to takes the next shared id', async t => {
    const repo = tempRepo();
    t.teardown(repo.restore);
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    await capture(() =>
        memory(['add', 'todo', '--title', 'A task', '--area', 'cross-cutting']),
    );

    const result = await capture(() => memory(['renumber', 'T-001']));

    t.equal(result.code, undefined, `the renumber succeeded: ${result.err}`);
    t.match(result.out, /T-001 renumbered to T-002/, 'the next shared value is used');
    const written = readFileSync(join(repo.dir, '.github/memory/todo.md'), 'utf8');
    t.match(written, /### T-002 — A task/, 'the entry is under the new id');
    t.match(written, /- T-001 — renumbered to T-002/, 'the old id points at its successor');
    t.end();
});

t.test('renumber --to below the mark is refused unless --force', async t => {
    const repo = tempRepo();
    t.teardown(repo.restore);
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    // Pin T-001 locally, then make the shared mark sit above the target we will ask for.
    await capture(() =>
        memory([
            'add',
            'todo',
            '--id',
            'T-001',
            '--title',
            'A task',
            '--area',
            'cross-cutting',
        ]),
    );
    let mark = 5;
    setMemoryCounter(async args => {
        const payload = JSON.parse(args[1] ?? '{}') as {atLeast?: number; count?: number};
        const base = Math.max(mark, payload.atLeast ?? 0);
        const count = payload.count ?? 1;
        mark = base + count;
        return {first: base + 1, last: base + count};
    });

    const refused = await capture(() => memory(['renumber', 'T-001', '--to', 'T-003']));
    t.equal(refused.code, 1, 'a below-mark target is refused');
    t.match(refused.err, /at or below the shared counter mark/, 'and says why');
    t.notMatch(
        readFileSync(join(repo.dir, '.github/memory/todo.md'), 'utf8'),
        /### T-003/,
        'the file is untouched before the refusal',
    );

    mark = 5;
    const forced = await capture(() =>
        memory(['renumber', 'T-001', '--to', 'T-003', '--force']),
    );
    t.equal(forced.code, undefined, `--force accepts it: ${forced.err}`);
    t.match(forced.out, /accepted with --force/, 'and prints what it accepted');
    const written = readFileSync(join(repo.dir, '.github/memory/todo.md'), 'utf8');
    t.match(written, /### T-003 — A task/, 'the target is written');
    t.match(written, /- T-001 — renumbered to T-003/, 'and the old id is retired to it');

    // The counter answered 6 while accepting T-003, so the next allocation skips 6.
    await capture(() =>
        memory(['add', 'todo', '--title', 'The next task', '--area', 'cross-cutting']),
    );
    const after = readFileSync(join(repo.dir, '.github/memory/todo.md'), 'utf8');
    t.match(after, /### T-007 — The next task/, 'a later allocation skips the value force consumed');
    t.end();
});

t.test('renumber --to refuses a number retired in another file', async t => {
    const repo = tempRepo(['app/one', 'app/two']);
    t.teardown(repo.restore);
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    await capture(() =>
        memory(['add', 'todo', '--title', 'The one task', '--area', 'app/one']),
    );
    await capture(() =>
        memory(['add', 'todo', '--title', 'The other task', '--area', 'app/two']),
    );
    await capture(() => memory(['retire', 'T-002@app/two']));

    const refused = await capture(() => memory(['renumber', 'T-001@app/one', '--to', 'T-002']));

    t.equal(refused.code, 1, 'a retired line in another file is a holder');
    t.match(refused.err, /T-002 is already in use/, 'and the refusal names the id');
    t.match(refused.err, /app\/two\/\.github\/memory\/todo\.md \(retired\)/, 'and the file');
    t.end();
});

t.test('add --id refuses a holder other than the target file ledger line', async t => {
    const repo = tempRepo(['app/one', 'app/two']);
    t.teardown(repo.restore);
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    await capture(() =>
        memory(['add', 'todo', '--title', 'The one task', '--area', 'app/one']),
    );
    await capture(() =>
        memory(['add', 'todo', '--title', 'The other task', '--area', 'app/two']),
    );
    await capture(() => memory(['retire', 'T-002@app/two']));

    const refused = await capture(() =>
        memory(['add', 'todo', '--id', 'T-002', '--title', 'take back', '--area', 'app/one']),
    );
    t.equal(refused.code, 1, 'the pin is refused');
    t.match(refused.err, /T-002 is already in use/, 'naming the conflict');
    t.match(refused.err, /app\/two\/\.github\/memory\/todo\.md \(retired\)/, 'and its file');
    t.end();
});

t.test('a workspace without a route refuses a memory write and writes nothing', async t => {
    const repo = tempRepo();
    t.teardown(repo.restore);
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    setMemoryCounter();

    const result = await capture(() =>
        memory(['add', 'friction', '--title', 'No route', '--area', 'cross-cutting']),
    );

    t.equal(result.code, 1, 'the write is refused');
    t.match(result.err, /core\.counter\.next/, 'naming the route');
    t.match(result.err, /\.blong_callrc/, 'and the file search');
    t.notOk(
        existsSync(join(repo.dir, '.github/memory/friction.md')),
        'no local id was minted as a fallback',
    );
    t.end();
});

t.test('a resolved counter call that fails surfaces the gateway message', async t => {
    const repo = tempRepo();
    t.teardown(repo.restore);
    setHindsightStoreFactory(() => null);
    t.teardown(() => setHindsightStoreFactory(null));
    setMemoryCounter(async () => {
        throw new Error('Authorization denied: method "core.counter.next" not allowed');
    });

    const result = await capture(() =>
        memory(['add', 'friction', '--title', 'Denied', '--area', 'cross-cutting']),
    );

    t.equal(result.code, 1, 'the write fails');
    t.match(
        result.err,
        /Authorization denied: method "core\.counter\.next" not allowed/,
        'the gateway message survives',
    );
    t.notOk(
        existsSync(join(repo.dir, '.github/memory/friction.md')),
        'nothing was written on the failed call',
    );
    t.end();
});
