/**
 * The Copilot runtime's on-disk session state (`@@D-1264`).
 *
 * A runtime keeps each session in `COPILOT_HOME/session-state/<engineSessionId>/`, with the event
 * log in `events.jsonl` beside a `workspace.yaml` summary. The CLI runs on the host that holds this
 * directory, so it can list and read sessions without a gateway.
 */
import {createReadStream, existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename, dirname, join, resolve} from 'node:path';
import {createInterface} from 'node:readline';

import {parse as parseYaml} from 'yaml';

export interface ICopilotWorkspaceYaml {
    id?: string;
    cwd?: string;
    git_root?: string;
    repository?: string;
    host_type?: string;
    branch?: string;
    name?: string;
    user_named?: boolean;
    summary_count?: number;
    fork_count?: number;
    created_at?: string;
    updated_at?: string;
}

export interface ICopilotStateSession {
    id: string;
    shortId: string;
    sessionDir: string;
    eventsPath: string;
    workspacePath?: string;
    workspace: ICopilotWorkspaceYaml;
    title: string;
    model?: string;
    repository?: string;
    branch?: string;
    createdAt?: string;
    updatedAt?: string;
    turns: number;
}

export interface ICopilotSessionRef {
    id: string;
    shortId: string;
    sessionDir: string;
    eventsPath: string;
    workspacePath?: string;
    workspace: ICopilotWorkspaceYaml;
}

const expandHome = (path: string): string =>
    path === '~' ? homedir() : path.startsWith('~/') ? join(homedir(), path.slice(2)) : path;

/** The state directory: `--home`, else `COPILOT_HOME`, else `~/.copilot`. */
export function resolveStateHome(explicit?: string): string {
    const raw = explicit ?? process.env.COPILOT_HOME ?? join(homedir(), '.copilot');
    return resolve(expandHome(raw));
}

const collapse = (value: string | undefined): string =>
    (value ?? '').trim().replace(/\s+/g, ' ');

const shortIdOf = (id: string): string =>
    id
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 8) || 'unknown';

const readWorkspace = (path: string): ICopilotWorkspaceYaml => {
    if (!existsSync(path)) return {};
    try {
        const parsed = parseYaml(readFileSync(path, 'utf8')) as unknown;
        return parsed !== null && typeof parsed === 'object'
            ? (parsed as ICopilotWorkspaceYaml)
            : {};
    } catch {
        return {};
    }
};

interface IEventsSummary {
    model?: string;
    title?: string;
    firstTimestamp?: string;
    lastTimestamp?: string;
    turns: number;
}

/**
 * Read enough of an event log for a list row: the model, a title fallback and the turn count.
 *
 * Malformed lines are skipped, because a session with one torn write is still a session. The whole
 * file is streamed so the turn count is the real one rather than a guess from the first few lines.
 */
async function summarizeEvents(path: string): Promise<IEventsSummary> {
    const summary: IEventsSummary = {turns: 0};
    if (!existsSync(path)) return summary;
    const reader = createInterface({
        input: createReadStream(path, {encoding: 'utf8'}),
        crlfDelay: Infinity,
    });
    try {
        for await (const line of reader) {
            const trimmed = line.trim();
            if (trimmed === '') continue;
            let event: {type?: unknown; timestamp?: unknown; data?: Record<string, unknown>};
            try {
                event = JSON.parse(trimmed) as typeof event;
            } catch {
                continue;
            }
            if (!event || typeof event.type !== 'string') continue;
            if (typeof event.timestamp === 'string') {
                if (!summary.firstTimestamp) summary.firstTimestamp = event.timestamp;
                summary.lastTimestamp = event.timestamp;
            }
            const data = event.data ?? {};
            if (event.type === 'session.start') {
                if (typeof data.selectedModel === 'string' && !summary.model)
                    summary.model = data.selectedModel;
            } else if (event.type === 'user.message') {
                summary.turns += 1;
                const content = typeof data.content === 'string' ? data.content : '';
                if (!summary.title && content.trim() !== '') {
                    const line = content.split(/\r?\n/).find(text => text.trim() !== '');
                    if (line) summary.title = collapse(line);
                }
            } else if (event.type === 'session.resume') {
                if (typeof data.selectedModel === 'string' && !summary.model)
                    summary.model = data.selectedModel;
            } else if (event.type === 'assistant.message' && !summary.model) {
                if (typeof data.model === 'string') summary.model = data.model;
            } else if (event.type === 'session.usage_record' && !summary.model) {
                const usage = data.usage as Record<string, unknown> | undefined;
                const model = usage?.model ?? usage?.responseModel ?? usage?.modelDisplayName;
                if (typeof model === 'string') summary.model = model;
            }
        }
    } finally {
        reader.close();
    }
    return summary;
}

