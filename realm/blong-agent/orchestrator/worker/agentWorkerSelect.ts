import type {IAgentPeakHours} from '@feasibleone/blong';
import {handler, type IMeta} from '@feasibleone/blong';

import {inPeakWindow} from '../../source/peakWindow.ts';
import {
    agentSettings,
    sessionIsActive,
    sessionIsStale,
    type IAgentDispatchPort,
} from '../../source/settings.ts';
import {chooseIdleWorker, isWorkerReserved, type IWorkerCandidateState} from './workerPool.ts';

/**
 * `agent.worker.select` — choose an idle worker account for a new chat session
 * (`@@D-1343`).
 *
 * The pool is every `kind: copilot` account the engine lists, unless a persona
 * pins one: a pinned account is a hard pin and is never substituted with
 * another. A worker is eligible when the account is reachable, outside its peak
 * window, not reserved by a turn that is about to write its session row, and
 * has no fresh active session. Among eligible workers the least recently used
 * one wins, so turns spread across the pool; ties are broken by account name to
 * keep the choice deterministic.
 *
 * When the engine lists no copilot account — a test deployment with a simulated
 * engine, or a process with an older adapter — the configured default engine
 * account is the single candidate, preserving the old behaviour.
 */
export interface IAgentWorkerSelectParams {
    /** The account a persona or an existing session pins; never substituted. */
    account?: string;
}

export interface IAgentWorkerSelectResult {
    selected: boolean;
    account?: string;
    workerId?: string;
    reason?: string;
}

export default handler(
    ({
        handler: {
            engineAccountList,
            engineAccountCheck,
            'db/agentSessionFind': agentSessionFind,
        },
    }) => ({
        async agentWorkerSelect(
            params: IAgentWorkerSelectParams,
            $meta: IMeta,
        ): Promise<IAgentWorkerSelectResult> {
            const port = this as unknown as IAgentDispatchPort;
            const settings = agentSettings(port.config);
            const pinned = String(params?.account ?? '').trim();
            let candidates: string[] = [];
            if (pinned) {
                candidates = [pinned];
            } else {
                let listed: Array<{account?: unknown; kind?: unknown}> = [];
                try {
                    const answer = (await engineAccountList({}, $meta)) as {
                        accounts?: Array<{account?: unknown; kind?: unknown}>;
                    };
                    listed = answer?.accounts ?? [];
                } catch {
                    listed = [];
                }
                const copilots = listed
                    .filter(entry => String(entry?.kind ?? '') === 'copilot')
                    .map(entry => String(entry?.account ?? '').trim())
                    .filter(Boolean);
                if (copilots.length > 0) candidates = copilots;
                else if (settings.engineAccount) candidates = [settings.engineAccount];
            }
            if (candidates.length === 0) {
                return {
                    selected: false,
                    reason: 'no copilot worker account is configured',
                };
            }
            const evaluated: IWorkerCandidateState[] = [];
            for (const account of candidates) {
                let info:
                    | {
                          reachable?: boolean;
                          peakHours?: IAgentPeakHours;
                          error?: string;
                      }
                    | undefined;
                try {
                    info = (await engineAccountCheck({account}, $meta)) as {
                        reachable?: boolean;
                        peakHours?: IAgentPeakHours;
                        error?: string;
                    };
                } catch (error) {
                    evaluated.push({
                        account,
                        reachable: false,
                        note: `${account}: ${
                            error instanceof Error ? error.message : String(error)
                        }`,
                    });
                    continue;
                }
                const reachable = info?.reachable !== false;
                const peak = inPeakWindow(info?.peakHours);
                const reserved = isWorkerReserved(account);
                let sessions: Array<Record<string, unknown>> = [];
                if (reachable && !peak && !reserved) {
                    try {
                        const found = (await agentSessionFind(
                            {workerId: account, limit: 50},
                            $meta,
                        )) as {sessions?: Array<Record<string, unknown>>};
                        sessions = found?.sessions ?? [];
                    } catch {
                        sessions = [];
                    }
                }
                const busy = sessions.some(
                    session =>
                        sessionIsActive(session.status) &&
                        !sessionIsStale(session, settings.busyTtlMs),
                );
                const latestAt = sessions.reduce((latest, session) => {
                    const touched =
                        session.updatedAt ?? session.lastActivityAt ?? session.createdAt;
                    const at =
                        touched === undefined || touched === null
                            ? 0
                            : new Date(String(touched)).getTime();
                    return Number.isFinite(at) && at > latest ? at : latest;
                }, 0);
                evaluated.push({
                    account,
                    reachable,
                    peak,
                    reserved,
                    busy,
                    latestAt,
                    ...(info?.reachable === false && {
                        note: `${account}: unreachable${
                            info.error ? ` (${info.error})` : ''
                        }`,
                    }),
                });
            }
            const choice = chooseIdleWorker(evaluated);
            if (!choice.selected || !choice.account) {
                return {
                    selected: false,
                    reason: choice.reason ?? 'no eligible worker account',
                };
            }
            return {
                selected: true,
                account: choice.account,
                workerId: choice.account,
            };
        },
    }),
);
