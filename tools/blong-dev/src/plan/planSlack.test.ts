/**
 * The plan channel: its name, its topic and where a person opens it.
 *
 * These are the parts of the Slack half that are decided here rather than by the platform,
 * so they are the parts a test can pin: the name Slack will accept, the topic that puts
 * the issue where a reader can click it, and the link a plan stores.
 */

import {mkdtempSync, rmSync} from 'node:fs';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'tap';

import {askChannelContext} from '../mcp/channelContext.ts';
import {
    ambientChannel,
    planChannelName,
    planChannelTopic,
    planChannelUrl,
    resolveAmbientChannel,
    setTitleCallRunner,
    setTopicCallRunner,
    updatePlanChannelTitle,
    updatePlanChannelTopic,
} from './planSlack.ts';

test('a command reads the channel its run exported', async t => {
    // The runtime hands every command the conversation it answers in, so a plan started from a
    // chat does not depend on the model passing `--channel` (`@@D-1159`).
    const ambient = ambientChannel({
        BLONG_CHANNEL_ID: 'C-plan',
        BLONG_CHANNEL_NAME: 'plan-seed-audit',
        BLONG_CHANNEL_PLATFORM: 'slack',
        BLONG_CHANNEL_WORKFLOW: 'plan',
        BLONG_GITHUB_LOGIN: 'blong-efate',
    } as NodeJS.ProcessEnv);
    t.equal(ambient?.conversationId, 'C-plan', 'the id is there');
    t.equal(ambient?.channelName, 'plan-seed-audit', 'with the name the platform holds');
    t.equal(ambient?.workflow, 'plan', 'and the workflow the channel was made for');
    t.equal(
        ambient?.githubLogin,
        'blong-efate',
        'and the login the session runs as, which a claim assigns the issue to',
    );
    // The worker the session belongs to, which a claim names as its host: for a ticket session's
    // command this is the only thing that says which host may take the ticket (`@@D-1236`).
    const hosted = ambientChannel({
        BLONG_CHANNEL_ID: 'C-plan',
        BLONG_HOST: 'nuc',
    } as NodeJS.ProcessEnv);
    t.equal(hosted?.host, 'nuc', 'the worker travels with the channel');
    const workerOnly = ambientChannel({BLONG_HOST: 'nuc'} as NodeJS.ProcessEnv);
    t.equal(workerOnly?.host, 'nuc', 'and a host alone is an answer');
    t.equal(workerOnly?.conversationId, undefined, 'with no conversation invented beside it');
    t.equal(ambientChannel({} as NodeJS.ProcessEnv), undefined, 'a ticket run exports no channel');
    t.equal(
        ambientChannel({BLONG_CHANNEL_ID: '  '} as NodeJS.ProcessEnv),
        undefined,
        'and whitespace is not an id',
    );
    t.end();
});

test('a command asks the socket when its run could not export the channel', async t => {
    // A session whose commands run on another host inherits the runtime's environment, which has no
    // `BLONG_CHANNEL_*` in it; the run serves the same values on a socket in the workspace instead
    // (`@@D-1160`).
    const workspace = mkdtempSync(join(tmpdir(), 'blong-channel-'));
    const empty = mkdtempSync(join(tmpdir(), 'blong-empty-'));
    const socketPath = join(workspace, '.blong_channel.sock');
    const server = createServer(socket => {
        socket.on('data', () =>
            socket.end(
                `${JSON.stringify({
                    platform: 'slack',
                    conversationId: 'C-asked',
                    channelName: 'plan-asked',
                    workflow: 'plan',
                    servedAt: new Date().toISOString(),
                })}\n`,
            ),
        );
    });
    await new Promise<void>(resolve => server.listen(socketPath, resolve));
    try {
        const asked = await askChannelContext({
            from: join(workspace, 'realm', 'blong-agent'),
            env: {} as NodeJS.ProcessEnv,
        });
        t.equal(
            asked?.conversationId,
            'C-asked',
            'a command in a subfolder finds the workspace socket',
        );
        t.equal(asked?.channelName, 'plan-asked', 'and reads the name from its answer');
        t.equal(
            await askChannelContext({from: empty, env: {} as NodeJS.ProcessEnv}),
            undefined,
            'a workspace without a server answers nothing, and does not fail',
        );
        t.same(
            await resolveAmbientChannel({
                from: workspace,
                env: {BLONG_CHANNEL_ID: 'C-exported'} as NodeJS.ProcessEnv,
            }),
            {
                platform: 'slack',
                conversationId: 'C-exported',
                channelName: 'plan-asked',
                workflow: 'plan',
            },
            'what the runtime exported wins, and the socket fills the gaps it left',
        );
    } finally {
        await new Promise<void>(resolve => server.close(() => resolve()));
        rmSync(workspace, {recursive: true, force: true});
        rmSync(empty, {recursive: true, force: true});
    }
    t.end();
});

