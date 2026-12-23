import {randomUUID} from 'node:crypto';
import {hostname} from 'node:os';

import {handler, type IMeta} from '@feasibleone/blong';

import {sessionIsActive} from '../../source/settings.ts';
import {sessionRunControl, waitForSessionRunControl} from './sessionControl.ts';

/**
 * `agent.session.stop` — stop a session that is working or waiting on a person.
 *
 * The live path talks to the run's own control: the native engine is aborted, or the step loop is
 * asked to stop at its next boundary, and the run itself writes its stopped end so the release and
 * status are not applied twice. When no live run is registered — a stale row, a parked question, a
 * run on another host — the row is the state to move: the question is withdrawn, a pooled ticket is
 * handed back, and the session is marked `stopped` for a person to continue with a prompt.
 */
export interface IAgentSessionStopParams {
    sessionId: string;
    reason?: string;
}

const thisHost = (): string => process.env.HOSTNAME ?? hostname();

/** Wait for the live run to release its control, bounded so a stuck engine cannot hang the caller. */
const waitSettled = async (settled: Promise<void>, ms: number): Promise<boolean> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expiry = new Promise<false>(resolve => {
        timer = setTimeout(() => resolve(false), ms);
        (timer as unknown as {unref?: () => void}).unref?.();
    });
    try {
        return await Promise.race([settled.then(() => true), expiry]);
    } finally {
        if (timer) clearTimeout(timer);
    }
};

export default handler(
    ({
        handler: {
            'db/agentSessionGet': agentSessionGet,
            'db/agentSessionEdit': agentSessionEdit,
            'db/agentEventFind': agentEventFind,
            'db/agentEventAdd': agentEventAdd,
            agentQuestionSupersede,
            agentTicketRelease,
            agentTelemetryInsert,
            engineSessionStop,
        },
        errors: {errorAgentSessionNotFound},
    }) => ({
        async agentSessionStop(
            params: IAgentSessionStopParams,
            $meta: IMeta,
        ): Promise<{
            stopped: boolean;
            sessionId: string;
            status?: string;
            live?: boolean;
            settled?: boolean;
            reason?: string;
        }> {
            const found = (await agentSessionGet({sessionId: params.sessionId}, $meta)) as {
                session?: Record<string, unknown>;
            };
            let session = found.session;
            if (!session) throw errorAgentSessionNotFound({sessionId: params.sessionId});
            const notice = params.reason?.trim()
                ? `_Stopped: ${params.reason.trim()}_`
                : '_Stopped by a person._';
            // A stop clicked at the first moment of a run can arrive just before the run registers
            // its control; a short wait lets the live path take it rather than marking a row whose
            // process is about to start writing to it.
            const control =
                sessionRunControl(params.sessionId) ??
                (sessionIsActive(session.status)
                    ? await waitForSessionRunControl(params.sessionId, 1_000)
                    : undefined);
            if (control) {
                // Set the flag before closing a question: closing it can make the run finish its
                // suspended branch in the same moment, and a flag that arrived after the run let go
                // would let that suspension win over the stop.
                const stopping = control.requestStop(params.reason ?? 'stopped by a person');
                await Promise.resolve(
                    agentQuestionSupersede({sessionId: params.sessionId, notice}, $meta),
                ).catch(() => undefined);
                const asked = await stopping;
                if (asked.accepted) {
                    const settled = await waitSettled(control.settled, 10_000);
                    const after = (await agentSessionGet({sessionId: params.sessionId}, $meta)) as {
                        session?: Record<string, unknown>;
                    };
                    return {
                        stopped: true,
                        sessionId: params.sessionId,
                        live: true,
                        settled,
                        status: String(after.session?.status ?? ''),
                    };
                }
                // The run let go between the lookup and the request: read the row again so a turn
                // that finished in that window is not overwritten as if it were still active.
                const after = (await agentSessionGet({sessionId: params.sessionId}, $meta)) as {
                    session?: Record<string, unknown>;
                };
                session = after.session ?? session;
            }
            const status = String(session.status ?? '');
            if (status === 'stopped')
                return {
                    stopped: false,
                    sessionId: params.sessionId,
                    status,
                    reason: 'the session is already stopped',
                };
            if (!sessionIsActive(status) && status !== 'suspended')
                return {
                    stopped: false,
                    sessionId: params.sessionId,
                    status,
                    reason: 'the session is not running',
                };
            const account = String(session.engineAccount ?? '');
            const engineSessionId = session.engineSessionId ? String(session.engineSessionId) : '';
            // A native run on a host that holds the engine session can still be aborted there even
            // when this process has no live control for the row.
            if (account && engineSessionId) {
                await Promise.resolve(
                    engineSessionStop(
                        {
                            account,
                            engineSessionId,
                            realmSessionId: params.sessionId,
                            workspacePath: session.workspacePath
                                ? String(session.workspacePath)
                                : undefined,
                        },
                        $meta,
                    ),
                ).catch(() => undefined);
            }
            await Promise.resolve(
                agentQuestionSupersede({sessionId: params.sessionId, notice}, $meta),
            ).catch(() => undefined);
            const ticketId = session.ticketId ? String(session.ticketId) : '';
            const ticketSource = String(session.source ?? 'ticket') === 'ticket';
            const workerId =
                (session.workerId ? String(session.workerId) : '') || account || thisHost();
            if (ticketId && ticketSource) {
                await Promise.resolve(
                    agentTicketRelease(
                        {
                            ticketId,
                            sessionId: params.sessionId,
                            workerId,
                            ticketStatus: 'review',
                            summary: 'Stopped by a person.',
                        },
                        $meta,
                    ),
                ).catch(() => undefined);
            }
            await agentSessionEdit(
                {
                    sessionId: params.sessionId,
                    patch: {status: 'stopped', lastEventAt: new Date().toISOString()},
                },
                $meta,
            );
            const text = params.reason?.trim() || 'Stopped by a person.';
            const known = (await agentEventFind(
                {sessionId: params.sessionId, limit: 500},
                $meta,
            )) as {events?: Array<Record<string, unknown>>};
            await Promise.resolve(
                agentEventAdd(
                    {
                        eventId: randomUUID(),
                        sessionId: params.sessionId,
                        sequence: (known.events?.length ?? 0) + 1,
                        kind: 'status',
                        payloadJSON: JSON.stringify({state: 'stopped', text}),
                    },
                    $meta,
                ),
            ).catch(() => undefined);
            await Promise.resolve(
                agentTelemetryInsert(
                    {
                        sessionId: params.sessionId,
                        events: [
                            {
                                sessionId: params.sessionId,
                                seq: 0,
                                kind: 'status',
                                payload: {state: 'stopped', text},
                                at: Date.now(),
                            },
                        ],
                    },
                    $meta,
                ),
            ).catch(() => undefined);
            return {stopped: true, sessionId: params.sessionId, status: 'stopped', live: false};
        },
    }),
);
