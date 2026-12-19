/**
 * Copilot session transcripts (`@@D-1263`).
 *
 * A Copilot runtime keeps a session's event log as JSONL under
 * `COPILOT_HOME/session-state/<engineSessionId>/events.jsonl`. That stream interleaves the
 * conversation with reasoning, tool calls, permissions, hooks, skills and usage telemetry, so it is
 * not a document a person can read. This module parses the stream, extracts only the conversation a
 * person cares about (`@@D-1265`), computes the statistics the timestamps and usage records support
 * (`@@D-1266`), and renders one deterministic Markdown document from it.
 *
 * It is pure on purpose: no `node:fs`, no DOM, no clock. The server receives events from the SDK,
 * the CLI reads the file and hands over the text, and both call the same functions here.
 */

/** One event as the runtime writes it into `events.jsonl`. */
export interface ICopilotEvent {
    type: string;
    data?: Record<string, unknown>;
    id?: string;
    parentId?: string | null;
    timestamp?: string;
}

export interface IParsedCopilotSessionJsonl {
    events: ICopilotEvent[];
    malformedLines: number;
    totalLines: number;
}

export interface ICopilotSessionMetadata {
    sessionId?: string;
    title?: string;
    ticketTitle?: string;
    model?: string;
    modelName?: string;
    repository?: string;
    branch?: string;
    workerId?: string;
    workspacePath?: string;
    status?: string;
    startedAt?: string;
    endedAt?: string;
}

export interface ICopilotSessionConversationItem {
    role: 'user' | 'assistant' | 'question';
    text: string;
    timestamp?: string;
    /** Order of the user/assistant headings; absent for question blocks. */
    sequence?: number;
    options?: string[];
    answer?: string;
    answeredAt?: string;
    waitMs?: number;
}

export interface ICopilotSessionToolStat {
    name: string;
    calls: number;
    totalMs: number;
    avgMs: number;
    maxMs: number;
    failed: number;
    inFlight: number;
}

export interface ICopilotSessionModelStat {
    model: string;
    calls: number;
    inputTokens: number;
    outputTokens: number;
    reasoningTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    cost: number;
    durationMs: number;
}

export interface ICopilotSessionStats {
    turns: {user: number; assistant: number; modelCalls: number};
    time: {
        wallMs: number;
        activeMs: number;
        modelMs: number;
        toolMs: number;
        questionWaitMs: number;
    };
    tokens: {
        input: number;
        output: number;
        reasoning: number;
        cacheRead: number;
        cacheWrite: number;
        peakInput: number;
        cost: number;
        costReported: boolean;
    };
    models: ICopilotSessionModelStat[];
    tools: ICopilotSessionToolStat[];
    skills: Array<{name: string; count: number}>;
    resets: {contextCleared: number; compactions: number; resumes: number};
    questions: {asked: number; answered: number};
    malformedLines: number;
    unknownEvents: number;
    startedAt?: string;
    endedAt?: string;
    running: boolean;
}

export interface ICopilotSessionTranscript {
    sessionId: string;
    title: string;
    metadata: {
        sessionId: string;
        title: string;
        model?: string;
        repository?: string;
        branch?: string;
        workerId?: string;
        workspacePath?: string;
        status?: string;
        startedAt?: string;
        endedAt?: string;
    };
    conversation: ICopilotSessionConversationItem[];
    stats: ICopilotSessionStats;
}

const KNOWN_EVENTS = new Set([
    'user.message',
    'assistant.message',
    'assistant.turn_start',
    'assistant.turn_end',
    'assistant.reasoning',
    'assistant.message_delta',
    'assistant.usage',
    'tool.execution_start',
    'tool.execution_complete',
    'session.start',
    'session.resume',
    'session.shutdown',
    'session.usage_record',
    'session.usage_checkpoint',
    'session.context_cleared',
    'session.compaction_start',
    'session.compaction_complete',
    'session.error',
    'skill.invoked',
    'skill.context_delivered_ref',
    'permission.requested',
    'permission.completed',
    'hook.start',
    'hook.end',
    'system.message',
    'system.notification',
    'instruction.update',
    'abort',
    'external_tool.requested',
    'external_tool.completed',
]);

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
    value !== null && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : undefined;

const asString = (value: unknown): string | undefined =>
    typeof value === 'string' ? value : undefined;