test('a channel name is the plan, lowercased and prefixed once', async t => {
    t.equal(planChannelName('agent'), 'plan-agent');
    t.equal(planChannelName('plan-workflow'), 'plan-workflow', 'a plan name is not prefixed twice');
    t.equal(
        planChannelName('Plan Workflow!'),
        'plan-workflow',
        'a slug that already reads as a plan keeps its name',
    );
    t.equal(planChannelName(''), 'plan-untitled');
    t.end();
});

test('the topic leads with the issue, because Slack cuts the topic off', async t => {
    t.equal(
        planChannelTopic({
            title: 'Plan workflow',
            issueUrl: 'https://github.com/feasibleone/blong/issues/250',
        }),
        'https://github.com/feasibleone/blong/issues/250 · Plan: Plan workflow',
        'the link a reader clicks comes first',
    );
    t.equal(
        planChannelTopic({title: 'Plan workflow'}),
        'Plan: Plan workflow',
        'a plan with no issue yet still names itself',
    );
    t.equal(
        planChannelTopic({
            title: 'Plan workflow',
            issueUrl: 'https://github.com/feasibleone/blong/issues/489',
            stage: 'draft',
        }),
        'https://github.com/feasibleone/blong/issues/489 · Draft: Plan workflow',
        'and a draft says it is one, because a channel’s header is where a reader looks',
    );
    t.equal(
        planChannelTopic({title: 'x'.repeat(300)}).length,
        250,
        'and the platform’s limit is respected rather than refused',
    );
    t.end();
});

test('a channel link names the workspace when the account has one', async t => {
    t.equal(
        planChannelUrl({platform: 'slack', conversationId: 'C0CGV5Y70LS'}),
        'https://slack.com/app_redirect?channel=C0CGV5Y70LS',
        'without a workspace the link is the one Slack still understands',
    );
    // A reader signed in to several workspaces had the channel looked up in whichever one their
    // client used last, where the id means nothing (`@@D-1252`). The identity is Slack's answer to
    // `auth.test`: the team id the deep link accepts, or the workspace's address as the fallback.
    t.equal(
        planChannelUrl({
            platform: 'slack',
            conversationId: 'C0CGV5Y70LS',
            teamId: 'T0CDBAR67EZ',
        }),
        'https://slack.com/app_redirect?channel=C0CGV5Y70LS&team=T0CDBAR67EZ',
        'the team id is what picks the workspace',
    );
    t.equal(
        planChannelUrl({
            platform: 'slack',
            conversationId: 'C0CGV5Y70LS',
            url: 'https://feasibleone.slack.com/',
        }),
        'https://feasibleone.slack.com/app_redirect?channel=C0CGV5Y70LS',
        'and the address when only that is known',
    );
    t.equal(
        planChannelUrl({platform: 'viber', conversationId: 'C1', teamId: 'T0CDBAR67EZ'}),
        undefined,
    );
    t.equal(planChannelUrl({platform: 'slack'}), undefined, 'no id, no link');
    t.end();
});

