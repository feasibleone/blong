import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

import type {IAssert, IMeta} from '@feasibleone/blong';
import {handler} from '@feasibleone/blong';

import {byokRun, readByokCounters, verifyStageIsolation} from '../../../source/byok/byokStage.ts';
import {
    BYOK_APPROVAL_ANNOUNCEMENT,
    BYOK_APPROVAL_OPTIONS,
    BYOK_APPROVAL_ANSWER,
    BYOK_APPROVAL_QUESTION,
    BYOK_CHECKPOINT_ANSWER,
    BYOK_CHECKPOINT_QUESTION,
    BYOK_CHANNEL_NAME,
    BYOK_DELIVERY_ANSWER,
    BYOK_DELIVERY_OPTIONS,
    BYOK_DELIVERY_QUESTION,
    BYOK_EXECUTE_PROMPT,
    BYOK_FINAL_ANNOUNCEMENT,
    BYOK_GREETING_FILE,
    BYOK_PERSON_PROMPT,
    BYOK_REVIEW_COMMENT,
    BYOK_SCOPE_ANSWER,
    BYOK_SCOPE_QUESTION,
} from '../../../source/byok/byokScenario.ts';
import type {ISlackPromptCard} from '../../../source/byok/slackPerson.ts';
import {
    slackChannelCreates,
    slackClickPromptCard,
    slackCreateChannel,
    slackMessages,
    slackPersonMessage,
    slackPromptCards,
    slackPurposes,
    slackTopics,
} from '../../../source/byok/slackPerson.ts';

interface ITicketRead {
    ticket?: Record<string, unknown>;
    tag?: Array<{tagName?: string}>;
    assignee?: Array<Record<string, unknown>>;
}

const waitUntil = async <T>(
    what: () => T | undefined | Promise<T | undefined>,
    timeoutMs: number,
    label: string,
): Promise<T> => {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        const value = await what();
        if (value !== undefined) return value;
        if (Date.now() > deadline) throw new Error(`timed out waiting for ${label}`);
        await new Promise(resolve => setTimeout(resolve, 50));
    }
};

const git = (repo: string, args: string[]): string =>
    execFileSync('git', args, {cwd: repo, encoding: 'utf8'}).trim();

/**
 * `test.agent.byok` — the isolated end-to-end plan lifecycle against the real local runtime.
 *
 * The stage, simulator and runtime are started by `byok.test.ts` before the suite loads; this group
 * drives the plan channel through a simulated person, the real Slack webhook and Block Kit paths,
 * the real runtime's tools and the temporary repository/database (`@@D-1365` .. `@@D-1373`).
 */
