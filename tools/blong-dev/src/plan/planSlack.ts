/**
 * The Slack channel a plan owns.
 *
 * A plan is worked on over days, and the questions it raises arrive at the wrong moment
 * for a chat window: a channel per plan gives each one an address a person can answer in
 * from a phone, and gives the plan a conversation id that `chat.prompt.ask` can target.
 *
 * The channel itself is created by the chat realm's `chat.channel.create` — the platform
 * token lives in that deployment's database and never in this tool. What this module
 * owns is the name, the topic that carries the issue link, and the shape the answer is
 * read back in.
 */

import {chatChannelTitle} from '@feasibleone/blong/chat';

import {executeCall} from '../commands/call.ts';
import {askChannelContext} from '../mcp/channelContext.ts';

/** What a caller asks for. */
export interface IPlanChannelInput {
    /** The plan folder, e.g. `agent`; the channel name derives from it. */
    slug: string;
    /** The plan's title, which becomes the channel's first message/purpose. */
    title: string;
    /** The GitHub issue, which becomes the channel topic. */
    issueUrl?: string;
    platform?: string;
    account?: string;
    /** Slack user ids to add to a private channel. */
    invite?: string[];
    /** The gateway alias the call goes to; the route in `.blong_callrc` otherwise. */
    server?: string;
    /** A gateway address, for a process that is not in the rc — a local run on an ephemeral port. */
    target?: string;
    /** Send plain JSON, for a route the gateway serves without auth (`@@F-710`). */
    plain?: boolean;
    dryRun?: boolean;
}

/** What the realm answered, in the shape a plan stores. */
export interface IPlanChannel {
    platform: string;
    account: string;
    channelName: string;
    /** The id `chat.prompt.ask` addresses as `conversationId`. */
    conversationId: string;
}

/** A channel name Slack accepts: lowercase, digits, `-` and `_`, at most 80. */
export function planChannelName(slug: string): string {
    const cleaned = slug
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/-{2,}/g, '-')
        .replace(/^-+|-+$/g, '');
    // A plan whose folder already reads as a plan keeps its own name; the prefix is for the rest,
    // and no channel is called `plan-plan-…`.
    const name = cleaned.startsWith('plan-') ? cleaned : `plan-${cleaned || 'untitled'}`;
    return name.slice(0, 80);
}

/**
 * The slug a channel names: `plan-seed-audit` gives `seed-audit`.
 *
 * The inverse of {@link planChannelName}, and what makes `plan init` need no argument in a plan's own
 * channel: the name was chosen when the channel was opened, and the folder under `plans/` is that
 * name without the prefix a channel carries (`@@D-1159`).
 */
export function planSlugOfChannel(channelName?: string): string | undefined {
    const name = channelName?.trim().toLowerCase();
    if (!name) return undefined;
    return name.replace(/^plan-/, '') || undefined;
}

/**
 * The channel the command is running in, when the agent's runtime exported one.
 *
 * The runtime gives every command the conversation it is answering in, as `BLONG_CHANNEL_*`, so a
 * workflow never depends on the model remembering a flag: `plan init` takes the channel from here
 * when the caller names none, and any later tool reads the same names (`@@D-1159`).
 *
 * A session whose commands run on another host has no exported names at all — a native engine's
 * shell inherits the runtime's environment, not the realm's — so that run serves the same values on a
 * socket in its workspace, and `askChannelContext` is how a command reads them there (`@@D-1160`).
 */
export interface IAmbientChannel {
    platform?: string;
    account?: string;
    conversationId?: string;
    channelName?: string;
    workflow?: string;
    /** The GitHub login the session runs as, which a plan's claim assigns (`@@D-1197`). */
    githubLogin?: string;
    /** The session the command runs for, which a published plan is linked back to (`@@D-1197`). */
    sessionId?: string;
    /**
     * The worker the session belongs to, which a claim names as its host (`@@D-1236`).
     *
     * It is the engine account alias, exported as `BLONG_HOST` or served over the session's socket,
     * because the pod that runs the realm is a different name after every rollout and a claim
     * written under it is one no worker ever matches.
     */
    host?: string;
}