const asFinite = (value: unknown): number | undefined => {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() !== '') {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) return parsed;
    }
    return undefined;
};

const timeOf = (value: string | undefined): number | undefined => {
    if (!value) return undefined;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : undefined;
};

/**
 * Parse the runtime's JSONL into events.
 *
 * Empty lines are skipped. A line that is not JSON, or JSON without a string `type`, is counted as
 * malformed and skipped: a transcript with one torn write degrades rather than disappearing.
 */
export function parseCopilotSessionJsonl(jsonl: string): IParsedCopilotSessionJsonl {
    const events: ICopilotEvent[] = [];
    let malformedLines = 0;
    let totalLines = 0;
    for (const raw of jsonl.split(/\r?\n/)) {
        const line = raw.trim();
        if (line === '') continue;
        totalLines += 1;
        let value: unknown;
        try {
            value = JSON.parse(line);
        } catch {
            malformedLines += 1;
            continue;
        }
        const record = asRecord(value);
        if (!record || typeof record.type !== 'string') {
            malformedLines += 1;
            continue;
        }
        const event: ICopilotEvent = {type: record.type};
        const data = asRecord(record.data);
        if (data) event.data = data;
        if (typeof record.id === 'string') event.id = record.id;
        if ('parentId' in record)
            event.parentId = typeof record.parentId === 'string' ? record.parentId : null;
        if (typeof record.timestamp === 'string') event.timestamp = record.timestamp;
        events.push(event);
    }
    return {events, malformedLines, totalLines};
}

const normalizeEvents = (
    input: string | readonly ICopilotEvent[],
): {events: ICopilotEvent[]; malformedLines: number} => {
    if (typeof input === 'string') {
        const parsed = parseCopilotSessionJsonl(input);
        return {events: parsed.events, malformedLines: parsed.malformedLines};
    }
    return {events: [...input], malformedLines: 0};
};

/** The short id used in a title bar and a filename: lowercase, sanitised to `[a-z0-9-]`. */
export function copilotSessionShortId(sessionId: string | undefined): string {
    const slug = (sessionId ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    let start = 0;
    while (start < slug.length && slug[start] === '-') start += 1;
    let end = slug.length;
    while (end > start && slug[end - 1] === '-') end -= 1;
    const cleaned = slug.slice(start, end);
    if (cleaned === '') return 'unknown';
    return cleaned.slice(0, 8);
}

/** The filename an exported transcript is downloaded or written as. */
export function copilotSessionFilename(sessionId: string | undefined): string {
    return `copilot-session-${copilotSessionShortId(sessionId)}.md`;
}

/** The question text from an event's arguments, which is the same shape under either tool name. */
const questionOf = (args: Record<string, unknown> | undefined): string | undefined => {
    const question = asString(args?.question);
    return question && question !== '' ? question : undefined;
};

const optionsOf = (args: Record<string, unknown> | undefined): string[] | undefined => {
    const raw = args?.options ?? args?.choices;
    if (!Array.isArray(raw)) return undefined;
    const options = raw.filter((item): item is string => typeof item === 'string');
    return options.length > 0 ? options : undefined;
};

/**
 * The answer carried by a tool result.
 *
 * `askHuman` returns JSON `{promptId, answerText}`; the runtime's own `ask_user` returns
 * `User responded: …`. An error result or the "not answered yet" placeholder is not an answer.
 */
const answerOfToolResult = (result: unknown): string | undefined => {
    const content = asRecord(result)?.content;
    const text =
        typeof content === 'string'
            ? content
            : Array.isArray(content)
              ? content
                    .map(item => asString(asRecord(item)?.text) ?? '')
                    .join('')
              : undefined;
    if (text === undefined) return undefined;
    const trimmed = text.trim();
    if (trimmed === '') return undefined;
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
            const parsed = asRecord(JSON.parse(trimmed));
            if (parsed && 'error' in parsed) return undefined;
            const answer = asString(parsed?.answerText);
            if (answer !== undefined && answer !== '') return answer;
            const nested = asString(parsed?.answer);
            if (nested !== undefined && nested !== '') return nested;
            return undefined;
        } catch {
            // fall through to the plain-text forms
        }
    }
    const responded = trimmed.match(/^User responded:\s*([\s\S]*)$/i);
    const answer = responded ? responded[1] : trimmed;
    if (/^The person has not answered yet\.?$/i.test(answer.trim())) return undefined;
    if (/^\{"error"/.test(answer)) return undefined;
    return answer.trim() === '' ? undefined : answer;
};

