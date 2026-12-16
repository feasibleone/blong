/**
 * `blong-dev session` — list Copilot sessions on this host and export one as Markdown
 * (`@@D-1264`).
 *
 * The CLI runs where the runtime's `COPILOT_HOME` lives, so it reads `session-state/<id>/`
 * directly: `workspace.yaml` beside `events.jsonl`. The renderer is the same pure module the
 * portal's `agent.session.export` uses (`@@D-1263`), so both surfaces produce the same document.
 */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {createInterface} from 'node:readline';

import {copilotSessionMarkdown} from '@feasibleone/blong-lib/copilotSession';

import {helpText, usageHint} from '../usage.ts';
import {UsageError} from '../utils/usageError.ts';
import {
    listCopilotSessions,
    resolveCopilotSession,
    resolveStateHome,
    type ICopilotSessionRef,
    type ICopilotStateSession,
} from '../session/stateDir.ts';
import {parseArgs} from './log.ts';

export interface ISessionIo {
    stdin: NodeJS.ReadableStream;
    stdout: NodeJS.WritableStream;
    stderr: NodeJS.WritableStream;
    isTTY: boolean;
}

const defaultIo = (): ISessionIo => ({
    stdin: process.stdin,
    stdout: process.stdout,
    stderr: process.stderr,
    isTTY: Boolean((process.stdin as {isTTY?: boolean}).isTTY),
});

const BOOLEAN_FLAGS = new Set(['json', 'latest']);

/** Rewrite a bare boolean flag as `--flag=true`, so the shared parser does not eat the next token. */
function guardBooleans(args: string[]): string[] {
    return args.map(arg =>
        arg.startsWith('--') && BOOLEAN_FLAGS.has(arg.slice(2)) ? `${arg}=true` : arg,
    );
}

const on = (
    flags: Set<string>,
    options: Map<string, string>,
    name: string,
): boolean => flags.has(name) || options.get(name) === 'true';

const formatWhen = (value?: string): string => {
    if (!value) return '-';
    const parsed = Date.parse(value);
    if (!Number.isFinite(parsed)) return value;
    return new Date(parsed).toISOString().slice(0, 16).replace('T', ' ');
};

const repoBranchOf = (session: {
    repository?: string;
    branch?: string;
}): string => {
    if (!session.repository) return '-';
    return session.branch ? `${session.repository}@${session.branch}` : session.repository;
};

const formatRow = (session: ICopilotStateSession): string =>
    `${session.shortId.padEnd(8)}  ${formatWhen(session.updatedAt).padEnd(16)}  ${(
        session.model ?? '-'
    ).padEnd(16)}  ${repoBranchOf(session)}  ${session.title}`;

const readLine = (stream: NodeJS.ReadableStream): Promise<string | undefined> => {
    const reader = createInterface({input: stream, terminal: false});
    return new Promise(resolveLine => {
        let settled = false;
        const done = (line: string | undefined): void => {
            if (settled) return;
            settled = true;
            reader.close();
            resolveLine(line?.replace(/\r$/, '').trim());
        };
        reader.once('line', line => done(line));
        reader.once('close', () => done(undefined));
    });
};

const list = async (
    _values: string[],
    options: Map<string, string>,
    flags: Set<string>,
    io: ISessionIo,
): Promise<void> => {
    const home = resolveStateHome(options.get('home'));
    const sessions = await listCopilotSessions(home);
    if (on(flags, options, 'json')) {
        const rows = sessions.map(session => ({
            id: session.id,
            shortId: session.shortId,
            title: session.title,
            model: session.model,
            repository: session.repository,
            branch: session.branch,
            updatedAt: session.updatedAt,
            createdAt: session.createdAt,
            turns: session.turns,
        }));
        io.stdout.write(`${JSON.stringify(rows, null, 2)}\n`);
        return;
    }
    if (sessions.length === 0) {
        io.stdout.write('no Copilot sessions\n');
        return;
    }
    for (const session of sessions) io.stdout.write(`${formatRow(session)}\n`);
};

