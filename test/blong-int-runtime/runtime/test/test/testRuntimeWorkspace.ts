import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {handler, type IAssert} from '@feasibleone/blong';

import {
    WorkspaceCommandDisabled,
    WorkspaceCommandTimeout,
    WorkspaceEscape,
} from '../../../../../core/blong-gogo/src/adapter/impl/workspacePath.ts';
import {
    workspacePrepare,
    workspaceRun,
} from '../../../../../core/blong-gogo/src/adapter/impl/workspaceFs.ts';

type StepMeta = {$meta: Record<string, unknown>};

const root = () => join(tmpdir(), `blong-int-runtime-workspace-${process.pid}`);

export default handler(
    ({
        lib: {group},
        handler: {
            workspaceRepoPrepare,
            workspaceRepoRollback,
            workspaceRepoRemove,
            workspaceFileRead,
            workspaceFileWrite,
            workspaceFileList,
            workspaceCommandRun,
        },
    }) => ({
        testRuntimeWorkspace: ({name = 'runtime workspace'}: {name?: string} = {}) =>
            group(name)([
                async function prepareReadWriteList(assert: IAssert, {$meta}: StepMeta) {
                    const ticketId = 'runtime-ticket';
                    const prepared = (await workspaceRepoPrepare({ticketId}, $meta)) as {
                        workspacePath?: string;
                    };
                    assert.equal(prepared.workspacePath, join(root(), ticketId));
                    const written = (await workspaceFileWrite(
                        {ticketId, path: 'notes/hello.txt', content: 'hello workspace'},
                        $meta,
                    )) as {path?: string; bytes?: number};
                    assert.ok(String(written.path).startsWith(root()));
                    assert.equal(written.bytes, 'hello workspace'.length);
                    const read = (await workspaceFileRead(
                        {ticketId, path: 'notes/hello.txt'},
                        $meta,
                    )) as {content?: string};
                    assert.equal(read.content, 'hello workspace');
                    const listed = (await workspaceFileList({ticketId, path: 'notes'}, $meta)) as {
                        entries: Array<{name: string; kind: string; bytes?: number}>;
                    };
                    assert.deepEqual(listed.entries, [
                        {name: 'hello.txt', kind: 'file', bytes: 'hello workspace'.length},
                    ]);
                    const missing = (await workspaceFileList(
                        {ticketId: 'never-prepared'},
                        $meta,
                    )) as {entries?: unknown[]};
                    assert.deepEqual(missing.entries, [], 'listing a missing ticket is empty');
                    return {ticketId, workspacePath: prepared.workspacePath};
                },

                async function confinementRefusals(
                    assert: IAssert,
                    {$meta, prepareReadWriteList}: StepMeta & {prepareReadWriteList: Promise<unknown>},
                ) {
                    await prepareReadWriteList;
                    await assert.rejects(
                        async () =>
                            workspaceFileRead(
                                {ticketId: 'runtime-ticket', path: '../outside.txt'},
                                $meta,
                            ),
                        (error: unknown) =>
                            error instanceof WorkspaceEscape &&
                            /leaves the workspace/.test(error.message),
                        'parent traversal is refused',
                    );
                    await assert.rejects(
                        async () =>
                            workspaceFileRead(
                                {ticketId: 'runtime-ticket', path: '/etc/passwd'},
                                $meta,
                            ),
                        (error: unknown) =>
                            error instanceof WorkspaceEscape && /absolute path/.test(error.message),
                        'absolute path is refused',
                    );
                    await assert.rejects(
                        async () => workspaceRepoPrepare({ticketId: '../escape'}, $meta),
                        (error: unknown) => error instanceof WorkspaceEscape,
                        'unsafe ticket id is refused',
                    );
                    const direct = await workspaceRun(
                        {root: root(), shell: {enabled: false}},
                        {ticketId: 'runtime-ticket', command: process.execPath, args: ['-v']},
                    ).catch((error: unknown) => error);
                    assert.ok(
                        direct instanceof WorkspaceCommandDisabled,
                        'a disabled shell refuses with WorkspaceCommandDisabled',
                    );
                    const timedOut = await workspaceRun(
                        {
                            root: root(),
                            shell: {enabled: true, timeoutMs: 100},
                        },
                        {
                            ticketId: 'runtime-ticket',
                            command: process.execPath,
                            args: ['-e', 'setTimeout(() => {}, 5000)'],
                            timeoutMs: 100,
                        },
                    ).catch((error: unknown) => error);
                    assert.ok(
                        timedOut instanceof WorkspaceCommandTimeout,
                        'a long command is killed with WorkspaceCommandTimeout',
                    );
                    assert.equal(
                        (await workspaceRun(
                            {root: root(), shell: {enabled: true}},
                            {
                                ticketId: 'runtime-ticket',
                                command: process.execPath,
                                args: ['-e', 'process.stdout.write("ok")'],
                            },
                        )).stdout,
                        'ok',
                        'enabled shell runs argv without a shell',
                    );
                    return {refused: true};
                },

                async function gitRollbackAndBase(
                    assert: IAssert,
                    {$meta, confinementRefusals}: StepMeta & {confinementRefusals: Promise<unknown>},
                ) {
                    await confinementRefusals;
                    const ticketId = 'git-ticket';
                    await workspaceRepoPrepare({ticketId}, $meta);
                    await workspaceFileWrite({ticketId, path: 'README.md', content: 'base'}, $meta);
                    const git = async (args: string[]) => {
                        const result = (await workspaceCommandRun(
                            {ticketId, command: 'git', args},
                            $meta,
                        )) as {exitCode: number; stdout: string; stderr: string};
                        assert.equal(result.exitCode, 0, `git ${args[0]} succeeds: ${result.stderr}`);
                        return result.stdout.trim();
                    };
                    await git(['init', '-b', 'main']);
                    await git(['config', 'user.email', 'runtime@example.test']);
                    await git(['config', 'user.name', 'Runtime Test']);
                    await git(['add', '.']);
                    await git(['commit', '-m', 'base']);
                    const baseCommit = await git(['rev-parse', 'HEAD']);
                    await workspaceFileWrite({ticketId, path: 'README.md', content: 'changed'}, $meta);
                    await workspaceFileWrite({ticketId, path: 'untracked.txt', content: 'x'}, $meta);
                    const rolled = (await workspaceRepoRollback({ticketId}, $meta)) as {
                        restored?: boolean;
                    };
                    assert.equal(rolled.restored, true, 'rollback restores tracked files');
                    const afterRollback = (await workspaceFileRead(
                        {ticketId, path: 'README.md'},
                        $meta,
                    )) as {content?: string};
                    assert.equal(afterRollback.content, 'base', 'tracked content restored');
                    const entries = (await workspaceFileList({ticketId}, $meta)) as {
                        entries: Array<{name: string}>;
                    };
                    assert.ok(
                        !entries.entries.some(entry => entry.name === 'untracked.txt'),
                        'untracked file removed by rollback',
                    );
                    await workspaceFileWrite({ticketId, path: 'README.md', content: 'second'}, $meta);
                    await git(['add', '.']);
                    await git(['commit', '-m', 'second']);
                    const byCommit = (await workspaceRepoRollback(
                        {ticketId, baseCommit},
                        $meta,
                    )) as {restored?: boolean; baseCommit?: string};
                    assert.equal(byCommit.restored, true);
                    assert.equal(byCommit.baseCommit, baseCommit);
                    const restored = (await workspaceFileRead(
                        {ticketId, path: 'README.md'},
                        $meta,
                    )) as {content?: string};
                    assert.equal(restored.content, 'base', 'explicit base commit resets the repo');

                    const templateId = 'template-build';
                    await workspaceRepoPrepare({ticketId: templateId}, $meta);
                    await workspaceFileWrite(
                        {ticketId: templateId, path: 'template.txt', content: 'from template'},
                        $meta,
                    );
                    const templateGit = async (args: string[]) => {
                        const result = (await workspaceCommandRun(
                            {ticketId: templateId, command: 'git', args},
                            $meta,
                        )) as {exitCode: number; stdout: string; stderr: string};
                        assert.equal(result.exitCode, 0, `git ${args[0]} succeeds: ${result.stderr}`);
                        return result.stdout.trim();
                    };
                    await templateGit(['init', '-b', 'main']);
                    await templateGit(['config', 'user.email', 'runtime@example.test']);
                    await templateGit(['config', 'user.name', 'Runtime Test']);
                    await templateGit(['add', '.']);
                    await templateGit(['commit', '-m', 'template']);
                    const templated = await workspacePrepare(
                        {root: root(), template: join(root(), templateId)},
                        {ticketId: 'from-template'},
                    );
                    assert.ok(templated.baseCommit, 'prepared workspace carries the template commit');
                    assert.equal(templated.branch, 'main');
                    assert.equal(templated.templateBranch, 'main');
                    const copied = (await workspaceFileRead(
                        {ticketId: 'from-template', path: 'template.txt'},
                        $meta,
                    )) as {content?: string};
                    assert.equal(copied.content, 'from template', 'template contents copied');
                    await workspaceRepoRemove({ticketId: 'from-template'}, $meta);
                    await workspaceRepoRemove({ticketId: templateId}, $meta);
                    await workspaceRepoRemove({ticketId}, $meta);
                    return {baseCommit};
                },

                async function commandAndCleanup(
                    assert: IAssert,
                    {$meta, gitRollbackAndBase}: StepMeta & {gitRollbackAndBase: Promise<unknown>},
                ) {
                    await gitRollbackAndBase;
                    const ticketId = 'runtime-ticket';
                    const result = (await workspaceCommandRun(
                        {
                            ticketId,
                            command: process.execPath,
                            args: [
                                '-e',
                                'process.stdout.write(process.cwd()+"|"+(process.env.RT_TEST||"")); process.stderr.write("err")',
                            ],
                            env: {RT_TEST: 'passed'},
                        },
                        $meta,
                    )) as {exitCode: number; stdout: string; stderr: string};
                    assert.equal(result.exitCode, 0);
                    assert.equal(result.stdout, `${join(root(), ticketId)}|passed`);
                    assert.equal(result.stderr, 'err');
                    const removed = (await workspaceRepoRemove({ticketId}, $meta)) as {
                        removed?: boolean;
                    };
                    assert.equal(removed.removed, true);
                    const afterRemove = (await workspaceFileList({ticketId}, $meta)) as {
                        entries?: unknown[];
                    };
                    assert.deepEqual(afterRemove.entries, [], 'removed workspace is gone');
                    await rm(root(), {recursive: true, force: true});
                    const left = await import('node:fs/promises').then(fs =>
                        fs.readdir(tmpdir()).then(names =>
                            names.filter(entry =>
                                entry.startsWith(`blong-int-runtime-workspace-${process.pid}`),
                            ),
                        ),
                    );
                    assert.deepEqual(left, [], 'no workspace files are left behind');
                    return {removed: true};
                },
            ]),
    }),
);
