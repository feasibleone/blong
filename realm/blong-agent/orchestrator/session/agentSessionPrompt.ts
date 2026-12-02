import {randomUUID} from 'node:crypto';
import {hostname} from 'node:os';

import {handler, type IMeta} from '@feasibleone/blong';

import type {IAgentDispatchPort} from '../settings.ts';
import {sessionRunDetached, type ISessionRunPorts} from './sessionRunDetached.ts';

/**
 * `agent.session.prompt` — a follow-up from the Open page's composer (`@@D-1054`).
 *
 * It is `agent.session.run` with the waiting taken out: the run is detached, so the answer is the
 * row being marked running rather than a connection held for the minutes a real task takes. The
 * states a prompt cannot enter are the ones where the session belongs to something else — a turn
 * already running, or a question waiting for a person's answer.
 */
export interface IAgentSessionPromptParams {
    sessionId: string;
    prompt: string;
}

/** A status where another turn already owns the session. */
const BUSY = new Set(['claimed', 'running', 'awaiting']);

const thisHost = (): string => process.env.HOSTNAME ?? hostname();

export default handler(
    ({
        handler: {
            'db/agentSessionGet': agentSessionGet,
            'db/agentSessionEdit': agentSessionEdit,
            'db/agentEventAdd': agentEventAdd,
            'db/agentEventFind': agentEventFind,
            agentSessionRun,
        },
        errors: {errorAgentSessionNotFound, errorAgentSessionRunning, errorAgentSessionSuspended},
    }) => ({
        async agentSessionPrompt(
            params: IAgentSessionPromptParams,
            $meta: IMeta,
        ): Promise<{accepted: boolean; sessionId: string}> {
            const port = this as unknown as IAgentDispatchPort;
            const found = (await agentSessionGet({sessionId: params.sessionId}, $meta)) as {
                session?: Record<string, unknown>;
            };
            const session = found.session;
            if (!session) throw errorAgentSessionNotFound({sessionId: params.sessionId});
            const status = String(session.status ?? '');
            if (BUSY.has(status)) throw errorAgentSessionRunning({sessionId: params.sessionId});
            if (status === 'suspended')
                throw errorAgentSessionSuspended({sessionId: params.sessionId});
            const workerId = session.workerId ? String(session.workerId) : thisHost();
            await agentSessionEdit(
                {
                    sessionId: params.sessionId,
                    patch: {status: 'running', lastActivityAt: new Date().toISOString()},
                },
                $meta,
            );
            sessionRunDetached(
                {
                    run: agentSessionRun as unknown as ISessionRunPorts['run'],
                    edit: agentSessionEdit as unknown as ISessionRunPorts['edit'],
                    record: async (recordParams, recordMeta) => {
                        const known = (await agentEventFind(
                            {sessionId: recordParams.sessionId, limit: 500},
                            recordMeta,
                        )) as {events?: unknown[]};
                        await agentEventAdd(
                            {
                                eventId: randomUUID(),
                                sessionId: recordParams.sessionId,
                                sequence: (known.events?.length ?? 0) + 1,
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
                {sessionId: params.sessionId, workerId, prompt: params.prompt},
                $meta,
                port,
            );
            return {accepted: true, sessionId: params.sessionId};
        },
    }),
);
