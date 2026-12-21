import {
    parseShellTarget,
    restFsRootsUrl,
    restFsShellUrl,
    restFsTargets,
    restFsTargetsUrl,
    shellCwdRelative,
} from './restFsPaths.ts';
import {RestShellDecoder, shellTerminalText} from './restFsShellProtocol.ts';

export interface IRestShellOptions {
    baseUrl: string;
    headers?: Record<string, string>;
    pod: string;
    root: string;
    command: string;
    cwd?: string;
    signal?: AbortSignal;
    write: (text: string) => void;
}

const errorMessageOf = async (response: Response): Promise<string> => {
    const text = await response.text();
    try {
        const body = JSON.parse(text) as {error?: {message?: string}; message?: string};
        return body.error?.message ?? body.message ?? `HTTP ${response.status} ${response.statusText}`;
    } catch {
        return text || `HTTP ${response.status} ${response.statusText}`;
    }
};

/** Resolve a pod/root task target, falling back to the first ready target's suite root. */
export async function resolveShellTarget(options: {
    baseUrl: string;
    headers?: Record<string, string>;
    target?: string;
    signal?: AbortSignal;
}): Promise<{pod: string; root: string}> {
    const parsed = parseShellTarget(options.target);
    if (parsed) {return parsed;}
    const response = await fetch(restFsTargetsUrl(options.baseUrl), {
        headers: options.headers,
        ...(options.signal && {signal: options.signal}),
    });
    if (!response.ok) {throw new Error(await errorMessageOf(response));}
    const targets = restFsTargets(await response.json()).filter(target => target.ready !== false);
    const pod = targets[0]?.podName;
    if (!pod) {throw new Error('No eligible filesystem target pod was listed');}
    const rootsResponse = await fetch(restFsRootsUrl(options.baseUrl, pod), {
        headers: options.headers,
        ...(options.signal && {signal: options.signal}),
    });
    if (!rootsResponse.ok) {throw new Error(await errorMessageOf(rootsResponse));}
    const roots = ((await rootsResponse.json()) as {roots?: string[]}).roots ?? [];
    return {pod, root: roots.includes('suite') ? 'suite' : (roots[0] ?? 'suite')};
}

/**
 * Run one command through `/rpc/fs/<pod>/shell`, streaming its output and returning the real exit
 * status (or 130 when the task is aborted).
 */
export async function runShellCommand(options: IRestShellOptions): Promise<number> {
    const cwd = shellCwdRelative(options.cwd, options.pod, options.root);
    try {
        const response = await fetch(restFsShellUrl(options.baseUrl, options.pod), {
            method: 'POST',
            headers: {
                ...options.headers,
                'content-type': 'application/json',
                accept: 'text/event-stream',
            },
            body: JSON.stringify({
                root: options.root,
                command: options.command,
                ...(cwd !== undefined && {cwd}),
            }),
            ...(options.signal && {signal: options.signal}),
        });
        if (!response.ok) {
            options.write(`Shell request failed: ${await errorMessageOf(response)}\r\n`);
            return 1;
        }
        if (!response.body) {
            options.write('Shell request failed: the response has no body\r\n');
            return 1;
        }
        const decoder = new RestShellDecoder();
        const reader = response.body.getReader();
        let exitCode: number | undefined;
        let errorSeen = false;
        const handle = (events: ReturnType<RestShellDecoder['push']>): number | undefined => {
            for (const event of events) {
                if (event.type === 'stdout' || event.type === 'stderr') {
                    if (event.data) {options.write(shellTerminalText(event.data));}
                } else if (event.type === 'exit') {
                    exitCode = event.code ?? (event.reason ? 1 : 0);
                } else if (event.type === 'error') {
                    errorSeen = true;
                    options.write(`Shell error: ${event.message ?? event.errorType ?? 'failed'}\r\n`);
                }
            }
            return exitCode;
        };
        while (exitCode === undefined) {
            const {done, value} = await reader.read();
            if (done) {
                if (handle(decoder.end()) !== undefined) {break;}
                break;
            }
            if (value) {
                const code = handle(decoder.push(value));
                if (code !== undefined) {
                    await reader.cancel().catch(() => undefined);
                    break;
                }
            }
        }
        if (exitCode !== undefined) {return exitCode;}
        if (errorSeen) {return 1;}
        options.write('Shell connection ended without an exit status\r\n');
        return 1;
    } catch (error) {
        if (options.signal?.aborted) {return 130;}
        options.write(`Shell request failed: ${(error as Error).message}\r\n`);
        return 1;
    }
}
