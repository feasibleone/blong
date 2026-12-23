import type {IMeta} from '@feasibleone/blong';
import {library} from '@feasibleone/blong';

import type {IAgentDispatchPort} from '../../source/settings.ts';

/**
 * The loop, started and left to run (`@@D-1054`).
 *
 * A session a person opened from the composer is not a request that can wait: a real task is
 * minutes of engine turns, and an HTTP connection held for it is one a proxy will cut. The two
 * routes that open or continue a session (`agent.session.start`, `agent.session.prompt`) answer as
 * soon as the row exists or is marked running, and this function is the one place the detached
 * promise's outcomes are applied to the row.
 *
 * A suspended run is left as the suspend handler wrote it; anything else moves the row to the
 * status the loop returned, and a failure moves it to `failed` with the reason recorded, because
 * the caller that started it is no longer connected.
 */
export interface ISessionRunPorts {
    run: (
        params: {
            sessionId: string;
            workerId: string;
            prompt: string;
            /** The answer a parked question was waiting for, when this run is the continuation. */
            answer?: {promptId: string; answerText: string; senderName?: string};
            /** The caller marked the row running already, so the run must not wait for itself. */
            claim?: boolean;
        },
        $meta: IMeta,
    ) => Promise<unknown>;
    edit: (
        params: {sessionId: string; patch: {status: string; lastEventAt?: string}},
        $meta: IMeta,
    ) => Promise<unknown>;
    /**
     * Write one event into the session's trace.
     *
     * A failure has to survive the process that saw it: the feed has nothing to report when the
     * engine throws before reporting anything, so the reason is recorded where a page that opens the
     * session later can read it (`@@T-854`).
     */
    record?: (
        params: {sessionId: string; sequence?: number; kind: string; payload?: unknown},
        $meta: IMeta,
    ) => Promise<unknown>;
}

export function sessionRunDetached(
    ports: ISessionRunPorts,
    params: {
        sessionId: string;
        workerId: string;
        prompt: string;
        answer?: {promptId: string; answerText: string; senderName?: string};
        claim?: boolean;
    },
    $meta: IMeta,
    port: IAgentDispatchPort,
): void {
    const runMeta = {...$meta, method: 'agent.session.run'} as IMeta;
    void (ports.run(params, runMeta) as Promise<{status?: string}>)
        .then(result => {
            if (result?.status === 'suspended') return undefined;
            return ports.edit(
                {sessionId: params.sessionId, patch: {status: result?.status ?? 'done'}},
                runMeta,
            );
        })
        .catch((error: unknown) => {
            const reason = String((error as Error)?.message ?? error);
            port.signal?.agentSessionRunFailed?.({
                sessionId: params.sessionId,
                error: reason.slice(0, 300),
            });
            // The reason goes into the trace first: the row says `failed` and the page says why,
            // which is the difference between a session a reader can retry and one they can only
            // wonder about (`@@T-854`).
            void Promise.resolve(
                ports.record?.(
                    {
                        sessionId: params.sessionId,
                        kind: 'failed',
                        payload: {text: reason.slice(0, 2000)},
                    },
                    runMeta,
                ),
            ).catch(() => undefined);
            void ports
                .edit(
                    {
                        sessionId: params.sessionId,
                        patch: {status: 'failed', lastEventAt: new Date().toISOString()},
                    },
                    runMeta,
                )
                .catch(() => undefined);
        });
}

/**
 * The group's library export.
 *
 * A file in a handler-group folder is a handler group member, and the loader refuses one with no
 * `library()`/`handler()` default ("probably a generic source code was put in a handler group
 * folder"). The function is still a plain import for the two routes that use it; the export is what
 * makes the folder's shape legal.
 */
export default library(() => ({sessionRunDetached}));
