// cspell:ignore purg
import {hostname} from 'node:os';

import {handler, type IMeta} from '@feasibleone/blong';

import type {IAgentSessionRunResult} from '../session/agentSessionRun.ts';
import {agentSettings, type IAgentDispatchPort} from '../../source/settings.ts';

/**
 * `agent.recovery.scan` — what a host does with the sessions it left suspended.
 *
 * A suspension is a state this host can only resolve by asking: the workspace is still on disk, the
 * transcript is still in the checkpoint, and whether the work is still wanted is something the person who
 * opened the ticket knows (`@@D-705`). So the scan asks, and every answer has a consequence — resume it,
 * purge it and close the ticket as failed, or leave it suspended for a later scan. Silence is the fourth
 * answer and it leaves the session exactly where it was.
 */
export interface IAgentRecoveryScanParams {
    workerId?: string;
    limit?: number;
}

const thisHost = (): string => process.env.HOSTNAME ?? hostname();

export default handler(
    ({
        handler: {
            'db/agentSessionFind': agentSessionFind,
            'db/agentSessionEdit': agentSessionEdit,
            agentQuestionAsk,
            agentSessionResume,
            agentTicketRelease,
            workspaceRepoRemove,
        },
    }) => ({
        async agentRecoveryScan(params: IAgentRecoveryScanParams, $meta: IMeta) {
            // The account is the worker (`@@D-1236`): the sessions a scan owns are the ones its
            // account ran, whichever pod ran them, which is what lets a restarted host recover its
            // own parked work.
            const settings = agentSettings((this as unknown as IAgentDispatchPort).config);
            const workerId = params.workerId ?? settings.engineAccount ?? thisHost();
            const found = (await agentSessionFind(
                {status: 'suspended', workerId, limit: params.limit ?? 20},
                $meta,
            )) as {sessions: Array<Record<string, unknown>>};
            const result = {
                scanned: 0,
                resumed: 0,
                purged: 0,
                left: 0,
                unanswered: 0,
                decisions: [] as string[],
            };
            for (const session of found.sessions ?? []) {
                result.scanned += 1;
                const sessionId = String(session.sessionId);
                const ticketId = String(session.ticketId ?? '');
                const asked = (await agentQuestionAsk(
                    {
                        sessionId,
                        ticketId,
                        question:
                            `Session ${sessionId} for ticket ${ticketId} is suspended. Resume it, purge its ` +
                            'workspace, or leave it for later?',
                        options: ['resume', 'purge', 'leave'],
                        conversationId: ticketId,
                    },
                    $meta,
                )) as {answerText?: string; suspended?: boolean};
                if (asked.suspended) {
                    result.unanswered += 1;
                    continue;
                }
                const decision = (asked.answerText ?? '').trim().toLowerCase();
                // What the person said, kept beside what it caused: a scan that answers `{left: 1}` is a
                // scan a reader has to run again to explain.
                result.decisions.push(decision);
                if (decision.startsWith('res')) {
                    const ran = (await agentSessionResume(
                        {sessionId, workerId},
                        $meta,
                    )) as IAgentSessionRunResult;
                    if (ran.status === 'done') result.resumed += 1;
                    else result.left += 1;
                    continue;
                }
                if (decision.startsWith('purg') || decision.startsWith('discard')) {
                    // A remote workspace belongs to a runtime host, and this adapter can only remove a
                    // directory it owns: purging one here would delete nothing and report success
                    // (`@@D-978`).
                    if (String(session.workspaceKind ?? 'local') !== 'remote')
                        await workspaceRepoRemove({ticketId}, $meta);
                    // A chat session's `ticketId` is its channel key, not a pool ticket to release.
                    if (ticketId && String(session.source ?? 'ticket') === 'ticket') {
                        await agentTicketRelease(
                            {ticketId, sessionId, workerId, ticketStatus: 'failed'},
                            $meta,
                        );
                    } else {
                        await agentSessionEdit(
                            {
                                sessionId,
                                patch: {
                                    status: 'failed',
                                    lastEventAt: new Date().toISOString(),
                                },
                            },
                            $meta,
                        );
                    }
                    result.purged += 1;
                    continue;
                }
                result.left += 1;
            }
            return result;
        },
    }),
);
