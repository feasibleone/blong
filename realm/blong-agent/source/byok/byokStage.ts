import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

import {pathToFileURL} from 'node:url';
import type {IByokSim} from './byokSim.ts';
import type {ICopilotRuntime} from './copilotRuntime.ts';

/**
 * `byokStage.ts` — one isolated run: a temporary repository, state directories and database.
 *
 * The lifecycle test never touches the developer's checkout, runtime state or production database:
 * every artifact is under a fresh temp root or a uniquely named MySQL database, both removed at
 * teardown (`@@D-1371`).
 */
export interface IByokStage {
    root: string;
    repo: string;
    home: string;
    copilotState: string;
    database: string;
    /** Config overrides for the trailing `byok` intent (database name and schema/seed flags). */
    env: Record<string, string>;
    /** Writes the temporary repo's `.blong_callrc` once the suite's gateway port is known. */
    writeCallRc: (gatewayPort: number) => string;
    teardown: () => Promise<void>;
}

export interface IStageIsolation {
    ok: boolean;
    problems: string[];
    counterUrl?: string;
    rcPath?: string;
}

const realRepoRoot = (): string => {
    try {
        return fileURLToPath(new URL('../../../../', import.meta.url));
    } catch {
        return process.cwd();
    }
};

const git = (repo: string, args: string[]): string =>
    execFileSync('git', args, {
        cwd: repo,
        encoding: 'utf8',
        env: {...process.env, GIT_TERMINAL_PROMPT: '0'},
    }).trim();

const databaseConnection = () => ({
    host: process.env['BLONG_BYOK_DB_HOST'] ?? '127.0.0.1',
    port: Number(process.env['BLONG_BYOK_DB_PORT'] ?? 3306),
    user: process.env['BLONG_BYOK_DB_USER'] ?? 'blong-admin',
    password: process.env['BLONG_BYOK_DB_PASSWORD'] ?? 'password',
});

const mysqlPromise = async (): Promise<{
    createConnection: (options: Record<string, unknown>) => Promise<{
        query: (sql: string) => Promise<unknown>;
        end: () => Promise<void>;
    }>;
}> => {
    const require = createRequire(join(realRepoRoot(), 'core/blong-gogo/package.json'));
    return (await import(require.resolve('mysql2/promise'))) as never;
};

/** Read the throwaway database's `core_counter` rows, for the isolation assertion. */
export const readByokCounters = async (
    database: string,
): Promise<Array<{counterName: string; counterValue: number}>> => {
    const mysql = await mysqlPromise();
    const connection = await mysql.createConnection(databaseConnection());
    try {
        const rows = (await connection.query(
            `SELECT counterName, counterValue FROM \`${database}\`.core_counter`,
        )) as [Array<{counterName: string; counterValue: number | string}>];
        return (rows[0] ?? []).map(row => ({
            counterName: String(row.counterName),
            counterValue: Number(row.counterValue),
        }));
    } finally {
        await connection.end();
    }
};

/** Drop the throwaway database, ignoring one that was never created. */
export const dropByokDatabase = async (database: string): Promise<void> => {
    if (!/^blong_agent_byok_[a-z0-9_]+$/.test(database)) return;
    try {
        const mysql = await mysqlPromise();
        const connection = await mysql.createConnection(databaseConnection());
        try {
            await connection.query(`DROP DATABASE IF EXISTS \`${database}\``);
        } finally {
            await connection.end();
        }
    } catch (error) {
        process.stderr.write(
            `byokStage: could not drop ${database}: ${String((error as Error)?.message ?? error)}\n`,
        );
    }
};

const seedMemoryHeaders = (repo: string): void => {
    const dir = join(repo, '.github/memory');
    mkdirSync(dir, {recursive: true});
    const headers: Record<string, string> = {
        'todo.md': '# Todo\n',
        'decision.md': '# Decisions\n\n## Active\n',
        'friction.md': '# Frictions\n\n## Open\n',
        'faq.md': '# FAQ\n\n## Open\n\n## Answered\n',
    };
    for (const [name, text] of Object.entries(headers)) {
        const path = join(dir, name);
        if (!existsSync(path)) writeFileSync(path, text, 'utf8');
    }
};

