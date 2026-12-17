/**
 * End-to-end test of the memory git merge driver: install it in a real temporary
 * repository and merge two branches over one memory file.
 */

import {execFileSync, spawnSync} from 'node:child_process';
import {chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

import {test} from 'tap';

import {entryLines} from '../memory/memoryEdit.ts';

const CLI = resolve(dirname(fileURLToPath(import.meta.url)), '../../bin/blong-dev.ts');

function run(cwd: string, command: string, args: string[], env?: NodeJS.ProcessEnv): void {
    execFileSync(command, args, {cwd, stdio: 'pipe', env: {...process.env, ...env}});
}

function cli(cwd: string, args: string[]): string {
    return execFileSync(process.execPath, [CLI, ...args], {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
    });
}

function entry(id: string, title: string, body = 'Body.'): string {
    return `${entryLines(id, title, {date: '2026-01-01', area: 'cross-cutting', status: 'open'}, [
        body,
    ]).join('\n')}\n\n`;
}

function repoWithToyMemory(): string {
    const dir = mkdtempSync(join(tmpdir(), 'blong-merge-driver-'));
    writeFileSync(join(dir, 'rush.json'), JSON.stringify({projects: []}));
    mkdirSync(join(dir, '.github/memory'), {recursive: true});
    writeFileSync(
        join(dir, '.github/memory/todo.md'),
        `# Todo\n\n## Open\n\n${entry('T-001', 'Base task')}`,
    );
    run(dir, 'git', ['init', '-q', '-b', 'main']);
    run(dir, 'git', ['config', 'user.email', 'test@example.com']);
    run(dir, 'git', ['config', 'user.name', 'Test']);
    run(dir, 'git', ['add', '-A']);
    run(dir, 'git', ['commit', '-q', '-m', 'base']);
    return dir;
}

/** A PATH shim so git's driver command resolves to the build under test. */
function shimBin(dir: string): string {
    const bin = join(dir, 'bin');
    mkdirSync(bin, {recursive: true});
    const shim = join(bin, 'blong-dev');
    writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${CLI}" "$@"\n`);
    chmodSync(shim, 0o755);
    return bin;
}

test('merge-driver install sets the git config and .gitattributes', async t => {
    const dir = repoWithToyMemory();
    t.teardown(() => rmSync(dir, {recursive: true, force: true}));

    cli(dir, ['git', 'merge-driver', 'install']);
    const driver = execFileSync('git', ['config', '--get', 'merge.blong-memory.driver'], {
        cwd: dir,
        encoding: 'utf8',
    }).trim();
    t.equal(driver, 'blong-dev memory merge %O %A %B %L', 'driver command installed');
    const attributes = readFileSync(join(dir, '.gitattributes'), 'utf8');
    t.match(attributes, /^\.github\/memory\/\*\.md merge=blong-memory$/m, 'root pattern');
    t.match(
        attributes,
        /^\*\/\*\/\.github\/memory\/\*\.md merge=blong-memory$/m,
        'package pattern',
    );
    t.end();
});

test('two branches adding different entries merge cleanly through the driver', async t => {
    const dir = repoWithToyMemory();
    t.teardown(() => rmSync(dir, {recursive: true, force: true}));
    cli(dir, ['git', 'merge-driver', 'install']);
    const path = join(dir, '.github/memory/todo.md');

    run(dir, 'git', ['checkout', '-q', '-b', 'ours']);
    writeFileSync(
        path,
        `# Todo\n\n## Open\n\n${entry('T-001', 'Base task')}${entry('T-002', 'Ours task')}`,
    );
    run(dir, 'git', ['commit', '-q', '-am', 'ours']);

    run(dir, 'git', ['checkout', '-q', 'main']);
    run(dir, 'git', ['checkout', '-q', '-b', 'theirs']);
    writeFileSync(
        path,
        `# Todo\n\n## Open\n\n${entry('T-001', 'Base task')}${entry('T-003', 'Theirs task')}`,
    );
    run(dir, 'git', ['commit', '-q', '-am', 'theirs']);

    run(dir, 'git', ['checkout', '-q', 'ours']);
    const bin = shimBin(dir);
    const merged = spawnSync('git', ['merge', '--no-edit', 'theirs'], {
        cwd: dir,
        encoding: 'utf8',
        env: {...process.env, PATH: `${bin}:${process.env['PATH'] ?? ''}`},
    });
    t.equal(merged.status, 0, `merge succeeded: ${merged.stderr}`);

    const text = readFileSync(path, 'utf8');
    t.match(text, /### T-002 — Ours task/, 'ours kept');
    t.match(text, /### T-003 — Theirs task/, 'theirs kept');
    t.ok(text.indexOf('T-002') < text.indexOf('T-003'), 'canonical numeric order after merge');

    // The merged file passes the memory gate.
    const check = spawnSync(process.execPath, [CLI, 'memory', 'check', '--no-spell'], {
        cwd: dir,
        encoding: 'utf8',
    });
    t.equal(check.status, 0, `memory check passes: ${check.stderr}`);
    t.end();
});

test('the driver exits non-zero and writes markers naming the entry id on a real conflict', async t => {
    const dir = repoWithToyMemory();
    t.teardown(() => rmSync(dir, {recursive: true, force: true}));
    cli(dir, ['git', 'merge-driver', 'install']);
    const path = join(dir, '.github/memory/todo.md');

    run(dir, 'git', ['checkout', '-q', '-b', 'ours']);
    writeFileSync(path, `# Todo\n\n## Open\n\n${entry('T-001', 'Base task', 'Our change.')}`);
    run(dir, 'git', ['commit', '-q', '-am', 'ours']);

    run(dir, 'git', ['checkout', '-q', 'main']);
    run(dir, 'git', ['checkout', '-q', '-b', 'theirs']);
    writeFileSync(path, `# Todo\n\n## Open\n\n${entry('T-001', 'Base task', 'Their change.')}`);
    run(dir, 'git', ['commit', '-q', '-am', 'theirs']);

    run(dir, 'git', ['checkout', '-q', 'ours']);
    const bin = shimBin(dir);
    const merged = spawnSync('git', ['merge', '--no-edit', 'theirs'], {
        cwd: dir,
        encoding: 'utf8',
        env: {...process.env, PATH: `${bin}:${process.env['PATH'] ?? ''}`},
    });
    t.ok(merged.status !== 0, 'merge fails with a conflict');
    const text = readFileSync(path, 'utf8');
    t.match(text, /<<<<<<< /, 'conflict markers written');
    t.match(text, /Our change\./, 'ours preserved');
    t.match(text, /Their change\./, 'theirs preserved');
    t.match(merged.stderr + merged.stdout, /T-001/, 'the message names the entry id');
    t.end();
});
