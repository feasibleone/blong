import type {IAssert} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';
import {mkdir, mkdtemp, readFile, rm, symlink, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {Readable} from 'node:stream';

import {
    fsCopy,
    fsDelete,
    fsMkdir,
    fsReadOpen,
    fsReaddir,
    fsRename,
    fsStat,
    fsWriteStream,
} from '../../../fs/fsOps.ts';
import {fsResolvePath} from '../../../fs/fsPath.ts';
import {fsShellRun} from '../../../fs/fsShell.ts';
import {FS_TEST_ROOT} from '../../../server/tests/testConfig.ts';

const readAll = async (stream: NodeJS.ReadableStream): Promise<Buffer> => {
    const chunks: Buffer[] = [];
    for await (const chunk of stream as AsyncIterable<Buffer | string>) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    return Buffer.concat(chunks);
};

const codeOf = async (work: () => Promise<unknown>): Promise<string | undefined> => {
    try {
        await work();
    } catch (error) {
        return (error as {code?: string}).code;
    }
    return undefined;
};

const setup = async (name: string) => {
    const dir = await mkdtemp(join(FS_TEST_ROOT, `${name}-`));
    const suite = join(dir, 'suite');
    const gogo = join(dir, 'gogo');
    const outside = join(dir, 'outside');
    await mkdir(suite, {recursive: true});
    await mkdir(gogo, {recursive: true});
    await mkdir(outside, {recursive: true});
    return {dir, roots: {suite, gogo}, suite, gogo, outside};
};

export default handler(({lib: {group}}) => ({
    testLibrary: () =>
        group('library')([
            async function confinementRefusesEscapes(assert: IAssert) {
                const {dir, roots, suite, outside} = await setup('confinement');
                try {
                    await symlink(outside, join(suite, 'escape'));
                    await writeFile(join(outside, 'secret.txt'), 'outside');
                    for (const bad of ['../secret.txt', 'a/../../secret.txt', '/etc/passwd']) {
                        assert.equal(
                            await codeOf(() => fsResolvePath(roots, 'suite', bad)),
                            'FS_PATH_OUTSIDE_ROOT',
                            `"${bad}" leaves the root`,
                        );
                    }
                    assert.equal(
                        await codeOf(() => fsResolvePath(roots, 'gogo/../suite', '')),
                        'FS_ROOT_UNKNOWN',
                        'a root alias cannot be escaped through another alias',
                    );
                    assert.equal(
                        await codeOf(() => fsResolvePath(roots, 'nope', 'a')),
                        'FS_ROOT_UNKNOWN',
                        'an unknown root alias is refused',
                    );
                    assert.equal(
                        await codeOf(() => fsResolvePath(roots, 'suite', 'escape/secret.txt')),
                        'FS_PATH_OUTSIDE_ROOT',
                        'a symlinked directory pointing outside is refused',
                    );
                    assert.equal(
                        await codeOf(() => fsResolvePath(roots, 'suite', 'escape/new-file.txt')),
                        'FS_PATH_OUTSIDE_ROOT',
                        'even a missing target below an escaping symlink is refused',
                    );
                    const safe = await fsResolvePath(roots, 'suite', 'ok.txt');
                    assert.equal(
                        safe.path,
                        join(suite, 'ok.txt'),
                        'an ordinary path resolves in place',
                    );
                } finally {
                    await rm(dir, {recursive: true, force: true});
                }
            },

            async function twoRootsStaySeparate(assert: IAssert) {
                const {dir, roots, suite, gogo} = await setup('two-roots');
                try {
                    await writeFile(join(suite, 'suite-only.txt'), 'suite');
                    await writeFile(join(gogo, 'gogo-only.txt'), 'gogo');
                    const suiteEntries = await fsReaddir(roots, 'suite', '');
                    const gogoEntries = await fsReaddir(roots, 'gogo', '');
                    assert.deepEqual(
                        suiteEntries.map(entry => entry.name),
                        ['suite-only.txt'],
                        'suite lists only its own file',
                    );
                    assert.deepEqual(
                        gogoEntries.map(entry => entry.name),
                        ['gogo-only.txt'],
                        'gogo lists only its own file',
                    );
                    assert.equal((await fsStat(roots, 'gogo', 'gogo-only.txt')).type, 'file');
                    assert.equal((await fsStat(roots, 'suite', '')).type, 'directory');
                } finally {
                    await rm(dir, {recursive: true, force: true});
                }
            },

            async function streamedReadAndWriteRoundTrip(assert: IAssert) {
                const {dir, roots, suite} = await setup('round-trip');
                try {
                    const content = Buffer.alloc(64 * 1024);
                    for (let index = 0; index < content.length; index += 1) {
                        content[index] = (index * 13 + 5) % 256;
                    }
                    const written = await fsWriteStream(
                        roots,
                        'suite',
                        'nested/dir/blob.bin',
                        Readable.from(content),
                        1024 * 1024,
                    );
                    assert.equal(written.size, content.length, 'the write reports its size');
                    assert.ok(
                        (await readFile(join(suite, 'nested/dir/blob.bin'))).equals(content),
                        'the bytes are on disk',
                    );
                    const open = await fsReadOpen(
                        roots,
                        'suite',
                        'nested/dir/blob.bin',
                        1024 * 1024,
                    );
                    assert.equal(open.size, content.length, 'the read reports its size');
                    assert.ok(
                        (await readAll(open.stream)).equals(content),
                        'the bytes stream back',
                    );
                } finally {
                    await rm(dir, {recursive: true, force: true});
                }
            },

            async function limitsRefuseWithoutLeavingPartialFiles(assert: IAssert) {
                const {dir, roots, suite} = await setup('limits');
                try {
                    assert.equal(
                        await codeOf(() =>
                            fsWriteStream(
                                roots,
                                'suite',
                                'too-big.bin',
                                Readable.from(Buffer.alloc(2048)),
                                1024,
                            ),
                        ),
                        'FS_TOO_LARGE',
                        'a write above the limit is refused',
                    );
                    assert.equal(
                        await codeOf(() => fsStat(roots, 'suite', 'too-big.bin')),
                        'ENOENT',
                        'the partial file is removed',
                    );
                    await writeFile(join(suite, 'large.bin'), Buffer.alloc(2048));
                    assert.equal(
                        await codeOf(() => fsReadOpen(roots, 'suite', 'large.bin', 1024)),
                        'FS_TOO_LARGE',
                        'a read above the limit is refused',
                    );
                } finally {
                    await rm(dir, {recursive: true, force: true});
                }
            },

            async function shellRunIsBoundedAndAbortable(assert: IAssert) {
                const {dir, roots} = await setup('shell');
                try {
                    const framesOf = async (params: Parameters<typeof fsShellRun>[0]) => {
                        const frames = [];
                        for await (const frame of fsShellRun(params)) frames.push(frame);
                        return frames;
                    };
                    const suite = roots.suite;
                    const timedOut = await framesOf({
                        command: 'sleep 5',
                        cwd: suite,
                        timeoutMs: 100,
                        maxOutputBytes: 1024 * 1024,
                    });
                    const timeoutExit = timedOut.at(-1);
                    assert.equal(timeoutExit?.type, 'exit', 'a timeout ends with the exit frame');
                    assert.equal(timeoutExit?.reason, 'timeout', 'the frame names the timeout');
                    assert.equal(timeoutExit?.code, 124, 'and carries the timeout code');

                    const limited = await framesOf({
                        command: 'yes abc | head -c 200000',
                        cwd: suite,
                        timeoutMs: 5000,
                        maxOutputBytes: 2048,
                    });
                    const limitExit = limited.at(-1);
                    assert.equal(
                        limitExit?.reason,
                        'outputLimit',
                        'the output ceiling ends the command',
                    );
                    assert.equal(limitExit?.code, 137, 'with the ceiling code');

                    const controller = new AbortController();
                    const started = Date.now();
                    const timer = setTimeout(() => controller.abort(), 50);
                    const aborted = await framesOf({
                        command: 'sleep 5',
                        cwd: suite,
                        timeoutMs: 5000,
                        maxOutputBytes: 1024 * 1024,
                        signal: controller.signal,
                    });
                    clearTimeout(timer);
                    assert.ok(Date.now() - started < 2000, 'an abort kills the command promptly');
                    assert.equal(
                        aborted.at(-1)?.reason,
                        'aborted',
                        'the exit frame names the abort',
                    );
                    assert.equal(aborted.at(-1)?.code, 130, 'and carries the abort code');
                } finally {
                    await rm(dir, {recursive: true, force: true});
                }
            },

            async function directoryAndOverwriteSemantics(assert: IAssert) {
                const {dir, roots, suite} = await setup('semantics');
                try {
                    await fsMkdir(roots, 'suite', 'a/b/c');
                    assert.equal((await fsStat(roots, 'suite', 'a/b/c')).type, 'directory');
                    await writeFile(join(suite, 'a/b/c/file.txt'), 'one');
                    assert.equal(
                        await codeOf(() => fsDelete(roots, 'suite', 'a', false)),
                        'ENOTEMPTY',
                        'deleting a non-empty directory non-recursively is refused',
                    );
                    await fsDelete(roots, 'suite', 'a', true);
                    assert.equal(await codeOf(() => fsStat(roots, 'suite', 'a')), 'ENOENT');

                    await writeFile(join(suite, 'old.txt'), 'old');
                    await writeFile(join(suite, 'new.txt'), 'new');
                    assert.equal(
                        await codeOf(() => fsRename(roots, 'suite', 'old.txt', 'new.txt', false)),
                        'FS_EXISTS',
                        'rename without overwrite refuses an existing destination',
                    );
                    await fsRename(roots, 'suite', 'old.txt', 'new.txt', true);
                    assert.equal(
                        await readFile(join(suite, 'new.txt'), 'utf8'),
                        'old',
                        'overwrite replaces the destination',
                    );

                    await writeFile(join(suite, 'source.txt'), 'source');
                    assert.equal(
                        await codeOf(() => fsCopy(roots, 'suite', 'source.txt', 'new.txt', false)),
                        'FS_EXISTS',
                        'copy without overwrite refuses an existing destination',
                    );
                    await fsCopy(roots, 'suite', 'source.txt', 'new.txt', true);
                    assert.equal(await readFile(join(suite, 'new.txt'), 'utf8'), 'source');
                    await fsCopy(roots, 'suite', 'source.txt', 'copied/deep.txt', false);
                    assert.equal(
                        await readFile(join(suite, 'copied/deep.txt'), 'utf8'),
                        'source',
                        'copy creates the destination directory',
                    );
                    await fsMkdir(roots, 'suite', 'tree/inner');
                    await writeFile(join(suite, 'tree/inner/x.txt'), 'x');
                    await fsCopy(roots, 'suite', 'tree', 'tree-copy', false);
                    assert.equal(
                        await readFile(join(suite, 'tree-copy/inner/x.txt'), 'utf8'),
                        'x',
                        'directory copy is recursive',
                    );
                } finally {
                    await rm(dir, {recursive: true, force: true});
                }
            },
        ]),
}));
