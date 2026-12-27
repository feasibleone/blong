/**
 * `agent.sim` — the scripted kind, and the one implementation the base imports itself.
 *
 * A model kind is reached only through `loadKind` in `adapter/server/engine.ts`, on the first turn
 * an account of that kind answers; this one is small enough that the base imports it directly,
 * because every test and every deployment without a key runs it (`@@T-593`).
 */
import type {
    AgentTelemetryReport,
    IAgentScriptEntry,
    IAgentSessionRequest,
    IAgentSessionResult,
    IAgentStepRequest,
    IAgentStepResult,
} from '@feasibleone/blong/types';

/**
 * The scripted engine kind.
 *
 * It exists so the realm's tests and a deployment without a model key still run the whole loop: an
 * account whose `kind` is `sim` replays its `script` one entry per turn, and `session` replays the
 * whole of it as one native run (`@@D-708`). Nothing here talks to a network or reads a key, which is
 * what makes the fixture the default in `integration`.
 *
 * The cursor is per session and per workspace, because one process may run two simulated sessions at
 * once and each has to start at the top of its own script. A caller that names no session falls back
 * to one dialogue per account, which is what a realm with a single session relied on before the key
 * carried one (`@@F-899`).
 */
const cursors = new Map<string, number>();

const cursorKey = (account: string, sessionKey?: string, workspacePath?: string): string =>
    `${account}|${sessionKey ?? ''}|${workspacePath ?? ''}`;

/** How far a simulated dialogue has got, for a test that wants to assert the replay. */
export const simCursor = (account: string, sessionKey?: string, workspacePath?: string): number =>
    cursors.get(cursorKey(account, sessionKey, workspacePath)) ?? 0;

/** Forget a dialogue, which is what `engine.session.close` means for this kind. */
export const simReset = (account: string, sessionKey?: string, workspacePath?: string): void => {
    cursors.delete(cursorKey(account, sessionKey, workspacePath));
};

/** One turn: the next script line, as either an answer or a call to run. */
export const simStep = (
    script: IAgentScriptEntry[],
    account: string,
    request: IAgentStepRequest,
    workspacePath?: string,
): IAgentStepResult => {
    const key = cursorKey(account, request.sessionKey, workspacePath);
    const index = cursors.get(key) ?? 0;
    const entry = script[index];
    cursors.set(key, index + 1);
    if (!entry) return {text: 'Nothing left to do.', toolCalls: [], finishReason: 'stop'};
    // A suspension is a native outcome; a step engine that meets one stops without a call.
    if ('suspend' in entry) return {toolCalls: [], finishReason: 'suspended'};
    // A scripted failure is how a run that never answers is exercised: the caller sees the same
    // rejection a runtime that went away produces.
    if ('error' in entry) throw new Error(entry.error);
    if ('event' in entry) return {toolCalls: [], finishReason: 'stop'};
    if ('toolCall' in entry)
        return {
            ...(entry.text !== undefined && {text: entry.text}),
            toolCalls: [
                {
                    toolName: entry.toolCall.toolName,
                    ...(entry.toolCall.args !== undefined && {args: entry.toolCall.args}),
                    ...(entry.toolCall.toolCallId !== undefined && {
                        toolCallId: entry.toolCall.toolCallId,
                    }),
                },
            ],
            finishReason: 'tool-calls',
        };
    return {text: entry.text, toolCalls: [], finishReason: entry.finishReason ?? 'stop'};
};

/** A native run: the whole script, reported as the events the realm records. */
export const simSession = (
    script: IAgentScriptEntry[],
    account: string,
    request: IAgentSessionRequest,
    report: AgentTelemetryReport = () => undefined,
): IAgentSessionResult => {
    const events: Array<{kind: string; payload?: unknown}> = [];
    // A native dialogue parks on a workspace, not on a session id: the id it reports is what a resume
    // names, and it is derived from this same key, so the shape of it is part of that contract
    // (`@@D-976`).
    const key = `${account}|${request.workspacePath ?? ''}`;
    // A resume names the session it is continuing, so it carries on after the entry that parked it;
    // a fresh run starts at the top, like the step kind does.
    let index = request.sessionKey ? (cursors.get(key) ?? 0) : 0;
    let text: string | undefined;
    let suspended: {promptId?: string; question?: string} | undefined;
    for (; index < script.length; index += 1) {
        const entry = script[index];
        // A run that fails says so where the runtime would have rejected, keeping the events it
        // reported before the failure so the realm can record them (`@@D-1548`).
        if ('error' in entry) {
            const failure = new Error(entry.error) as Error & {
                events?: Array<{kind: string; payload?: unknown}>;
            };
            failure.events = events;
            throw failure;
        }
        if ('suspend' in entry) {
            // The run parked on a question: the rest of the script is what the resume would say.
            suspended = entry.suspend;
            events.push({kind: 'suspend', payload: entry.suspend});
            report('status', {state: 'awaiting-human', question: entry.suspend.question});
            cursors.set(key, index + 1);
            break;
        }
        if ('event' in entry) {
            events.push(entry.event);
            if (entry.event.kind === 'diagnostic')
                report('note', {diagnostic: entry.event.payload});
            continue;
        }
        if ('toolCall' in entry) {
            events.push({kind: 'tool', payload: entry.toolCall});
            report('tool', entry.toolCall);
            continue;
        }
        text = entry.text;
        events.push({kind: 'text', payload: {text: entry.text}});
        // The script is what a model would have said, so it is reported the way a delta would be.
        report('message', {text: entry.text});
    }
    // A finished dialogue starts over next time; a parked one keeps its cursor for the resume.
    if (!suspended) {
        cursors.delete(key);
        report('status', {state: 'finished'});
    }
    return {
        text,
        sessionKey: `sim-${key}`,
        finishReason: suspended ? 'suspended' : 'stop',
        events,
        ...(suspended && {suspended}),
    };
};