/** Scan `session-state/<id>` directories and return sessions newest first. */
export async function listCopilotSessions(home: string): Promise<ICopilotStateSession[]> {
    const root = join(home, 'session-state');
    let names: string[];
    try {
        names = readdirSync(root, {withFileTypes: true})
            .filter(entry => entry.isDirectory())
            .map(entry => entry.name);
    } catch {
        throw new Error(`no Copilot session state at ${root}`);
    }
    const sessions: ICopilotStateSession[] = [];
    for (const name of names) {
        const sessionDir = join(root, name);
        const eventsPath = join(sessionDir, 'events.jsonl');
        const workspacePath = join(sessionDir, 'workspace.yaml');
        if (!existsSync(eventsPath) && !existsSync(workspacePath)) continue;
        const workspace = readWorkspace(workspacePath);
        const summary = existsSync(eventsPath)
            ? await summarizeEvents(eventsPath)
            : ({turns: 0} as IEventsSummary);
        const id = String(workspace.id ?? name);
        const workspaceTitle = collapse(workspace.name);
        const title =
            workspaceTitle !== ''
                ? workspaceTitle.length > 80
                    ? `${workspaceTitle.slice(0, 77)}...`
                    : workspaceTitle
                : summary.title ?? id;
        let updatedAt = workspace.updated_at ?? summary.lastTimestamp;
        let createdAt = workspace.created_at ?? summary.firstTimestamp;
        if (!updatedAt && existsSync(eventsPath)) {
            try {
                updatedAt = statSync(eventsPath).mtime.toISOString();
            } catch {
                // leave it absent
            }
        }
        sessions.push({
            id,
            shortId: shortIdOf(id),
            sessionDir,
            eventsPath,
            ...(existsSync(workspacePath) && {workspacePath}),
            workspace,
            title,
            ...(summary.model && {model: summary.model}),
            ...(workspace.repository && {repository: workspace.repository}),
            ...(workspace.branch && {branch: workspace.branch}),
            ...(createdAt && {createdAt}),
            ...(updatedAt && {updatedAt}),
            turns: summary.turns,
        });
    }
    const timeOf = (value?: string): number => {
        const parsed = value ? Date.parse(value) : Number.NaN;
        return Number.isFinite(parsed) ? parsed : 0;
    };
    sessions.sort(
        (left, right) =>
            timeOf(right.updatedAt) - timeOf(left.updatedAt) ||
            timeOf(right.createdAt) - timeOf(left.createdAt) ||
            left.id.localeCompare(right.id),
    );
    return sessions;
}

const refFromDirectory = (sessionDir: string, eventsPath: string): ICopilotSessionRef => {
    const workspacePath = join(sessionDir, 'workspace.yaml');
    const workspace = readWorkspace(workspacePath);
    const id = String(workspace.id ?? basename(sessionDir));
    return {
        id,
        shortId: shortIdOf(id),
        sessionDir,
        eventsPath,
        ...(existsSync(workspacePath) && {workspacePath}),
        workspace,
    };
};

/**
 * Resolve a full id, a unique prefix, a session directory or an `events.jsonl` path.
 */
export async function resolveCopilotSession(
    home: string,
    ref: string,
): Promise<ICopilotSessionRef> {
    const explicit = resolve(expandHome(ref));
    if (existsSync(explicit)) {
        const stats = statSync(explicit);
        if (stats.isDirectory()) {
            const eventsPath = join(explicit, 'events.jsonl');
            if (!existsSync(eventsPath)) {
                throw new Error(`session directory ${explicit} has no events.jsonl`);
            }
            return refFromDirectory(explicit, eventsPath);
        }
        if (basename(explicit) === 'workspace.yaml') {
            const sessionDir = dirname(explicit);
            const eventsPath = join(sessionDir, 'events.jsonl');
            if (!existsSync(eventsPath)) {
                throw new Error(`session directory ${sessionDir} has no events.jsonl`);
            }
            return refFromDirectory(sessionDir, eventsPath);
        }
        return refFromDirectory(dirname(explicit), explicit);
    }
    const sessions = await listCopilotSessions(home);
    const needle = ref.toLowerCase();
    const exact = sessions.find(session => session.id.toLowerCase() === needle);
    const matches = exact
        ? [exact]
        : sessions.filter(session => session.id.toLowerCase().startsWith(needle));
    if (matches.length === 0) {
        throw new Error(
            `no Copilot session matches "${ref}" under ${join(home, 'session-state')}`,
        );
    }
    if (matches.length > 1) {
        throw new Error(
            `session "${ref}" is ambiguous: matches ${matches
                .map(session => session.shortId)
                .join(', ')}`,
        );
    }
    const chosen = matches[0]!;
    return {
        id: chosen.id,
        shortId: chosen.shortId,
        sessionDir: chosen.sessionDir,
        eventsPath: chosen.eventsPath,
        ...(chosen.workspacePath && {workspacePath: chosen.workspacePath}),
        workspace: chosen.workspace,
    };
}
