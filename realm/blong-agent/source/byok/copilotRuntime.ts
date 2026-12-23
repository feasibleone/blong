import {spawn, type ChildProcess} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {existsSync, mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createServer} from 'node:net';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

/**
 * `copilotRuntime.ts` — the real runtime binary, spawned for one test run.
 *
 * The lifecycle test runs the real `copilot-runtime` against a scripted BYOK provider and a
 * temporary state directory, so nothing it does touches the developer's own runtime state or a
 * model provider (`@@D-1365`, `@@D-1371`).
 */
export interface ICopilotRuntime {
    /** `127.0.0.1:<port>`, as a copilot account's `runtimeUrl` expects it. */
    runtimeUrl: string;
    port: number;
    token: string;
    binary: string;
    process: ChildProcess;
    /** The environment the runtime was started with, so a test can assert what is absent. */
    env: Readonly<Record<string, string>>;
    stdout: () => string;
    stderr: () => string;
    stop: () => Promise<void>;
}

export interface ICopilotRuntimeOptions {
    /** The directory the runtime runs in and the session works against. */
    workspace: string;
    /** The root holding `copilot-state/` and `home/`, both created if absent. */
    stateRoot: string;
    /** Overrides the resolved binary. */
    binary?: string;
    /** A connection token; a random one is minted when absent. */
    token?: string;
    /** The idle timeout in seconds the runtime is started with. */
    idleTimeoutSeconds?: number;
    /** Ready wait; generous because a cold runtime can take seconds to bind. */
    readyTimeoutMs?: number;
    /** Base environment; the process environment when absent. Only known OS variables survive. */
    env?: NodeJS.ProcessEnv;
}

const platformKey = (): string => {
    const platform = process.platform === 'win32' ? 'win32' : process.platform;
    const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
    return `${platform}-${arch}`;
};

/** The repository root, derived from this file: realm/blong-agent/source/byok/. */
const repoRoot = (): string => {
    try {
        return fileURLToPath(new URL('../../../../', import.meta.url));
    } catch {
        return process.cwd();
    }
};

const sdkPrebuildCandidates = (): string[] => {
    const platform = platformKey();
    const candidates: string[] = [];
    const bases = [
        join(repoRoot(), 'core/blong-gogo/package.json'),
        join(process.cwd(), 'package.json'),
        fileURLToPath(new URL('../../../package.json', import.meta.url)),
    ];
    for (const base of bases) {
        try {
            const require = createRequire(base);
            // The SDK exports no `package.json` subpath, so resolve its main entry and use that
            // path to reach the platform package nested under it in pnpm's strict node_modules.
            const sdk = require.resolve('@microsoft/copilot-sdk');
            const sdkRequire = createRequire(sdk);
            candidates.push(
                sdkRequire.resolve(
                    `@microsoft/copilot-sdk-${platform}/prebuilds/${platform}/copilot-runtime`,
                ),
            );
        } catch {
            // Try the next base; a workspace without the SDK package installed has no fallback here.
        }
        try {
            const require = createRequire(base);
            const pkg = require.resolve(`@microsoft/copilot-sdk-${platform}/package.json`);
            candidates.push(join(dirname(pkg), 'prebuilds', platform, 'copilot-runtime'));
        } catch {
            // No platform package beside this base.
        }
    }
    return candidates;
};

/** The SDK's own platform prebuild, when one is installed in the dependency store. */
export const sdkRuntimeBinary = (): string | undefined =>
    sdkPrebuildCandidates().find(path => existsSync(path));

/**
 * The runtime binary this machine can start, or `undefined` when none is installed.
 *
 * Resolution is explicit first (`COPILOT_RUNTIME_BINARY`), then the host's installed runtime, then the
 * SDK's own platform package (`@@D-1372`).
 */
export const runtimeBinary = (): string | undefined => {
    const named = process.env['COPILOT_RUNTIME_BINARY']?.trim();
    if (named && existsSync(named)) return named;
    const installed = `/opt/copilot/current/package/prebuilds/${platformKey()}/copilot-runtime`;
    if (existsSync(installed)) return installed;
    return sdkRuntimeBinary();
};

/** Whether this process is a CI run, where a missing runtime binary must fail rather than skip. */
export const ciRun = (): boolean => Boolean(process.env['CI']);

/**
 * The tap `skip` value for a runtime-dependent test.
 *
 * Outside CI a missing binary skips with the reason, so a developer's checkout needs no runtime;
 * inside CI it does not skip and the test fails instead, so a runner that lost the binary cannot
 * pass silently (`@@D-1372`).
 */
export const runtimeBinarySkipFor = (binary: string | undefined, ci: boolean): false | string =>
    binary || ci ? false : 'no copilot-runtime binary is installed';

export const runtimeBinarySkip = (binary: string | undefined = runtimeBinary()): false | string =>
    runtimeBinarySkipFor(binary, ciRun());

const freePort = async (): Promise<number> =>
    new Promise((resolve, reject) => {
        const server = createServer();
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const address = server.address();
            const port = typeof address === 'object' && address ? address.port : 0;
            server.close(error => (error ? reject(error) : resolve(port)));
        });
    });

const pathWith = (basePath: string | undefined, workspace: string): string => {
    const entries = (basePath ?? '').split(':').filter(Boolean);
    const add = (dir: string | undefined): void => {
        if (dir && !entries.includes(dir)) entries.push(dir);
    };
    add(dirname(process.execPath));
    // `blong-dev` is what the runtime's own MCP channel server and the scenario's shell calls use.
    for (const dir of entries) {
        if (existsSync(join(dir, 'blong-dev'))) add(dir);
    }
    add('/var/lib/blong/.local/bin');
    add(join(process.env['HOME'] ?? '', '.local/bin'));
    add(workspace);
    return entries.join(':');
};