/** Create the temporary repository, state directories and database coordinates for one run. */
export const createByokStage = async (): Promise<IByokStage> => {
    const root = mkdtempSync(join(tmpdir(), 'blong-agent-byok-'));
    const repo = join(root, 'repo');
    const home = join(root, 'home');
    const copilotState = join(root, 'copilot-state');
    for (const dir of [repo, home, copilotState]) mkdirSync(dir, {recursive: true});

    writeFileSync(
        join(repo, 'rush.json'),
        `${JSON.stringify(
            {
                projects: [
                    {
                        packageName: '@feasibleone/blong-agent',
                        projectFolder: 'realm/blong-agent',
                    },
                ],
            },
            null,
            4,
        )}\n`,
        'utf8',
    );
    writeFileSync(
        join(repo, '.gitignore'),
        'plans/\n.blong_*\nnode_modules/\n.ci-report/\n.tap/\n.pr-created\n',
        'utf8',
    );
    // A local bare remote and a `gh` shim in the workspace: the PR delivery path pushes a branch
    // and opens a pull request without touching GitHub (`@@D-1544`).
    const remote = join(root, 'remote.git');
    execFileSync('git', ['init', '--bare', remote], {stdio: 'ignore'});
    const ghShim = join(repo, 'gh');
    writeFileSync(
        ghShim,
        [
            '#!/bin/sh',
            'if [ "$1" = "pr" ] && [ "$2" = "create" ]; then',
            '  printf "%s\\n" "$*" > .pr-created',
            '  echo "https://example.test/feasibleone/blong/pull/1"',
            '  exit 0',
            'fi',
            'if [ "$1" = "--version" ]; then',
            '  echo "gh version 2.0.0"',
            '  exit 0',
            'fi',
            'exit 1',
            '',
        ].join('\n'),
        'utf8',
    );
    execFileSync('chmod', ['+x', ghShim], {stdio: 'ignore'});
    seedMemoryHeaders(repo);
    // The runtime discovers the repository's skills from its working directory.
    mkdirSync(join(repo, '.github'), {recursive: true});
    const skills = join(repo, '.github/skills');
    if (!existsSync(skills)) symlinkSync(join(realRepoRoot(), '.github/skills'), skills, 'dir');

    git(repo, ['init', '-b', 'main']);
    git(repo, ['config', 'user.email', 'byok@blong.test']);
    git(repo, ['config', 'user.name', 'byok e2e']);
    git(repo, ['add', '-A']);
    git(repo, ['commit', '-m', 'chore: initial test repository']);
    git(repo, ['remote', 'add', 'origin', remote]);
    git(repo, ['push', '-u', 'origin', 'main']);

    const database = `blong_agent_byok_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const env: Record<string, string> = {
        blong_byok_srv__db__knex__connection__database: database,
        blong_byok_srv__db__knex__connection__host: databaseConnection().host,
        blong_byok_srv__db__knex__connection__port: String(databaseConnection().port),
        blong_byok_srv__db__knex__createDatabase: 'true',
        blong_byok_srv__db__schema__sync: 'true',
        blong_byok_srv__db__schema__seed: 'true',
        blong_byok_srv__db__schema__dbTest: 'true',
    };

    const writeCallRc = (gatewayPort: number): string => {
        const path = join(repo, '.blong_callrc');
        writeFileSync(
            path,
            `server:
    test:
        url: http://127.0.0.1:${gatewayPort}
        username: testAdmin
        password: testPassword
route:
    core.counter.next: test
    ticket.: test
    chat.: test
    agent.: test
plan:
    tracker: blong-ticket
    mirror: false
`,
            'utf8',
        );
        return path;
    };

    let tornDown = false;
    return {
        root,
        repo,
        home,
        copilotState,
        database,
        env,
        writeCallRc,
        teardown: async () => {
            if (tornDown) return;
            tornDown = true;
            await dropByokDatabase(database);
            rmSync(root, {recursive: true, force: true});
        },
    };
};

const configFilesAbove = (start: string): string[] => {
    const found: string[] = [];
    let current = resolve(start);
    for (;;) {
        for (const name of ['.blong_callrc', '.blong_devrc']) {
            const path = join(current, name);
            if (existsSync(path)) found.push(path);
        }
        const parent = dirname(current);
        if (parent === current) break;
        current = parent;
    }
    return found;
};

/** The subset of `tools/blong-dev/src/callRc.ts` the isolation check reads, loaded on demand. */
interface ICallRcModule {
    loadCallRc: (
        dir?: string,
        env?: Record<string, string>,
    ) =>
        | {
              config: {
                  route?: Record<string, string>;
                  plan?: {tracker?: string; mirror?: boolean};
              };
              path?: string;
          }
        | undefined;
    resolveServer: (
        config: unknown,
        options: {method: string},
    ) => {alias?: string; entry: {url: string}};
}

let callRcModule: ICallRcModule | undefined;
const callRc = async (): Promise<ICallRcModule> => {
    if (!callRcModule) {
        const url = pathToFileURL(join(realRepoRoot(), 'tools/blong-dev/src/callRc.ts')).href;
        callRcModule = (await import(url)) as ICallRcModule;
    }
    return callRcModule;
};

/**
 * Prove the stage is isolated: no ambient configuration is reachable above the temp root, and the
 * counter route in the temporary repo resolves to the test gateway.
 */
export const verifyStageIsolation = async (
    stage: IByokStage,
    gatewayPort: number,
): Promise<IStageIsolation> => {
    const {loadCallRc, resolveServer} = await callRc();
    const problems: string[] = [];
    const repoRc = join(stage.repo, '.blong_callrc');
    const aboveRepo = configFilesAbove(stage.repo).filter(path => path !== repoRc);
    if (aboveRepo.length > 0)
        problems.push(`configuration reachable above the temp repo: ${aboveRepo.join(', ')}`);
    const aboveHome = configFilesAbove(stage.home);
    if (aboveHome.length > 0)
        problems.push(`configuration reachable above the temp home: ${aboveHome.join(', ')}`);
    const rc = loadCallRc(stage.repo, {});
    if (!rc) problems.push('the temporary repository has no .blong_callrc');
    let counterUrl: string | undefined;
    if (rc) {
        try {
            const resolved = resolveServer(rc.config, {method: 'core.counter.next'});
            counterUrl = resolved.entry.url;
            const expected = `http://127.0.0.1:${gatewayPort}`;
            if (resolved.entry.url !== expected)
                problems.push(`core.counter.next resolves to ${resolved.entry.url}, not ${expected}`);
        } catch (error) {
            problems.push(
                `core.counter.next does not resolve: ${String((error as Error)?.message ?? error)}`,
            );
        }
        if (!rc.config.route?.['chat.'])
            problems.push('chat.* is not routed to the test gateway');
        if (!rc.config.route?.['ticket.'])
            problems.push('ticket.* is not routed to the test gateway');
        if (!rc.config.route?.['agent.'])
            problems.push('agent.* is not routed to the test gateway');
        if (rc.config.plan?.tracker !== 'blong-ticket')
            problems.push('the temporary rc does not select the blong-ticket tracker');
        if (rc.config.plan?.mirror !== false)
            problems.push('the temporary rc does not disable the mirror');
    }
    const text = existsSync(repoRc) ? readFileSync(repoRc, 'utf8') : '';
    if (/feasible\.one|api\.github\.com|api\.deepseek\.com/.test(text))
        problems.push('the temporary rc names a production endpoint');
    return {ok: problems.length === 0, problems, counterUrl, rcPath: rc?.path};
};

/** The live pieces of one byok run, shared with the test group in the same process. */
export interface IByokRun {
    stage: IByokStage;
    sim: IByokSim;
    runtime: ICopilotRuntime;
    gatewayPort: number;
}

let activeRun: IByokRun | undefined;

export const setByokRun = (run?: IByokRun): void => {
    activeRun = run;
};

export const byokRun = (): IByokRun => {
    if (!activeRun) throw new Error('byok run has not been started');
    return activeRun;
};
