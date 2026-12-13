/**
 * The channel context server: the MCP server a native agent run starts in its workspace, and the
 * socket every other tool asks (`@@D-1160`).
 *
 * A copilot session's own shell runs on the runtime host and inherits that host's environment, not
 * the realm's, so `BLONG_CHANNEL_*` cannot reach it the way it reaches a step engine's command. What
 * the runtime does start with a given environment and working directory is an MCP stdio server — so
 * this command is that server, spoken with the same SDK the framework's own `/mcp` gateway plugin
 * uses: a tool for the model, and a Unix socket in the workspace for everything else, which is what
 * `blong-dev` and any other tool asks when it needs to know which conversation it is answering in.
 *
 * Asked rather than written down, because a file would outlive the session that wrote it: the
 * account's workspace is one directory for every ticket, so a stale answer is worse than none.
 */

import {existsSync, unlinkSync} from 'node:fs';
import {connect, createServer} from 'node:net';
import {dirname, join, resolve} from 'node:path';

/**
 * The socket's name in the workspace.
 *
 * The leading `.blong_` is the prefix this repository already ignores as local state, so a bound
 * socket never shows up in `git status`. `BLONG_CONTEXT_SOCKET` moves it; the agent engine sets it
 * from `AGENT_CHANNEL_CONTEXT_SOCKET`, and this default is what a person's own shell falls back to.
 */
export const CHANNEL_SOCKET = '.blong_channel.sock';

/** The tool the model is offered, in the names MCP requires of them. */
export const CHANNEL_TOOL = 'channel_context';

/** The channel, in the names the environment gives it. */
export interface IChannelContext {
    platform?: string;
    account?: string;
    conversationId?: string;
    channelName?: string;
    workflow?: string;
    /** The GitHub login the session's engine account acts as, which a plan claims under. */
    githubLogin?: string;
    /** The session this command runs for, which a published plan is linked back to. */
    sessionId?: string;
    /** The worker the session belongs to, which a plan claim names as its host (`@@D-1236`). */
    host?: string;
}

/** The variables, in the order a reader expects them. */
const FIELDS = [
    ['platform', 'BLONG_CHANNEL_PLATFORM'],
    ['account', 'BLONG_CHANNEL_ACCOUNT'],
    ['conversationId', 'BLONG_CHANNEL_ID'],
    ['channelName', 'BLONG_CHANNEL_NAME'],
    ['workflow', 'BLONG_CHANNEL_WORKFLOW'],
    ['githubLogin', 'BLONG_GITHUB_LOGIN'],
    ['sessionId', 'BLONG_SESSION_ID'],
    ['host', 'BLONG_HOST'],
] as const;

/** What the server was started with, as the shape a caller reads. */
export const channelContextFromEnv = (env: NodeJS.ProcessEnv = process.env): IChannelContext => {
    const context: IChannelContext = {};
    for (const [field, name] of FIELDS) {
        const value = env[name]?.trim();
        if (value) context[field] = value;
    }
    return context;
};

/** Where a server in `directory` binds its socket — absolute, so a child in a subfolder can ask. */
export const channelSocketPath = (
    directory: string = process.cwd(),
    env: NodeJS.ProcessEnv = process.env,
): string => {
    const named = env['BLONG_CONTEXT_SOCKET']?.trim();
    return named ? resolve(directory, named) : join(directory, CHANNEL_SOCKET);
};

/** A directory and every parent of it, nearest first, so a command in a subfolder finds the socket. */
const parentsOf = (start: string): string[] => {
    const found: string[] = [];
    let current = resolve(start);
    for (;;) {
        found.push(current);
        const parent = dirname(current);
        if (parent === current) return found;
        current = parent;
    }
};

/**
 * Ask the server a run started, for the channel it answers in.
 *
 * A workspace with no server — every local run, and a ticket session — answers nothing at all, and
 * says so by resolving undefined rather than by failing: a tool asks because the answer is useful,
 * not because it cannot run without it.
 */
export async function askChannelContext(
    options: {from?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number} = {},
): Promise<IChannelContext | undefined> {
    const env = options.env ?? process.env;
    const named = env['BLONG_CONTEXT_SOCKET']?.trim();
    const from = options.from ?? process.cwd();
    const candidates = named
        ? [resolve(from, named)]
        : parentsOf(from).map(directory => join(directory, CHANNEL_SOCKET));
    for (const path of candidates) {
        if (!named && !existsSync(path)) continue;
        const answer = await askSocket(path, options.timeoutMs ?? 1_000);
        if (answer) return answer;
    }
    return undefined;
}