export default handler(context => {
    const {group} = context.lib;
    const {
        agentSessionFind,
        agentSessionGet,
        agentEventFind,
        chatChannelCreate,
        chatChannelFind,
        coreCounterNext,
        engineSessionEvents,
        ticketTicketGet,
    } = context.handler;
    const $meta = {} as IMeta;

    const ticketOf = async (ticketId: string): Promise<ITicketRead> =>
        (await ticketTicketGet({ticketId}, $meta)) as ITicketRead;
    const tagsOf = (ticket: ITicketRead): string[] =>
        (ticket.tag ?? []).map(row => String(row.tagName ?? ''));
    const assigneesOf = (ticket: ITicketRead): string[] =>
        (ticket.assignee ?? []).map(row => String(row.externalAssigneeId ?? '')).filter(Boolean);

    return {
        testAgentByok: ({name = 'agent byok lifecycle'}: {name?: string} = {}) =>
            group(name)([
                async function theDraftIsCreatedApprovedAndCommitted(assert: IAssert) {
                    const run = byokRun();
                    const {stage, sim, runtime} = run;
                    assert.ok(stage.repo, 'the temporary repository exists');
                    assert.ok(sim.port > 0, 'the BYOK simulator is listening');
                    assert.ok(runtime.port > 0, 'the real runtime is listening');
                    assert.match(stage.database, /^blong_agent_byok_/, 'the database is unique');
                    const range = (await coreCounterNext(
                        {counterName: 'byok.stage.check', count: 1},
                        $meta,
                    )) as {first: number; last: number};
                    assert.equal(range.first, 1, 'the counter resolves to the throwaway database');
                    assert.equal(range.last, 1, 'and reserves the first value');

                    // Phase 1 — the person opens the plan channel and asks for a plan.
                    const channel = await slackCreateChannel(
                        chatChannelCreate,
                        {
                            channelName: BYOK_CHANNEL_NAME,
                            title: 'Greeting feature',
                            isPrivate: true,
                            bindingKind: 'workflow',
                            bindingKey: 'plan',
                        },
                        $meta,
                    );
                    const channelId = channel.conversationId;
                    assert.ok(channelId, 'the channel was created through the real chat API');
                    const creates = slackChannelCreates();
                    assert.equal(creates.length, 1, 'Slack recorded the channel creation');
                    assert.equal(creates[0]?.['name'], BYOK_CHANNEL_NAME, 'with the plan channel name');
                    assert.equal(
                        slackPurposes(channelId)[0]?.purpose,
                        'Greeting feature',
                        'the purpose names the plan',
                    );
                    assert.match(
                        String(slackTopics(channelId)[0]?.topic ?? ''),
                        /^Plan: Greeting feature/,
                        'and the topic names the plan',
                    );
                    const stored = (await chatChannelFind(
                        {platform: 'slack', account: 'demo', conversationId: channelId},
                        $meta,
                    )) as {channel?: Record<string, unknown>};
                    assert.equal(
                        stored.channel?.bindingKey,
                        'plan',
                        'the channel is bound to the plan workflow',
                    );

                    const answered = new Set<string>();
                    const click = async (card: ISlackPromptCard, value: string): Promise<void> => {
                        const action = card.actions.find(candidate => candidate.value === value);
                        if (!action)
                            throw new Error(
                                `card ${JSON.stringify(card.text)} has no action ${value}: ` +
                                    JSON.stringify(card.actions.map(candidate => candidate.value)),
                            );
                        if (answered.has(action.actionId)) return;
                        answered.add(action.actionId);
                        const result = await slackClickPromptCard({
                            card,
                            value: action.value,
                            conversationId: channelId,
                            userId: 'U-person',
                            userName: 'Person',
                        });
                        assert.equal(result.status, 200, `clicking ${value} is acknowledged`);
                    };
                    const waitCard = async (
                        value: string,
                        options: {exceptPromptId?: string} = {},
                    ): Promise<ISlackPromptCard> => {
                        const deadline = Date.now() + 120_000;
                        for (;;) {
                            const cards = slackPromptCards({channel: channelId});
                            const gate = cards.find(
                                card =>
                                    card.actions.some(action => action.value === 'continue') &&
                                    /start working on the workspace/i.test(card.text ?? ''),
                            );
                            if (gate) await click(gate, 'continue');
                            const found = cards.find(
                                card =>
                                    card.actions.some(action => action.value === value) &&
                                    !(
                                        options.exceptPromptId &&
                                        card.actions.some(
                                            action => action.promptId === options.exceptPromptId,
                                        )
                                    ),
                            );
                            if (found) return found;
                            if (Date.now() > deadline)
                                throw new Error(
                                    `timed out waiting for a card with ${value}; saw ` +
                                        JSON.stringify(
                                            cards.map(card => ({
                                                text: card.text,
                                                actions: card.actions.map(action => action.value),
                                            })),
                                        ),
                                );
                            await new Promise(resolve => setTimeout(resolve, 50));
                        }
                    };

                    const posted = await slackPersonMessage({
                        conversationId: channelId,
                        text: BYOK_PERSON_PROMPT,
                        user: 'U-person',
                    });
                    assert.equal(posted.status, 200, 'the signed person prompt is acknowledged');
                    const scopeCard = await waitCard(BYOK_SCOPE_ANSWER);
                    assert.match(
                        String(scopeCard.text ?? ''),
                        new RegExp(BYOK_SCOPE_QUESTION.slice(0, 20)),
                        'the model asked the scope question in the channel',
                    );
                    const sessions = await waitUntil(async () => {
                        const found = (await agentSessionFind(
                            {channelKey: `slack:demo:${channelId}`, limit: 10},
                            $meta,
                        )) as {sessions?: Array<Record<string, unknown>>};
                        for (const listed of found.sessions ?? []) {
                            const read = (await agentSessionGet(
                                {sessionId: String(listed.sessionId)},
                                $meta,
                            )) as {session?: Record<string, unknown>};
                            const session = read.session;
                            if (session && String(session.engineSessionId ?? '') !== '')
                                return session;
                        }
                        return undefined;
                    }, 60_000, 'the native chat session');
                    const sessionId = String(sessions.sessionId);
                    assert.equal(sessions.engineMode, 'native', 'the session runs natively');
                    assert.equal(sessions.engineAccount, 'byok', 'owned by the byok account');
                    assert.equal(
                        sessions.workspacePath,
                        stage.repo,
                        'the workspace comes from the account workspaceRoot',
                    );
                    assert.equal(sessions.workspaceKind, 'remote', 'and is recorded as remote');
                    const engineSessionId = String(sessions.engineSessionId);
                    assert.ok(engineSessionId, 'the runtime session id is kept');

                    await click(scopeCard, BYOK_SCOPE_ANSWER);
                    const approvalCard = await waitCard(BYOK_APPROVAL_ANSWER);
                    assert.equal(
                        String(approvalCard.text ?? ''),
                        BYOK_APPROVAL_QUESTION,
                        'the draft-review card asks for confirmation in the agreed words',
                    );
                    assert.ok(
                        BYOK_APPROVAL_OPTIONS.every(option =>
                            approvalCard.actions.some(action => action.value === option),
                        ),
                        'the confirmation card offers confirm and review',
                    );

                    const planPath = join(stage.repo, 'plans/greeting/plan.md');
                    const ticketId = await waitUntil(() => {
                        if (!existsSync(planPath)) return undefined;
                        const text = readFileSync(planPath, 'utf8');
                        return /^ticketId:\s*([0-9A-Za-z]{26})$/m.exec(text)?.[1];
                    }, 30_000, 'the plan front matter ticketId');

                    const planText = readFileSync(planPath, 'utf8');
                    assert.match(planText, /^tracker: blong-ticket$/m, 'the draft uses the ticket tracker');
                    assert.match(planText, /^baseCommit: [0-9a-f]{7,}$/m, 'and records its base commit');
                    assert.match(
                        planText,
                        new RegExp(`^conversationId: ${channelId}$`, 'm'),
                        'and the ambient channel',
                    );
                    assert.doesNotMatch(planText, /^ticketUrl:/m, 'an unmirrored ticket has no URL');

                    const backlog = await ticketOf(ticketId);
                    assert.equal(backlog.ticket?.stateId, 'backlog', 'the ticket waits in the backlog');
                    assert.equal(backlog.ticket?.ticketTypeId, 'plan', 'it is a plan ticket');
                    assert.equal(backlog.ticket?.workflowId, 'plan', 'on the plan workflow');
                    assert.equal(backlog.ticket?.mirrorId ?? null, null, 'and is unmirrored');
                    assert.ok(tagsOf(backlog).includes('plan'), 'tagged plan');
                    assert.equal(backlog.ticket?.ticketTitle, 'Greeting feature');
                    assert.equal(backlog.ticket?.platformName, 'slack', 'carrying the channel platform');
                    assert.equal(backlog.ticket?.accountAlias, 'demo', 'its account');
                    assert.equal(backlog.ticket?.conversationId, channelId, 'and its conversation');
                    const draftDescription = String(backlog.ticket?.ticketDescription ?? '');
                    assert.match(draftDescription, /## Work breakdown/, 'the draft holds the whole plan');
                    assert.match(draftDescription, /Add the greeting feature/);
                    assert.match(draftDescription, /Use a standalone greeting module/);
                    const draftTopic = await waitUntil(
                        () =>
                            slackTopics(channelId).find(
                                update =>
                                    String(update.topic ?? '').includes(ticketId) &&
                                    String(update.topic ?? '').includes('Draft: Greeting feature'),
                            ),
                        10_000,
                        'the draft channel topic',
                    );
                    assert.ok(draftTopic, 'the channel topic names the draft and the ticket');

                    // Phase 2 — a typed review supersedes the first card and continues the review.
                    const firstPromptId = approvalCard.actions[0]?.promptId ?? '';
                    const reviewed = await slackPersonMessage({
                        conversationId: channelId,
                        text: BYOK_REVIEW_COMMENT,
                        user: 'U-person',
                    });
                    assert.equal(reviewed.status, 200, 'the typed review is acknowledged');
                    const dismissed = await waitUntil(
                        () =>
                            slackMessages(channelId).find(
                                message =>
                                    message.path.endsWith('chat.update') &&
                                    String(message.text ?? '').includes('Answered below'),
                            ),
                        30_000,
                        'the superseded approval card update',
                    );
                    assert.ok(dismissed, 'the superseded card is dismissed in place');
                    const confirmCard = await waitCard(BYOK_APPROVAL_ANSWER, {
                        exceptPromptId: firstPromptId,
                    });
                    assert.equal(
                        String(confirmCard.text ?? ''),
                        BYOK_APPROVAL_QUESTION,
                        'a fresh confirmation card follows the review',
                    );

                    // Clicking confirm runs `plan approve`, publishing and committing memory.
                    writeFileSync(join(stage.repo, 'unrelated.txt'), 'not part of the approval\n');
                    await click(confirmCard, BYOK_APPROVAL_ANSWER);
                    await waitUntil(
                        () =>
                            slackMessages(channelId).find(message =>
                                String(message.text ?? '').includes(BYOK_APPROVAL_ANNOUNCEMENT),
                            ),
                        120_000,
                        'the approval announcement',
                    );

                    const todo = readFileSync(join(stage.repo, '.github/memory/todo.md'), 'utf8');
                    const decision = readFileSync(join(stage.repo, '.github/memory/decision.md'), 'utf8');
                    const taskMatch = /### (T-\d{3,}) — Add the greeting feature/.exec(todo);
                    const decisionMatch =
                        /### (D-\d{3,}) — Use a standalone greeting module/.exec(decision);
                    assert.ok(taskMatch?.[1], 'plan init created the task entry');
                    assert.ok(decisionMatch?.[1], 'and the decision entry');
                    const taskId = taskMatch[1];
                    assert.match(todo, /· cross-cutting · open · sha256:/, 'the task is open with a digest');
                    assert.match(decision, /· cross-cutting · active · sha256:/, 'the decision is active');

                    const trimmed = readFileSync(planPath, 'utf8');
                    assert.match(trimmed, new RegExp(`\\[@@${taskId} Add the greeting feature\\]\\(`));
                    assert.match(
                        trimmed,
                        new RegExp(`\\[@@${decisionMatch[1]} Use a standalone greeting module\\]\\(`),
                    );
                    assert.doesNotMatch(trimmed, /A one-function module keeps/, 'the detail moved to memory');

                    const finalized = await ticketOf(ticketId);
                    assert.equal(finalized.ticket?.stateId, 'backlog', 'init --no-claim leaves it waiting');
                    const finalizedDescription = String(finalized.ticket?.ticketDescription ?? '');
                    assert.match(finalizedDescription, new RegExp(`@@${taskId}`), 'the ticket links the task');
                    assert.match(
                        finalizedDescription,
                        new RegExp(`@@${decisionMatch[1]}`),
                        'and the decision',
                    );
                    assert.equal(finalized.ticket?.mirrorId ?? null, null, 'still unmirrored');

                    const subject = git(stage.repo, ['log', '-1', '--format=%s']);
                    assert.equal(
                        subject,
                        `plan: greeting #${ticketId}`,
                        'plan approve commits with the plan subject naming the ticket',
                    );
                    const changed = git(stage.repo, ['show', '--name-only', '--format='])
                        .trim()
                        .split('\n')
                        .filter(Boolean)
                        .sort();
                    assert.deepEqual(
                        changed,
                        ['.github/memory/decision.md', '.github/memory/todo.md'],
                        'the approval commit holds only the memory files the plan wrote',
                    );
                    assert.equal(
                        git(stage.repo, ['status', '--porcelain', '--', 'unrelated.txt']).trim(),
                        '?? unrelated.txt',
                        'a dirty file outside the plan is not swept into the approval commit',
                    );
                    assert.match(
                        git(stage.repo, ['remote', 'get-url', 'origin']),
                        /remote\.git$/,
                        'the temporary repo pushes to a local bare remote',
                    );
                    assert.equal(
                        'GH_TOKEN' in runtime.env || 'GITHUB_TOKEN' in runtime.env,
                        false,
                        'no GitHub token reaches the runtime',
                    );
                    return {channelId, ticketId, sessionId, engineSessionId, taskId, planPath};
                },

                async function theExecutionRunsAndReportsIsolation(
                    assert: IAssert,
                    {theDraftIsCreatedApprovedAndCommitted: phaseOne}: {
                        theDraftIsCreatedApprovedAndCommitted: Promise<{
                            channelId: string;
                            ticketId: string;
                            sessionId: string;
                            engineSessionId: string;
                            taskId: string;
                            planPath: string;
                        }>;
                    },
                ) {
                    const {channelId, ticketId, sessionId, engineSessionId, taskId, planPath} =
                        await phaseOne;
                    const run = byokRun();
                    const {stage, sim, runtime, gatewayPort} = run;

                    const answered = new Set<string>();
                    const click = async (card: ISlackPromptCard, value: string): Promise<void> => {
                        const action = card.actions.find(candidate => candidate.value === value);
                        if (!action)
                            throw new Error(
                                `card ${JSON.stringify(card.text)} has no action ${value}: ` +
                                    JSON.stringify(card.actions.map(candidate => candidate.value)),
                            );
                        if (answered.has(action.actionId)) return;
                        answered.add(action.actionId);
                        const result = await slackClickPromptCard({
                            card,
                            value: action.value,
                            conversationId: channelId,
                            userId: 'U-person',
                            userName: 'Person',
                        });
                        assert.equal(result.status, 200, `clicking ${value} is acknowledged`);
                    };
                    const waitCard = async (expected: string): Promise<ISlackPromptCard> => {
                        const deadline = Date.now() + 120_000;
                        for (;;) {
                            const cards = slackPromptCards({channel: channelId});
                            const gate = cards.find(
                                card =>
                                    card.actions.some(action => action.value === 'continue') &&
                                    /start working on the workspace/i.test(card.text ?? ''),
                            );
                            if (gate) await click(gate, 'continue');
                            const found = cards.find(card =>
                                card.actions.some(action => action.value === expected),
                            );
                            if (found) return found;
                            if (Date.now() > deadline)
                                throw new Error(
                                    `timed out waiting for a card with ${expected}; saw ` +
                                        JSON.stringify(
                                            cards.map(card => ({
                                                text: card.text,
                                                actions: card.actions.map(action => action.value),
                                            })),
                                        ),
                                );
                            await new Promise(resolve => setTimeout(resolve, 50));
                        }
                    };

                    // Phase 3 — the person starts execution; the plan is claimed and checkpoints.
                    const posted = await slackPersonMessage({
                        conversationId: channelId,
                        text: BYOK_EXECUTE_PROMPT,
                        user: 'U-person',
                    });
                    assert.equal(posted.status, 200, 'the execution prompt is acknowledged');
                    const checkpointCard = await waitCard(BYOK_CHECKPOINT_ANSWER);
                    assert.match(
                        String(checkpointCard.text ?? ''),
                        new RegExp(BYOK_CHECKPOINT_QUESTION.slice(0, 16)),
                        'the checkpoint question is asked while the run waits',
                    );
                    const inProgress = await ticketOf(ticketId);
                    assert.equal(inProgress.ticket?.stateId, 'inProgress', 'the ticket is in progress');
                    assert.ok(
                        tagsOf(inProgress).includes('plan-host:byok'),
                        'the byok host tag is on the ticket',
                    );
                    assert.ok(
                        assigneesOf(inProgress).includes('blong-e2e'),
                        'the account login is assigned',
                    );
                    const claimedText = readFileSync(planPath, 'utf8');
                    assert.match(claimedText, /^claimed: byok$/m, 'the plan records its host');
                    assert.match(claimedText, /^claimedBy: blong-e2e$/m, 'and its login');

                    await click(checkpointCard, BYOK_CHECKPOINT_ANSWER);
                    const deliveryCard = await waitCard(BYOK_DELIVERY_ANSWER);
                    assert.equal(
                        String(deliveryCard.text ?? ''),
                        BYOK_DELIVERY_QUESTION,
                        'the completion card asks how the work should be delivered',
                    );
                    assert.ok(
                        BYOK_DELIVERY_OPTIONS.every(option =>
                            deliveryCard.actions.some(action => action.value === option),
                        ),
                        'offering commit, pr and review',
                    );
                    await click(deliveryCard, BYOK_DELIVERY_ANSWER);
                    await waitUntil(
                        () =>
                            slackMessages(channelId).find(message =>
                                String(message.text ?? '').includes(BYOK_FINAL_ANNOUNCEMENT),
                            ),
                        120_000,
                        'the final outcome message',
                    );

                    // Phase 4 — the plan is released to review and the work is committed.
                    const reviewed = await waitUntil(async () => {
                        const read = await ticketOf(ticketId);
                        return read.ticket?.stateId === 'review' ? read : undefined;
                    }, 30_000, 'the ticket in review');
                    assert.equal(reviewed.ticket?.stateId, 'review', 'the ticket moved to review');
                    assert.ok(
                        !tagsOf(reviewed).some(tag => tag.startsWith('plan-host:')),
                        'the host tag is cleared',
                    );
                    assert.ok(tagsOf(reviewed).includes('plan'), 'and the plan tag stays');
                    assert.equal(
                        assigneesOf(reviewed).includes('blong-e2e'),
                        false,
                        'the account assignee is cleared',
                    );
                    const releasedDescription = String(reviewed.ticket?.ticketDescription ?? '');
                    assert.match(releasedDescription, /\[x\]/, 'the ticket shows the task ticked');
                    assert.match(
                        releasedDescription,
                        new RegExp(`@@${taskId}`),
                        'and still links the task entry',
                    );
                    assert.equal(reviewed.ticket?.mirrorId ?? null, null, 'the ticket stayed unmirrored');

                    assert.equal(
                        git(stage.repo, ['rev-parse', '--abbrev-ref', 'HEAD']),
                        'main',
                        'the PR delivery switches the checkout back to main',
                    );
                    const branchSubject = git(stage.repo, [
                        'log',
                        '-1',
                        '--format=%s',
                        'feat/greeting',
                    ]);
                    assert.equal(
                        branchSubject,
                        'feat: greeting feature',
                        'the feature commit on the PR branch uses the feat prefix',
                    );
                    const closedTodo = git(stage.repo, [
                        'show',
                        'feat/greeting:.github/memory/todo.md',
                    ]);
                    assert.match(
                        closedTodo,
                        new RegExp(`### ${taskId} — Add the greeting feature[\\s\\S]{0,400}· done`),
                        'the branch carries the closed memory task',
                    );
                    const tickedPlan = readFileSync(planPath, 'utf8');
                    assert.match(
                        tickedPlan,
                        new RegExp(`- \\[x\\] \\[@@${taskId} Add the greeting feature\\]\\(`),
                        'the plan task is ticked',
                    );
                    const featureSource = git(stage.repo, [
                        'show',
                        `feat/greeting:${BYOK_GREETING_FILE}`,
                    ]);
                    assert.match(
                        featureSource,
                        /export const greeting/,
                        'the branch carries the greeting function',
                    );
                    const prBranch = git(stage.repo, ['branch', '-r', '--list', 'origin/feat/greeting']);
                    assert.match(prBranch, /origin\/feat\/greeting/, 'the PR branch was pushed');
                    const prCreated = readFileSync(join(stage.repo, '.pr-created'), 'utf8');
                    assert.match(prCreated, /pr create/, 'gh pr create opened the pull request');
                    assert.equal(
                        existsSync(join(stage.repo, BYOK_GREETING_FILE)),
                        false,
                        'the checkout back on main does not carry the feature uncommitted',
                    );

                    // The same session continued, finished, and the runtime recorded real tools.
                    const found = (await agentSessionFind(
                        {channelKey: `slack:demo:${channelId}`, limit: 10},
                        $meta,
                    )) as {sessions?: Array<Record<string, unknown>>};
                    const sessions = found.sessions ?? [];
                    assert.equal(sessions.length, 1, 'the channel kept one session');
                    assert.equal(
                        String(sessions[0]?.sessionId),
                        sessionId,
                        'the same session continued',
                    );
                    const session =
                        (
                            (await agentSessionGet({sessionId}, $meta)) as {
                                session?: Record<string, unknown>;
                            }
                        ).session ?? {};
                    assert.equal(session.status, 'done', 'and finished');
                    assert.equal(session.engineMode, 'native', 'in native mode');
                    assert.equal(session.engineAccount, 'byok', 'under the byok account');
                    assert.equal(
                        String(session.engineSessionId),
                        engineSessionId,
                        'with the runtime session id kept',
                    );
                    assert.equal(session.workspacePath, stage.repo, 'and the account workspace');
                    const transcript = (await engineSessionEvents(
                        {account: 'byok', engineSessionId},
                        $meta,
                    )) as {events?: Array<Record<string, unknown>>};
                    const events = transcript.events ?? [];
                    assert.ok(
                        events.some(event => event.type === 'tool.execution_start'),
                        'the runtime recorded real tool executions',
                    );
                    const toolNames = events
                        .filter(event => event.type === 'tool.execution_start')
                        .map(event => String((event.data as {toolName?: unknown})?.toolName ?? ''));
                    assert.ok(toolNames.includes('bash'), 'the model ran bash');
                    assert.ok(toolNames.includes('askHuman'), 'and asked the person');
                    const agentEvents = (await agentEventFind(
                        {sessionId, limit: 500},
                        $meta,
                    )) as {events?: Array<Record<string, unknown>>};
                    assert.ok(
                        (agentEvents.events ?? []).some(event => event.kind === 'step'),
                        'the realm recorded the run steps',
                    );

                    // The BYOK provider saw the real runtime's model and tool catalogue.
                    const chatRequests = sim.requests.filter(request =>
                        request.path.endsWith('/chat/completions'),
                    );
                    assert.ok(chatRequests.length >= 10, 'the runtime made every scripted call');
                    assert.ok(
                        chatRequests.every(request => request.model === 'byok-sim'),
                        'against the byok-sim model',
                    );
                    assert.ok(
                        chatRequests.some(
                            request =>
                                request.tools.includes('bash') &&
                                request.tools.includes('askHuman') &&
                                request.tools.includes('finish'),
                        ),
                        'advertising bash, askHuman and finish',
                    );
                    assert.ok(
                        sim.requests.some(request =>
                            request.response?.toolCalls?.some(call => call.name === 'bash'),
                        ),
                        'and the simulator emitted real bash tool calls',
                    );
                    assert.ok(
                        sim.requests.some(request =>
                            request.response?.toolCalls?.some(call => call.name === 'askHuman'),
                        ),
                        'and askHuman calls',
                    );
                    assert.equal(sim.state['phase'], 'released', 'the scenario reached its end');

                    // Isolation: no production endpoint, token, remote, Hindsight or production counter.
                    const isolation = await verifyStageIsolation(stage, gatewayPort);
                    assert.deepEqual(
                        isolation.problems,
                        [],
                        'the stage configuration reaches no ambient or production endpoint',
                    );
                    assert.equal(
                        runtime.env['HINDSIGHT_DISABLED'],
                        '1',
                        'Hindsight is disabled for the runtime',
                    );
                    assert.equal(
                        existsSync(join(stage.home, '.hindsight_rc')),
                        false,
                        'and no hindsight rc is reachable in the temp home',
                    );
                    for (const name of [
                        'GH_TOKEN',
                        'GITHUB_TOKEN',
                        'GITHUB_API_URL',
                        'GITHUB_GRAPHQL_URL',
                        'GITHUB_SERVER_URL',
                        'GITHUB_ACTIONS',
                        'CI_REPORTS_BASE',
                        'COPILOT_SDK_AUTH_TOKEN',
                    ]) {
                        assert.equal(name in runtime.env, false, `${name} does not reach the runtime`);
                    }
                    for (const [key, value] of Object.entries(runtime.env)) {
                        assert.doesNotMatch(
                            value,
                            /feasible\.one|api\.github\.com|api\.deepseek\.com/,
                            `the runtime environment ${key} names no production endpoint`,
                        );
                    }
                    const counters = await readByokCounters(stage.database);
                    const counterOf = (counterName: string): number =>
                        counters.find(row => row.counterName === counterName)?.counterValue ?? 0;
                    assert.ok(
                        counterOf('core.memory.todo') >= 1,
                        'the test database counter advanced for the task id',
                    );
                    assert.ok(
                        counterOf('core.memory.decision') >= 1,
                        'and for the decision id',
                    );
                    assert.equal(
                        counterOf('byok.stage.check'),
                        1,
                        'and the stage check counter lives in the same test database',
                    );
                },
            ]),
    };
});
