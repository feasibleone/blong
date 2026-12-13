import {randomUUID} from 'node:crypto';

import type {IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';

import type {IAgentDispatchPort} from '../settings.ts';
import {sessionRunDetached} from './sessionRunDetached.ts';

/**
 * `agent.session.retry` — ask a failed session to try its last turn again (`@@D-1057`).
 *
 * A run fails for reasons outside the realm's control — a provider answering 400, a runtime that
 * dropped a socket — and the work done up to that point is still in the session: the trace has the
 * prompt, the row has the engine session it was talking to, and the workspace is untouched. Throwing
 * that away costs a whole session to redo what a second attempt often completes.
 *
 * What "retry" means is the engine's to decide, and the realm only asks: a native session is resumed
 * through the id it stored (`engineSessionId`), so the runtime re-sends the last turn inside the
 * conversation it already holds; a step session continues from its last checkpoint. Both are the same
 * route the loop already takes for a follow-up — nothing here invents a second way to run a session.
 *
 * The prompt retried is the one the run was last asked with, read from the trace (`prompt`), and only
 * a failed session may be retried: a session that is still working has nothing to retry, and one that
 * finished has nothing to fix.
 */
export interface IAgentSessionRetryParams {
    sessionId: string;
    workerId?: string;
}

/** The last prompt the trace holds, which is the turn a retry repeats. */
const lastPromptOf = (events: Array<Record<string, unknown>>): string | undefined => {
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

export default handler(
    ({
        handler: {
            'db/agentSessionGet': agentSessionGet,
            'db/agentSessionEdit': agentSessionEdit,
            'db/agentEventFind': agentEventFind,
            'db/agentEventAdd': agentEventAdd,
            agentSessionRun,
        },
        errors: {errorAgentSessionNotFound, errorAgentSessionNotFailed},
    }) => ({
        async agentSessionRetry(
            params: IAgentSessionRetryParams,
            $meta: IMeta,
        ): Promise<{sessionId: string; retried: boolean; status?: string}> {
            const port = this as unknown as IAgentDispatchPort;
            const found = (await agentSessionGet({sessionId: params.sessionId}, $meta)) as {
                session?: Record<string, unknown>;
            };
            const session = found.session;
            if (!session) throw errorAgentSessionNotFound({sessionId: params.sessionId});
            const status = String(session.status ?? '');
            if (status !== 'failed')
                throw errorAgentSessionNotFailed({sessionId: params.sessionId});
            const trace = (await agentEventFind(
                {sessionId: params.sessionId, limit: 500},
                $meta,
            )) as {events?: Array<Record<string, unknown>>};
            const events = trace.events ?? [];
            const prompt = lastPromptOf(events) ?? String(session.ticketTitle ?? '').trim();
            const workerId =
                params.workerId ??
                (session.workerId ? String(session.workerId) : undefined) ??
                process.env.HOSTNAME ??
                'worker';
            await agentEventAdd(
                {
                    eventId: randomUUID(),
                    sessionId: params.sessionId,
                    sequence: events.length + 1,
                    kind: 'retry',
                    payloadJSON: JSON.stringify({status, prompt: prompt.slice(0, 500)}),
                },
                $meta,
            );
            await agentSessionEdit(
                {
                    sessionId: params.sessionId,
                    patch: {status: 'running', lastActivityAt: new Date().toISOString()},
                },
                $meta,
            );
            sessionRunDetached(
                {
                    run: (runParams, runMeta) =>
                        Promise.resolve(
                            agentSessionRun(
                                {
                                    ...runParams,
                                    // The prompt is already in the trace, and a retry of a turn is not
                                    // a second copy of it in the transcript.
                                    promptRecorded: true,
                                } as Parameters<typeof agentSessionRun>[0],
                                runMeta,
                            ),
                        ),
                    edit: (editParams, editMeta) =>
                        Promise.resolve(agentSessionEdit(editParams, editMeta)),
                    record: async (recordParams, recordMeta) => {
                        // The trace's sequence is `NOT NULL`, and a failure is written after the
                        // events already in it: the count is the only numbering a late writer can
                        // use (`@@D-1057`).
                        const known = (await agentEventFind(
                            {sessionId: recordParams.sessionId, limit: 500},
                            recordMeta,
                        )) as {events?: unknown[]};
                        await agentEventAdd(
                            {
                                eventId: randomUUID(),
                                sessionId: recordParams.sessionId,
                                sequence: recordParams.sequence ?? (known.events?.length ?? 0) + 1,
                                kind: recordParams.kind,
                                payloadJSON:
                                    recordParams.payload === undefined
                                        ? undefined
                                        : JSON.stringify(recordParams.payload).slice(0, 8000),
                            },
                            recordMeta,
                        );
                    },
                },
                {sessionId: params.sessionId, workerId, prompt, claim: true},
                $meta,
                port,
            );
            return {sessionId: params.sessionId, retried: true, status: 'running'};
        },
    }),
);
