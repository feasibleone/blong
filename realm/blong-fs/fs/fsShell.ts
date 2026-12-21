/**
 * `fs/fsShell.ts` — run one bounded shell command and stream its output.
 *
 * The child runs in its own process group so a timeout, output ceiling or client abort kills the
 * whole command tree. Output is decoded as a stream (`TextDecoder` with `stream: true`) so a
 * multi-byte character split across chunks is not corrupted, and a terminal frame carries the exit
 * status. A shell process is not confined once started; the root confinement guards the initial
 * working directory only, which is stated in the docs (`@@D-1309`).
 */
import {spawn, type ChildProcess} from 'node:child_process';

export interface IFsShellFrame {
    type: 'stdout' | 'stderr' | 'exit';
    data?: string;
    code?: number;
    reason?: string;
    signal?: string;
}

export interface IFsShellRunParams {
    command: string;
    cwd: string;
    timeoutMs: number;
    maxOutputBytes: number;
    signal?: AbortSignal;
}

const killTree = (child: ChildProcess): void => {
    if (child.pid === undefined) return;
    try {
        process.kill(-child.pid, 'SIGKILL');
    } catch {
        try {
            child.kill('SIGKILL');
        } catch {
            // The child is already gone.
        }
    }
};

export async function* fsShellRun(params: IFsShellRunParams): AsyncGenerator<IFsShellFrame> {
    const {command, cwd, timeoutMs, maxOutputBytes, signal} = params;
    const child = spawn('/bin/sh', ['-c', command], {
        cwd,
        env: process.env,
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    const queue: IFsShellFrame[] = [];
    let notify: (() => void) | undefined;
    let finished = false;
    let total = 0;
    let killedReason: string | undefined;
    let exitCode: number | null = null;
    let exitSignal: string | null = null;
    const push = (frame: IFsShellFrame): void => {
        queue.push(frame);
        notify?.();
        notify = undefined;
    };
    const stop = (reason: string): void => {
        if (!killedReason) killedReason = reason;
        killTree(child);
    };
    const onAbort = (): void => stop('aborted');
    signal?.addEventListener('abort', onAbort, {once: true});
    const timer = setTimeout(() => stop('timeout'), timeoutMs);
    const outDecoder = new TextDecoder('utf-8');
    const errDecoder = new TextDecoder('utf-8');
    const collect = (type: 'stdout' | 'stderr', decoder: TextDecoder) => (chunk: Buffer) => {
        total += chunk.length;
        if (total > maxOutputBytes) {
            stop('outputLimit');
            return;
        }
        const text = decoder.decode(chunk, {stream: true});
        if (text) push({type, data: text});
    };
    child.stdout?.on('data', collect('stdout', outDecoder));
    child.stderr?.on('data', collect('stderr', errDecoder));
    child.on('error', error => {
        push({type: 'stderr', data: `failed to start shell: ${error.message}\n`});
    });
    child.on('close', (code, exitSignalName) => {
        exitCode = code;
        exitSignal = exitSignalName;
        const restOut = outDecoder.decode();
        if (restOut) push({type: 'stdout', data: restOut});
        const restErr = errDecoder.decode();
        if (restErr) push({type: 'stderr', data: restErr});
        finished = true;
        notify?.();
    });

    try {
        while (true) {
            if (queue.length) {
                yield queue.shift()!;
                continue;
            }
            if (finished) break;
            await new Promise<void>(resolve => {
                notify = resolve;
            });
        }
        const code =
            killedReason === 'timeout'
                ? 124
                : killedReason === 'outputLimit'
                  ? 137
                  : killedReason === 'aborted'
                    ? 130
                    : (exitCode ?? (exitSignal ? 1 : 0));
        yield {
            type: 'exit',
            code,
            ...(killedReason ? {reason: killedReason} : {}),
            ...(exitSignal ? {signal: exitSignal} : {}),
        };
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        if (child.exitCode === null && !child.killed) {
            stop('aborted');
        }
    }
}
