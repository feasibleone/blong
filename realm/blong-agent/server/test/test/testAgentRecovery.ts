import {randomUUID} from 'node:crypto';
import {hostname} from 'node:os';

import type {IAssert, IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';

import {scanStage, seedTicket, seedTickets} from '../../../source/ticketSeed.ts';

/**
 * What a host does with the sessions it left suspended (`@@T-575`).
 *
 * The scan is the only path where a person decides what happens to a half-finished session, so the
 * answer is what the branch turns on: the question method the integration run points at answers a choice
 * with its first option, which is `resume`. The other half of the rule is the one that keeps a host from
 * touching work it does not hold: a scan names its own worker, and a session somebody else ran is not
 * its business.
 */
interface ITickResult {
    sessionId?: string;
    status?: string;
}

const thisHost = (): string => process.env.HOSTNAME ?? hostname();

export default handler(context => {
    const {group} = context.lib;
    const {
        agentTicketClaim,
        agentWorkerTick,
        agentSessionAdd,
        agentSessionEdit,
        agentSessionGet,
        agentSessionPrompt,
        agentSessionResume,
        agentSessionRevive,
        agentSessionSuspend,
        agentCheckpointAdd,
        agentQuestionSupersede,
        agentEventAdd,
        agentEventFind,
        agentRecoveryScan,
        ticketTicketAdd,
    } = context.handler;
    const $meta = {} as IMeta;
    // A worker id of this group's own: the groups run in parallel, and a shared host would let a
    // session another group is running make the busy check refuse this one's tick.
    const workerId = `${thisHost()}-recovery`;
    const statusOf = async (sessionId: string): Promise<string> => {
        const found = (await agentSessionGet({sessionId}, $meta)) as {
            session?: Record<string, unknown>;
        };
        return String(found.session?.status ?? '');
    };
    /** A session a crash left active, with its activity time backdated past the busy window. */
    const staleSession = async (engineAccount: string, engineMode: string): Promise<string> => {
        const sessionId = randomUUID();
        await agentSessionAdd(
            {
                sessionId,
                ticketId: sessionId,
                ticketTitle: 'A session a crash left behind',
                source: 'prompt',
                status: 'running',
                engineAdapter: 'engine',
                engineAccount,
                engineMode,
                workerId,
                workspacePath: '',
            },
            $meta,
        );
        await agentSessionEdit(
            {
                sessionId,
                patch: {
                    lastActivityAt: new Date(Date.now() - 1_000_000).toISOString(),
                },
            },
            $meta,
        );
        return sessionId;
    };
    const refused = async (run: unknown): Promise<string> => {
        try {
            await run;
            return '';
        } catch (error) {
            const first = Array.isArray(error) ? error[0] : error;
            const failure = first as {code?: string; message?: string; type?: string};
            return String(failure?.type ?? failure?.code ?? failure?.message ?? error);
        }
    };
    /**
     * One session of this host, parked on a question the scan can find.
     *
     * The ticket is claimed **by id** rather than off the pool: the pool may hold a ticket an earlier
     * group left parked, and a claim of that one answers the ticket without a session — which is
     * right for a worker and useless to a test that wants a row to scan (`@@F-936`).
     */
    const suspendOne = async (account = 'local'): Promise<string> => {
        const ticketId = await seedTicket(ticketTicketAdd, $meta, {
            ticketTitle: 'Agent ticket a recovery scan finds parked',
            workerId,
        });
        const claimed = (await agentTicketClaim(
            {ticketId, workerId, engineAccount: account},
            $meta,
        )) as {session?: Record<string, unknown>};
        const sessionId = String(claimed.session?.sessionId ?? '');
        await agentSessionSuspend(
            {sessionId, promptId: `scan-${randomUUID()}`, reason: 'question'},
            $meta,
        );
        return sessionId;
    };
    return {
        testAgentRecovery: ({name = 'agent recovery'}: {name?: string} = {}) =>
            group(name)([
                async function aConfirmedSessionIsResumed(assert: IAssert) {
                    const sessionId = await suspendOne();
                    const scanned = (await agentRecoveryScan({workerId}, $meta)) as {
                        scanned?: number;
                        resumed?: number;
                        decisions?: string[];
                    };
                    assert.ok((scanned.scanned ?? 0) >= 1, 'the suspended session is found');
                    assert.ok(
                        (scanned.resumed ?? 0) >= 1,
                        `and the confirmation resumes it (said: ${String(scanned.decisions?.join(',') ?? 'nothing')})`,
                    );
                    assert.notEqual(
                        await statusOf(sessionId),
                        'suspended',
                        'the session is no longer waiting',
                    );
                },

                async function aRefusedSessionIsPurgedAndItsTicketClosed(assert: IAssert) {
                    // Two claims, so the session under test is the one the stub is told to purge.
                    await seedTickets(ticketTicketAdd, $meta, 2, 'Agent ticket', workerId);
                    await agentWorkerTick({workerId, engineAccount: 'local'}, $meta);
                    const tick = (await agentWorkerTick(
                        {workerId, engineAccount: 'local'},
                        $meta,
                    )) as ITickResult;
                    const sessionId = String(tick.sessionId);
                    await agentSessionSuspend(
                        {sessionId, promptId: `purge-${randomUUID()}`, reason: 'question'},
                        $meta,
                    );
                    // The session the scan has to be refused for, named to the stub rather than
                    // recognised by a ticket id that no longer exists (`@@D-1078`).
                    scanStage.purgeSessionId = sessionId;
                    const scanned = (await agentRecoveryScan({workerId}, $meta)) as {
                        purged?: number;
                        decisions?: string[];
                    };
                    scanStage.purgeSessionId = '';
                    assert.ok(
                        (scanned.purged ?? 0) >= 1,
                        `a purged decision removes the workspace and closes the ticket (said: ${String(scanned.decisions?.join(',') ?? '')})`,
                    );
                    assert.equal(
                        await statusOf(sessionId),
                        'failed',
                        'and the session records the attempt as failed',
                    );
                },

                async function aStaleRunningSessionIsRevivedByTheTick(assert: IAssert) {
                    const sessionId = await staleSession('native', 'native');
                    const tick = (await agentWorkerTick(
                        {workerId, engineAccount: 'native'},
                        $meta,
                    )) as {revived?: number};
                    assert.ok(
                        (tick.revived ?? 0) >= 1,
                        'the tick revived the stale session before claiming anything',
                    );
                    assert.equal(
                        await statusOf(sessionId),
                        'done',
                        'and the run carried it to its end',
                    );
                    const found = (await agentSessionGet({sessionId}, $meta)) as {
                        session?: Record<string, unknown>;
                    };
                    assert.match(
                        String(found.session?.engineSessionId ?? ''),
                        /^sim-/,
                        'the revived run kept the engine session it used',
                    );
                    const trace = (await agentEventFind({sessionId, limit: 100}, $meta)) as {
                        events: Array<Record<string, unknown>>;
                    };
                    assert.ok(
                        trace.events.some(event => String(event.kind) === 'revive'),
                        'the revival is recorded in the trace',
                    );
                },

                async function aPromptRevivesAStaleRunningSession(assert: IAssert) {
                    const sessionId = await staleSession('chat', 'step');
                    const accepted = (await agentSessionPrompt(
                        {sessionId, prompt: 'continue'},
                        $meta,
                    )) as {accepted?: boolean};
                    assert.equal(
                        accepted.accepted,
                        true,
                        'a prompt takes over a session that stopped reporting',
                    );
                    let status = '';
                    for (let attempt = 0; attempt < 200; attempt += 1) {
                        status = await statusOf(sessionId);
                        if (status === 'done' || status === 'failed') break;
                        await new Promise(resolve => setTimeout(resolve, 50));
                    }
                    assert.equal(status, 'done', 'and the detached run carries it on');
                    const trace = (await agentEventFind({sessionId, limit: 100}, $meta)) as {
                        events: Array<Record<string, unknown>>;
                    };
                    assert.ok(
                        trace.events.some(event => JSON.stringify(event).includes('continue')),
                        'the prompt the person sent is in the transcript',
                    );
                },

                async function aFreshRunningSessionStillRefusesAPrompt(assert: IAssert) {
                    const sessionId = randomUUID();
                    await agentSessionAdd(
                        {
                            sessionId,
                            ticketId: sessionId,
                            ticketTitle: 'A session that is still running',
                            source: 'prompt',
                            status: 'running',
                            engineAdapter: 'engine',
                            engineAccount: 'chat',
                            engineMode: 'step',
                            workerId,
                            workspacePath: '',
                        },
                        $meta,
                    );
                    try {
                        const failure = await refused(
                            agentSessionPrompt({sessionId, prompt: 'hello'}, $meta),
                        );
                        assert.match(
                            failure,
                            /agentSessionRunning/,
                            'a fresh running session is not taken over by a prompt',
                        );
                    } finally {
                        await agentSessionEdit({sessionId, patch: {status: 'done'}}, $meta);
                    }
                },

                async function aSessionThatKeepsDyingStopsBeingRevived(assert: IAssert) {
                    const sessionId = await staleSession('native', 'native');
                    await agentEventAdd(
                        {
                            eventId: randomUUID(),
                            sessionId,
                            sequence: 1,
                            kind: 'revive',
                            payloadJSON: JSON.stringify({reason: 'crash'}),
                        },
                        $meta,
                    );
                    const result = (await agentSessionRevive(
                        {sessionId, workerId, maxAttempts: 1},
                        $meta,
                    )) as {revived?: boolean; status?: string; reason?: string};
                    assert.equal(result.revived, false, 'the session is not revived again');
                    assert.equal(result.status, 'failed', 'it is left failed');
                    assert.equal(result.reason, 'revive-limit', 'for the reason the limit names');
                    assert.equal(
                        await statusOf(sessionId),
                        'failed',
                        'and the row says so for a person to retry',
                    );
                },

                async function aChatSessionQuestionNeverTouchesTheTicketPool(assert: IAssert) {
                    const sessionId = randomUUID();
                    const channelKey = `slack:blong-bot:C${randomUUID().slice(0, 10)}`;
                    await agentSessionAdd(
                        {
                            sessionId,
                            // A chat session's ticketId is its channel key, which is not a 16-byte
                            // ticket id and must never reach the ticket pool.
                            ticketId: channelKey,
                            ticketTitle: 'A chat session with a pending question',
                            source: 'chat',
                            status: 'suspended',
                            engineAdapter: 'engine',
                            engineAccount: 'chat',
                            engineMode: 'step',
                            workerId,
                            workspacePath: '',
                        },
                        $meta,
                    );
                    await agentCheckpointAdd(
                        {
                            checkpointId: randomUUID(),
                            sessionId,
                            sequence: 1,
                            historyJSON: JSON.stringify([{role: 'system', text: 'chat'}]),
                            pendingPromptId: 'chat-question-1',
                            stepCount: 0,
                        },
                        $meta,
                    );
                    const superseded = (await agentQuestionSupersede(
                        {sessionId, notice: '_closed_'},
                        $meta,
                    )) as {promptId?: string};
                    assert.equal(
                        superseded.promptId,
                        'chat-question-1',
                        'the question is closed without reading a ticket for the channel key',
                    );
                    await agentSessionSuspend({sessionId, promptId: 'chat-question-1'}, $meta);
                    const resumed = (await agentSessionResume({sessionId, workerId}, $meta)) as {
                        status?: string;
                    };
                    assert.equal(
                        resumed.status,
                        'done',
                        'and suspending and resuming it never treats the channel key as a ticket',
                    );
                },

                async function aSessionAnotherHostRanIsNotTouched(assert: IAssert) {
                    const sessionId = await suspendOne();
                    const scanned = (await agentRecoveryScan(
                        {workerId: 'another-host'},
                        $meta,
                    )) as {
                        scanned?: number;
                        resumed?: number;
                    };
                    assert.equal(
                        scanned.scanned,
                        0,
                        'a scan only looks at the sessions its own worker left',
                    );
                    assert.equal(
                        await statusOf(sessionId),
                        'suspended',
                        'and the one another host holds stays suspended',
                    );
                },
            ]),
    };
});
