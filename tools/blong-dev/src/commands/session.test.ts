import {mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';

import {test} from 'tap';

import {session} from './session.ts';

interface ICaptured {
    out: string;
    err: string;
    code: number | undefined;
}

const captureStream = (
    chunks: string[],
): NodeJS.WritableStream =>
    ({
        write(chunk: unknown): boolean {
            chunks.push(String(chunk));
            return true;
        },
    }) as unknown as NodeJS.WritableStream;

async function run(
    args: string[],
    input = '',
    isTTY = false,
): Promise<ICaptured> {
    const out: string[] = [];
    const err: string[] = [];
    const previousCode = process.exitCode;
    process.exitCode = undefined;
    try {
        await session(args, {
            stdin: Readable.from(input === '' ? [] : [input]),
            stdout: captureStream(out),
            stderr: captureStream(err),
            isTTY,
        });
        return {out: out.join(''), err: err.join(''), code: process.exitCode};
    } finally {
        process.exitCode = previousCode;
    }
}

const sessionFixture = (
    home: string,
    id: string,
    options: {
        title: string;
        updatedAt: string;
        model: string;
        malformed?: boolean;
    },
): string => {
    const dir = join(home, 'session-state', id);
    mkdirSync(dir, {recursive: true});
    writeFileSync(
        join(dir, 'workspace.yaml'),
        [
            `id: ${id}`,
            `cwd: /work/${id}`,
            'repository: feasibleone/blong',
            'branch: main',
            `name: ${JSON.stringify(options.title)}`,
            'created_at: 2026-12-14T09:00:00Z',
            `updated_at: ${options.updatedAt}`,
            '',
        ].join('\n'),
    );
    const lines = [
        JSON.stringify({
            type: 'session.start',
            timestamp: '2026-12-14T09:00:01Z',
            data: {sessionId: id, startTime: '2026-12-14T09:00:01Z', selectedModel: options.model},
        }),
        JSON.stringify({
            type: 'user.message',
            timestamp: '2026-12-14T09:00:02Z',
            data: {content: `Prompt for ${options.title}`},
        }),
        ...(options.malformed ? ['not json'] : []),
        JSON.stringify({
            type: 'assistant.message',
            timestamp: '2026-12-14T09:00:03Z',
            data: {content: `Answer for ${options.title}`},
        }),
    ];
    writeFileSync(join(dir, 'events.jsonl'), lines.join('\n'));
    return dir;
};

const fixture = (): {home: string; dirs: Record<string, string>; dispose: () => void} => {
    const home = mkdtempSync(join(tmpdir(), 'blong-dev-session-'));
    const dirs = {
        older: sessionFixture(home, 'aaaa1111-1111-4111-8111-111111111111', {
            title: 'Older session',
            updatedAt: '2026-12-14T10:00:00Z',
            model: 'model-old',
        }),
        middle: sessionFixture(home, 'aaaa2222-2222-4222-8222-222222222222', {
            title: 'Middle session',
            updatedAt: '2026-12-15T10:00:00Z',
            model: 'model-mid',
            malformed: true,
        }),
        newest: sessionFixture(home, 'bbbb3333-3333-4333-8333-333333333333', {
            title: 'Newest session',
            updatedAt: '2026-12-16T10:00:00Z',
            model: 'deepseek-flash',
        }),
    };
    return {home, dirs, dispose: () => rmSync(home, {recursive: true, force: true})};
};

test('session list prints sessions newest first and --json exposes the fields', async t => {
    const {home, dispose} = fixture();
    t.teardown(dispose);
    const listed = await run(['list', '--home', home]);
    t.equal(listed.code, undefined, 'a clean list exits zero');
    const lines = listed.out.trim().split('\n');
    t.equal(lines.length, 3, 'one line per session');
    t.match(lines[0]!, /^bbbb3333\s+2026-12-16 10:00\s+deepseek-flash\s+feasibleone\/blong@main\s+Newest session$/);
    t.match(lines[1]!, /^aaaa2222\s+2026-12-15 10:00\s+model-mid\s+feasibleone\/blong@main\s+Middle session$/);
    t.match(lines[2]!, /^aaaa1111\s+2026-12-14 10:00\s+model-old\s+feasibleone\/blong@main\s+Older session$/);

    const json = await run(['list', '--home', home, '--json']);
    const rows = JSON.parse(json.out) as Array<Record<string, unknown>>;
    t.equal(rows.length, 3);
    t.equal(rows[0]?.id, 'bbbb3333-3333-4333-8333-333333333333');
    t.equal(rows[0]?.title, 'Newest session');
    t.equal(rows[0]?.model, 'deepseek-flash');
    t.equal(rows[0]?.repository, 'feasibleone/blong');
    t.equal(rows[0]?.branch, 'main');
    t.equal(rows[0]?.turns, 1);
    t.end();
});

test('session export resolves an id prefix, a full id, a directory and an events.jsonl path', async t => {
    const {home, dirs, dispose} = fixture();
    t.teardown(dispose);
    const byPrefix = await run(['export', 'bbbb', '--home', home]);
    t.equal(byPrefix.code, undefined);
    t.match(byPrefix.out, /^# Newest session\n/);
    t.match(byPrefix.out, /## Conversation/);

    const byFull = await run([
        'export',
        'aaaa2222-2222-4222-8222-222222222222',
        '--home',
        home,
    ]);
    t.match(byFull.out, /^# Middle session\n/);
    t.match(byFull.out, /- Malformed lines: 1/, 'malformed lines are skipped and counted');

    const byDir = await run(['export', dirs.newest!, '--home', home]);
    t.equal(byDir.out, byPrefix.out, 'a session directory resolves to the same document');

    const byEvents = await run(['export', join(dirs.newest!, 'events.jsonl'), '--home', home]);
    t.equal(byEvents.out, byPrefix.out, 'an events.jsonl path resolves to the same document');
    t.end();
});

test('session export fails clearly on ambiguity, missing sessions and a non-TTY', async t => {
    const {home, dispose} = fixture();
    t.teardown(dispose);
    const ambiguous = await run(['export', 'aaaa', '--home', home]);
    t.equal(ambiguous.code, 1, 'an ambiguous prefix exits non-zero');
    t.match(ambiguous.err, /ambiguous/, 'and says the prefix matches more than one session');

    const missing = await run(['export', 'zzzz', '--home', home]);
    t.equal(missing.code, 1);
    t.match(missing.err, /no Copilot session matches "zzzz"/);

    const noId = await run(['export', '--home', home]);
    t.equal(noId.code, 1, 'no id without a terminal exits non-zero');
    t.match(noId.err, /not a terminal/);
    t.end();
});

test('session export selects from a piped answer on a terminal, and supports --latest and --out', async t => {
    const {home, dispose} = fixture();
    t.teardown(dispose);
    const interactive = await run(['export', '--home', home], '2\n', true);
    t.equal(interactive.code, undefined, 'a piped selection on a terminal succeeds');
    t.match(interactive.out, /Select a Copilot session:/);
    t.match(interactive.out, /Session \[1-3\]: /);
    t.match(interactive.out, /^# Middle session\n/m, 'the chosen row is exported');

    const latest = await run(['export', '--home', home, '--latest']);
    t.equal(latest.code, undefined);
    t.match(latest.out, /^# Newest session\n/);

    const outFile = join(home, 'out', 'transcript.md');
    const written = await run(['export', 'bbbb', '--home', home, '--out', outFile]);
    t.equal(written.code, undefined);
    t.equal(written.out, '', '--out writes the file rather than stdout');
    t.equal(readFileSync(outFile, 'utf8'), latest.out, 'the written document is the same Markdown');
    t.end();
});