const chooseFromList = async (
    sessions: ICopilotStateSession[],
    io: ISessionIo,
): Promise<ICopilotSessionRef> => {
    io.stdout.write('Select a Copilot session:\n');
    sessions.forEach((session, index) => {
        io.stdout.write(`  ${index + 1}) ${formatRow(session)}\n`);
    });
    io.stdout.write(`Session [1-${sessions.length}]: `);
    const answer = await readLine(io.stdin);
    io.stdout.write('\n');
    if (answer === undefined || answer === '') throw new UsageError('no session was selected');
    const chosen = Number(answer);
    if (!Number.isInteger(chosen) || chosen < 1 || chosen > sessions.length) {
        throw new UsageError(`invalid session selection "${answer}"`);
    }
    const session = sessions[chosen - 1]!;
    return {
        id: session.id,
        shortId: session.shortId,
        sessionDir: session.sessionDir,
        eventsPath: session.eventsPath,
        ...(session.workspacePath && {workspacePath: session.workspacePath}),
        workspace: session.workspace,
    };
};

const exportSession = async (
    values: string[],
    options: Map<string, string>,
    flags: Set<string>,
    io: ISessionIo,
): Promise<void> => {
    if (values.length > 1)
        throw new UsageError('export takes one session id, prefix or path');
    const home = resolveStateHome(options.get('home'));
    let ref: ICopilotSessionRef;
    if (on(flags, options, 'latest')) {
        const sessions = await listCopilotSessions(home);
        if (sessions.length === 0)
            throw new Error(`no Copilot sessions under ${resolve(home, 'session-state')}`);
        const session = sessions[0]!;
        ref = {
            id: session.id,
            shortId: session.shortId,
            sessionDir: session.sessionDir,
            eventsPath: session.eventsPath,
            ...(session.workspacePath && {workspacePath: session.workspacePath}),
            workspace: session.workspace,
        };
    } else if (values.length === 1) {
        ref = await resolveCopilotSession(home, values[0]!);
    } else if (io.isTTY) {
        const sessions = await listCopilotSessions(home);
        if (sessions.length === 0)
            throw new Error(`no Copilot sessions under ${resolve(home, 'session-state')}`);
        ref = await chooseFromList(sessions, io);
    } else {
        throw new UsageError(
            'no session given and stdin is not a terminal; pass an id, prefix or path, or --latest',
        );
    }
    if (!existsSync(ref.eventsPath)) {
        throw new Error(`session ${ref.id} has no events.jsonl at ${ref.eventsPath}`);
    }
    const markdown = copilotSessionMarkdown(readFileSync(ref.eventsPath, 'utf8'), {
        sessionId: ref.id,
        title: ref.workspace.name,
        repository: ref.workspace.repository,
        branch: ref.workspace.branch,
        workspacePath: ref.workspace.cwd,
    });
    const out = options.get('out');
    if (out !== undefined) {
        const target = resolve(out);
        mkdirSync(dirname(target), {recursive: true});
        writeFileSync(target, markdown, 'utf8');
        return;
    }
    io.stdout.write(markdown);
};

/** `blong-dev session <list|export> [...]` */
export async function session(
    args: string[],
    overrides: Partial<ISessionIo> = {},
): Promise<void> {
    const io: ISessionIo = {...defaultIo(), ...overrides};
    const parsed = parseArgs(guardBooleans(args));
    const [verb, ...values] = parsed.positionals;
    if (verb === undefined || verb === 'help') {
        io.stdout.write(helpText('session', verb === 'help' ? values[0] : undefined));
        return;
    }
    if (parsed.flags.has('help')) {
        io.stdout.write(helpText('session', verb));
        return;
    }
    try {
        if (verb === 'list') return await list(values, parsed.options, parsed.flags, io);
        if (verb === 'export')
            return await exportSession(values, parsed.options, parsed.flags, io);
        throw new UsageError(`unknown verb "${verb}"`);
    } catch (error) {
        const hintVerb = verb === 'list' || verb === 'export' ? verb : undefined;
        io.stderr.write(
            `blong-dev session: ${(error as Error).message ?? String(error)}\n${usageHint(
                'session',
                hintVerb,
            )}\n`,
        );
        process.exitCode = 1;
    }
}