/** One question over the socket, or undefined when nothing is listening or the answer is not JSON. */
const askSocket = (path: string, timeoutMs: number): Promise<IChannelContext | undefined> =>
    new Promise<IChannelContext | undefined>(done => {
        const socket = connect({path});
        let text = '';
        let settled = false;
        const finish = (value?: IChannelContext): void => {
            if (settled) return;
            settled = true;
            socket.destroy();
            done(value);
        };
        socket.setTimeout(timeoutMs);
        socket.on('connect', () => socket.write('channel.context\n'));
        socket.on('data', chunk => {
            text += chunk.toString();
            const at = text.indexOf('\n');
            if (at >= 0) finish(channelOfAnswer(text.slice(0, at)));
        });
        socket.on('timeout', () => finish());
        socket.on('error', () => finish());
    });

/** The channel an answer carries, or undefined when it carries none this tool can use. */
export const channelOfAnswer = (line: string): IChannelContext | undefined => {
    let answer: unknown;
    try {
        answer = JSON.parse(line);
    } catch {
        return undefined;
    }
    if (answer === null || typeof answer !== 'object') return undefined;
    const body = answer as Record<string, unknown>;
    const text = (name: string): string | undefined => {
        const value = body[name];
        return typeof value === 'string' && value.trim() ? value.trim() : undefined;
    };
    const context: IChannelContext = {
        platform: text('platform'),
        account: text('account'),
        conversationId: text('conversationId'),
        channelName: text('channelName'),
        workflow: text('workflow'),
        githubLogin: text('githubLogin'),
        sessionId: text('sessionId'),
        host: text('host'),
    };
    // A host without a conversation is still an answer: a ticket session's commands need the worker
    // they claim for, and that session may name no channel at all (`@@D-1236`).
    return context.conversationId || context.channelName || context.host ? context : undefined;
};

/** What a run started: the environment the runtime gave it, and the directory it starts in. */
export interface IChannelServerOptions {
    env?: NodeJS.ProcessEnv;
    directory?: string;
}

/**
 * Serve the channel until the session ends.
 *
 * The process is a child of the runtime, so its lifetime is the session's: the MCP transport closes
 * with stdin, and with it the socket is unlinked — the session ending is the only thing that has to
 * happen for the next run to bind a socket of its own rather than inherit an answer.
 */
export async function serveChannelContext(options: IChannelServerOptions = {}): Promise<void> {
    const env = options.env ?? process.env;
    const directory = options.directory ?? process.cwd();
    const socketPath = channelSocketPath(directory, env);
    const context = (): IChannelContext & {servedAt: string} => ({
        ...channelContextFromEnv(env),
        servedAt: new Date().toISOString(),
    });

    // A socket left where a session was killed: nothing listens on it, and binding the name again
    // would fail on the file rather than on a live server.
    if (existsSync(socketPath)) unlinkSync(socketPath);
    const sockets = createServer(connection => {
        let buffered = '';
        connection.on('data', chunk => {
            buffered += chunk.toString();
            if (!buffered.includes('\n')) return;
            connection.end(`${JSON.stringify({...context(), socket: socketPath})}\n`);
            buffered = '';
        });
    });
    await new Promise<void>((ready, failed) => {
        sockets.once('error', failed);
        sockets.listen(socketPath, () => {
            sockets.off('error', failed);
            ready();
        });
    });

    const retire = (): void => {
        sockets.close();
        try {
            unlinkSync(socketPath);
        } catch {
            // Already gone: a shutdown that ran after the transport closed did the work once.
        }
    };
    const leave = (): never => {
        retire();
        process.exit(0);
    };
    process.once('SIGTERM', leave);
    process.once('SIGINT', leave);

    // Lazy, as the framework's `/mcp` plugin does: a run that never serves a channel pays nothing for
    // the SDK, and this command is one line in a shell script away from being loaded by accident.
    const {McpServer} = await import('@modelcontextprotocol/sdk/server/mcp.js');
    const {StdioServerTransport} = await import('@modelcontextprotocol/sdk/server/stdio.js');
    const server = new McpServer(
        {name: 'blong-channel', version: '1.0.0'},
        {instructions: `This session answers in the channel asked for at ${socketPath}`},
    );
    server.registerTool(
        CHANNEL_TOOL,
        {
            title: 'Channel context',
            description:
                'The chat channel this session answers in, and the socket that answers for it.',
        },
        async () => ({
            content: [
                {
                    type: 'text' as const,
                    text: JSON.stringify({context: context(), socket: socketPath}, null, 2),
                },
            ],
        }),
    );
    const transport = new StdioServerTransport();
    transport.onclose = retire;
    await server.connect(transport);
}