export function ambientChannel(env: NodeJS.ProcessEnv = process.env): IAmbientChannel | undefined {
    const read = (name: string): string | undefined => {
        const value = env[name]?.trim();
        return value ? value : undefined;
    };
    const conversationId = read('BLONG_CHANNEL_ID');
    const channelName = read('BLONG_CHANNEL_NAME');
    const host = read('BLONG_HOST');
    // A host alone is an answer: a ticket session's commands claim under a worker and may name no
    // conversation at all (`@@D-1236`).
    if (!conversationId && !channelName && !host) return undefined;
    return {
        platform: read('BLONG_CHANNEL_PLATFORM'),
        account: read('BLONG_CHANNEL_ACCOUNT'),
        conversationId,
        channelName,
        workflow: read('BLONG_CHANNEL_WORKFLOW'),
        githubLogin: read('BLONG_GITHUB_LOGIN'),
        sessionId: read('BLONG_SESSION_ID'),
        host,
    };
}

/**
 * The channel this command is running in: what the runtime exported, else what a server answers.
 *
 * The environment wins because it is the closest statement of where the command runs; the socket is
 * the same statement from a host that cannot export it — a native engine's shell inherits the
 * runtime's environment, not the realm's (`@@D-1160`). A field either one knows fills the other's
 * gap, so a run with an id exported and a name only served still yields both.
 */
export async function resolveAmbientChannel(
    options: {from?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number} = {},
): Promise<IAmbientChannel | undefined> {
    const exported = ambientChannel(options.env);
    const asked = await askChannelContext(options);
    if (!exported && !asked) return undefined;
    // Only what the environment actually states: spreading it whole would erase the socket's answer
    // with the undefined fields of a run that exported two of the five names.
    const stated = Object.fromEntries(
        Object.entries(exported ?? {}).filter(([, value]) => value !== undefined),
    ) as IAmbientChannel;
    return {...asked, ...stated};
}

/**
 * The topic a plan channel carries: the issue first, then the plan title.
 *
 * The order is the point. Slack shows a channel's topic in the header and cuts it off,
 * so a link written after the title is a link nobody sees; first, it is the first thing
 * a reader can click (`@@D-812`). Slack renders a bare URL in a topic as a link, and
 * 250 characters is the limit it accepts.
 */
export function planChannelTopic(input: {
    title: string;
    issueUrl?: string;
    /** The ticket a plan without an external URL belongs to; the id stands in for the link. */
    ticketId?: string;
    /** What the link is: a draft under review, or the published plan. */
    stage?: 'draft' | 'plan';
}): string {
    const label = input.stage === 'draft' ? 'Draft' : 'Plan';
    const link = input.issueUrl || input.ticketId;
    const topic = link ? `${link} · ${label}: ${input.title}` : `${label}: ${input.title}`;
    return topic.slice(0, 250);
}

/**
 * Where a person opens the channel.
 *
 * `app_redirect` is Slack's own deep link, and the workspace is what tells a reader who is signed in
 * to several of them which one the channel is in — without it the client looks the id up in whichever
 * workspace it used last (`@@D-1252`). The workspace's identity is Slack's answer to `auth.test` (the
 * team id, or its address); a run that could not ask writes the unscoped link rather than a wrong
 * one.
 *
 * The portal builds the same link in `chatChannelUrl` (`@feasibleone/blong/types`). This tool does
 * not depend on that package — it is a CLI beside the monorepo, not a realm — so the rule is
 * repeated here, and both are pinned by a test.
 */
