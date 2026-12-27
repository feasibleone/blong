import {hostname} from 'node:os';

import type {IAssert, IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';

import type {IAgentSessionRunResult} from '../../../orchestrator/session/agentSessionRun.ts';
import {seedTickets} from '../../../source/ticketSeed.ts';

/**
 * A native session that parks, on a workspace a runtime host owns.
 *
 * A step engine parks because its transcript says so; a native engine owns its own loop, so the realm
 * only learns of the question from the result and must (a) keep the engine session id, (b) leave a
 * checkpoint a resume can read, and (c) not release the ticket (`@@D-976`). The `parking` account is a
 * script, so all of that is observable without a runtime, a key or a network.
 *
 * The same account names a `workspaceRoot`, which is what makes the claim record a remote path and
 * leave the local workspace adapter alone (`@@D-978`).
 */
interface IClaimResult {
    ticket?: {ticketId?: string};
    session?: Record<string, unknown>;
}

const thisHost = (): string => process.env.HOSTNAME ?? hostname();

export default handler(context => {
    const {group} = context.lib;
    const {
        ticketTicketAdd,
        agentTicketClaim,
        agentSessionRun,
        agentSessionResume,
        agentSessionGet,
        agentSessionFind,
        agentCheckpointLastGet,
        agentEventFind,
        agentSessionWatch,
    } = context.handler;
    const $meta = {} as IMeta;
    // This group's own worker id: the groups run in parallel, and a shared host would let another
    // group's running session make the busy check refuse this one's claim.
    const workerId = `${thisHost()}-native`;
    const sessionOf = async (sessionId: string): Promise<Record<string, unknown>> => {
        const found = (await agentSessionGet({sessionId}, $meta)) as {
            session?: Record<string, unknown>;
        };
        return found.session ?? {};
    };
    const kinds = async (sessionId: string): Promise<string[]> => {
        const found = (await agentEventFind({sessionId, limit: 100}, $meta)) as {
            events: Array<Record<string, unknown>>;
        };
        return found.events.map(event => String(event.kind));
    };
    /** A session this host left, so a step does not depend on an id the previous one held in memory. */
    const latest = async (status?: string): Promise<string | undefined> => {
        const found = (await agentSessionFind(
            {workerId, ...(status && {status}), limit: 1},
            $meta,
        )) as {sessions?: Array<Record<string, unknown>>};
        const session = found.sessions?.[0];
        return session ? String(session.sessionId) : undefined;
    };
    // The claim in the first step is the session every later step works; looking up the newest row
    // instead would race the other groups, whose claims land in the same second.
    let claimedSessionId: string | undefined;

    return {
        testAgentNative: ({name = 'agent native session'}: {name?: string} = {}) =>
            group(name)([
                async function aNativeClaimRecordsARemoteWorkspace(assert: IAssert) {
                    await seedTickets(ticketTicketAdd, $meta, 1, 'Agent ticket', workerId);
                    const claimed = (await agentTicketClaim(
                        {workerId, engineAccount: 'parking'},
                        $meta,
                    )) as IClaimResult;
                    const session = claimed.session ?? {};
                    assert.equal(
                        session.engineMode,
                        'native',
                        'the account decides who owns the loop',
                    );
                    assert.equal(
                        session.workspaceKind,
                        'remote',
                        'the workspace belongs to a runtime host',
                    );
                    assert.equal(
                        session.workspacePath,
                        '/srv/blong-agent/workspaces',
                        'and it is the folder the runtime host keeps, which the runtime requires to exist',
                    );
                    claimedSessionId = String(session.sessionId ?? '');
                },

                async function theRunParksAndKeepsItsSessionId(assert: IAssert) {
                    const sessionId = String(claimedSessionId ?? (await latest()) ?? '');
                    assert.ok(sessionId, 'the claim left a session to run');
                    const ran = (await agentSessionRun(
                        {sessionId, workerId, prompt: 'Work the ticket.'},
                        $meta,
                    )) as IAgentSessionRunResult;
                    assert.equal(
                        ran.status,
                        'suspended',
                        'an unanswered question suspends the session',
                    );
                    assert.equal(ran.promptId, 'parking-1', 'with the prompt the engine parked on');
                    const row = await sessionOf(sessionId);
                    assert.equal(row.status, 'suspended', 'and the row says so');
                    assert.equal(
                        row.engineSessionId,
                        `sim-parking|${String(row.workspacePath)}`,
                        'the engine session id is kept, so the resume names the same session',
                    );
                    assert.ok(
                        (await kinds(sessionId)).includes('suspend'),
                        'a suspend event is recorded',
                    );
                },

                async function theParkedQuestionIsInACheckpoint(assert: IAssert) {
                    const sessionId = String(claimedSessionId ?? (await latest('suspended')) ?? '');
                    assert.ok(sessionId, 'the previous step left a suspended session');
                    const last = (await agentCheckpointLastGet({sessionId}, $meta)) as {
                        checkpoint?: Record<string, unknown>;
                    };
                    assert.equal(
                        last.checkpoint?.pendingPromptId,
                        'parking-1',
                        'the checkpoint names the question a resume answers',
                    );
                    assert.equal(
                        last.checkpoint?.pendingQuestionText,
                        'Which fix do you want?',
                        'and carries its text, because a native engine has no transcript to replay',
                    );
                },

                async function theReasoningDiagnosticReachesTheEventLogAndFeed(assert: IAssert) {
                    const created = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: 'Diagnostic ticket',
                                ticketTypeId: 'plan',
                                workflowId: 'plan',
                                stateId: 'todo',
                                mirrorId: null,
                            },
                            tag: [{tagName: 'agent-test'}],
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    const claimed = (await agentTicketClaim(
                        {
                            ticketId: String(created.ticket.ticketId),
                            workerId,
                            engineAccount: 'diagnostic',
                        },
                        $meta,
                    )) as IClaimResult;
                    const sessionId = String(claimed.session?.sessionId ?? '');
                    assert.ok(sessionId, 'the native diagnostic session is open');
                    const ran = (await agentSessionRun(
                        {sessionId, workerId, prompt: 'Work the diagnostic ticket.'},
                        $meta,
                    )) as IAgentSessionRunResult;
                    assert.equal(ran.status, 'done', 'the run finished after the diagnostic');
                    const events = (await agentEventFind({sessionId, limit: 100}, $meta)) as {
                        events: Array<Record<string, unknown>>;
                    };
                    const diagnostic = events.events.find(
                        event => String(event.kind) === 'diagnostic',
                    );
                    assert.ok(diagnostic, 'the diagnostic event reaches agent_event');
                    const diagnosticPayload = JSON.stringify(diagnostic?.payloadJSON ?? '');
                    assert.match(diagnosticPayload, /reasoning_content_lost/, 'with the reason recorded');
                    assert.match(
                        diagnosticPayload,
                        /"recovery":"recovered"/,
                        'and the recovery outcome',
                    );

                    // The live session feed carries the same diagnostic as a note.
                    const frames = (await agentSessionWatch({sessionId, tail: 50}, $meta)) as AsyncIterable<{
                        events?: unknown[];
                    }>;
                    const iterator = frames[Symbol.asyncIterator]();
                    let found = false;
                    for (let index = 0; index < 30 && !found; index += 1) {
                        const next = await Promise.race([
                            iterator.next(),
                            new Promise<undefined>(resolve =>
                                setTimeout(() => resolve(undefined), 300),
                            ),
                        ]);
                        if (!next || next.done) break;
                        const payload = JSON.stringify(next.value?.events ?? []);
                        if (payload.includes('reasoning_content_lost')) found = true;
                    }
                    await iterator.return?.();
                    assert.ok(found, 'the session feed carries the diagnostic note');
                },

                async function aFailedRunKeepsItsDiagnosticAndFailedEvent(assert: IAssert) {
                    const created = (await ticketTicketAdd(
                        {
                            ticket: {
                                ticketTitle: 'Failing diagnostic ticket',
                                ticketTypeId: 'plan',
                                workflowId: 'plan',
                                stateId: 'todo',
                                mirrorId: null,
                            },
                            tag: [{tagName: 'agent-test'}],
                        },
                        $meta,
                    )) as {ticket: Record<string, unknown>};
                    const claimed = (await agentTicketClaim(
                        {
                            ticketId: String(created.ticket.ticketId),
                            workerId,
                            engineAccount: 'diagnosticFailed',
                        },
                        $meta,
                    )) as IClaimResult;
                    const sessionId = String(claimed.session?.sessionId ?? '');
                    assert.ok(sessionId, 'the failing diagnostic session is open');
                    let failed = false;
                    try {
                        await agentSessionRun(
                            {sessionId, workerId, prompt: 'Work the failing ticket.'},
                            $meta,
                        );
                    } catch {
                        failed = true;
                    }
                    assert.equal(failed, true, 'the run failed as scripted');
                    const events = (await agentEventFind({sessionId, limit: 100}, $meta)) as {
                        events: Array<Record<string, unknown>>;
                    };
                    const kindsOfEvents = events.events.map(event => String(event.kind));
                    assert.ok(kindsOfEvents.includes('diagnostic'), 'the diagnostic is retained');
                    assert.ok(kindsOfEvents.includes('failed'), 'beside the failed event');
                    const failedDiagnostic = JSON.stringify(
                        events.events.find(event => String(event.kind) === 'diagnostic')
                            ?.payloadJSON ?? '',
                    );
                    assert.match(
                        failedDiagnostic,
                        /"recovery":"failed"/,
                        'with the failed recovery outcome',
                    );
                },

                async function theAnswerContinuesTheSameSession(assert: IAssert) {
                    const sessionId = String(claimedSessionId ?? (await latest('suspended')) ?? '');
                    assert.ok(sessionId, 'there is a suspended session to resume');
                    const before = await sessionOf(sessionId);
                    const ran = (await agentSessionResume(
                        {
                            sessionId,
                            workerId,
                            answer: {promptId: 'parking-1', answerText: 'the second one'},
                        },
                        $meta,
                    )) as IAgentSessionRunResult;
                    assert.equal(ran.status, 'done', 'the answer finishes the ticket');
                    assert.equal(ran.summary, 'Applied the answer.', 'with what the run concluded');
                    const after = await sessionOf(sessionId);
                    // The release is what closes a row, and other groups claim from the same pool in
                    // parallel, so the terminal status is not this step's to assert: what the resume
                    // must leave behind is a session that is no longer parked (`@@D-976`).
                    assert.ok(
                        after.status !== 'suspended',
                        `the row is no longer suspended (${String(after.status)})`,
                    );
                    assert.equal(
                        after.engineSessionId,
                        before.engineSessionId,
                        'the resume named the same engine session',
                    );
                    const seen = await kinds(sessionId);
                    assert.ok(seen.includes('resume'), 'a resume event is recorded');
                },
            ]),
    };
});
