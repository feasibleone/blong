import type {IMeta} from '@feasibleone/blong';
import {library} from '@feasibleone/blong';

/**
 * The seams a crashed session is recovered through.
 *
 * A session row is a lease, not a fact: a process killed mid-run leaves `running` behind, and the
 * engine that was working may still hold the conversation. These helpers keep that arithmetic in one
 * place so the worker tick, the prompt path and the run itself agree on what is stale, what was
 * attempted before, and how to find the engine session the row lost.
 */

/** The last prompt the trace holds, which is the turn a retry or a recovery replays. */
export const lastPromptOf = (events: Array<Record<string, unknown>>): string | undefined => {
    for (let index = events.length - 1; index >= 0; index -= 1) {
        const event = events[index]!;
        if (String(event.kind ?? '') !== 'prompt') continue;
        const raw = event.payloadJSON;
        if (typeof raw !== 'string') continue;
        try {
            const payload = JSON.parse(raw) as {text?: unknown};
            if (typeof payload?.text === 'string' && payload.text.trim() !== '')
                return payload.text;
        } catch {
            // A payload this build cannot read is not the prompt; the earlier one is tried.
        }
    }
    return undefined;
};

/**
 * How many recovery attempts the session has made without completing a step.
 *
 * A session that crashes every time it is revived must stop being revived in a loop: the trailing
 * `revive` events count until a `step`, a `suspend`, an `answer`, a `resume` or a `retry` shows the
 * session got somewhere. `prompt` does not reset it because the recovery writes one on every try.
 */
export const reviveAttemptsOf = (events: Array<Record<string, unknown>>): number => {
    let attempts = 0;
    for (let index = events.length - 1; index >= 0; index -= 1) {
        const kind = String(events[index]?.kind ?? '');
        if (kind === 'revive') {
            attempts += 1;
            continue;
        }
        if (
            kind === 'step' ||
            kind === 'suspend' ||
            kind === 'answer' ||
            kind === 'resume' ||
            kind === 'retry'
        )
            break;
    }
    return attempts;
};

/** The handlers a recovery needs to ask whether the account can look sessions up and then do it. */
export interface IRecoverEngineSessionDeps {
    check: (params: {account: string}, $meta: IMeta) => Promise<unknown> | unknown;
    find: (params: Record<string, unknown>, $meta: IMeta) => Promise<unknown> | unknown;
}

/** What identifies the runtime session a realm session was talking to. */
export interface IRecoverEngineSessionRequest {
    account: string;
    /** The prompt the session opened with, which the runtime's own events carry. */
    lastPrompt?: string;
    /** The workspace the session worked in, when it has one. */
    workspacePath?: string;
    /** The realm session's creation time, as ISO. */
    createdAt?: string;
    /** The last time the realm saw the session move, as ISO. */
    lastActivityAt?: string;
}

/**
 * Recover the copilot runtime session a realm session lost the id of.
 *
 * Only a copilot runtime can answer the lookup — every other kind returns nothing — and every
 * failure is swallowed: a recovery that cannot find its session is a fresh start, never a failed run.
 */
export const recoverEngineSession = async (
    deps: IRecoverEngineSessionDeps,
    request: IRecoverEngineSessionRequest,
    $meta: IMeta,
): Promise<string | undefined> => {
    if (!request.account) return undefined;
    try {
        const checked = (await deps.check({account: request.account}, $meta)) as
            | {kind?: string}
            | undefined;
        if (checked?.kind !== 'copilot') return undefined;
    } catch {
        return undefined;
    }
    try {
        const found = (await deps.find(
            {
                account: request.account,
                ...(request.lastPrompt && {prompt: request.lastPrompt}),
                ...(request.workspacePath && {workspacePath: request.workspacePath}),
                ...(request.createdAt && {createdAt: request.createdAt}),
                ...(request.lastActivityAt && {lastActivityAt: request.lastActivityAt}),
            },
            $meta,
        )) as {engineSessionId?: string} | undefined;
        const id = String(found?.engineSessionId ?? '').trim();
        return id === '' ? undefined : id;
    } catch {
        return undefined;
    }
};

export default library(() => ({lastPromptOf, reviveAttemptsOf, recoverEngineSession}));