/**
 * The call a topic repair makes.
 *
 * `plan init` sets the topic the moment the plan has an address, so a payload that lost its channel
 * or its link is a channel a reader opens to find a name and nothing to click.
 */
test('a topic repair names the channel and leads with the issue', async t => {
    const sent: string[][] = [];
    setTopicCallRunner(async args => {
        sent.push(args);
        return {conversationId: 'C0CGV5Y70LS', topic: 'ok'};
    });
    t.teardown(() => setTopicCallRunner());
    const answer = await updatePlanChannelTopic({
        platform: 'slack',
        account: 'blong-bot',
        conversationId: 'C0CGV5Y70LS',
        title: 'Schema table order',
        issueUrl: 'https://github.com/feasibleone/blong/issues/490',
    });
    t.equal(sent.length, 1, 'one call');
    t.equal(sent[0]?.[0], 'chat.channel.topic', 'to the topic route');
    t.same(
        JSON.parse(String(sent[0]?.[1])),
        {
            platform: 'slack',
            account: 'blong-bot',
            conversationId: 'C0CGV5Y70LS',
            topic:
                'https://github.com/feasibleone/blong/issues/490 · ' + 'Plan: Schema table order',
        },
        'with the link first and the plan named after it',
    );
    t.equal(answer.conversationId, 'C0CGV5Y70LS');
    t.end();
});


test('a title update composes the state indicator and sends the purpose payload', async t => {
    const sent: string[][] = [];
    setTitleCallRunner(async args => {
        sent.push(args);
        return {conversationId: 'C0CGV5Y70LS', purpose: 'ok'};
    });
    t.teardown(() => setTitleCallRunner());
    const answer = await updatePlanChannelTitle({
        platform: 'slack',
        account: 'blong-bot',
        conversationId: 'C0CGV5Y70LS',
        title: 'Schema table order',
        ticketState: 'inProgress',
    });
    t.equal(sent.length, 1, 'one call');
    t.equal(sent[0]?.[0], 'chat.channel.purpose', 'to the purpose route');
    t.same(
        JSON.parse(String(sent[0]?.[1])),
        {
            platform: 'slack',
            account: 'blong-bot',
            conversationId: 'C0CGV5Y70LS',
            purpose: '⚙️ Schema table order',
        },
        'with the state indicator in front of the title',
    );
    t.same(
        answer,
        {conversationId: 'C0CGV5Y70LS', purpose: '⚙️ Schema table order'},
        'and the answer echoes what was set',
    );
    t.end();
});

test('a title dry run composes without calling, and a failure warns', async t => {
    let calls = 0;
    setTitleCallRunner(async () => {
        calls += 1;
        throw new Error('slack refused');
    });
    t.teardown(() => setTitleCallRunner());
    const dry = await updatePlanChannelTitle({
        conversationId: 'C-dry',
        title: 'Draft plan',
        ticketState: 'draft',
        dryRun: true,
    });
    t.same(
        dry,
        {conversationId: 'C-dry', purpose: '📝 Draft plan'},
        'a dry run composes the title it would set',
    );
    t.equal(calls, 0, 'without calling the platform');

    const written: string[] = [];
    const write = process.stderr.write;
    process.stderr.write = ((chunk: unknown): boolean => {
        written.push(String(chunk));
        return true;
    }) as typeof process.stderr.write;
    try {
        const failed = await updatePlanChannelTitle({
            conversationId: 'C-dry',
            title: 'Draft plan',
            ticketState: 'draft',
        });
        t.equal(failed, undefined, 'a refusal is best-effort and answers nothing');
    } finally {
        process.stderr.write = write;
    }
    t.equal(calls, 1, 'the platform was tried once');
    t.match(written.join(''), /the channel title was not updated: slack refused/);
    t.end();
});