export function planChannelUrl(input: {
    platform?: string;
    conversationId?: string;
    /** The team id Slack answered to `auth.test`, which `app_redirect?team=` accepts. */
    teamId?: string;
    /** The workspace's address, the fallback when only that is known. */
    url?: string;
}): string | undefined {
    if (!input.conversationId) return undefined;
    const platform = input.platform ?? 'slack';
    if (platform !== 'slack') return undefined;
    const channel = `channel=${encodeURIComponent(input.conversationId)}`;
    const team = String(input.teamId ?? '')
        .trim()
        .replace(/[^A-Za-z0-9]/g, '');
    if (team !== '') return `https://slack.com/app_redirect?${channel}&team=${team}`;
    const workspace = String(input.url ?? '')
        .trim()
        .replace(/^https?:\/\//i, '')
        .replace(/\/.*$/, '')
        .replace(/\.slack\.com$/i, '')
        .replace(/[^A-Za-z0-9-]/g, '');
    if (workspace !== '') return `https://${workspace}.slack.com/app_redirect?${channel}`;
    return `https://slack.com/app_redirect?${channel}`;
}

/** Read the answer without trusting one shape too far. */
function channelOf(result: unknown): {
    channelName?: string;
    conversationId?: string;
} {
    if (result === null || typeof result !== 'object') return {};
    const body = result as Record<string, unknown>;
    const channel = (body['channel'] ?? body) as Record<string, unknown>;
    return {
        channelName:
            typeof channel['channelName'] === 'string'
                ? channel['channelName']
                : typeof channel['name'] === 'string'
                  ? channel['name']
                  : undefined,
        conversationId:
            typeof channel['conversationId'] === 'string'
                ? channel['conversationId']
                : typeof channel['channelId'] === 'string'
                  ? channel['channelId']
                  : typeof channel['id'] === 'string'
                    ? channel['id']
                    : undefined,
    };
}

/**
 * The runner a channel creation goes through, replaceable so a test can answer without a gateway.
 *
 * `plan init` creates the channel before it publishes the ticket, so the ticket carries the plan's
 * conversation; a test that cannot answer `chat.channel.create` would only prove the failure path.
 */
let channelRunner: (args: string[]) => Promise<unknown> = executeCall;

/** Replace the runner, or restore the real one with no argument. */
export const setChannelCallRunner = (runner?: (args: string[]) => Promise<unknown>): void => {
    channelRunner = runner ?? executeCall;
};

/**
 * Create (or find) the plan's channel and answer its address.
 *
 * A private channel is the default because a plan discusses unfinished work; `invite`
 * names the people who have to see it, and the bot is a member by construction when it
 * creates the channel.
 */
export async function createPlanChannel(input: IPlanChannelInput): Promise<IPlanChannel> {
    const platform = input.platform ?? 'slack';
    const account = input.account ?? 'blong-bot';
    const channelName = planChannelName(input.slug);
    const payload = {
        platform,
        account,
        channelName,
        title: input.title,
        topic: planChannelTopic({title: input.title, issueUrl: input.issueUrl}),
        isPrivate: true,
        // The channel is for planning from the first second, so the agent that joins it never asks
        // who should answer there: the binding is the answer (`@@D-1159`).
        bindingKind: 'workflow',
        bindingKey: 'plan',
        ...(input.invite && input.invite.length > 0 ? {invite: input.invite} : {}),
    };
    const args = ['chat.channel.create', JSON.stringify(payload)];
    if (input.server) args.push('--server', input.server);
    if (input.target) args.push('--target', input.target);
    if (input.plain) args.push('--plain=true');
    if (input.dryRun) {
        return {platform, account, channelName, conversationId: '(dry-run)'};
    }

    const result = await channelRunner(args);
    const answer = channelOf(result);
    if (!answer.conversationId) {
        throw new Error(
            'chat.channel.create answered no conversation id — check the account and the ' +
                'chat gateway the call reached',
        );
    }
    return {
        platform,
        account,
        channelName: answer.channelName ?? channelName,
        conversationId: answer.conversationId,
    };
}

/** What a caller asks a channel to say in its topic. */
export interface IPlanTopicInput {
    platform?: string;
    account?: string;
    conversationId: string;
    title: string;
    issueUrl?: string;
    /** The ticket a plan without an external URL belongs to; the id stands in for the link. */
    ticketId?: string;
    /** A draft's link is a draft's: the channel says so until the plan is approved. */
    stage?: 'draft' | 'plan';
    server?: string;
    target?: string;
    plain?: boolean;
    dryRun?: boolean;
}

/**
 * The runner the topic call goes through, replaceable so a test can read the call it makes.
 *
 * `plan init` now sets the topic the moment a plan has an address, and the payload is the part worth
 * pinning — the platform, the channel and the topic the plan title composes. A test that had to run
 * `blong-dev call` would be a test nobody runs, which is how an unset topic stayed unnoticed
 * (`@@D-812`).
 */
let topicRunner: (args: string[]) => Promise<unknown> = executeCall;

/** Replace the runner, or restore the real one with no argument. */
export const setTopicCallRunner = (runner?: (args: string[]) => Promise<unknown>): void => {
    topicRunner = runner ?? executeCall;
};

/**
 * Re-apply a plan channel's topic, for the channel that was opened before its issue
 * existed and for the title that changed after it did.
 *
 * The channel is created once and its id recorded, so the topic cannot ride along with a
 * second create — `conversations.create` answers `name_taken` — and this is the repair
 * `plan sync --topic` calls.
 */
export async function updatePlanChannelTopic(input: IPlanTopicInput): Promise<{
    conversationId: string;
    topic: string;
}> {
    const platform = input.platform ?? 'slack';
    const account = input.account ?? 'blong-bot';
    const topic = planChannelTopic({
        title: input.title,
        ...(input.issueUrl && {issueUrl: input.issueUrl}),
        ...(input.ticketId && {ticketId: input.ticketId}),
        ...(input.stage && {stage: input.stage}),
    });
    if (input.dryRun) return {conversationId: input.conversationId, topic};
    const payload = {platform, account, conversationId: input.conversationId, topic};
    const args = ['chat.channel.topic', JSON.stringify(payload)];
    if (input.server) args.push('--server', input.server);
    if (input.target) args.push('--target', input.target);
    if (input.plain) args.push('--plain=true');
    await topicRunner(args);
    return {conversationId: input.conversationId, topic};
}


/** What a caller asks a channel to say as its readable title (`@@D-1545`). */
export interface IPlanTitleInput {
    platform?: string;
    account?: string;
    conversationId: string;
    title: string;
    /** The ticket's state, when the ticket names one (draft, backlog, todo, inProgress, review…). */
    ticketState?: string;
    /** The session's state, when a session currently owns the work. */
    sessionStatus?: string;
    server?: string;
    target?: string;
    plain?: boolean;
    dryRun?: boolean;
}

/**
 * The runner the title call goes through, replaceable so a test can read the call it makes.
 *
 * The purpose is the readable title Slack shows above the messages, so the payload — the channel and
 * the composed `<indicator> <title>` — is the part worth pinning (`@@D-1545`).
 */
let titleRunner: (args: string[]) => Promise<unknown> = executeCall;

/** Replace the runner, or restore the real one with no argument. */
export const setTitleCallRunner = (runner?: (args: string[]) => Promise<unknown>): void => {
    titleRunner = runner ?? executeCall;
};

/**
 * Update a plan channel's readable title as the plan's state changes.
 *
 * Best-effort: a channel that refuses the purpose never blocks the plan or the command that was
 * updating it, so a failure is warned about and answered `undefined`.
 */
export async function updatePlanChannelTitle(input: IPlanTitleInput): Promise<
    {conversationId: string; purpose: string} | undefined
> {
    const platform = input.platform ?? 'slack';
    const account = input.account ?? 'blong-bot';
    const purpose = chatChannelTitle({
        title: input.title,
        ...(input.ticketState && {ticketState: input.ticketState}),
        ...(input.sessionStatus && {sessionStatus: input.sessionStatus}),
    });
    if (input.dryRun) return {conversationId: input.conversationId, purpose};
    const payload = {platform, account, conversationId: input.conversationId, purpose};
    const args = ['chat.channel.purpose', JSON.stringify(payload)];
    if (input.server) args.push('--server', input.server);
    if (input.target) args.push('--target', input.target);
    if (input.plain) args.push('--plain=true');
    try {
        await titleRunner(args);
        return {conversationId: input.conversationId, purpose};
    } catch (error) {
        process.stderr.write(
            `blong-dev: the channel title was not updated: ${(error as Error).message}\n`,
        );
        return undefined;
    }
}
