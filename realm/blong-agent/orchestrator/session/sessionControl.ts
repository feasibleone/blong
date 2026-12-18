import {library} from '@feasibleone/blong';

/**
 * `session.control` — the live handle a stop or a steer uses to reach the run on this process.
 *
 * A run can last minutes, and the request that started it is detached. A person's stop or steering
 * prompt arrives through a separate dispatch on the same orchestrator namespace, so the handler it
 * reaches has no promise to await and no way to interrupt the loop except by talking to it. This
 * registry is that conversation: `agentSessionRun` registers a control when it owns the row, and the
 * stop and steer handlers look it up.
 *
 * It is process-local on purpose. A run that is not registered here is either gone or on another
 * host; its row is the only durable state, and stopping a stale row is the recovery path rather than
 * a live interrupt.
 */
export type SessionSteerMode = 'immediate' | 'enqueue';

export interface ISessionSteerDelivery {
    accepted: boolean;
    /** `immediate` when the engine took the prompt into the current turn, `queued` otherwise. */
    delivered: 'immediate' | 'queued';
    mode: SessionSteerMode;
    reason?: string;
}

export interface ISessionRunControl {
    readonly sessionId: string;
    /** Whether a stop has already been asked for. */
    stopRequested: () => boolean;
    /** Ask the live run to stop. */
    requestStop: (reason?: string) => Promise<{accepted: boolean; reason?: string}>;
    /** Deliver or queue a steering prompt. */
    requestSteer: (prompt: string, mode?: SessionSteerMode) => Promise<ISessionSteerDelivery>;
    /** Hook the engine's live steering call, when the running loop has one. */
    setSteer: (
        handler:
            | ((request: {prompt: string; mode: SessionSteerMode}) => Promise<boolean>)
            | undefined,
    ) => void;
    /** Hook the engine's live abort call, when the running loop has one. */
    setAbort: (handler: (() => Promise<void> | void) | undefined) => void;
    /** Take the prompts a run handles at its next safe boundary. */
    takeSteers: () => string[];
    /** Whether at least one prompt waits for a boundary. */
    hasSteers: () => boolean;
    /** Resolves when the run's own body has finished and released this control. */
    settled: Promise<void>;
}

const controls = new Map<string, ISessionRunControl>();

export const registerSessionRunControl = (
    sessionId: string,
): {control: ISessionRunControl; release: () => void} => {
    let active = true;
    let stopped = false;
    let steer:
        | ((request: {prompt: string; mode: SessionSteerMode}) => Promise<boolean>)
        | undefined;
    let abort: (() => Promise<void> | void) | undefined;
    let resolveSettled: () => void = () => undefined;
    const settled = new Promise<void>(resolve => {
        resolveSettled = resolve;
    });
    const queue: string[] = [];
    const control: ISessionRunControl = {
        sessionId,
        stopRequested: () => stopped,
        async requestStop(_reason?: string) {
            if (!active) return {accepted: false, reason: 'the run has already ended'};
            if (!stopped) {
                stopped = true;
                try {
                    await abort?.();
                } catch {
                    // A failed abort still leaves the flag set: the run stops at its next boundary
                    // or when the engine returns, rather than being reported as not stopped.
                }
            }
            return {accepted: true};
        },
        async requestSteer(prompt: string, mode: SessionSteerMode = 'immediate') {
            if (!active)
                return {
                    accepted: false,
                    delivered: 'queued',
                    mode,
                    reason: 'the run has already ended',
                };
            if (stopped)
                return {
                    accepted: false,
                    delivered: 'queued',
                    mode,
                    reason: 'the session is stopping',
                };
            if (mode === 'immediate' && steer) {
                try {
                    if (await steer({prompt, mode})) {
                        return {accepted: true, delivered: 'immediate', mode};
                    }
                } catch {
                    // The live hook could not take it, so the run's own boundary queues it instead
                    // of dropping what the person said.
                }
            }
            queue.push(prompt);
            return {accepted: true, delivered: 'queued', mode};
        },
        setSteer(handler) {
            steer = handler;
        },
        setAbort(handler) {
            abort = handler;
        },
        takeSteers: () => queue.splice(0, queue.length),
        hasSteers: () => queue.length > 0,
        settled,
    };
    controls.set(sessionId, control);
    return {
        control,
        release: () => {
            active = false;
            if (controls.get(sessionId) === control) controls.delete(sessionId);
            resolveSettled();
        },
    };
};

/** The control a live run registered for a session, when this process holds one. */
export const sessionRunControl = (sessionId: string): ISessionRunControl | undefined =>
    controls.get(sessionId);

/**
 * Wait briefly for a control that is being registered as the stop call arrives.
 *
 * A stop clicked at the very first moment of a run can race the registration by milliseconds. The
 * wait is short and bounded: a session with no live run in this process falls through to the stale
 * handling instead of hanging the request.
 */
export const waitForSessionRunControl = async (
    sessionId: string,
    timeoutMs = 1_000,
): Promise<ISessionRunControl | undefined> => {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        const found = controls.get(sessionId);
        if (found) return found;
        if (Date.now() >= deadline) return undefined;
        await new Promise<void>(resolve => {
            const timer = setTimeout(resolve, 25);
            (timer as unknown as {unref?: () => void}).unref?.();
        });
    }
};

/**
 * The group's library export.
 *
 * A file in a handler-group folder needs a `library()` default or the loader treats it as generic
 * source code in the folder; the named exports stay plain imports for the handlers.
 */
export default library(() => ({
    registerSessionRunControl,
    sessionRunControl,
    waitForSessionRunControl,
}));