/**
 * The follow-up user message `nativePrompt` writes after a parked question is answered.
 *
 * The shape is `<who> answered the question "<question>":\n<answer>\nContinue the ticket with
 * that answer.`; optional halves are tolerated so a sender-less or shortened prompt still matches.
 */
const nativeAnswerOf = (
    content: string,
): {question?: string; answer: string} | undefined => {
    const prefix = 'answered the question "';
    const start = content.indexOf(prefix);
    if (start < 0) return undefined;
    const questionStart = start + prefix.length;
    let close = content.indexOf('":', questionStart);
    let question: string | undefined;
    let answerStart = -1;
    while (close >= 0) {
        const after = close + 2;
        if (content.startsWith('\r\n', after)) {
            question = content.slice(questionStart, close);
            answerStart = after + 2;
            break;
        }
        if (content[after] === '\n') {
            question = content.slice(questionStart, close);
            answerStart = after + 1;
            break;
        }
        close = content.indexOf('":', close + 1);
    }
    if (question === undefined || answerStart < 0) return undefined;
    let contentEnd = content.length;
    while (contentEnd > answerStart && /\s/.test(content[contentEnd - 1]!)) contentEnd -= 1;
    const continueText = 'Continue the ticket with that answer';
    const suffixWithPeriod = `${continueText}.`;
    let answerEnd = contentEnd;
    for (const suffix of [suffixWithPeriod, continueText]) {
        if (contentEnd - answerStart < suffix.length) continue;
        if (!content.slice(0, contentEnd).endsWith(suffix)) continue;
        let suffixStart = contentEnd - suffix.length;
        if (content[suffixStart - 1] !== '\n') continue;
        suffixStart -= 1;
        if (content[suffixStart - 1] === '\r') suffixStart -= 1;
        answerEnd = suffixStart;
        break;
    }
    const answer = content.slice(answerStart, answerEnd).trim();
    if (answer === '') return undefined;
    return {question, answer};
};

const emptyToolStat = (name: string): ICopilotSessionToolStat => ({
    name,
    calls: 0,
    totalMs: 0,
    avgMs: 0,
    maxMs: 0,
    failed: 0,
    inFlight: 0,
});

const formatTimestamp = (timestamp: string | undefined): string | undefined => {
    if (!timestamp) return undefined;
    const ms = timeOf(timestamp);
    if (ms === undefined) return timestamp;
    return new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
};