/**
 * The only process variables the spawned runtime inherits.
 *
 * Inheriting the whole CI environment is what broke the isolation assertion twice: GitHub Actions
 * exports endpoint URLs (`GITHUB_API_URL`, `GITHUB_GRAPHQL_URL`, `GITHUB_SERVER_URL`) and the
 * reports site (`CI_REPORTS_BASE`) to every step, and a blacklist can only chase the next variable.
 * The runtime needs a shell PATH and a temporary HOME, and nothing else from the caller's
 * environment: everything else is dropped (`@@D-1372`).
 */
const INHERITED_ENV = new Set([
    'PATH',
    'HOME',
    'USER',
    'LOGNAME',
    'SHELL',
    'LANG',
    'LC_ALL',
    'LC_CTYPE',
    'TERM',
    'TZ',
    'TMPDIR',
    'TEMP',
    'TMP',
    'SYSTEMROOT',
    'COMSPEC',
    'PATHEXT',
    'WINDIR',
    'APPDATA',
    'LOCALAPPDATA',
    'USERPROFILE',
    'PROGRAMFILES',
    'PROGRAMDATA',
]);

const sandboxEnv = (base: NodeJS.ProcessEnv, workspace: string): NodeJS.ProcessEnv => {
    const env: NodeJS.ProcessEnv = {};
    for (const [name, value] of Object.entries(base)) {
        if (value !== undefined && INHERITED_ENV.has(name.toUpperCase())) env[name] = value;
    }
    env.PATH = pathWith(base['PATH'] ?? base['Path'] ?? '', workspace);
    return env;
};

export const stopProcessGroup = async (child: ChildProcess): Promise<void> => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const pid = child.pid;
    const exited = new Promise<void>(resolve => child.once('exit', () => resolve()));
    try {
        if (pid && process.platform !== 'win32') process.kill(-pid, 'SIGTERM');
        else child.kill('SIGTERM');
    } catch {
        // The group may already be gone.
    }
    const timeout = new Promise<void>(resolve => setTimeout(resolve, 5_000).unref());
    await Promise.race([exited, timeout]);
    if (child.exitCode === null && child.signalCode === null) {
        try {
            if (pid && process.platform !== 'win32') process.kill(-pid, 'SIGKILL');
            else child.kill('SIGKILL');
        } catch {
            // Already gone.
        }
    }
};

/**
 * Spawn the real runtime on a free loopback port with a temporary `COPILOT_HOME` and `HOME`, and
 * resolve once it is listening.
 */
export const startCopilotRuntime = async (
    options: ICopilotRuntimeOptions,
): Promise<ICopilotRuntime> => {
    const binary = options.binary ?? runtimeBinary();
    if (!binary) throw new Error('no copilot-runtime binary is installed on this machine');
    const token = options.token ?? randomBytes(24).toString('hex');
    const copilotState = join(options.stateRoot, 'copilot-state');
    const home = join(options.stateRoot, 'home');
    mkdirSync(copilotState, {recursive: true});
    mkdirSync(home, {recursive: true});
    mkdirSync(options.workspace, {recursive: true});
    const port = await freePort();
    const env: NodeJS.ProcessEnv = {
        ...sandboxEnv(options.env ?? process.env, options.workspace),
        COPILOT_HOME: copilotState,
        HOME: home,
        COPILOT_CONNECTION_TOKEN: token,
        HINDSIGHT_DISABLED: '1',
    };

    const args = [
        '--headless',
        '--no-auto-update',
        '--port',
        String(port),
        '--host',
        '127.0.0.1',
        '--no-auto-login',
        '--session-idle-timeout',
        String(options.idleTimeoutSeconds ?? 600),
    ];
    const child = spawn(binary, args, {
        cwd: options.workspace,
        env,
        detached: process.platform !== 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    child.stdout?.on('data', chunk => {
        out += String(chunk);
    });
    child.stderr?.on('data', chunk => {
        err += String(chunk);
    });

    try {
        await new Promise<void>((resolve, reject) => {
            const timeoutMs = options.readyTimeoutMs ?? 30_000;
            let settled = false;
            const finish = (error?: Error): void => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                child.removeListener('exit', onExit);
                child.removeListener('error', onError);
                if (error) reject(error);
                else resolve();
            };
            const onExit = (code: number | null, signal: NodeJS.Signals | null): void => {
                finish(
                    new Error(
                        `copilot-runtime exited before it was ready (${signal ?? code})\n` +
                            `stdout:\n${out.slice(-4000)}\nstderr:\n${err.slice(-4000)}`,
                    ),
                );
            };
            const onError = (error: Error): void => finish(error);
            const check = (): void => {
                if (settled) return;
                if (out.includes('listening on port')) {
                    finish();
                    return;
                }
                setTimeout(check, 50).unref();
            };
            const timer = setTimeout(() => {
                finish(
                    new Error(
                        `copilot-runtime did not become ready within ${timeoutMs}ms\n` +
                            `stdout:\n${out.slice(-4000)}\nstderr:\n${err.slice(-4000)}`,
                    ),
                );
            }, timeoutMs);
            child.once('exit', onExit);
            child.once('error', onError);
            check();
        });
    } catch (error) {
        await stopProcessGroup(child);
        throw error;
    }

    let stopped: Promise<void> | undefined;
    const capturedEnv = Object.fromEntries(
        Object.entries(env).filter((entry): entry is [string, string] => entry[1] !== undefined),
    );
    return {
        runtimeUrl: `127.0.0.1:${port}`,
        port,
        token,
        binary,
        process: child,
        env: capturedEnv,
        stdout: () => out,
        stderr: () => err,
        stop: () => {
            stopped ??= stopProcessGroup(child);
            return stopped;
        },
    };
};