export const copilotSessionFormatDuration = (ms: number): string => {
    if (!Number.isFinite(ms) || ms <= 0) return '0ms';
    const total = Math.round(ms);
    if (total < 1000) return `${total}ms`;
    const seconds = total / 1000;
    if (seconds < 60) {
        const rounded = seconds.toFixed(1).replace(/\.0$/, '');
        return `${rounded}s`;
    }
    const minutes = Math.floor(seconds / 60);
    const restSeconds = Math.round(seconds - minutes * 60);
    if (minutes < 60) return restSeconds ? `${minutes}m ${restSeconds}s` : `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    const restMinutes = minutes - hours * 60;
    return restMinutes ? `${hours}h ${restMinutes}m` : `${hours}h`;
};

const formatNumber = (value: number): string =>
    String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

const quoteLines = (label: string, text: string): string[] => {
    const lines = text.split(/\r?\n/);
    return lines.map((line, index) =>
        index === 0 ? `> **${label}:** ${line}` : line === '' ? '>' : `> ${line}`,
    );
};

/**
 * Extract the conversation, metadata and statistics from a session's event stream.
 *
 * Accepts the JSONL text or an already-parsed event array. Nothing here knows the time or the
 * filesystem; the metadata the caller holds wins over what the events say, and the events fill in
 * what a CLI export without a session row can still know.
 */
export function copilotSessionTranscript(
    input: string | readonly ICopilotEvent[],
    metadata: ICopilotSessionMetadata = {},
): ICopilotSessionTranscript {
    const {events, malformedLines} = normalizeEvents(input);

    const conversation: ICopilotSessionConversationItem[] = [];
    const tools = new Map<string, ICopilotSessionToolStat>();
    const toolStarts = new Map<string, {name: string; startMs?: number}>();
    const questionByCall = new Map<string, ICopilotSessionConversationItem>();
    const questionItems: ICopilotSessionConversationItem[] = [];
    const skillInvoked = new Map<string, number>();
    const skillTool = new Map<string, number>();
    const modelStats = new Map<string, ICopilotSessionModelStat>();
    const compactionStarts = new Map<string, {metrics?: Record<string, unknown>}>();
    const compactionQueue: Array<{metrics?: Record<string, unknown>}> = [];
    const compactionMetrics: Array<Record<string, unknown>> = [];

    let userTurns = 0;
    let assistantTurnStarts = 0;
    let assistantMessages = 0;
    let modelCalls = 0;
    let contextCleared = 0;
    let compactions = 0;
    let resumes = 0;
    let questionsAsked = 0;
    let questionsAnswered = 0;
    let toolMs = 0;
    let modelMs = 0;
    let questionWaitMs = 0;
    let inputTokens = 0;
    let outputTokens = 0;
    let reasoningTokens = 0;
    let cacheReadTokens = 0;
    let cacheWriteTokens = 0;
    let peakInput = 0;
    let cost = 0;
    let costReported = false;
    let firstEventMs: number | undefined;
    let lastEventMs: number | undefined;
    let sessionStartTime: string | undefined;
    let sessionEndTime: string | undefined;
    let sessionIdFromEvents: string | undefined;
    let selectedModel: string | undefined;
    let firstAssistantModel: string | undefined;
    let repository: string | undefined;
    let branch: string | undefined;
    let cwd: string | undefined;
    let hasShutdown = false;
    let firstUserText: string | undefined;
    let firstUserLine: string | undefined;

    const toolStatOf = (name: string): ICopilotSessionToolStat => {
        let stat = tools.get(name);
        if (!stat) {
            stat = emptyToolStat(name);
            tools.set(name, stat);
        }
        return stat;
    };

    const modelStatOf = (model: string): ICopilotSessionModelStat => {
        let stat = modelStats.get(model);
        if (!stat) {
            stat = {
                model,
                calls: 0,
                inputTokens: 0,
                outputTokens: 0,
                reasoningTokens: 0,
                cacheReadTokens: 0,
                cacheWriteTokens: 0,
                cost: 0,
                durationMs: 0,
            };
            modelStats.set(model, stat);
        }
        return stat;
    };

    for (const event of events) {
        const eventMs = timeOf(event.timestamp);
        if (eventMs !== undefined) {
            if (firstEventMs === undefined) firstEventMs = eventMs;
            if (lastEventMs === undefined || eventMs > lastEventMs) lastEventMs = eventMs;
        }
        const data = event.data ?? {};

        switch (event.type) {
            case 'session.start': {
                const started = asString(data.startTime);
                if (started) sessionStartTime = started;
                if (typeof data.sessionId === 'string') sessionIdFromEvents = data.sessionId;
                if (typeof data.selectedModel === 'string')
                    selectedModel = data.selectedModel;
                const context = asRecord(data.context);
                if (context) {
                    if (typeof context.repository === 'string')
                        repository = context.repository;
                    if (typeof context.branch === 'string') branch = context.branch;
                    if (typeof context.cwd === 'string') cwd = context.cwd;
                }
                break;
            }
            case 'session.resume': {
                resumes += 1;
                const context = asRecord(data.context);
                if (context) {
                    if (!repository && typeof context.repository === 'string')
                        repository = context.repository;
                    if (!branch && typeof context.branch === 'string') branch = context.branch;
                    if (!cwd && typeof context.cwd === 'string') cwd = context.cwd;
                }
                if (!selectedModel && typeof data.selectedModel === 'string')
                    selectedModel = data.selectedModel;
                break;
            }
            case 'session.shutdown': {
                hasShutdown = true;
                if (event.timestamp) sessionEndTime = event.timestamp;
                break;
            }
            case 'user.message': {
                const content = asString(data.content);
                if (content === undefined || content.trim() === '') break;
                const nativeAnswer = nativeAnswerOf(content);
                if (nativeAnswer) {
                    const matching = [...questionItems].reverse().find(
                        item =>
                            nativeAnswer.question === undefined ||
                            item.text === nativeAnswer.question,
                    );
                    if (matching) {
                        if (matching.answer === undefined) {
                            matching.answer = nativeAnswer.answer;
                            if (event.timestamp) matching.answeredAt = event.timestamp;
                            const startMs = timeOf(matching.timestamp);
                            if (startMs !== undefined && eventMs !== undefined)
                                matching.waitMs = Math.max(0, eventMs - startMs);
                        }
                        break;
                    }
                }
                if (firstUserText === undefined) {
                    firstUserText = content;
                    firstUserLine = content.split(/\r?\n/).find(line => line.trim() !== '');
                }
                userTurns += 1;
                conversation.push({
                    role: 'user',
                    text: content,
                    ...(event.timestamp && {timestamp: event.timestamp}),
                });
                break;
            }
            case 'assistant.message': {
                const content = asString(data.content);
                if (content !== undefined && content.trim() !== '') {
                    assistantMessages += 1;
                    if (!firstAssistantModel && typeof data.model === 'string')
                        firstAssistantModel = data.model;
                    conversation.push({
                        role: 'assistant',
                        text: content,
                        ...(event.timestamp && {timestamp: event.timestamp}),
                    });
                }
                break;
            }
            case 'assistant.turn_start': {
                assistantTurnStarts += 1;
                break;
            }
            case 'tool.execution_start': {
                const toolCallId = asString(data.toolCallId) ?? '';
                const toolName = asString(data.toolName) ?? 'unknown';
                const args = asRecord(data.arguments);
                const stat = toolStatOf(toolName);
                stat.calls += 1;
                stat.inFlight += 1;
                toolStarts.set(toolCallId, {
                    name: toolName,
                    ...(eventMs !== undefined && {startMs: eventMs}),
                });
                if (toolName === 'askHuman' || toolName === 'ask_user') {
                    const question = questionOf(args);
                    if (question !== undefined) {
                        const options = optionsOf(args);
                        const item: ICopilotSessionConversationItem = {
                            role: 'question',
                            text: question,
                            ...(event.timestamp && {timestamp: event.timestamp}),
                            ...(options && {options}),
                        };
                        conversation.push(item);
                        questionItems.push(item);
                        questionsAsked += 1;
                        if (toolCallId !== '') questionByCall.set(toolCallId, item);
                    }
                }
                if (toolName === 'skill') {
                    const skill = asString(args?.skill) ?? asString(args?.name);
                    if (skill) skillTool.set(skill, (skillTool.get(skill) ?? 0) + 1);
                }
                break;
            }
            case 'tool.execution_complete': {
                const toolCallId = asString(data.toolCallId) ?? '';
                const started = toolStarts.get(toolCallId);
                const toolName =
                    started?.name ?? asString(data.toolName) ?? 'unknown';
                const stat = toolStatOf(toolName);
                if (!started) {
                    stat.calls += 1;
                } else {
                    stat.inFlight = Math.max(0, stat.inFlight - 1);
                    toolStarts.delete(toolCallId);
                    if (started.startMs !== undefined && eventMs !== undefined) {
                        const duration = Math.max(0, eventMs - started.startMs);
                        stat.totalMs += duration;
                        stat.maxMs = Math.max(stat.maxMs, duration);
                        toolMs += duration;
                    }
                }
                const result = data.result;
                const resultRecord = asRecord(result);
                const failed =
                    data.success === false ||
                    data.error !== undefined ||
                    (resultRecord !== undefined && 'error' in resultRecord);
                if (failed) stat.failed += 1;
                if (toolName === 'askHuman' || toolName === 'ask_user') {
                    const item = questionByCall.get(toolCallId);
                    if (item && item.answer === undefined) {
                        const answer = answerOfToolResult(result);
                        if (answer !== undefined) {
                            item.answer = answer;
                            if (event.timestamp) item.answeredAt = event.timestamp;
                            const startMs = timeOf(item.timestamp);
                            if (startMs !== undefined && eventMs !== undefined)
                                item.waitMs = Math.max(0, eventMs - startMs);
                        }
                    }
                }
                break;
            }
            case 'session.usage_record': {
                const usage = asRecord(data.usage) ?? data;
                modelCalls += 1;
                const model =
                    asString(usage.model) ??
                    asString(usage.responseModel) ??
                    asString(usage.modelDisplayName) ??
                    firstAssistantModel ??
                    selectedModel ??
                    'unknown';
                const stat = modelStatOf(model);
                stat.calls += 1;
                const input = asFinite(usage.inputTokens) ?? 0;
                const output = asFinite(usage.outputTokens) ?? 0;
                const reasoning = asFinite(usage.reasoningTokens) ?? 0;
                const read = asFinite(usage.cacheReadTokens) ?? 0;
                const write = asFinite(usage.cacheWriteTokens) ?? 0;
                const duration = asFinite(usage.duration) ?? 0;
                const usageCost = asFinite(usage.cost);
                inputTokens += input;
                outputTokens += output;
                reasoningTokens += reasoning;
                cacheReadTokens += read;
                cacheWriteTokens += write;
                if (input > peakInput) peakInput = input;
                modelMs += duration;
                stat.inputTokens += input;
                stat.outputTokens += output;
                stat.reasoningTokens += reasoning;
                stat.cacheReadTokens += read;
                stat.cacheWriteTokens += write;
                stat.durationMs += duration;
                if (usageCost !== undefined) {
                    cost += usageCost;
                    stat.cost += usageCost;
                    costReported = true;
                }
                break;
            }
            case 'skill.invoked': {
                const name = asString(data.name);
                if (name && name !== '') skillInvoked.set(name, (skillInvoked.get(name) ?? 0) + 1);
                break;
            }
            case 'session.context_cleared': {
                contextCleared += 1;
                break;
            }
            case 'session.compaction_start': {
                const attemptId = asString(data.compactionAttemptId);
                const metrics: Record<string, unknown> = {};
                for (const key of [
                    'model',
                    'systemTokens',
                    'conversationTokens',
                    'currentTokens',
                    'tokenLimit',
                    'trigger',
                    'execution',
                ]) {
                    if (data[key] !== undefined) metrics[key] = data[key];
                }
                const entry = {metrics};
                if (attemptId) compactionStarts.set(attemptId, entry);
                else compactionQueue.push(entry);
                break;
            }
            case 'session.compaction_complete': {
                const attemptId = asString(data.compactionAttemptId);
                const matched =
                    (attemptId ? compactionStarts.get(attemptId) : undefined) ??
                    compactionQueue.shift();
                if (attemptId) compactionStarts.delete(attemptId);
                compactions += 1;
                const metrics: Record<string, unknown> = {
                    ...(matched?.metrics ?? {}),
                    ...(data.preCompactionMessagesLength !== undefined && {
                        preCompactionMessagesLength: data.preCompactionMessagesLength,
                    }),
                    ...(data.messagesRemoved !== undefined && {
                        messagesRemoved: data.messagesRemoved,
                    }),
                    ...(data.success !== undefined && {success: data.success}),
                    ...(asString(data.outcome) && {outcome: asString(data.outcome)}),
                };
                if (Object.keys(metrics).length > 0) compactionMetrics.push(metrics);
                break;
            }
            default:
                break;
        }
    }

    const startedAt =
        metadata.startedAt ??
        sessionStartTime ??
        (firstEventMs !== undefined
            ? new Date(firstEventMs).toISOString()
            : undefined);
    const lastTimestamp =
        sessionEndTime ??
        (lastEventMs !== undefined ? new Date(lastEventMs).toISOString() : undefined);
    const endedAt = metadata.endedAt ?? lastTimestamp;

    const startMs = timeOf(startedAt);
    const endMs = timeOf(endedAt);
    const wallMs =
        startMs !== undefined && endMs !== undefined ? Math.max(0, endMs - startMs) : 0;
    for (const item of questionItems) {
        if (item.waitMs !== undefined) questionWaitMs += item.waitMs;
        if (item.answer !== undefined) questionsAnswered += 1;
    }

    const sessionId = metadata.sessionId ?? sessionIdFromEvents ?? '';
    const model =
        metadata.modelName ??
        metadata.model ??
        selectedModel ??
        firstAssistantModel ??
        modelStats.keys().next().value;
    const titleBase = (metadata.title ?? metadata.ticketTitle ?? firstUserLine ?? undefined)
        ?.trim()
        .replace(/\s+/g, ' ');
    const title =
        titleBase !== undefined && titleBase !== ''
            ? titleBase.length > 80
                ? `${titleBase.slice(0, 77)}...`
                : titleBase
            : 'Copilot session';

    const toolStats = [...tools.values()].map(stat => ({
        ...stat,
        avgMs: stat.calls > 0 ? stat.totalMs / stat.calls : 0,
    }));
    const skillsMap = skillInvoked.size > 0 ? skillInvoked : skillTool;
    const skills = [...skillsMap.entries()].map(([name, count]) => ({name, count}));
    const models = [...modelStats.values()];
    const running = !hasShutdown && metadata.endedAt === undefined;

    const stats: ICopilotSessionStats = {
        turns: {
            user: userTurns,
            assistant: assistantTurnStarts > 0 ? assistantTurnStarts : assistantMessages,
            modelCalls,
        },
        time: {
            wallMs,
            activeMs: Math.max(0, wallMs - questionWaitMs),
            modelMs,
            toolMs,
            questionWaitMs,
        },
        tokens: {
            input: inputTokens,
            output: outputTokens,
            reasoning: reasoningTokens,
            cacheRead: cacheReadTokens,
            cacheWrite: cacheWriteTokens,
            peakInput,
            cost,
            costReported,
        },
        models,
        tools: toolStats,
        skills,
        resets: {contextCleared, compactions, resumes},
        questions: {asked: questionsAsked, answered: questionsAnswered},
        malformedLines,
        unknownEvents: events.filter(event => !KNOWN_EVENTS.has(event.type)).length,
        ...(startedAt && {startedAt}),
        ...(endedAt && {endedAt}),
        running,
    };

    let sequence = 0;
    for (const item of conversation) {
        if (item.role === 'user' || item.role === 'assistant') {
            sequence += 1;
            item.sequence = sequence;
        }
    }

    return {
        sessionId,
        title,
        metadata: {
            sessionId,
            title,
            ...(model && {model}),
            ...(metadata.repository ?? repository
                ? {repository: metadata.repository ?? repository}
                : {}),
            ...(metadata.branch ?? branch ? {branch: metadata.branch ?? branch} : {}),
            ...(metadata.workerId && {workerId: metadata.workerId}),
            ...(metadata.workspacePath ?? cwd
                ? {workspacePath: metadata.workspacePath ?? cwd}
                : {}),
            ...(metadata.status && {status: metadata.status}),
            ...(startedAt && {startedAt}),
            ...(endedAt && {endedAt}),
        },
        conversation,
        stats,
    };
}

/** Just the statistics, for a caller that does not need the conversation text. */
export function copilotSessionStats(
    input: string | readonly ICopilotEvent[],
    metadata: ICopilotSessionMetadata = {},
): ICopilotSessionStats {
    return copilotSessionTranscript(input, metadata).stats;
}

/** Render the transcript as a deterministic Markdown document. */
export function copilotSessionMarkdown(
    input: string | readonly ICopilotEvent[],
    metadata: ICopilotSessionMetadata = {},
): string {
    const transcript = copilotSessionTranscript(input, metadata);
    const {metadata: meta, stats, conversation, sessionId, title} = transcript;
    const lines: string[] = [`# ${title}`, ''];

    const headerParts: string[] = [];
    if (sessionId) headerParts.push(sessionId);
    if (meta.model) headerParts.push(meta.model);
    if (meta.repository) {
        headerParts.push(meta.branch ? `${meta.repository}@${meta.branch}` : meta.repository);
    }
    const started = formatTimestamp(meta.startedAt);
    const ended = formatTimestamp(meta.endedAt);
    if (started || ended) headerParts.push(`${started ?? '?'} → ${ended ?? '?'}`);
    if (stats.time.wallMs > 0) headerParts.push(copilotSessionFormatDuration(stats.time.wallMs));
    if (headerParts.length > 0) lines.push(`> ${headerParts.join(' · ')}`);

    const extra: string[] = [];
    if (meta.workerId) extra.push(`Worker: ${meta.workerId}`);
    if (meta.status) extra.push(`Status: ${meta.status}`);
    if (meta.workspacePath) extra.push(`Workspace: ${meta.workspacePath}`);
    if (extra.length > 0) lines.push(`> ${extra.join(' · ')}`);

    lines.push('', '## Summary', '');

    const t = stats.time;
    lines.push(
        `- Turns: ${stats.turns.user} user, ${stats.turns.assistant} assistant, ${stats.turns.modelCalls} model calls`,
    );
    lines.push(
        `- Time: wall ${copilotSessionFormatDuration(t.wallMs)}, active ${copilotSessionFormatDuration(t.activeMs)}, model ${copilotSessionFormatDuration(t.modelMs)}, tools ${copilotSessionFormatDuration(t.toolMs)}, question wait ${copilotSessionFormatDuration(t.questionWaitMs)}`,
    );
    const tok = stats.tokens;
    const tokenParts = [
        `input ${formatNumber(tok.input)}`,
        `output ${formatNumber(tok.output)}`,
        `reasoning ${formatNumber(tok.reasoning)}`,
        `cache read ${formatNumber(tok.cacheRead)}`,
        `cache write ${formatNumber(tok.cacheWrite)}`,
        `peak input ${formatNumber(tok.peakInput)}`,
    ];
    if (tok.costReported) tokenParts.push(`cost $${tok.cost.toFixed(4)}`);
    lines.push(`- Tokens: ${tokenParts.join(', ')}`);

    if (stats.models.length > 1) {
        lines.push(
            `- Models: ${stats.models
                .map(
                    model =>
                        `${model.model} ×${model.calls} (input ${formatNumber(model.inputTokens)}, output ${formatNumber(model.outputTokens)}, reasoning ${formatNumber(model.reasoningTokens)}, ${copilotSessionFormatDuration(model.durationMs)})`,
                )
                .join('; ')}`,
        );
    }
    lines.push(
        `- Skills: ${
            stats.skills.length > 0
                ? stats.skills.map(skill => `${skill.name} ×${skill.count}`).join(', ')
                : 'none'
        }`,
    );
    lines.push(
        `- Context resets: context_cleared ×${stats.resets.contextCleared}, compaction ×${stats.resets.compactions}, resumes ×${stats.resets.resumes}`,
    );
    lines.push(
        `- Questions: asked ${stats.questions.asked}, answered ${stats.questions.answered}`,
    );
    if (stats.malformedLines > 0)
        lines.push(`- Malformed lines: ${stats.malformedLines}`);
    if (stats.running) lines.push('- Session state: running (snapshot)');

    if (stats.tools.length > 0) {
        lines.push('', '| Tool | Calls | Total | Avg | Max | Failed |');
        lines.push('| --- | --- | --- | --- | --- | --- |');
        for (const tool of stats.tools) {
            lines.push(
                `| ${tool.name} | ${tool.calls} | ${copilotSessionFormatDuration(tool.totalMs)} | ${copilotSessionFormatDuration(tool.avgMs)} | ${copilotSessionFormatDuration(tool.maxMs)} | ${tool.failed} |`,
            );
        }
        const inFlight = stats.tools.filter(tool => tool.inFlight > 0);
        if (inFlight.length > 0) {
            lines.push(
                '',
                `_In flight: ${inFlight.map(tool => `${tool.name} ×${tool.inFlight}`).join(', ')}._`,
            );
        }
    }

    lines.push('', '## Conversation');
    if (conversation.length === 0) {
        lines.push('', '_No conversation messages._');
    } else {
        for (const item of conversation) {
            if (item.role === 'question') {
                lines.push('');
                lines.push(...quoteLines('Question', item.text));
                if (item.options && item.options.length > 0)
                    lines.push(`> **Options:** ${item.options.join(' · ')}`);
                if (item.answer !== undefined) {
                    const wait =
                        item.waitMs !== undefined
                            ? ` _(after ${copilotSessionFormatDuration(item.waitMs)})_`
                            : '';
                    const answerLines = quoteLines('Answer', item.answer);
                    answerLines[0] = `${answerLines[0]}${wait}`;
                    lines.push(...answerLines);
                } else {
                    lines.push('> **Answer:** _not answered_');
                }
                continue;
            }
            const label = item.role === 'user' ? 'User' : 'Assistant';
            const timestamp = formatTimestamp(item.timestamp);
            lines.push('');
            lines.push(
                `### ${item.sequence ?? 0} · ${label}${timestamp ? ` · ${timestamp}` : ''}`,
            );
            lines.push('');
            lines.push(item.text);
        }
    }

    lines.push('');
    return lines.join('\n');
}
